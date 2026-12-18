import { readFileSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, "..")

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/

const targets = [
  {
    file: "formatex-app/package.json",
    read: (s) => s.match(/"version":\s*"(\d+\.\d+\.\d+)"/)?.[1],
    write: (s, v) => s.replace(/("version":\s*")(\d+\.\d+\.\d+)(")/, `$1${v}$3`),
  },
  {
    file: "formatex-app/src-tauri/tauri.conf.json",
    read: (s) => s.match(/"version":\s*"(\d+\.\d+\.\d+)"/)?.[1],
    write: (s, v) => s.replace(/("version":\s*")(\d+\.\d+\.\d+)(")/, `$1${v}$3`),
  },
  {
    file: "formatex-app/src-tauri/Cargo.toml",
    read: (s) => s.match(/name\s*=\s*"formatex"\r?\nversion\s*=\s*"(\d+\.\d+\.\d+)"/)?.[1],
    write: (s, v) => s.replace(/(name\s*=\s*"formatex"\r?\nversion\s*=\s*")(\d+\.\d+\.\d+)(")/, `$1${v}$3`),
  },
  {
    file: "formatex-app/src-tauri/Cargo.lock",
    read: (s) => s.match(/name\s*=\s*"formatex"\r?\nversion\s*=\s*"(\d+\.\d+\.\d+)"/)?.[1],
    write: (s, v) => s.replace(/(name\s*=\s*"formatex"\r?\nversion\s*=\s*")(\d+\.\d+\.\d+)(")/, `$1${v}$3`),
  },
  {
    file: "formatex-installer/ui/installer.slint",
    read: (s) => s.match(/app-version:\s*"(\d+\.\d+\.\d+)"/)?.[1],
    write: (s, v) => s.replace(/(app-version:\s*")(\d+\.\d+\.\d+)(")/, `$1${v}$3`),
  },
  {
    file: "formatex-installer/src/main.rs",
    read: (s) => s.match(/unwrap_or_else\(\|\|\s*"(\d+\.\d+\.\d+)"\.to_string\(\)\)/)?.[1],
    write: (s, v) => s.replace(/(unwrap_or_else\(\|\|\s*")(\d+\.\d+\.\d+)("\.to_string\(\)\))/, `$1${v}$3`),
  },
]

const arg = process.argv[2]

function readAll() {
  return targets.map((t) => {
    const abs = join(root, t.file)
    const content = readFileSync(abs, "utf8")
    const version = t.read(content)
    if (!version) {
      throw new Error(`Could not locate version string in ${t.file}`)
    }
    return { ...t, abs, content, version }
  })
}

const current = readAll()
const baseVersion = current[0].version

if (!arg || arg === "--check") {
  let ok = true
  for (const item of current) {
    const mark = item.version === baseVersion ? "OK" : "MISMATCH"
    if (mark !== "OK") ok = false
    console.log(`  [${mark}] ${item.file} -> ${item.version}`)
  }
  if (!ok) {
    console.error("\nVersion mismatch detected across files! Run `pnpm version:bump <semver>` to synchronize.")
    process.exit(1)
  }
  console.log(`\nAll ${current.length} files are synchronized at v${baseVersion}.`)
  process.exit(0)
}

let nextVersion
if (arg === "patch" || arg === "minor" || arg === "major") {
  const [, maj, min, pat] = baseVersion.match(SEMVER_RE).map(Number)
  if (arg === "patch") nextVersion = `${maj}.${min}.${pat + 1}`
  else if (arg === "minor") nextVersion = `${maj}.${min + 1}.0`
  else nextVersion = `${maj + 1}.0.0`
} else if (SEMVER_RE.test(arg)) {
  nextVersion = arg
} else {
  console.error(`Usage: pnpm version:bump <patch|minor|major|X.Y.Z|--check>\nGot: ${arg}`)
  process.exit(1)
}

for (const item of current) {
  const updated = item.write(item.content, nextVersion)
  if (item.read(updated) !== nextVersion) {
    throw new Error(`Failed to update version in ${item.file}`)
  }
  writeFileSync(item.abs, updated, "utf8")
  console.log(`  updated ${item.file}: ${item.version} -> ${nextVersion}`)
}

console.log(`\nVersion bumped everywhere to v${nextVersion}.`)
