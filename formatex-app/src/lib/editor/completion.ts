import { completeFrontMatter, inFrontMatter } from "./configCompletion"
import { mathAt, typstNameAt } from "./mathRegions"
import { TYPST_FUNCTIONS, TYPST_SYMBOLS } from "./typstSymbols"
import { PAGE_VALUES, READ_ONLY_VARIABLES, readVariables } from "./variables"
import { expressionAt } from "./variableSyntax"
import { localized, type AttrSpec, type OptionKind, type Schema, type TagSpec } from "./schema"
import { tailwindCompletion } from "./tailwindComplete"

/**
 * Autocomplete of the engine's markup, from its schema (`engine/tags.json`). Pure: text and a cursor in, suggestions out, so
 * it is tested without an editor; `completionSource.ts` adapts it to CodeMirror.
 *
 * What it completes:
 * - `<` + letters: tag names (the tags of the enclosing tag first; a `scoped` tag only inside its parent)
 * - `<tag ` + letters: attribute names not yet used
 * - `<tag attr="` / `{attr=`: the values of an enum / bool attribute, project files for a path attribute
 * - `</`: the tags that are still open
 * - `{` on a heading, table, list, equation or span line: the engine's `{...}` options
 * - `{{ ` and the `cond="` of `<if>`: the document's variables, and the values a variable lists after `==` or `in`
 * It stays silent in the front matter, in fenced code and in inline code. Inside a Typst equation
 * (`%%` or a tight `%...%`) it suggests symbol names such as `bar.v.triple`.
 */

export type SuggestionKind = "tag" | "attribute" | "value" | "close" | "option" | "variable" | "keyword" | "symbol"
export type AttrDomainTab = "shared" | "html" | "typ"
export const ATTR_DOMAIN_TABS: readonly AttrDomainTab[] = ["shared", "html", "typ"]

export interface Suggestion {
  label: string
  kind: SuggestionKind
  detail?: string
  info?: string
  /** Text to insert. `${}` marks a place the cursor visits (CodeMirror snippet syntax). */
  template: string
  boost?: number
}

export interface Completions {
  /** Start of the text the suggestion replaces. */
  from: number
  /** End of the text it replaces, when that is more than what stands before the cursor (the rest of a value that is already written). */
  to?: number
  options: Suggestion[]
  /** Active attribute domain tab when Global / HTML / Typst tabs apply. */
  domainTabs?: AttrDomainTab
}

export interface CompletionEnv {
  schema: Schema
  /** Language of descriptions: `en` or `fa`. */
  language: string
  /** Paths of the project's files, for `path` attributes. */
  files?: readonly string[]
  /** Active attribute domain tab (defaults to "shared"). */
  attrDomain?: AttrDomainTab
}

const IMAGE_EXTENSION = /\.(png|jpe?g|gif|svg|webp|bmp)$/i

/** Replaces front matter, fenced code and inline code by spaces (same length), so tag scanning ignores them. */
export function maskCode(text: string): string {
  const blank = (match: string) => match.replace(/[^\n]/g, " ")
  let out = text.replace(/^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?=\r?\n|$)/, blank)
  out = out.replace(/^[ \t]*(```|~~~)[^\n]*\n[\s\S]*?(?:\n[ \t]*\1[^\n]*(?=\n|$)|$)/gm, blank)
  out = out.replace(/`[^`\n]*`/g, blank)
  return out
}

/** Whether `pos` is in the front matter, in a fenced code block or in an inline code span. */
function inCode(text: string, pos: number): boolean {
  const before = text.slice(0, pos)
  const lineStart = before.lastIndexOf("\n") + 1
  const line = before.slice(lineStart)

  const front = /^---[ \t]*\r?\n/.exec(text)
  if (front && pos >= front[0].length) {
    const rest = text.slice(front[0].length)
    const close = /^---[ \t]*$/m.exec(rest)
    if (!close || front[0].length + close.index >= lineStart) return true
  }

  const fence = /^[ \t]*(```|~~~)/
  if (fence.test(line)) return true
  const fences = before.slice(0, lineStart).split("\n").filter((candidate) => fence.test(candidate))
  if (fences.length % 2 === 1) return true

  return (line.match(/`/g)?.length ?? 0) % 2 === 1
}

