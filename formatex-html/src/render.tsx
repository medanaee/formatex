import React, { type ReactNode } from "react"
import { renderToStaticMarkup, renderToString } from "react-dom/server"
import { transform } from "sucrase"
import { DocumentError, textOf, unfence, type DocumentIR, type Node, type Settings } from "@formatex/core"
import { componentLayers, resolve, outputSettings, type Properties } from "@formatex/core"
import { renderBuiltin, renderFootnote, graphicTags, type RenderContext } from "./components"
import { renderFence, renderHeading, renderList, renderMath, renderParagraph, renderQuote, renderTable } from "./markdown"
import * as Kit from "./kit"
import css from "./generated/style"
import { DocumentShell, type ShellData } from "./shell"
import * as DocumentUI from "./ui"
import * as JsxRuntime from "react/jsx-runtime"
import type { TagSpec } from "@formatex/core"
import { prepareMath } from "./math"
import { MissingAssetsError, type AssetRequest } from "./assets"
import { FA_ICONS } from "./fa-map"
import { isInteractiveSource, StaticSlot, type IslandModuleEntry, type IslandPayload, type IslandsBundle } from "./islandCore"
import {
  type DocumentStateMeta,
  type OnEventCacheEntry,
  type ReactiveBlockSpec,
  type ReactivePropSpec,
  type SlotRenderValue,
  hasReactiveProps,
  initDocumentStore,
  isCodeValue,
  isReactivePropName,
  isReactiveStringValue,
  isSlotValue,
  resetReactiveRuntimeForTests,
  runCompiledReactive,
} from "./reactiveStore"

type ComponentFn = (props: { node: Node; context: RenderContext }) => ReactNode
interface CompiledEntry {
  entry: ComponentFn | Record<string, ComponentFn>
  code: string
  key: string
}
const compiled = new Map<string, CompiledEntry>()

function hashSource(source: string): string {
  let h = 2166136261
  for (let i = 0; i < source.length; i++) {
    h ^= source.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return `m-${(h >>> 0).toString(36)}`
}

function hashId(input: string): string {
  let h1 = 2166136261 >>> 0
  let h2 = 0x811c9dc5 ^ 0x9e3779b9
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 16777619) >>> 0
    h2 = Math.imul(h2 ^ (ch + i), 2246822519) >>> 0
  }
  return `${h1.toString(36)}${h2.toString(36)}`
}

function stripNodeSources(node: Node): Node {
  const { source: _source, ...rest } = node
  const next: Node = { ...rest }
  if (node.children) next.children = node.children.map(stripNodeSources)
  if (node.rich) next.rich = Object.fromEntries(Object.entries(node.rich).map(([k, v]) => [k, v.map(stripNodeSources)]))
  return next
}

function compileEntry(source: string, tagName?: string): { fn: ComponentFn; code: string; key: string } {
  let cached = compiled.get(source)
  if (!cached) {
    const code = transform(source, { transforms: ["typescript", "jsx", "imports"], jsxRuntime: "automatic", production: true }).code
    const exports: Record<string, unknown> = {}
    const require = (name: string) => {
      if (name === "react") return React
      if (name === "react/jsx-runtime") return JsxRuntime
      if (name === "formatex") return { renderBuiltin, ...DocumentUI, ...Kit }
      if (name === "formatex/ui") return DocumentUI
      throw new Error(`Unsupported component import: ${name}`)
    }
    new Function("require", "exports", "module", code)(require, exports, { exports })
    const def = exports.default
    if (typeof def !== "function" && (!def || typeof def !== "object")) {
      throw new Error("A component must export a default function or a tag-to-component map")
    }
    cached = { entry: def as ComponentFn | Record<string, ComponentFn>, code, key: hashSource(source) }
    if (compiled.size >= 64) compiled.delete(compiled.keys().next().value!)
    compiled.set(source, cached)
  }
  if (typeof cached.entry === "function") return { fn: cached.entry, code: cached.code, key: cached.key }
  const handler =
    (tagName ? cached.entry[tagName] : undefined) ??
    (tagName ? Object.entries(cached.entry).find(([k]) => tagName.endsWith(`-${k}`))?.[1] : undefined)
  if (typeof handler !== "function") throw new Error(`Component does not export a handler for <${tagName ?? ""}>`)
  return { fn: handler, code: cached.code, key: cached.key }
}

export function compileComponent(source: string, tagName?: string): ComponentFn {
  return compileEntry(source, tagName).fn
}

function prepareInlineReactSource(raw: string): string {
  const trimmed = unfence(raw).trim()
  if (!trimmed) return `export default function EmptyReact() { return null }`
  if (/\bexport\s+default\b/.test(trimmed)) return trimmed
  const hasReturn = /\breturn\b/.test(trimmed)
  const body = hasReturn ? trimmed : `return (<>\n${trimmed}\n</>)`
  return [
    `import React, { useState, useEffect, useRef, useMemo, useCallback, useReducer, useId } from "react"`,
    `import { useDocState, emitEvent, subscribeEvent, Icon } from "formatex"`,
    `export default function InlineReact(props: Record<string, any>) {`,
    body,
    `}`,
  ].join("\n")
}

function compileInlineReactEntry(rawSource: string): { fn: ComponentFn; code: string; key: string } {
  const normalized = prepareInlineReactSource(rawSource)
  const cacheKey = `__react__:${normalized}`
  let cached = compiled.get(cacheKey)
  if (!cached) {
    const transformed = transform(normalized, { transforms: ["typescript", "jsx", "imports"], jsxRuntime: "automatic", production: true }).code
    const wrappedCode = [
      transformed,
      `const __fxReactUserComp = exports.default;`,
      `if (typeof __fxReactUserComp !== "function") throw new Error("<react> must export a default React component function");`,
      `exports.default = function __FxReactHost({ node, context }) {`,
      `  const p = context.props(node);`,
      `  return require("react").createElement(__fxReactUserComp, { ...p, node, context });`,
      `};`,
    ].join("\n")
    const exports: Record<string, unknown> = {}
    const require = (name: string) => {
      if (name === "react") return React
      if (name === "react/jsx-runtime") return JsxRuntime
      if (name === "formatex") return { renderBuiltin, ...DocumentUI, ...Kit }
      if (name === "formatex/ui") return DocumentUI
      throw new Error(`Unsupported component import: ${name}`)
    }
    new Function("require", "exports", "module", wrappedCode)(require, exports, { exports })
    const def = exports.default
    cached = { entry: def as ComponentFn, code: wrappedCode, key: hashSource(cacheKey) }
    if (compiled.size >= 64) compiled.delete(compiled.keys().next().value!)
    compiled.set(cacheKey, cached)
  }
  return { fn: cached.entry as ComponentFn, code: cached.code, key: cached.key }
}

