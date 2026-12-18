# AGENTS.md — Formatex Monorepo Operating Manual

This is the top-level instruction file for **every AI coding agent** working anywhere in the Formatex repository. Read this file first, then follow the links into [`docs/`](docs/) for deeper specifications, architecture, decisions, and design rules.

> **More documentation lives in [`docs/`](docs/):** start with [`docs/AGENTS.md`](docs/AGENTS.md), [`docs/architecture.md`](docs/architecture.md), [`docs/codebase-map.md`](docs/codebase-map.md), and [`docs/agent-workflow.md`](docs/agent-workflow.md).

---

## 1. Repository Layout (Monorepo)

| Folder | Role | Key Notes |
| :--- | :--- | :--- |
| [`formatex-app/`](formatex-app) | Cross-platform desktop, Android, and Web application (Tauri v2 + React 19 + TypeScript + Tailwind v4 + CodeMirror 6 + embedded Typst 0.15) | Also read [`formatex-app/AGENTS.md`](formatex-app/AGENTS.md) for app-specific UI/UX and platform rules. |
| [`formatex-installer/`](formatex-installer) | Custom native Windows & Linux installer & uninstaller (Rust + Slint 1.19 + `formatex-pack` LZMA2/BCJ packer) | Frameless fixed-size (`600×530`) bilingual (EN/FA) minimal UI, WebView2 check (Windows) & `ldd` auto-dependency install via `pkexec` (`apt`/`dnf`/`pacman`/`zypper`, Linux), legacy MSI/NSIS & `.deb`/`.rpm` cleanup, desktop/Open-With integration, two-step `DELETE` confirmation for user data removal. |
| [`formatex-core/`](formatex-core) | Shared parser & core Typst library | Built via `pnpm core:build`. |
| [`formatex-pdf/`](formatex-pdf) | PDF typesetting layer | Built on `formatex-core`. |
| [`formatex-html/`](formatex-html) | HTML export & incremental HTML preview renderer | Built via `pnpm html:build`. |
| [`formatex-typ/`](formatex-typ) | Standalone Typst template/engine source of truth | `formatex-app/engine/` is synced from here — **never edit `formatex-app/engine/` directly**. |
| [`formatex-landing/`](formatex-landing) | Public website / landing page | Deployed separately (Cloudflare Workers). |
| [`docs/`](docs) | Centralized project memory: architecture, ADRs, feature specs, design rules, performance reports, task board | Maintained in English; see §5 for strict update rules. |
| [`scripts/`](scripts) | Workspace-level maintenance scripts | Includes [`scripts/bump-version.mjs`](scripts/bump-version.mjs) for synchronized versioning. |

---

## 2. Workspace Commands (Run from Repo Root)

Use **`pnpm`** (not `npm`). On Windows, run `cargo` / `tauri` commands from **PowerShell or cmd** (never Git Bash, where `/usr/bin/link.exe` shadows the MSVC linker).

```bash
pnpm install                  # install workspace dependencies
pnpm dev                      # run formatex-app in Tauri dev mode (hot reload)
pnpm dev:release              # run formatex-app in Tauri dev --release mode
pnpm test                     # run formatex-app unit tests (Vitest)
pnpm installer                # build formatex.exe (--no-bundle) + custom installer + LZMA2/BCJ pack
pnpm installer:pack           # repack custom installer without rebuilding formatex.exe (--skip-app)
pnpm version:check            # verify every version file in the repo matches
pnpm version:bump patch       # bump patch version everywhere (also: minor, major, or X.Y.Z)
pnpm core:build               # build @formatex/core
pnpm html:build               # build @formatex/html
pnpm typ:sync                 # sync formatex-typ assets
```

App-level verification gates (inside `formatex-app/`):
```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
cargo check --manifest-path src-tauri/Cargo.toml
```

---

## 3. Versioning & Release Workflow

1. **Always use `pnpm version:bump`** — never hand-edit version numbers in individual files.
   - `pnpm version:bump patch` / `minor` / `major` / `0.11.0` updates all synchronized files atomically:
     - `formatex-app/package.json`
     - `formatex-app/src-tauri/tauri.conf.json`
     - `formatex-app/src-tauri/Cargo.toml` & `Cargo.lock`
     - `formatex-installer/ui/installer.slint` & `src/main.rs`
   - Run `pnpm version:check` to confirm zero drift.
2. **GitHub Actions Release ([`.github/workflows/release.yml`](.github/workflows/release.yml)):**
   - Pushing to `main` with a bumped `tauri.conf.json` version creates a new GitHub Release `v<version>` and builds all platforms.
   - Pushing with `[build]`, `[build windows]`, `[build linux]`, or `[build android]` in the commit message rebuilds and replaces assets in the latest release without creating a new tag.
   - **Unified Release Artifacts (4 files):**
     - `Formatex_<version>_windows_x64-setup.exe` (custom Slint installer; no legacy NSIS/MSI)
     - `Formatex_<version>_linux_x64-setup.AppImage` (lightweight custom Slint installer; no legacy `.deb`/`.rpm`/130MB AppImage)
     - `Formatex_<version>_android_arm64-v8a.apk`
     - `Formatex_<version>_android_armeabi-v7a.apk`