/** Whether `inside` (the text after a `<`) is a tag that has not been closed by a `>` yet. */
function isTagOpen(inside: string): boolean {
  let quote = ""
  for (const char of inside) {
    if (quote) {
      if (char === quote) quote = ""
    } else if (char === '"' || char === "'") quote = char
    else if (char === ">" || char === "<") return false
  }
  return true
}

interface OpenTag {
  name: string
}

/** The tags still open at `pos`, outermost first. */
export function openTags(text: string, pos: number, schema: Schema): OpenTag[] {
  const masked = maskCode(text.slice(0, pos))
  const stack: OpenTag[] = []
  const tag = /<(\/)?([A-Za-z][\w-]*(?::[A-Za-z][\w-]*)?)((?:"[^"]*"|'[^']*'|[^<>"'])*?)(\/)?>/g
  for (let match = tag.exec(masked); match; match = tag.exec(masked)) {
    const [, closing, name, , selfClosing] = match
    if (closing) {
      const index = stack.map((open) => open.name).lastIndexOf(name)
      if (index >= 0) stack.length = index
    } else if (!selfClosing && schema.tags[name]?.kind !== "void") {
      stack.push({ name })
    }
  }
  return stack
}

type AttrContext =
  | { state: "name"; from: number; partial: string; used: Set<string> }
  | { state: "value"; from: number; partial: string; attr: string; quote: string; used: Set<string> }

/**
 * Reads the attributes written so far (`a="x" b=y c`) and says what is being typed at the end: a name or a value.
 * `offset` is the position of `rest[0]` in the document.
 */
function readAttributes(rest: string, offset: number): AttrContext {
  const used = new Set<string>()
  let i = 0
  const skipSpace = () => {
    while (i < rest.length && /\s|\//.test(rest[i])) i++
  }
  for (;;) {
    skipSpace()
    if (i >= rest.length) return { state: "name", from: offset + rest.length, partial: "", used }
    const start = i
    // `#id` shorthand of option lines is a name of its own kind
    if (rest[i] === "#") {
      while (i < rest.length && !/\s/.test(rest[i])) i++
      used.add("id")
      continue
    }
    while (i < rest.length && !/[\s="'/>]/.test(rest[i])) i++
    const name = rest.slice(start, i)
    if (i >= rest.length) return { state: "name", from: offset + start, partial: name, used }
    // A stray `"`, `'` or `>` where a name should start (`<fig id="a" ">`): step over it, or this loop never moves
    if (i === start) {
      i++
      continue
    }
    if (rest[i] !== "=") {
      used.add(name)
      continue
    }
    i++ // =
    if (i >= rest.length) return { state: "value", from: offset + i, partial: "", attr: name, quote: "", used }
    const quote = rest[i] === '"' || rest[i] === "'" ? rest[i] : ""
    if (quote) {
      const close = rest.indexOf(quote, i + 1)
      if (close < 0) return { state: "value", from: offset + i + 1, partial: rest.slice(i + 1), attr: name, quote, used }
      i = close + 1
    } else {
      const valueStart = i
      while (i < rest.length && !/\s/.test(rest[i])) i++
      if (i >= rest.length) return { state: "value", from: offset + valueStart, partial: rest.slice(valueStart), attr: name, quote: "", used }
    }
    used.add(name)
  }
}

function attrDetail(spec: AttrSpec): string {
  const type = spec.type === "enum" && spec.values ? spec.values.slice(0, 3).join(" | ") + (spec.values.length > 3 ? " …" : "") : spec.type
  return spec.required ? `${type} *` : type
}

function resolveAttrTab(partial: string, env: CompletionEnv): AttrDomainTab {
  if (partial.startsWith("html.")) return "html"
  if (partial.startsWith("typ.")) return "typ"
  return env.attrDomain ?? "shared"
}

function attrSuggestions(attrs: Record<string, AttrSpec>, used: Set<string>, env: CompletionEnv, optionLine: boolean, htmlOnly = false, tab?: AttrDomainTab): Suggestion[] {
  const entries = Object.entries(outputAttrs(attrs, htmlOnly)).filter(([name]) => {
    if (used.has(name)) return false
    if (!tab) return true
    if (tab === "shared") return !name.startsWith("html.") && !name.startsWith("typ.")
    return name.startsWith(`${tab}.`)
  })
  return entries.map(([name, spec]) => {
    const shorthand = optionLine && spec.shorthand === "#"
    const domainSpecific = tab && tab !== "shared" && spec.domain === tab
    return {
      label: shorthand ? "#id" : name,
      kind: "attribute" as const,
      detail: attrDetail(spec),
      info: localized(spec.doc, env.language),
      template: shorthand ? "#${}" : optionLine ? `${name}=\${}` : `${name}="\${}"`,
      boost: (spec.required ? 10 : 0) + (domainSpecific ? 5 : 0),
    }
  })
}

/** Backend-only properties have no bare spelling; shared properties support both overrides unless the tag is HTML-only. */
function outputAttrs(attrs: Record<string, AttrSpec>, htmlOnly = false): Record<string, AttrSpec> {
  const out: Record<string, AttrSpec> = {}
  for (const [name, spec] of Object.entries(attrs)) {
    if (spec.domain && spec.domain !== "shared") {
      if (!htmlOnly) out[`${spec.domain}.${name}`] = spec
      else if (spec.domain === "html") out[name] = spec
    } else {
      out[name] = spec
      if (!htmlOnly) {
        out[`html.${name}`] = { ...spec, required: false, shorthand: undefined }
        out[`typ.${name}`] = { ...spec, required: false, shorthand: undefined }
      }
    }
  }
  return out
}

function valueSuggestions(spec: AttrSpec, tag: string, quote: string, closed: boolean, env: CompletionEnv): Suggestion[] {
  const finish = (value: string) => value + (quote && !closed ? quote : "")
  const make = (value: string, detail?: string, boost = 0): Suggestion => ({ label: value, kind: "value", detail, template: finish(value), boost })
  if (spec.type === "enum" && spec.values) return spec.values.map((value) => make(value, value === spec.default ? "default" : undefined, value === spec.default ? 1 : 0))
  if (spec.type === "bool") return ["true", "false"].map((value) => make(value))
  if (spec.type === "path") {
    const imageLike = /img|picheader|fig/.test(tag)
    return (env.files ?? []).map((file) => make(file, undefined, imageLike && IMAGE_EXTENSION.test(file) ? 5 : 0))
  }
  // A string with `values` takes any text, and the values are suggestions
  if (spec.values?.length) return spec.values.map((value) => make(value, value === spec.default ? "default" : undefined, value === spec.default ? 1 : 0))
  return spec.default ? [make(spec.default, "default")] : []
}

/** The classes of a `tailwind` attribute (the groups its tag takes), for the word being typed; `null` for any other attribute. */
function tailwindAt(attr: AttrSpec, env: CompletionEnv, valueStart: number, written: string): Completions | null {
  if (!attr.classes || !env.schema.tailwind) return null
  return tailwindCompletion(env.schema.tailwind, attr.classes, valueStart, written, env.language)
}

function tagTemplate(name: string, spec: TagSpec, closed: boolean): string {
  const required = Object.entries(spec.attrs)
    .filter(([, attr]) => attr.required)
    .map(([key]) => ` ${key}="\${}"`)
    .join("")
  if (closed) return name + required
  if (spec.kind === "void") return `${name}${required}>`
  return `${name}${required}>\${}</${name}>`
}

/**
 * Whether a tag takes nothing but its own child tags: it lists `children` and every one of them is `scoped` (only meaningful
 * inside it), like <steps> with <step> or <compare> with <pros> and <cons>. Inside such a tag only those children are offered.
 * A tag whose children are ordinary tags too (<fig>, <exercise>) still takes any content.
 */
export function takesOnlyChildren(name: string, schema: Schema): boolean {
  const children = schema.tags[name]?.children ?? []
  return children.length > 0 && children.every((child) => schema.tags[child]?.scoped)
}

function tagSuggestions(stack: OpenTag[], closed: boolean, env: CompletionEnv): Suggestion[] {
  const parent = stack.at(-1)?.name
  const parentChildren = new Set(parent ? (env.schema.tags[parent]?.children ?? []) : [])
  const exclusive = parent !== undefined && takesOnlyChildren(parent, env.schema)
  return Object.entries(env.schema.tags)
    .filter(([name, spec]) => {
      // Inside a tag that takes only its children: those, and nothing else
      if (exclusive) return parentChildren.has(name) || (spec.parents?.includes(parent) ?? false)
      // A tag that only makes sense inside another: only there
      if (spec.scoped) return parent !== undefined && ((spec.parents?.includes(parent) ?? false) || parentChildren.has(name))
      return true
    })
    .map(([name, spec]) => ({
      label: name,
      kind: "tag" as const,
      detail: spec.kind,
      info: localized(spec.description, env.language),
      template: tagTemplate(name, spec, closed),
      boost: parentChildren.has(name) ? 20 : spec.scoped ? 15 : 0,
    }))
}

function optionKindAt(text: string, lineStart: number, braceAt: number): OptionKind | null {
  const line = text.slice(lineStart, text.indexOf("\n", lineStart) < 0 ? text.length : text.indexOf("\n", lineStart))
  const before = text.slice(lineStart, braceAt).trimEnd()
  if (/^\s*#{1,6}\s/.test(line)) return "heading"
  if (before.endsWith("$$") || before.endsWith("%%")) return "equation"
  if (before.endsWith("]")) return "span"
  if (before !== "") return null
  // A `{...}` line of its own describes what is below it (or the equation above it)
  const lines = text.split("\n")
  const index = text.slice(0, lineStart).split("\n").length - 1
  const next = lines.slice(index + 1).find((candidate) => candidate.trim() !== "")?.trimStart() ?? ""
  if (next.startsWith("|")) return "table"
  if (/^([-*+]|\d+[.)])\s/.test(next)) return "list"
  const previous = lines.slice(0, index).reverse().find((candidate) => candidate.trim() !== "")?.trimEnd() ?? ""
  if (previous.endsWith("$$") || previous.endsWith("%%")) return "equation"
  return null
}

const NAME_END = /[\p{L}\p{N}_.-]*$/u
const KEYWORDS = ["if", "else", "for", "let", "true", "false", "none"]

/** `setting.theme`, `setting.chat.frame`: every setting the document can read, from the settings schema. */
function settingPaths(env: CompletionEnv): Suggestion[] {
  const config = env.schema.config?.["front-matter"]
  if (!config) return []
  const out: Suggestion[] = []
  const add = (path: string, spec: AttrSpec) => out.push({ label: path, kind: "variable", detail: spec.default, info: localized(spec.doc, env.language) || undefined, template: path, boost: -1 })
  for (const [key, spec] of Object.entries(config.attrs)) if (key !== "vars" && key !== "var-types" && key !== "components") add(`setting.${key}`, spec)
  for (const [table, entry] of Object.entries(config.tables)) for (const [key, spec] of Object.entries(entry.attrs)) add(`setting.${table}.${key}`, spec)
  return out
}

/** Variables to name, or the values a variable that lists them is compared with. `code` is the code of the expression up to the cursor. */
function expressionSuggestions(code: string, text: string, pos: number, env: CompletionEnv): Completions | null {
  const variables = readVariables(text)
  const enumOf = (name: string): string[] | undefined => {
    const rule = variables.find((variable) => variable.name === name)?.rule
    return rule?.kind === "enum" ? rule.options : undefined
  }
  // `mode == "te` or `mode == `: the values of `mode`
  const compare = /([\p{L}_][\p{L}\p{N}_-]*)\s*(?:==|!=)\s*("?)([^"\s]*)$/u.exec(code)
  if (compare) {
    const options = enumOf(compare[1])
    if (!options) return null
    const quoted = compare[2] === '"'
    return { from: pos - compare[3].length, options: options.map((value): Suggestion => ({ label: value, kind: "value", template: quoted ? `${value}"` : `"${value}"` })) }
  }
  const word = NAME_END.exec(code)?.[0] ?? ""
  const defined = variables.map((variable): Suggestion => ({ label: variable.name, kind: "variable", detail: variable.value, template: variable.name, boost: 2 }))
  const names = new Set(variables.map((variable) => variable.name))
  const readOnly = READ_ONLY_VARIABLES.filter((name) => !names.has(name)).map((name): Suggestion => ({ label: name, kind: "variable", template: name }))
  const page = PAGE_VALUES.map((name): Suggestion => ({ label: name, kind: "variable", detail: "page", template: name, boost: 1 }))
  const words = KEYWORDS.map((name): Suggestion => ({ label: name, kind: "keyword", template: name, boost: -2 }))
  const options = [...defined, ...readOnly, ...page, ...settingPaths(env), ...words]
  return { from: pos - word.length, options }
}

const SYMBOL_LIMIT = 50

/** Symbol and function names starting with `prefix`, shortest first. */
function typstSuggestions(prefix: string): Suggestion[] {
  const options: Suggestion[] = []
  for (const [name, glyph] of TYPST_SYMBOLS) {
    if (!name.startsWith(prefix)) continue
    const visible = [...glyph].some((char) => char.codePointAt(0)! > 32)
    options.push({ label: name, kind: "symbol", detail: visible ? glyph : undefined, template: name })
  }
  const seen = new Set(options.map((option) => option.label))
  for (const name of TYPST_FUNCTIONS) {
    if (!name.startsWith(prefix) || seen.has(name)) continue
    options.push({ label: name, kind: "keyword", detail: "()", template: `${name}(\${})` })
  }
  options.sort((a, b) => a.label.length - b.label.length || a.label.localeCompare(b.label))
  return options.slice(0, SYMBOL_LIMIT)
}

/** Suggestions for the text before `pos`, or `null` when nothing applies there. */
export function complete(text: string, pos: number, env: CompletionEnv): Completions | null {
  // The YAML block at the top of the file has its own settings, from the config schema
  if (inFrontMatter(text, pos)) return completeFrontMatter(text, pos, env)
  if (inCode(text, pos)) return null
  const equation = mathAt(text, pos)
  if (equation) {
    if (equation.kind !== "typst") return null
    const name = typstNameAt(text, pos)
    if (!name || name.name.length === 0) return null
    const options = typstSuggestions(name.name)
    return options.length ? { from: name.from, to: name.to, options } : null
  }
  const nextChar = text[pos] ?? ""

  // 0. Inside `{{ ... }}`, in the text or in the value of an attribute
  const inside = expressionAt(text, pos)
  if (inside && !inside.inMarkdown) return expressionSuggestions(inside.code, text, pos, env)

  // 1. Inside a tag: `<name`, `<name attr`, `<name attr="va`, `</na`
  const lt = text.lastIndexOf("<", pos - 1)
  if (lt >= 0 && lt < pos) {
    const inside = text.slice(lt + 1, pos)
    const stillOpen = isTagOpen(inside)
    if (stillOpen) {
      if (inside.startsWith("/")) {
        const partial = inside.slice(1)
        if (/^[\w-]*$/.test(partial)) {
          const open = openTags(text, lt, env.schema)
          const options = [...open].reverse().map((tag, index): Suggestion => ({
            label: tag.name,
            kind: "close",
            template: nextChar === ">" ? tag.name : `${tag.name}>`,
            boost: 100 - index,
          }))
          return options.length ? { from: lt + 2, options } : null
        }
        return null
      }
      const name = /^[A-Za-z][\w-]*(?::[A-Za-z][\w-]*)?:?/.exec(inside)?.[0] ?? ""
      if (name.length === inside.length) {
        const open = openTags(text, lt, env.schema)
        return { from: lt + 1, options: tagSuggestions(open, nextChar === ">", env) }
      }
      const spec = env.schema.tags[name]
      if (name && spec && /^\s/.test(inside.slice(name.length))) {
        const context = readAttributes(inside.slice(name.length), lt + 1 + name.length)
        if (context.state === "name") {
          const isHtmlOnly = Boolean(spec.htmlOnly)
          const tab = isHtmlOnly ? undefined : resolveAttrTab(context.partial, env)
          return {
            from: context.from,
            options: attrSuggestions(spec.attrs, context.used, env, false, isHtmlOnly, tab),
            ...(tab ? { domainTabs: tab } : {}),
          }
        }
        const attr = outputAttrs(spec.attrs)[context.attr]
        if (!attr) return null
        const closed = context.quote !== "" && nextChar === context.quote
        const classes = tailwindAt(attr, env, context.from, text.slice(context.from, pos))
        if (classes) return classes
        const options = valueSuggestions(attr, name, context.quote, closed, env)
        return options.length ? { from: context.from, options } : null
      }
      return null
    }
  }

  // 2. Inside the `{...}` of an option line
  const lineStart = text.lastIndexOf("\n", pos - 1) + 1
  const line = text.slice(lineStart, pos)
  const brace = line.lastIndexOf("{")
  if (brace >= 0 && !line.includes("}", brace)) {
    const kind = optionKindAt(text, lineStart, lineStart + brace)
    const spec = kind ? env.schema.options[kind] : undefined
    if (spec) {
      const context = readAttributes(line.slice(brace + 1), lineStart + brace + 1)
      if (context.state === "name") return { from: context.from, options: attrSuggestions(spec.attrs, context.used, env, true) }
      const attr = outputAttrs(spec.attrs)[context.attr]
      if (!attr) return null
      const closed = context.quote !== "" && nextChar === context.quote
      const classes = tailwindAt(attr, env, context.from, line.slice(context.from - lineStart))
      if (classes) return classes
      const options = valueSuggestions(attr, "", context.quote, closed, env)
      return options.length ? { from: context.from, options } : null
    }
  }
  return null
}

/**
 * The cursor stands in the value of an attribute that already has one (`kind="la|tte"`): every value the attribute takes, to switch
 * to, and the range of the value written now, which a choice replaces whole. The value written now comes first. `null` outside a value
 * of a known attribute, or when the value is not closed on its line (the typing completion above handles that).
 */
export function completeValue(text: string, pos: number, env: CompletionEnv): (Completions & { to: number }) | null {
  if (inFrontMatter(text, pos) || inCode(text, pos)) return null
  const lt = text.lastIndexOf("<", pos - 1)
  if (lt < 0 || lt >= pos) return null
  const inside = text.slice(lt + 1, pos)
  if (!isTagOpen(inside)) return null
  const name = /^[A-Za-z][\w-]*(?::[A-Za-z][\w-]*)?/.exec(inside)?.[0] ?? ""
  const spec = name ? env.schema.tags[name] : undefined
  if (!spec || !/^\s/.test(inside.slice(name.length))) return null
  const context = readAttributes(inside.slice(name.length), lt + 1 + name.length)
  if (context.state !== "value") return null
  const attr = outputAttrs(spec.attrs)[context.attr]
  if (!attr) return null
  // The end of the value: its closing quote on this line, or the next space of an unquoted one
  const line = text.slice(pos).split("\n", 1)[0]
  const close = context.quote ? line.indexOf(context.quote) : /^[^\s>/]*/.exec(line)?.[0].length
  if (close === undefined || close < 0) return null
  const to = pos + close
  const written = text.slice(context.from, to)
  const options = valueSuggestions(attr, name, context.quote, true, env).map((option) => (option.label === written ? { ...option, boost: 2 } : option))
  return options.length ? { from: context.from, to, options } : null
}

/**
 * The text of a tag dropped or inserted from the palette. Block tags get their own lines (`<alert>` / content / `</alert>`); the
 * required attributes are filled in as places to type. `${}` marks where the cursor goes (CodeMirror snippet syntax).
 */
export function paletteTemplate(name: string, spec: TagSpec): string {
  const required = Object.entries(spec.attrs)
    .filter(([, attr]) => attr.required)
    .map(([key]) => ` ${key}="\${}"`)
    .join("")
  if (spec.kind === "void") return `<${name}${required}>`
  if (spec.kind === "inline") return `<${name}${required}>\${}</${name}>`
  return `<${name}${required}>\n\${}\n</${name}>`
}
