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
  for (const [name, files] of Object.entries(packages)) {
    const manifest = files["manifest.toml"] ? parse(files["manifest.toml"]) : {}
    const schemas = JSON.parse(files[String(manifest.schema ?? "schema.json")] ?? "{}") as Record<string, TagSpec>
    const html = manifest.html === false ? undefined : files[String(manifest.html ?? "html.tsx")]
    const typ = manifest.typ === false ? undefined : files[String(manifest.typ ?? "typst.typ")]
    const interactive = manifest.interactive === true
    const staticOnly = manifest.interactive === false
    if (!html && !typ) throw new Error(`Component ${name} needs an HTML or Typst implementation`)
    const prefix = String(files["_prefix"] ?? manifest.prefix ?? "")
    for (const [rawTag, schema] of Object.entries(schemas)) {
      const tag = prefix && !schema.scoped ? `${prefix}${rawTag}` : rawTag
      result.schemas[tag] = schema; result.properties[tag] = schema.attrs
      if (html) result.components[tag] = html
      else delete result.components[tag]
      result.htmlOnly = result.htmlOnly.filter(value => value !== tag)
      result.typOnly = result.typOnly.filter(value => value !== tag)
      result.interactive = result.interactive.filter(value => value !== tag)
      result.staticOnly = result.staticOnly.filter(value => value !== tag)
      if (!typ) result.htmlOnly.push(tag)
      if (!html) result.typOnly.push(tag)
      if (html && interactive) result.interactive.push(tag)
      if (html && staticOnly) result.staticOnly.push(tag)
    }
    if (html && files[String(manifest.css ?? "html.css")]) result.css += `\n${files[String(manifest.css ?? "html.css")]}`
  }
  return result
}
