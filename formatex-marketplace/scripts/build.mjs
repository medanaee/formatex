import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const packagesDir = path.join(root, "packages")
const distDir = path.join(root, "dist")

const NAME_RE = /^[a-z][a-z0-9-]{0,39}$/
const ID_RE = /^[a-z][a-z0-9-]{1,63}$/
const PREFIX_RE = /^[a-z][a-z0-9-]{0,15}$/
const CORE_FILES = ["manifest.toml", "schema.json", "docs.json", "typst.typ", "html.tsx", "html.css"]

/** Minimal flat TOML reader for manifest.toml (no external deps required). */
function parseSimpleToml(source) {
  const out = {}
  for (const rawLine of source.replace(/\r\n/g, "\n").split("\n")) {
    const line = rawLine.trim()
    if (!line || line.startsWith("#") || line.startsWith("[")) continue
    const eq = line.indexOf("=")
    if (eq < 0) continue
    const key = line.slice(0, eq).trim()
    let val = line.slice(eq + 1).trim()
    if (val === "true") out[key] = true
    else if (val === "false") out[key] = false
    else if (val.startsWith('"') && val.endsWith('"')) out[key] = JSON.parse(val)
    else if (val.startsWith("[") && val.endsWith("]")) {
      out[key] = val
        .slice(1, -1)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => (s.startsWith('"') && s.endsWith('"') ? JSON.parse(s) : s))
    } else {
      out[key] = val
    }
  }
  return out
}

function safeAssetName(name) {
  if (typeof name !== "string") return null
  const clean = name.trim()
  if (!clean || clean.includes("..") || clean.includes("/") || clean.includes("\\") || clean.includes(":")) return null
  return clean
}

fs.rmSync(distDir, { recursive: true, force: true })
fs.mkdirSync(path.join(distDir, "packages"), { recursive: true })
fs.mkdirSync(path.join(distDir, "icons"), { recursive: true })
fs.mkdirSync(path.join(distDir, "readmes"), { recursive: true })