function LocatedComponent({component: Component,node,context}:{component:ReturnType<typeof compileComponent>;node:Node;context:RenderContext}) {
  try { return Component({node,context}) }
  catch (error) { throw new DocumentError(error instanceof Error ? error.message : String(error),node.at) }
}

export interface RenderOptions {
  assets?: Record<string, string>
  components?: Record<string, string>
  uiLanguage?: "fa" | "en"
  html: { copyCode: boolean; toolbar: boolean; outline: boolean; progress: boolean; magnifier?: boolean; katexMath: boolean; embedFonts?: boolean; graphicWidth?: "narrow" | "standard" | "wide" }
  /** Host supplies the required fonts after rendering, instead of inline full fonts. */
  nativeFonts?: boolean
  runtime?: string
  schemas?: Record<string, TagSpec>
  css?: string
  operationProps?: Record<string, Settings>
  typOnly?: string[]
  interactive?: string[]
  staticOnly?: string[]
  preview?: boolean
}

const GRAPHIC_WIDTHS_PT = { narrow: 474, standard: 618, wide: 834 } as const

export async function renderHtml(document: DocumentIR, options: RenderOptions): Promise<string> {
  document = { ...document, settings: outputSettings(document.settings, "html") }
  const requests = new Map<string, AssetRequest>()
  const backgrounds = new Map<string, string>()
  const math = await prepareMath(document.children, options.html.katexMath, options.nativeFonts ?? false)
  const numbers = new Map<string, number>(), targets = new Map<string, Node>(), counts = new Map<string, number>()
  const headingCounts: number[] = []
  const effective = (node: Node) => {
    const name = node.name ?? (node.type === "heading" ? "heading" : node.type === "code" ? "code" : node.type)
    const specs: Properties = { ...(document.options?.[name]?.attrs ?? {}), ...(options.schemas?.[name]?.attrs ?? {}) }
    if (name === "heading") {
      specs.numbering ??= { type: "bool", default: true }
      specs.underline ??= { type: "bool", default: false }
      specs.fill ??= { type: "bool", default: false }
      specs["max-level"] ??= { type: "int", default: 2 }
      specs["max-numbering-level"] ??= { type: "int", default: 6 }
      specs["number-prefix"] ??= { type: "string", default: "" }
      specs["number-suffix"] ??= { type: "string", default: "" }
    }
    if (name === "code") specs["copy-button"] = { domain: "html", type: "bool", default: options.html.copyCode }
    const local = Object.fromEntries(Object.entries(node.props ?? {}).filter(([k]) => !k.startsWith("_") && !(k === "id" && node.props?._generatedId)))
    const layers = componentLayers(document.settings, name, local)
    if (options.operationProps?.[name]) layers.splice(layers.length - 1, 0, options.operationProps[name])
    const resolved = resolve("html", specs, layers, !!options.schemas?.[name] && name !== "react")
    if (node.props?._generatedId) resolved.id = node.props.id
    if (node.props?._dir !== undefined && local.dir === undefined && local["html.dir"] === undefined) resolved.dir = node.props._dir
    return resolved
  }
  const equationSettings = document.settings.equation
  const equationMode = equationSettings && typeof equationSettings === "object" && !Array.isArray(equationSettings) ? String((equationSettings as Settings).numbering ?? "labelled") : "labelled"
  let lastSpoken: "rtl" | "ltr" = String(document.settings.dir) === "rtl" ? "rtl" : "ltr"
  const ALIGN_VALUES = new Set(["center", "left", "right", "start", "end"])
  const walk = (nodes: Node[], inheritedDir = String(document.settings.dir ?? "auto"), owner?: Node, listDepth = 0, inheritedAlign = "") => { for (const node of nodes) {
    node.props ??= {}
    const policy = effective(node)
    const bareAlign = ["center", "left", "right", "start", "end"].find(k => policy[k] === true || policy[k] === "true")
    const nextAlign = node.name === "align"
      ? (ALIGN_VALUES.has(String(policy.to ?? bareAlign ?? "center").trim().toLowerCase()) ? String(policy.to ?? bareAlign ?? "center").trim().toLowerCase() : "center")
      : inheritedAlign
    if (nextAlign && (node.name === "typ" || node.type === "table" || (node.type === "code" && node.lang === "mermaid"))) node.props._align = nextAlign
    node.props._dir = node.name === "dir" ? String(policy.to ?? "auto") : String(node.props.dir ?? node.props["html.dir"] ?? inheritedDir)
    if (node.type === "list") node.props._listDepth = listDepth
    if (node.props._dir === "rtl" || node.props._dir === "ltr") {
      lastSpoken = node.props._dir
      node.props._flow = node.props._dir
    } else if (["heading", "paragraph", "blockquote", "list", "table"].includes(node.type)) {
      const sample = textOf(node)
      if (/\p{L}/u.test(sample)) lastSpoken = Kit.arabicScript(sample) ? "rtl" : "ltr"
      node.props._flow = lastSpoken
    }
    if ((node.type === "footnoteReference" || node.name === "fn" || node.name === "footnote") && node.props._flow !== "rtl" && node.props._flow !== "ltr") node.props._flow = lastSpoken
    if (node.type === "footnoteReference") {
      const n = (counts.get("footnote") ?? 0) + 1
      counts.set("footnote", n)
      numbers.set(node.key, n)
    }
    if (node.type === "heading") {
      const depth = node.depth ?? 1
      node.props.id ??= textOf(node).trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s+/g, "-")
      if (policy.numbering !== false && policy.numbering !== "false") {
        headingCounts[depth - 1] = (headingCounts[depth - 1] ?? 0) + 1
        headingCounts.length = depth
        for (let i = 0; i < depth; i++) if (headingCounts[i] === undefined) headingCounts[i] = 0
        const nums = headingCounts.slice(0, depth)
        while (nums.length > 1 && nums[0] === 0) nums.shift()
        node.props._number = nums.join(".")
      }
    }
    const kind = node.type === "math" ? "equation" : node.type === "table" || node.type === "code" || node.type === "list" ? node.type : node.name
    const figGlobal = (document.settings.figure as Settings | undefined)?.numbering !== false && (document.settings.figure as Settings | undefined)?.numbering !== "false"
    const figNumbered = kind !== "fig" || (node.props?.numbering !== false && node.props?.numbering !== "false" && (node.props?.numbering === true || node.props?.numbering === "true" || figGlobal))
    const treeChartNumbered = (kind !== "tree" && kind !== "chart") || (
      node.props?.numbering === true || node.props?.numbering === "true" ||
      (node.props?.numbering !== false && node.props?.numbering !== "false" && figGlobal && !!(node.props?.caption || node.props?.id))
    )
    const diffNumbered = kind !== "diff" || !!(node.props?.caption || node.props?.id)
    const builtInNumbered = ["table", "code", "list", "equation", "exercise", "theorem", "lemma", "definition", "corollary", "example", "remark", "counter", "fig", "chart", "tree", "diff", "todo", "fn", "footnote"]
    const tagRef = kind && !builtInNumbered.includes(kind) ? options.schemas?.[kind]?.ref : undefined
    if (tagRef) {
      node.props._refLabel = { fa: tagRef.fa, en: tagRef.en }
      const localNum = node.props?.numbering
      const groupNum = (document.settings[kind!] as Settings | undefined)?.numbering
      const mode = tagRef.numbering ?? "auto"
      const shouldNumber = localNum === true || localNum === "true"
        ? true
        : localNum === false || localNum === "false"
          ? false
          : groupNum === true || groupNum === "true"
            ? (mode === "always" || !!(node.props?.caption || node.props?.id))
            : groupNum === false || groupNum === "false"
              ? false
              : mode === "always" || (mode === "auto" && !!(node.props?.caption || node.props?.id))
      if (shouldNumber) {
        const counter = tagRef.counter ?? kind!
        const n = (counts.get(counter) ?? 0) + 1
        counts.set(counter, n); numbers.set(node.key, n)
        if (!node.props.id) { node.props._generatedId = true; node.props.id = `fx-${kind}-${n}` }
      }
    }
    if (!(owner && kind === "chart") && kind && builtInNumbered.includes(kind) && (kind !== "code" || Kit.codeIsNumbered(document.settings, node.props ?? {})) && (kind !== "table" || Kit.captionedNumber(document.settings, "table", node.props ?? {})) && (kind !== "list" || Kit.captionedNumber(document.settings, "list", node.props ?? {})) && figNumbered && treeChartNumbered && diffNumbered) {
      const counter = ["fn", "footnote"].includes(kind) ? "footnote" : ["fig", "chart", "tree"].includes(kind) ? "figure" : kind
      const n = (counts.get(counter) ?? 0) + 1
      counts.set(counter, n); numbers.set(node.key, n)
      if (!node.props.id) { node.props._generatedId = true; node.props.id = `fx-${kind}-${n}` }
    }
    if (node.props.id && node.name !== "def") {
      if (targets.has(String(node.props.id))) throw new DocumentError(`Duplicate id: ${node.props.id}`, node.at)
      targets.set(String(node.props.id), node)
      for (const alias of (node.props._aliases as string[] | undefined) ?? []) {
        if (!targets.has(alias)) targets.set(alias, node)
      }
    }
    if (node.type === "math") {
      node.props._eqDir = lastSpoken
      const labelled = !!node.props.id && !node.props._generatedId
      if (equationMode === "all" || (equationMode === "labelled" && labelled)) {
        node.props._eqMode = equationMode === "all" ? "all" : "labelled"
        const eqNumber = numbers.get(node.key)
        if (eqNumber !== undefined) node.props._eqNumber = eqNumber
      }
    }
    if (node.type === "component" && node.name === "note") {
      const sig = `${String(node.props?.title ?? "").trim()}|${textOf(node).trim().slice(0, 80)}`.replace(/\s+/g, " ")
      const occ = (counts.get(`note:${sig}`) ?? 0) + 1
      counts.set(`note:${sig}`, occ)
      node.props._noteId = node.props?.id ? String(node.props.id) : `fx-n-${hashId(`${sig}#${occ}`)}`
    }
    if (node.children) walk(node.children, String(node.props._dir), node.name === "fig" ? node : owner, node.type === "list" ? listDepth + 1 : listDepth, nextAlign)
  } }
  walk(document.children)
  const outlined: Node[] = []
  const collectHeadings = (nodes: Node[]) => { for (const node of nodes) { if (node.type === "heading" && effective(node).toc !== false && effective(node).toc !== "false") outlined.push(node); if (node.children) collectHeadings(node.children) } }
  collectHeadings(document.children)
  const numberedHeadings = outlined.filter(node => { const policy = effective(node); return policy.numbering !== false && policy.numbering !== "false" })
  const headingPool = numberedHeadings.length ? numberedHeadings : outlined
  const headingTop = headingPool.length ? Math.min(...headingPool.map(node => node.depth ?? 1)) : 1
  const rawWidth = String(document.settings.width ?? "standard")
  const defaultWidth = rawWidth === "narrow" || rawWidth === "wide" ? rawWidth : "standard"
  const activeGraphicWidth = options.html.graphicWidth ?? defaultWidth
  const language = options.uiLanguage ?? "en"
  const resolveProjectPath = (raw: string, from?: string): string => {
    if (!raw || /^(data:|blob:|https?:|file:)/i.test(raw) || raw.includes("://")) return raw
    const clean = raw.replace(/\\/g, "/")
    const anchored = clean.startsWith("/")
    const parts = anchored || !from
      ? []
      : from.replace(/\\/g, "/").replace(/^\/+/, "").split("/").slice(0, -1).filter(s => s && s !== ".")
    for (const seg of clean.replace(/^\/+/, "").split("/")) {
      if (!seg || seg === ".") continue
      if (seg === "..") {
        if (parts.length > 0) parts.pop()
        else parts.push("..")
      } else {
        parts.push(seg)
      }
    }
    return parts.join("/")
  }
  const assetFor = (path: string, text = false, from?: string): string => {
    if (!path || /^(data:|blob:)/i.test(path)) return path
    const resolved = resolveProjectPath(path, from)
    const key = text ? `text:${resolved}` : resolved
    if (c.assets[key] !== undefined) return c.assets[key]
    requests.set(key, { kind: "asset", path: resolved, text })
    return ""
  }
  const backgroundFor = (path: string, from?: string): string => {
    const asset = assetFor(path, false, from)
    if (!asset) return "none"
    let name = backgrounds.get(asset)
    if (!name) { name = `--fx-image-${backgrounds.size}`; backgrounds.set(asset, name) }
    return `var(${name})`
  }
  const contextFor = (file?: string): RenderContext => {
    const base = file || document.file
    if (base === document.file) return c
    return {
      ...c,
      asset: (path, text = false) => assetFor(path, text, base),
      background: (path) => backgroundFor(path, base),
    }
  }
  const explicitDocId = typeof document.settings.id === "string" && document.settings.id.trim() ? document.settings.id.trim() : ""
  const docTitle = typeof document.settings.title === "string" && document.settings.title.trim()
    ? document.settings.title.trim()
    : (() => {
        const firstHeading = find(document.children, n => n.type === "heading")
        return firstHeading ? textOf(firstHeading).trim() : ""
      })()
  const docHash = explicitDocId
    ? `fx-doc-${hashId(explicitDocId)}`
    : `fx-doc-${hashId(`${document.file}|${docTitle}`)}`
  const rawTokenState = (document.tokens.state && typeof document.tokens.state === "object" && !Array.isArray(document.tokens.state))
    ? (document.tokens.state as DocumentStateMeta)
    : undefined
  const rawTokenVars = (document.tokens.vars && typeof document.tokens.vars === "object" && !Array.isArray(document.tokens.vars))
    ? (document.tokens.vars as Record<string, unknown>)
    : {}
  const initialStateValues = (rawTokenState?.initial ?? {}) as Record<string, unknown>
  initDocumentStore({ docHash, state: rawTokenState, vars: rawTokenVars, reset: true, deferPersist: true })

  const stripTs = (src: string, at?: { file: string; line: number; column: number }): { code: string; isExpr: boolean } => {
    try {
      const js = transform(src, { transforms: ["typescript"], disableESTransforms: true }).code.trim()
      const noSemi = js.replace(/;+\s*$/, "")
      let isExpr = false
      if (noSemi) {
        try {
          new Function(`return (\n${noSemi}\n)`)
          isExpr = true
        } catch {}
      }
      return { code: isExpr ? noSemi : js, isExpr }
    } catch (error) {
      throw new DocumentError(error instanceof Error ? error.message : String(error), at ?? { file: document.file, line: 1, column: 1 })
    }
  }

  const compilePropExpr = (raw: string, at?: { file: string; line: number; column: number }): ReactivePropSpec => {
    if (raw.startsWith("__fx_hole:")) {
      return { code: "", isExpr: true, holeIndex: Number(raw.slice(10)), raw }
    }
    const trimmed = raw.trim()
    if (trimmed.startsWith("{%") && trimmed.endsWith("%}")) {
      // Check if a single {% ... %} spans the whole attribute value.
      const firstEnd = trimmed.indexOf("%}")
      if (firstEnd === trimmed.length - 2) {
        const compiledExpr = stripTs(trimmed.slice(2, -2), at)
        return { code: compiledExpr.code, isExpr: compiledExpr.isExpr, raw }
      }
    }
    // Mixed interpolation template: "prefix {% expr %} suffix"
    let tpl = "`"
    let p = 0
    while (p < raw.length) {
      if (raw.startsWith("\\{%", p)) { tpl += "{%"; p += 3; continue }
      const open = raw.indexOf("{%", p)
      if (open === -1) {
        tpl += raw.slice(p).replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${")
        break
      }
      tpl += raw.slice(p, open).replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${")
      const close = raw.indexOf("%}", open + 2)
      if (close === -1) throw new DocumentError("Unclosed `{%` in attribute", at ?? { file: document.file, line: 1, column: 1 })
      const inner = stripTs(raw.slice(open + 2, close), at)
      tpl += inner.isExpr ? `\${${inner.code}}` : `\${(() => { ${inner.code} })()}`
      p = close + 2
    }
    tpl += "`"
    return { code: tpl, isExpr: true, raw }
  }

  const compileNodeRtProps = (node: Node, props: Settings): Record<string, ReactivePropSpec> | undefined => {
    const out: Record<string, ReactivePropSpec> = {}
    let count = 0
    for (const [k, v] of Object.entries(props)) {
      if (k.startsWith("_")) continue
      if (isReactiveStringValue(v)) {
        out[k] = compilePropExpr(String(v), node.at)
        count++
      }
    }
    return count > 0 ? out : undefined
  }

  const evaluateInitialProps = (base: Settings, rtProps?: Record<string, ReactivePropSpec>): Settings => {
    if (!rtProps) return base
    const out: Settings = { ...base }
    for (const [k, spec] of Object.entries(rtProps)) {
      if (spec.holeIndex !== undefined) {
        if (isReactivePropName(k)) delete out[k]
        else out[k] = ""
        continue
      }
      try {
        const res = runCompiledReactive(spec, new Map<string, OnEventCacheEntry>(), initialStateValues, rawTokenVars, false).value
        if (typeof res === "function" || res === undefined) delete out[k]
        else out[k] = res as never
      } catch {
        delete out[k]
      }
    }
    return out
  }

  const islandsBundle: IslandsBundle = {
    meta: {
      language,
      docHash,
      ...(rawTokenState ? { state: rawTokenState } : {}),
      ...(Object.keys(rawTokenVars).length > 0 ? { vars: rawTokenVars } : {}),
      document: {
        version: document.version,
        file: document.file,
        settings: document.settings,
        tokens: document.tokens,
      },
    },
    islands: {},
  }
  const islandModules: Record<string, IslandModuleEntry> = {}
  let islandSerial = 0
  let inlineDepth = 0
  const withInline = <T,>(active: boolean, fn: () => T): T => {
    if (!active) return fn()
    inlineDepth++
    try { return fn() } finally { inlineDepth-- }
  }

  const c: RenderContext = {
    document, assets: options.assets ?? {}, numbers, targets, language,
    asset(path, text = false) { return assetFor(path, text, document.file) },
    background(path) { return backgroundFor(path, document.file) },
    graphic(node, graphicOptions) {
      const bodyOnly = graphicOptions?.bodyOnly ?? false
      const key = bodyOnly ? `${node.key}:body` : node.key
      const inline = graphicOptions?.inline ?? options.schemas?.[node.name ?? ""]?.kind === "inline"
      const requestInline = inline || (bodyOnly && ["cetz", "lilaq"].includes(node.name ?? ""))
      const Tag = inline ? "span" : "div"
      if (c.assets[key] !== undefined) return <Tag className={inline ? "fx-graphic-inline" : "fx-graphic"} dangerouslySetInnerHTML={{ __html: c.assets[key] }} />
      requests.set(key, { kind: "graphic", node, key, bodyOnly, inline: requestInline, widthPt: requestInline ? undefined : GRAPHIC_WIDTHS_PT[activeGraphicWidth] })
      return null
    },
    props: effective,
    children(node) { return node.children?.map(child => <React.Fragment key={child.key}>{c.render(child)}</React.Fragment>) },
    renderIsland(spec) {
      const outer = spec.context ?? c
      const islandId = `fx-isl-${++islandSerial}`
      const capturedProps: Record<string, Settings> = {}
      const capturedRtChildProps: Record<string, Record<string, ReactivePropSpec>> = {}
      const capturedSlots: Record<string, string> = { ...(spec.slots ?? {}) }
      const capturedAssets: Record<string, string> = {}
      const capturedBackgrounds: Record<string, string> = {}
      const capturedNumbers: Record<string, number> = {}
      const proxiedNumbers = new Proxy(c.numbers, {
        get(target, prop) {
          if (prop === "get") {
            return (key: string) => {
              const value = target.get(key)
              if (value !== undefined) capturedNumbers[key] = value
              return value
            }
          }
          const value = Reflect.get(target, prop)
          return typeof value === "function" ? value.bind(target) : value
        },
      })
      const ensureChildSlot = (n: Node) => {
        const key = `c:${n.key}`
        if (capturedSlots[key] === undefined) capturedSlots[key] = withInline(Boolean(spec.inline), () => renderToStaticMarkup(<>{c.children(n)}</>))
        return capturedSlots[key]
      }
      const ensureRenderSlot = (n: Node) => {
        const key = `r:${n.key}`
        if (capturedSlots[key] === undefined) capturedSlots[key] = withInline(Boolean(spec.inline), () => renderToStaticMarkup(<>{c.render(n)}</>))
        return capturedSlots[key]
      }
      const ensureGraphicSlot = (n: Node, gOpts?: { bodyOnly?: boolean; inline?: boolean }) => {
        const key = `g:${n.key}${gOpts?.bodyOnly ? ":body" : ""}`
        if (capturedSlots[key] === undefined) capturedSlots[key] = renderToStaticMarkup(<>{c.graphic(n, gOpts)}</>)
        return capturedSlots[key]
      }
      const trackedContext: RenderContext = {
        document: c.document,
        props(n) {
          const resolved = effective(n)
          capturedProps[n.key] = resolved
          if (n.key === spec.node.key) {
            return spec.rtProps ? evaluateInitialProps(resolved, spec.rtProps) : resolved
          }
          const childRt = compileNodeRtProps(n, resolved)
          if (childRt) {
            capturedRtChildProps[n.key] = childRt
            return evaluateInitialProps(resolved, childRt)
          }
          return resolved
        },
        children(n) { return <StaticSlot html={ensureChildSlot(n)} inline={spec.inline} /> },
        render(n) { return <StaticSlot html={ensureRenderSlot(n)} inline={spec.inline} /> },
        graphic(n, gOpts) { return <StaticSlot html={ensureGraphicSlot(n, gOpts)} inline={gOpts?.inline} /> },
        assets: outer.assets,
        asset(path, text = false) {
          const resolved = outer.asset(path, text)
          capturedAssets[path] = resolved
          return resolved
        },
        background(path) {
          const resolved = outer.background(path)
          capturedBackgrounds[path] = resolved
          return resolved
        },
        numbers: proxiedNumbers,
        targets: outer.targets,
        language: outer.language,
      }
      capturedProps[spec.node.key] = effective(spec.node)
      const rendered = <LocatedComponent component={spec.component} node={spec.node} context={trackedContext} />
      // Render SSR markup immediately so trackedContext captures dynamic slots, assets & props during execution.
      const ssrHtml = renderToStaticMarkup(rendered)
      // Pre-capture conditional root children slots (e.g. closed <flashcard> back face) and direct child slots.
      withInline(Boolean(spec.inline), () => {
        if (capturedSlots[`c:${spec.node.key}`] === undefined && spec.node.children?.length) {
          capturedSlots[`c:${spec.node.key}`] = renderToStaticMarkup(<>{c.children(spec.node)}</>)
        }
        for (const child of spec.node.children ?? []) {
          if (child.type === "component") {
            const childResolved = capturedProps[child.key] ?? effective(child)
            capturedProps[child.key] = childResolved
            if (!capturedRtChildProps[child.key]) {
              const childRt = compileNodeRtProps(child, childResolved)
              if (childRt) capturedRtChildProps[child.key] = childRt
            }
            if (capturedSlots[`c:${child.key}`] === undefined && child.children?.length) {
              capturedSlots[`c:${child.key}`] = renderToStaticMarkup(<>{c.children(child)}</>)
            }
          }
        }
      })
      const payload: IslandPayload = {
        kind: spec.kind,
        name: spec.name,
        ...(spec.moduleKey ? { module: spec.moduleKey } : {}),
        node: stripNodeSources(spec.node),
        props: capturedProps,
        slots: capturedSlots,
        assets: capturedAssets,
        backgrounds: capturedBackgrounds,
        numbers: capturedNumbers,
        ...(spec.inline ? { inline: true } : {}),
        ...(spec.rtProps ? { rtProps: spec.rtProps } : {}),
        ...(Object.keys(capturedRtChildProps).length > 0 ? { rtChildProps: capturedRtChildProps } : {}),
        ...(spec.rtSpec ? { rtSpec: spec.rtSpec } : {}),
      }
      islandsBundle.islands[islandId] = payload
      const HostTag = spec.inline ? "span" : "div"
      return (
        <HostTag
          className="fx-island"
          style={spec.inline ? { display: "inline" } : undefined}
          data-fx-island-id={islandId}
          data-fx-island={spec.name}
          dangerouslySetInnerHTML={{ __html: ssrHtml }}
        />
      )
    },
    render(node) {
      const children = () => c.children(node)
      const raw = () => { switch (node.type) {
        case "text": return node.value
        case "paragraph": return withInline(true, () => renderParagraph(node, c, effective(node)))
        case "strong": return withInline(true, () => <strong>{children()}</strong>)
        case "emphasis": return withInline(true, () => <em>{children()}</em>)
        case "delete": return withInline(true, () => <del>{children()}</del>)
        case "heading": return withInline(true, () => renderHeading(node, c, effective(node), headingTop))
        case "link": return withInline(true, () => {
          const href = safeUrl(node.url)
          // A web link carries the same icon as <a href="https://...">
          const external = /^https?:\/\//i.test(href ?? "")
          return external
            ? <a href={href} title={node.title ?? undefined} className="fx-link fx-link-external" target="_blank" rel="noopener noreferrer"><span className="fx-link-icon"><Kit.Icon name="link" /></span>{children()}</a>
            : <a href={href} title={node.title ?? undefined}>{children()}</a>
        })
        case "image": return <img src={assetFor(node.url ?? "", false, node.at?.file || document.file)} alt={node.alt ?? ""} title={node.title ?? undefined} />
        case "inlineCode": return <code className="fx-inline-code" dir="ltr">{node.value}</code>
        case "code": return node.lang === "mermaid" ? c.graphic(node) : renderFence(node, c, effective(node))
        case "list": return renderList(node, c, effective(node))
        case "listItem": return <li>{c.children(node)}</li>
        case "blockquote": return renderQuote(node, c)
        case "break": return <br />
        case "thematicBreak": return <hr className="fx-rule" />
        case "table": return renderTable(node, c, effective(node))
        case "inlineMath": case "math": return node.lang === "typst" ? renderMath(node, "", c.graphic(node, { inline: true })) : renderMath(node, math.html[node.key] ?? "")
        case "footnoteReference": {
          const note = find(document.children, item => item.type === "footnoteDefinition" && item.identifier === node.identifier)
          const persian = node.props?._flow === "rtl"
          const value = c.numbers.get(node.key)
          const sample = note ? textOf(note) : ""
          const body = withInline(true, () => note ? (note.children ?? []).map(child => child.type === "paragraph" ? <span key={child.key} className="fx-fn-line">{c.children(child)}</span> : c.render(child)) : node.identifier)
          return renderFootnote(`note-ref-${node.key}`, value === undefined ? "*" : Kit.digits(value, persian), body, sample && Kit.arabicScript(sample) ? "rtl" : "ltr")
        }
        case "footnoteDefinition": return null
        case "definition": return null
        case "linkReference": { const target = find(document.children, n => n.type === "definition" && n.identifier === node.identifier); return withInline(true, () => <a href={safeUrl(target?.url)}>{children()}</a>) }
        case "slotHole": return <span data-fx-slot-hole={node.value ?? "0"} />
        case "reactive": {
          const record = JSON.parse(node.value ?? "{}") as { code?: string; block?: boolean; slots?: { inline?: boolean }[] }
          const compiledBody = stripTs(record.code ?? "", node.at)
          const rtSpec: ReactiveBlockSpec = {
            code: compiledBody.code,
            isExpr: compiledBody.isExpr,
            block: inlineDepth > 0 ? false : Boolean(record.block),
            slotInline: (record.slots ?? []).map(s => Boolean(s.inline)),
          }
          const slots: Record<string, string> = {}
          const slotGroups = node.children ?? []
          for (let i = 0; i < slotGroups.length; i++) {
            slots[`s:${i}`] = renderToStaticMarkup(<>{c.children(slotGroups[i])}</>)
          }
          const renderSsrPieces = (val: unknown): string => {
            if (val === null || val === undefined || val === false) return ""
            if (Array.isArray(val)) return val.map(renderSsrPieces).join("")
            if (isCodeValue(val)) {
              const escaped = val.value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
              return `<code class="fx-inline-code" dir="ltr">${escaped}</code>`
            }
            if (isSlotValue(val)) {
              let html = slots[`s:${val.index}`] ?? ""
              html = html.replace(/<span data-fx-slot-hole="(\d+)"><\/span>/g, (_m, idxStr) => {
                return renderSsrPieces((val as SlotRenderValue).args[Number(idxStr)])
              })
              return html
            }
            const str = String(val)
            return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
          }
          const ReactiveSsr: ComponentFn = () => {
            try {
              const res = runCompiledReactive(rtSpec, new Map<string, OnEventCacheEntry>(), initialStateValues, rawTokenVars, false).value
              const WrapTag = rtSpec.block ? "div" : "span"
              return <WrapTag style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: renderSsrPieces(res) }} />
            } catch (error) {
              throw new DocumentError(error instanceof Error ? error.message : String(error), node.at)
            }
          }
          if (c.renderIsland) {
            return c.renderIsland({
              kind: "reactive",
              name: "__reactive",
              node,
              component: ReactiveSsr,
              inline: !rtSpec.block,
              slots,
              rtSpec,
              context: c,
            })
          }
          return <ReactiveSsr node={node} context={c} />
        }
        case "component": {
          if (node.name === "br") return <br />
          const resolvedProps = effective(node)
          const rtProps = compileNodeRtProps(node, resolvedProps)
          const needsReactiveWrap = hasReactiveProps(resolvedProps) || (node.children ?? []).some(ch => ch.type === "component" && hasReactiveProps(effective(ch)))
          if (node.name === "react") {
            const rawTsx = resolvedProps.src
              ? assetFor(String(resolvedProps.src), true, node.at?.file || document.file)
              : (node.value ?? textOf(node))
            try {
              const entry = compileInlineReactEntry(rawTsx)
              const isInlineReact = Boolean(resolvedProps.inline) || inlineDepth > 0
              const nodeContext = contextFor(node.at?.file)
              if (c.renderIsland) {
                islandModules[entry.key] ??= { code: entry.code }
                return c.renderIsland({
                  kind: "component",
                  name: "react",
                  node,
                  component: entry.fn,
                  moduleKey: entry.key,
                  inline: isInlineReact,
                  rtProps,
                  context: nodeContext,
                })
              }
              return <LocatedComponent component={entry.fn} node={node} context={nodeContext} />
            } catch (error) {
              throw new DocumentError(error instanceof Error ? error.message : String(error), node.at)
            }
          }
          const source = options.components?.[node.name!]
          const isInlineComponent = options.schemas?.[node.name!]?.kind === "inline"
          const baseNodeContext = contextFor(node.at?.file)
          const nodeContext: RenderContext = isInlineComponent || inlineDepth > 0
            ? {
                ...baseNodeContext,
                children(n) { return withInline(true, () => baseNodeContext.children(n)) },
                render(n) { return withInline(true, () => baseNodeContext.render(n)) },
              }
            : baseNodeContext
          if (source) {
            try {
              const entry = compileEntry(source, node.name!)
              const forceStatic = options.staticOnly?.includes(node.name!)
              const interactive = (!forceStatic && (options.interactive?.includes(node.name!) || isInteractiveSource(source))) || needsReactiveWrap
              if (interactive && c.renderIsland) {
                islandModules[entry.key] ??= { code: entry.code }
                return c.renderIsland({
                  kind: "component",
                  name: node.name!,
                  node,
                  component: entry.fn,
                  moduleKey: entry.key,
                  inline: isInlineComponent,
                  rtProps,
                  context: nodeContext,
                })
              }
              return <LocatedComponent component={entry.fn} node={node} context={nodeContext} />
            }
            catch (error) { throw new DocumentError(error instanceof Error ? error.message : String(error),node.at) }
          }
          if (options.typOnly?.includes(node.name!)) { const Tag = isInlineComponent ? "span" : "div"; return <Tag id={String(resolvedProps.id ?? "") || undefined}>{c.graphic(node)}</Tag> }
          if (c.assets[node.key]) return <div className="fx-graphic" dangerouslySetInnerHTML={{ __html: c.assets[node.key] }} />
          if (needsReactiveWrap && c.renderIsland) {
            return c.renderIsland({
              kind: "builtin",
              name: node.name!,
              node,
              component: ({ node: n, context: ctx }) => renderBuiltin(n, ctx),
              inline: isInlineComponent,
              rtProps,
              context: nodeContext,
            })
          }
          return withInline(isInlineComponent, () => renderBuiltin(node, nodeContext))
        }
        case "html": return null
        default: return children()
      } }
      const result = raw()
      if (!options.preview || !node.source?.length || result === null || result === undefined) return result
      if (React.isValidElement(result) && typeof result.type === "string") return React.cloneElement(result as React.ReactElement<Record<string, unknown>>, { "data-fx-node": node.key })
      const Tag = node.type === "component" && options.schemas?.[node.name!]?.kind === "block" ? "div" : "span"
      return <Tag data-fx-node={node.key} style={node.type === "text" ? undefined : { display: "contents" }}>{result}</Tag>
    },
  }
  const trimDiffLines = (value: string): string => {
    const lines = value.replace(/\r/g, "").split("\n")
    while (lines.length > 0 && lines[lines.length - 1].trim() === "") lines.pop()
    return lines.join("\n")
  }
  const diffSideSource = (side: Node | undefined): { value: string; lang: string } => {
    if (!side) return { value: "", lang: "" }
    const sp = effective(side)
    if (sp.src) {
      const srcPath = String(sp.src)
      return { value: assetFor(srcPath, true, side.at?.file || document.file), lang: srcPath.split(".").pop() ?? "" }
    }
    const codeNode = side.children?.find(ch => ch.type === "code")
    if (codeNode) return { value: codeNode.value ?? "", lang: codeNode.lang ?? "" }
    return { value: side.value !== undefined ? unfence(side.value) : "", lang: "" }
  }
  const prepareCode = async (nodes: Node[]): Promise<void> => {
    for (const node of nodes) {
      if (node.type === "code" || node.name === "code") {
        const p = effective(node)
        const value = p.src ? assetFor(String(p.src), true, node.at?.file || document.file) : node.value ?? node.children?.find(n => n.type === "code")?.value ?? ""
        const language = String(p.lang ?? node.lang ?? node.children?.find(n => n.type === "code")?.lang ?? "")
        c.assets[`code:${node.key}`] = JSON.stringify(await (await import("./highlight")).highlight(value.replace(/\n$/, ""), language))
      } else if (node.name === "diff") {
        const p = effective(node)
        const beforeNode = node.children?.find(ch => ch.name === "before" || ch.name === "old")
        const afterNode = node.children?.find(ch => ch.name === "after" || ch.name === "new")
        const oldSrc = diffSideSource(beforeNode)
        const newSrc = diffSideSource(afterNode)
        const language = String(p.lang ?? (oldSrc.lang || newSrc.lang || ""))
        const { highlight } = await import("./highlight")
        const oldText = trimDiffLines(oldSrc.value)
        const newText = trimDiffLines(newSrc.value)
        c.assets[`diff-old:${node.key}`] = JSON.stringify(oldText ? await highlight(oldText, language) : [])
        c.assets[`diff-new:${node.key}`] = JSON.stringify(newText ? await highlight(newText, language) : [])
      }
      if (node.children) await prepareCode(node.children)
    }
  }
  await prepareCode(document.children)
  const dir = String(document.settings.dir ?? "auto")
  const fontNames = (values: unknown[]): string[] => values.flat(Infinity).filter((value): value is string => typeof value === "string" && !!value)
  const font = fontNames([document.tokens.latin ?? "Inter", document.tokens.persian ?? "Vazirmatn"]).map(v => JSON.stringify(v)).join(",")
  const codeFonts = Array.from(new Set(fontNames([document.tokens.code ?? "JetBrains Mono", "Vazir Code"])))
  const variables = Object.entries(document.tokens).filter(([k]) => ["bg", "fg", "muted", "accent", "secondary", "heading", "rule", "code-bg", "code-stroke"].includes(k)).map(([k, v]) => `--${k}:${v}`).join(";")
  const style = `:root{${variables};--font-body:${font},serif;--font-code:${codeFonts.map(v => JSON.stringify(v)).join(",")},monospace;--radius:${Number(document.tokens.radius ?? 0)}px}@layer formatex{${css}\n.fx-doc p{unicode-bidi:${dir === "auto" ? "plaintext" : "normal"}}\n${math.css}}` + (options.css ?? "")
  const hasMathOrCode = (node: Node): boolean => node.type === "inlineMath" || node.type === "math" || node.type === "inlineCode" || !!node.children?.some(hasMathOrCode)
  const outlineChildren = (nodes: Node[] | undefined): ReactNode =>
    nodes?.map(child => {
      if (child.type === "text") return child.value
      if (child.type === "inlineMath" || child.type === "math") return <React.Fragment key={child.key}>{child.lang === "typst" ? c.graphic(child, { inline: true }) : renderMath(child, math.html[child.key] ?? "")}</React.Fragment>
      if (child.type === "inlineCode") return <code key={child.key} className="fx-inline-code" dir="ltr">{child.value}</code>
      if (child.type === "strong") return <strong key={child.key}>{outlineChildren(child.children)}</strong>
      if (child.type === "emphasis") return <em key={child.key}>{outlineChildren(child.children)}</em>
      if (child.type === "delete") return <del key={child.key}>{outlineChildren(child.children)}</del>
      return <React.Fragment key={child.key}>{outlineChildren(child.children)}</React.Fragment>
    })
  const data: ShellData = {
    language,
    toolbar: options.html.toolbar,
    outline: options.html.outline,
    progress: options.html.progress,
    magnifier: options.html.magnifier ?? true,
    zoom: Number(document.tokens.zoom ?? 1) * 100,
    theme: String(document.tokens["theme-name"] ?? document.settings.theme ?? "paper"),
    feel: String(document.tokens["feel-name"] ?? document.settings.feel ?? "formal"),
    width: defaultWidth,
    themes: document.tokens.themes as ShellData["themes"],
    feels: document.tokens.feels as ShellData["feels"],
    headings: Array.from(new Set(targets.values()))
      .filter(n => n.type === "heading" && effective(n).toc !== false && effective(n).toc !== "false")
      .map(n => ({
        id: String(n.props?.id),
        text: textOf(n),
        ...(hasMathOrCode(n) ? { html: renderToStaticMarkup(<>{outlineChildren(n.children)}</>) } : {}),
        depth: n.depth ?? 1,
      })),
  }
  let content: string
  try {
    content = renderToStaticMarkup(<>{document.children.map(n => <React.Fragment key={n.key}>{c.render(n)}</React.Fragment>)}</>)
  } finally {
    resetReactiveRuntimeForTests()
  }
  if (requests.size) throw new MissingAssetsError([...requests.values()])
  // Background images may recur in several headers. Embed each once, not once per element.
  const backgroundCss=backgrounds.size?`:root{${[...backgrounds].map(([asset,name])=>`${name}:url(${JSON.stringify(asset)})`).join(";")}}`:""
  const hasChrome = options.html.toolbar || options.html.outline
  const viewerFonts = [
    ...(hasChrome ? ["Inter", "IRANSansX"] : []),
    ...(options.html.toolbar ? Object.values(data.feels ?? {}).flatMap(feel => [feel.latin, feel.persian, feel.code]) : []),
  ]
  // [font] latin-weight, latin-bold-weight, persian-weight, persian-bold-weight: the weight of the face each family is embedded as
  // regular (400) and bold (700), as `family=regular,bold` entries. A family used for both languages takes the Latin weights.
  const weights = (document.tokens.weights ?? {}) as Record<string, number | null | undefined>
  const weightEntries = new Map<string, string>()
  for (const [language, families] of [["latin", fontNames([document.tokens.latin])], ["persian", fontNames([document.tokens.persian])]] as const) {
    const regular = weights[language], bold = weights[`${language}-bold`]
    if (typeof regular !== "number" && typeof bold !== "number") continue
    for (const family of families) if (!weightEntries.has(family.toLowerCase())) weightEntries.set(family.toLowerCase(), `${typeof regular === "number" ? regular : 400},${typeof bold === "number" ? bold : 700}`)
  }
  const weightsMeta = weightEntries.size ? [...weightEntries].map(([family, pair]) => `${family}=${pair}`).join("|") : undefined
  const dynamicGlyphs = new Set<string>()
  const addGlyph = (glyph: string | undefined) => {
    if (!glyph) return
    for (const ch of glyph) {
      if ((ch.codePointAt(0) ?? 0) >= 0xE000) dynamicGlyphs.add(ch)
    }
  }
  const scanIconsInCode = (code: string) => {
    for (const m of code.matchAll(/(["'])([a-z0-9][a-z0-9-]{1,})\1/g)) {
      addGlyph(FA_ICONS[m[2]])
    }
  }
  const scanIconsInHtml = (htmlStr: string) => {
    for (const m of htmlStr.matchAll(/data-fa="([^"]+)"/g)) {
      addGlyph(m[1])
    }
  }
  const scanIconsInProps = (propsMap: Record<string, unknown> | undefined) => {
    if (!propsMap) return
    for (const val of Object.values(propsMap)) {
      if (typeof val === "string") addGlyph(FA_ICONS[val.trim()])
      else if (val && typeof val === "object" && !Array.isArray(val)) scanIconsInProps(val as Record<string, unknown>)
    }
  }
  for (const mod of Object.values(islandModules)) scanIconsInCode(mod.code)
  let hasSolidInSlots = false
  for (const isl of Object.values(islandsBundle.islands)) {
    if (isl.rtSpec) scanIconsInCode(isl.rtSpec.code)
    if (isl.rtProps) for (const rp of Object.values(isl.rtProps)) scanIconsInCode(rp.code)
    if (isl.rtChildProps) {
      for (const childMap of Object.values(isl.rtChildProps)) {
        for (const rp of Object.values(childMap)) scanIconsInCode(rp.code)
      }
    }
    if (isl.props) scanIconsInProps(isl.props)
    if (isl.slots) {
      for (const slotHtml of Object.values(isl.slots)) {
        scanIconsInHtml(slotHtml)
        if (slotHtml.includes("fx-icon-solid")) hasSolidInSlots = true
      }
    }
  }
  const dynamicGlyphAttr = Array.from(dynamicGlyphs).join("")
  const iconFonts = (content.includes("fx-icon-svg") || dynamicGlyphs.size > 0)
    ? ["Font Awesome 7 Pro", "Font Awesome 7 Brands", ...(content.includes("fx-icon-solid") || hasSolidInSlots ? ["Font Awesome 7 Pro Solid"] : [])]
    : []
  // The shell is hydrated: preserve React's text boundaries and useId markers.
  // Document components above remain static and independently patchable.
  const shell = renderToString(<DocumentShell data={data} content={content} />)
  const html = renderToStaticMarkup(<html lang={language} dir={dir} className={document.tokens.dark ? "dark" : undefined} data-feel={data.feel} data-width={defaultWidth !== "standard" ? defaultWidth : undefined}><head><meta charSet="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="fx-doc-id" content={docHash} /><meta name="fx-fonts" content={Array.from(new Set(fontNames([document.tokens.latin, document.tokens.persian, document.tokens.code, ...viewerFonts, "Vazir Code", ...math.families, ...iconFonts]))).join("|")} />{weightsMeta && <meta name="fx-font-weights" content={weightsMeta} />}{dynamicGlyphAttr && <meta name="fx-icon-glyphs" data-fa={dynamicGlyphAttr} />}<style dangerouslySetInnerHTML={{ __html: style + backgroundCss }} /></head><body><div id="fx-shell" dangerouslySetInnerHTML={{ __html: shell }} /></body></html>)
  const payload = `<script id="fx-shell-data" type="application/json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`
  const runtime = options.runtime ? `<script>${options.runtime.replace(/<\/script/gi, "<\\/script")}</script>` : ""
  const sourceMap: Record<string, unknown> = {}
  if (options.preview) {
    const collect = (nodes: Node[]) => { for (const node of nodes) { if (node.source?.length) sourceMap[node.key] = { source: node.source, at: node.at, text: node.type === "text" ? node.value : undefined }; if (node.children) collect(node.children); if (node.rich) for (const rich of Object.values(node.rich)) collect(rich) } }
    collect(document.children)
  }
  const map = options.preview ? `<script id="fx-source-map" type="application/json">${JSON.stringify(sourceMap).replace(/</g, "\\u003c")}</script>` : ""
  const hasIslands = Object.keys(islandsBundle.islands).length > 0
  const islandsDataTag = hasIslands ? `<script id="fx-islands-data" type="application/json">${JSON.stringify(islandsBundle).replace(/</g, "\\u003c")}</script>` : ""
  const islandModulesTag = Object.keys(islandModules).length > 0 ? `<script id="fx-island-modules" type="application/json">${JSON.stringify(islandModules).replace(/</g, "\\u003c")}</script>` : ""
  const result = "<!doctype html>" + html.replace("</body>", () => `${payload}${map}${islandsDataTag}${islandModulesTag}${runtime}</body>`)
  const utilities = await (await import("./tailwind")).utilityCss(result)
  return result.replace("</head>", () => `<style data-fx-tailwind>${utilities}</style></head>`)
}

export const safeUrl = (url?: string): string => url && !/^\s*(javascript|vbscript):/i.test(url) ? url : ""
export function find(nodes: Node[], predicate: (node: Node) => boolean): Node | undefined {
  for (const node of nodes) { if (predicate(node)) return node; const child = node.children && find(node.children, predicate); if (child) return child }
}
export const needsGraphic = (node: Node) => node.type === "component" && graphicTags.has(node.name ?? "")

