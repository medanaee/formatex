import { execFileSync } from "node:child_process"
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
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

function run(cmd, args, cwd, env) {
  console.log(`\n> ${cmd} ${args.join(" ")}  (${cwd})`)
  execFileSync(cmd, args, { cwd, stdio: "inherit", shell: isWin, env: env ?? process.env })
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
const packBin = join(installerDir, "target", "release", `formatex-pack${exeExt}`)
const stubBin = join(installerDir, "target", "release", `formatex-installer${exeExt}`)
const appBin = join(appDir, "src-tauri", "target", "release", `formatex${exeExt}`)

if (isWin) {
  const outPath = join(distDir, `Formatex_${version}_windows_x64-setup.exe`)
  run(packBin, ["--installer", stubBin, "--app", appBin, "--version", version, "--out", outPath], installerDir)
  console.log(`\nInstaller ready: ${outPath}`)
} else {
  const appDirStage = join(installerDir, "target", "release", "AppDir")
  rmSync(appDirStage, { recursive: true, force: true })
  mkdirSync(join(appDirStage, "usr", "bin"), { recursive: true })

  const packedBin = join(appDirStage, "usr", "bin", "formatex-installer")
  run(packBin, ["--installer", stubBin, "--app", appBin, "--version", version, "--out", packedBin], installerDir)
  chmodSync(packedBin, 0o755)

  const iconSrc = join(appDir, "src-tauri", "icons", "128x128.png")
  copyFileSync(iconSrc, join(appDirStage, "formatex.png"))
  copyFileSync(iconSrc, join(appDirStage, ".DirIcon"))

  const appRun = join(appDirStage, "AppRun")
  writeFileSync(appRun, '#!/bin/sh\nHERE="$(dirname "$(readlink -f "$0")")"\nexec "$HERE/usr/bin/formatex-installer" "$@"\n')
  chmodSync(appRun, 0o755)

  writeFileSync(
    join(appDirStage, "formatex-setup.desktop"),
    [
      "[Desktop Entry]",
      "Name=Formatex Setup",
      "Exec=formatex-installer",
      "Icon=formatex",
      "Type=Application",
      "Categories=Utility;",
      "",
    ].join("\n"),
  )

  const outAppImage = join(distDir, `Formatex_${version}_linux_x64-setup.AppImage`)
  const appImageTool = process.env.APPIMAGETOOL || "appimagetool"
  if (existsSync(appImageTool) || appImageTool === "appimagetool") {
    run(appImageTool, ["--no-appstream", appDirStage, outAppImage], installerDir, {
      ...process.env,
      ARCH: "x86_64",
    })
    console.log(`\nLinux AppImage installer ready: ${outAppImage}`)
  }
}