const entries = fs.existsSync(packagesDir)
  ? fs.readdirSync(packagesDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()
  : []

const indexItems = []
const seenIds = new Map()
const seenPrefixes = new Map()
const seenTags = new Map()

for (const folder of entries) {
  if (!NAME_RE.test(folder)) throw new Error(`Invalid package folder name: ${folder}`)
  const dir = path.join(packagesDir, folder)
  const manifestPath = path.join(dir, "manifest.toml")
  const schemaPath = path.join(dir, "schema.json")
  const docsPath = path.join(dir, "docs.json")
  if (!fs.existsSync(manifestPath)) throw new Error(`${folder}: missing manifest.toml`)
  if (!fs.existsSync(schemaPath)) throw new Error(`${folder}: missing schema.json`)
  if (!fs.existsSync(docsPath)) throw new Error(`${folder}: missing docs.json`)

  const manifestText = fs.readFileSync(manifestPath, "utf8")
  const manifest = parseSimpleToml(manifestText)
  const id = typeof manifest.id === "string" ? manifest.id.trim() : ""
  if (!id || !ID_RE.test(id)) {
    throw new Error(`${folder}: manifest.toml must declare a valid unique id (lowercase letters, digits, '-', e.g. id = "author-${folder}")`)
  }
  if (seenIds.has(id)) {
    throw new Error(`${folder}: duplicate package id "${id}" (already claimed by "${seenIds.get(id)}")`)
  }
  seenIds.set(id, folder)

  const name = String(manifest.name || folder)
  if (name !== folder) throw new Error(`${folder}: manifest name "${name}" must match folder name`)
  const version = typeof manifest.version === "string" ? manifest.version.trim() : ""
  if (!version) throw new Error(`${folder}: manifest.toml must declare a version (e.g. version = "1.0.0")`)

  const verified = manifest.verified === true
  if (typeof manifest.prefix !== "string") {
    throw new Error(`${folder}: manifest.toml must declare a prefix (e.g. prefix = "ui")`)
  }
  const prefix = manifest.prefix.trim()
  if (prefix === "") {
    if (!verified) {
      throw new Error(`${folder}: empty prefix "" is reserved for verified Formatex components`)
    }
  } else {
    if (!PREFIX_RE.test(prefix)) {
      throw new Error(`${folder}: invalid prefix "${prefix}" (must start with a lowercase letter and contain only lowercase letters, digits, or "-")`)
    }
    if (seenPrefixes.has(prefix)) {
      throw new Error(`${folder}: duplicate prefix "${prefix}" (already claimed by "${seenPrefixes.get(prefix)}")`)
    }
    seenPrefixes.set(prefix, folder)
  }

  const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8"))
  const docs = JSON.parse(fs.readFileSync(docsPath, "utf8"))
  const tags = Object.keys(schema)
  if (tags.length === 0) throw new Error(`${folder}: schema.json defines no tags`)

  for (const tag of tags) {
    const isScoped = schema[tag]?.scoped === true
    if (isScoped) continue
    const qualified = prefix ? `${prefix}:${tag}` : tag
    if (seenTags.has(qualified)) {
      throw new Error(`${folder}: duplicate qualified tag <${qualified}> (already claimed by "${seenTags.get(qualified)}")`)
    }
    seenTags.set(qualified, folder)
  }

  const hasTyp = manifest.typ !== false && fs.existsSync(path.join(dir, String(manifest.typ || "typst.typ")))
  const hasHtml = manifest.html !== false && fs.existsSync(path.join(dir, String(manifest.html || "html.tsx")))
  if (!hasTyp && !hasHtml) throw new Error(`${folder}: needs typst.typ or html.tsx`)

  const files = {}
  for (const file of CORE_FILES) {
    const full = path.join(dir, file)
    if (fs.existsSync(full)) files[file] = fs.readFileSync(full, "utf8")
  }

  const readmeFile = safeAssetName(manifest.readme)
  let readmeUrl = null
  if (readmeFile && fs.existsSync(path.join(dir, readmeFile))) {
    const content = fs.readFileSync(path.join(dir, readmeFile), "utf8")
    files[readmeFile] = content
    fs.writeFileSync(path.join(distDir, "readmes", `${name}.md`), content, "utf8")
    readmeUrl = `/readmes/${name}.md`
  }

  const rawIcon = typeof manifest.icon === "string" ? manifest.icon.trim() : ""
  const iconFile = safeAssetName(rawIcon)
  let iconUrl = null
  if (iconFile && fs.existsSync(path.join(dir, iconFile))) {
    const ext = path.extname(iconFile).toLowerCase() || ".svg"
    const raw = fs.readFileSync(path.join(dir, iconFile))
    if (ext === ".svg") files[iconFile] = raw.toString("utf8")
    fs.writeFileSync(path.join(distDir, "icons", `${name}${ext}`), raw)
    iconUrl = `/icons/${name}${ext}`
  } else if (rawIcon) {
    const stripped = rawIcon.startsWith("lucide:") ? rawIcon.slice("lucide:".length).trim() : rawIcon
    if (/^[a-zA-Z][a-zA-Z0-9-]*$/.test(stripped)) {
      iconUrl = `lucide:${stripped}`
    }
  }

  const bundle = {
    name,
    version: String(manifest.version || "1.0.0"),
    files,
  }
  fs.writeFileSync(path.join(distDir, "packages", `${name}.json`), JSON.stringify(bundle), "utf8")

  indexItems.push({
    id,
    name,
    version: bundle.version,
    prefix: prefix || null,
    author: String(manifest.author || "Community"),
    description: {
      en: String(manifest.description_en || manifest.description || docs.en?.about || ""),
      fa: String(manifest.description_fa || docs.fa?.about || manifest.description || ""),
    },
    tags,
    categories: Array.isArray(manifest.categories) ? manifest.categories : [],
    verified,
    interactive: manifest.interactive === true,
    hasTyp,
    hasHtml,
    packageUrl: `/packages/${name}.json`,
    readmeUrl,
    iconUrl,
  })
}

const index = {
  version: 1,
  generatedAt: new Date().toISOString(),
  packages: indexItems,
}
fs.writeFileSync(path.join(distDir, "index.json"), JSON.stringify(index, null, 2), "utf8")
console.log(`Built Formatex Marketplace: ${indexItems.length} package(s) -> dist/index.json`)
