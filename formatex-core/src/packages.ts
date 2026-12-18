import { parse } from "smol-toml"
import type { TagSpec } from "./index"
import type { Properties } from "./settings"

export interface ComponentPackage {
  folder: string
  typ: string | null
  html: string | null
  css: string | null
  schemas: Record<string, TagSpec>
  docs: unknown
}
export interface ComponentCatalog {
  components: Record<string, string>
  schemas: Record<string, TagSpec>
  properties: Record<string, Properties>
  htmlOnly: string[]
  typOnly: string[]
  interactive: string[]
  staticOnly: string[]
  css: string
}

/** Both consumers load package data; the core parser remains the sole Markdown parser. */
export function componentCatalog(packages: Record<string, Record<string, string>>): ComponentCatalog {
  const result: ComponentCatalog = { components: {}, schemas: {}, properties: {}, htmlOnly: [], typOnly: [], interactive: [], staticOnly: [], css: "" }
  interface ParsedPkg {
    name: string
    files: Record<string, string>
    manifest: Record<string, unknown>
    schemas: Record<string, TagSpec>
    html?: string
    typ?: string
    interactive: boolean
    staticOnly: boolean
    prefix: string
  }
  const parsed: ParsedPkg[] = []
  const bareOwners = new Map<string, string[]>()

  for (const [name, files] of Object.entries(packages)) {
    const manifest = files["manifest.toml"] ? (parse(files["manifest.toml"]) as Record<string, unknown>) : {}
    if (files["manifest.toml"] && (typeof manifest.id !== "string" || !manifest.id.trim())) {
      throw new Error(`Component ${name}: manifest.toml must declare a unique id (e.g. id = "my-${name}")`)
    }
    if (files["manifest.toml"] && (typeof manifest.version !== "string" || !manifest.version.trim())) {
      throw new Error(`Component ${name}: manifest.toml must declare a version (e.g. version = "1.0.0")`)
    }
    if (files["manifest.toml"] && typeof manifest.prefix !== "string") {
      throw new Error(`Component ${name}: manifest.toml must declare a prefix (e.g. prefix = "ui")`)
    }
    const schemas = JSON.parse(files[String(manifest.schema ?? "schema.json")] ?? "{}") as Record<string, TagSpec>
    const html = manifest.html === false ? undefined : files[String(manifest.html ?? "html.tsx")]
    const typ = manifest.typ === false ? undefined : files[String(manifest.typ ?? "typst.typ")]
    const interactive = manifest.interactive === true
    const staticOnly = manifest.interactive === false
    if (!html && !typ) throw new Error(`Component ${name} needs an HTML or Typst implementation`)
    const prefix = String(files["_prefix"] ?? manifest.prefix ?? "").trim()
    for (const [rawTag, schema] of Object.entries(schemas)) {
      if (!schema.scoped) {
        const list = bareOwners.get(rawTag) ?? []
        list.push(prefix)
        bareOwners.set(rawTag, list)
      }
    }
    parsed.push({ name, files, manifest, schemas, html, typ, interactive, staticOnly, prefix })
  }

  // Merge prefixed packages first, then empty-prefix (Formatex) packages last so Formatex wins on bare tags.
  const ordered = [...parsed.filter(p => p.prefix !== ""), ...parsed.filter(p => p.prefix === "")]
  const registerTag = (tag: string, schema: TagSpec, pkg: ParsedPkg) => {
    result.schemas[tag] = schema; result.properties[tag] = schema.attrs
    if (pkg.html) result.components[tag] = pkg.html
    else delete result.components[tag]
    result.htmlOnly = result.htmlOnly.filter(value => value !== tag)
    result.typOnly = result.typOnly.filter(value => value !== tag)
    result.interactive = result.interactive.filter(value => value !== tag)
    result.staticOnly = result.staticOnly.filter(value => value !== tag)
    if (!pkg.typ) result.htmlOnly.push(tag)
    if (!pkg.html) result.typOnly.push(tag)
    if (pkg.html && pkg.interactive) result.interactive.push(tag)
    if (pkg.html && pkg.staticOnly) result.staticOnly.push(tag)
  }

  for (const pkg of ordered) {
    for (const [rawTag, schema] of Object.entries(pkg.schemas)) {
      if (pkg.prefix && !schema.scoped) {
        registerTag(`${pkg.prefix}:${rawTag}`, schema, pkg)
      }
      registerTag(rawTag, schema, pkg)
    }
    if (pkg.html && pkg.files[String(pkg.manifest.css ?? "html.css")]) result.css += `\n${pkg.files[String(pkg.manifest.css ?? "html.css")]}`
  }

  // Ambiguous bare top-level tags (2+ prefixed packages, no Formatex "" owner) fail explicitly at render time.
  for (const [rawTag, owners] of bareOwners.entries()) {
    if (owners.length > 1 && !owners.includes("")) {
      const choices = owners.map(p => `<${p}:${rawTag}>`).join(" or ")
      const msg = `Ambiguous tag <${rawTag}>: specify a prefix (${choices})`
      result.components[rawTag] = `export default function AmbiguousTag() { throw new Error(${JSON.stringify(msg)}); }`
    }
  }
  return result
}