---

## 4. Key Architecture & Runtime Conventions

- **Data & WebView storage (`com.formatex.org`):**
  - Windows: `%APPDATA%\com.formatex.org\` (documents, fonts, components, SQLite) and `%LOCALAPPDATA%\com.formatex.org\` (cache & WebView2).
  - Linux: `~/.local/share/com.formatex.org/` and `~/.cache/com.formatex.org/`.
  - Shared across all production installs regardless of install path; never deleted on uninstall unless the user completes the explicit two-step confirmation (`checkbox` + typing `DELETE`).
- **Desktop Open With & Single Instance:**
  - `tauri-plugin-single-instance` (desktop-only) ensures a second launch focuses the running window and hands off the CLI target via `open-launch-target` event (avoiding SQLite/WebView2 deadlocks).
  - Launching with a **`.md` file** (`src/lib/launchTarget.ts`): always creates a new blank internal project with the file copied as `main.md` and opens it.
  - Launching with a **folder**: opens the existing folder-backed project matching that path if present, otherwise creates a new folder-backed project and opens it.
- **Library Thumbnails (`src/lib/projectThumbnails.ts`):**
  - Compiled SVG first pages are rasterized once via `<canvas>` to crisp 2x WebP bitmaps (`420px` wide, PNG fallback) and persisted in IndexedDB (`formatex-thumbnails`), keyed by `${doc.id}:${doc.updatedAt}:${doc.mainFile}`.
  - Cache hits resolve immediately in parallel; only uncached/edited projects enter the sequential Typst compilation queue. The editor also seeds the cache right after compiling (`seedThumbnail`).
- **Engine files are read-only inside `formatex-app/`:** edit `formatex-typ/` (or `formatex-core/` / `formatex-pdf/` / `formatex-html/`) and run `engine:sync`.

---

## 5. Documentation Map & Strict Maintenance Rules

### Where to Look Before Starting Work

| If you are working on... | Read these docs first |
| :--- | :--- |
| Overall app layers, routing, state, persistence, i18n, theming | [`docs/architecture.md`](docs/architecture.md), [`docs/codebase-map.md`](docs/codebase-map.md) |
| Any UI / UX / layout / component change | [`docs/design-roles/AGENTS.md`](docs/design-roles/AGENTS.md), [`docs/design-roles/guidelines.md`](docs/design-roles/guidelines.md), [`docs/features/responsive-layout.md`](docs/features/responsive-layout.md) |
| Editor, visual editor, components, fonts, storage, icons, skill | The matching spec in [`docs/features/`](docs/features) |
| Architectural or cross-cutting decisions | [`docs/decisions/`](docs/decisions) (ADRs `0001`–`0014+`) |
| Task lifecycle, dependency changes, definition of done | [`docs/agent-workflow.md`](docs/agent-workflow.md), [`docs/tasks/todo.md`](docs/tasks/todo.md) |
| Typst template configs, tags, or components (`formatex-typ/`) | `formatex-typ/docs/doc_en.md`, `formatex-typ/docs/doc_fa.md`, and `formatex-app/src/lib/skill/` |
| Windows installer & packaging (`formatex-installer/`) | [`formatex-installer/Cargo.toml`](formatex-installer/Cargo.toml), [`formatex-installer/build.mjs`](formatex-installer/build.mjs), [`.github/workflows/release.yml`](.github/workflows/release.yml) |

### When and How to Update Docs

1. **English only** for all repository docs, ADRs, comments, and commit messages (except Persian user manuals like `doc_fa.md` and `fa.json` UI translations).
2. **Update docs in the same task — never leave them stale:**
   - **New or changed user-facing feature:** update (or create) the matching spec in `docs/features/<feature>.md` (include **Phone**, **Tablet**, and **Desktop** sections for app features).
   - **New module, folder, store, or command:** update `docs/codebase-map.md` (and `docs/architecture.md` if data flow or layers changed).
   - **Architectural / tech-stack / storage / IPC decision:** add a new numbered ADR `docs/decisions/NNNN-<slug>.md`. **ADRs are immutable** — never delete or overwrite an old ADR; supersede it with a higher-numbered ADR and mark the old one `Status: Superseded by ADR NNNN`.
   - **Performance investigation or benchmark:** add a dated report `docs/performance-YYYY-MM-DD.md` (or update the relevant performance doc).
   - **Completed or newly discovered follow-up work:** update `docs/tasks/todo.md` before finishing your session.
   - **Typst engine / component / config changes:** also update `formatex-typ/docs/doc_en.md`, `formatex-typ/docs/doc_fa.md`, and `formatex-app/src/lib/skill/` (if skill text needs updating).
3. **Document reality, not wishes:** keep planned work strictly in `docs/tasks/todo.md` or under an explicit `Planned` heading.
4. **Use relative links** so every Markdown link resolves from any checkout.
