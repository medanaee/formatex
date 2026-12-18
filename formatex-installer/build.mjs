import { execFileSync } from "node:child_process"
import { mkdirSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, "..")
const appDir = join(root, "formatex-app")
const installerDir = here

const skipApp = process.argv.includes("--skip-app")
const isWin = process.platform === "win32"
const isLinux = process.platform === "linux"

if (!isWin && !isLinux) {
  console.error(`Custom installer build is not yet supported on ${process.platform}.`)
  process.exit(1)
}

function run(cmd, args, cwd) {
  console.log(`\n> ${cmd} ${args.join(" ")}  (${cwd})`)
  execFileSync(cmd, args, { cwd, stdio: "inherit", shell: isWin })
}

const tauriConf = JSON.parse(readFileSync(join(appDir, "src-tauri", "tauri.conf.json"), "utf8"))
const version = tauriConf.version

if (!skipApp) {
  run("pnpm", ["exec", "tauri", "build", "--no-bundle"], appDir)
} else {
  console.log("Skipping formatex-app build (--skip-app).")
}

run("cargo", ["build", "--release"], installerDir)

const distDir = join(installerDir, "target", "release", "dist")
mkdirSync(distDir, { recursive: true })

const exeExt = isWin ? ".exe" : ""
const outName = isWin ? `Formatex_${version}_x64-setup.exe` : `Formatex_${version}_x64-installer`
const outPath = join(distDir, outName)
const packBin = join(installerDir, "target", "release", `formatex-pack${exeExt}`)
const stubBin = join(installerDir, "target", "release", `formatex-installer${exeExt}`)
const appBin = join(appDir, "src-tauri", "target", "release", `formatex${exeExt}`)

run(packBin, ["--installer", stubBin, "--app", appBin, "--version", version, "--out", outPath], installerDir)
console.log(`\nInstaller ready: ${outPath}`)
