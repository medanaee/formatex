# Task Board (`docs/tasks/todo.md`)

Update this file at the end of every session: tick what is done, add what you found.

- [x] Keep inline icons in their Markdown paragraph when the production schema declares them void. Verified both icon sentences from the demo in the rendered PDF.
- [x] Show component file tabs edge to edge with file-type icons and underline the selected file.

## Editor keys and Help menu (2026-12-05)

- [x] 0.10.4: empty or unclosed `$$` in prose no longer swallows the rest of the line or flips trailing Persian text LTR.
- [x] 0.10.3: select-all highlight no longer doubles on empty lines; copy / cut / paste of files and folders works between projects (app and folder, any combination).
- [x] 0.10.2: completion no longer freezes the editor on a stray quote where an attribute name should start (`<fig id="a" ">`); 0.10.1 dropped the scroll-width guard.
- [x] 0.10.0: touch selection and pinch zoom, per-side indent guides, template code direction, line-wrap toggle, mouse selection layer for mixed-direction lines, horizontal scroll-jump guard (no wrap), zip import limits.
- [x] Alt+9 / Alt+[ / Alt+] toggle ( ), [ ], { } around the selection; Ctrl+[ outdent and Ctrl+Shift+[ fold are unchanged (released in 0.9.1).
- [x] Left / Right arrows move in the order of the text, by the line's direction; Shift selects the same way.
- [x] Multiple selections: Ctrl+D next match, Alt+click adds a cursor.
- [x] Short English phrases in RTL lines are isolated and kept on one line.
- [x] Help menu: Keyboard shortcuts dialog (from `src/lib/shortcuts.ts`) and About dialog (logo, version, platform).
- [x] Researched known CodeMirror bidi bugs: RTL click position in Chromium (fixed in @codemirror/view 6.38.8 / 6.39.0, we use 6.43), typing after English at the end of a Persian line (fixed by the logical arrows, the author's suggestion), text inside `inline-block` (unsupported, avoided).
- [x] Current Find match: solid highlight with the background colour as text; Find centres the match and the editor scrolls past the end.
- [x] HTML outline: no border around the expand / collapse arrows.
- [x] Pelak alone one step heavier (Medium for regular, ExtraBold for bold) in the PDF and the HTML export, through the weights the font store lists; Pelak ExtraBold bundled. Covered by `cargo test --lib fonts`.
- [ ] Look at a Pelak PDF and exported HTML in the app, light-mode Find colours and the outline arrows.
- [ ] Check in the running app: the drawn selection across an English phrase in a wrapped Persian line (the browser pane was hidden, so it was not seen), and Alt+click on Linux desktops where Alt+drag moves windows.

## Active: PDF divider and list source mapping (2026-11-13)

- [x] Give Markdown thematic breaks their own preview block marker instead of assigning divider clicks to the preceding block.
- [x] Preserve the original text-node length and UTF-16 offset when inserting list-item markers after the first word, keeping subsequent word clicks aligned with their actual source.
- [x] Synchronize editor documentation, both user guides and the document-authoring skill; author syntax and divider styling are unchanged.
- [x] Verify divider navigation and list word offsets (Persian/ZWNJ, surrogate pairs, ordered/nested lists, rich text and includes), including unchanged glyph geometry with markers enabled/disabled: five targeted native PDF tests pass; full native suite passes 71 tests/five ignored.
- [x] App engine sync (43 packages/78 tags), standalone engine sync, TypeScript, lint, production build and `cargo check` pass. Frontend suite: 380 passed/two skipped, including bidirectional divider-marker regression. Existing nine lint warnings, build bundle/dynamic-import warnings and the `ComponentLibrary.source`/`save` dead-code warning remain.
- [ ] Rebuild/restart the running native app and verify actual PDF divider/list clicks in the GUI. Native test compilation consumed the updated embedded engine; no distributable rebuild or app restart was performed.

## Active: HTML viewer reading controls (2026-11-13)

- [x] Align selected/unselected appearance labels with equal flexible labels and reserved check slots.
- [x] Replace the first-heading/document-icon toolbar label with localized scroll progress, including compact phone percentage.
- [x] Replace partial IntersectionObserver batches with cached heading geometry, a stable explicit-navigation pin, and manual/find/source-navigation resumption.
- [x] Add regression coverage for dense headings, intermediate/bottom-clamped scroll, outline scrolling, keyboard resumption and preview layout patches.
- [x] Verified 380 frontend tests (one benchmark skipped), real HTML integration, typecheck/build and engine sync. Actual browser QA at 360/768/1280 px covers fa/en label alignment, 0–100% mobile progress without overflow, pinned outline destinations and manual-scroll resumption; no browser warnings/errors. Real Android device interaction remains separate.

## Active: Per-component HTML ownership and background assets (2026-11-13)

- [x] Documented the current limitation: most package `html.tsx` implementations delegate to central `renderBuiltin`; per-folder file presence does not establish per-component JSX ownership.
- [ ] Extract each built-in's actual JSX/behavior from `formatex-html/src/components.tsx` into its own package `html.tsx`, retaining shared helpers/context and testing behavior parity. `alert`, `box`, `badge`, `kbd`, `code`, `theorem`, `exercise`, `fig`, `grid` and `steps` own their JSX and have been removed from `renderBuiltin`. Standard Markdown blocks now follow the PDF options and feel in `formatex-html/src/markdown.tsx`. The other 38 packages still delegate to `renderBuiltin`.
- [x] Strengthened native provenance fixture to 120 repetitions across multiple PDF pages; full native gate: 69 passed/5 ignored.
- [x] Header background resolves through `context.background(path)` host assets; its data URL is emitted once via a root CSS variable. Final frontend: 379 passed/1 benchmark skipped, including real integration and offline artifact-size assertion below 2 MB; typecheck/build pass (`final-mapping-tests`, `final-mapping-typecheck`, `final-mapping-build` logs).

## Active: Bidirectional word provenance mapping (2026-11-12)

- [x] Recorded the scoped direct-provenance-first architecture and fallback boundaries in [ADR 0014](../decisions/0014-preview-word-source-geometry.md), editor docs and shared-core plan.
- [x] Implement/test preview-only PDF word annotations and native `PageMap.sources` extraction, internal-link filtering and `markers=0`/export absence.
- [x] Test shared text/source helpers and half-open UTF-16 ranges for ordinary text/rich descendants, wrapping/pages, repeated/includes and RTL/LTR.
- [x] Test direct clicks/reverse lookup and HTML DOM word-range scroll/highlight; retain fallback for raw code, math and generated labels without exact geometry.
- [x] Targeted native provenance: bilingual repeated-word UTF-16 starts, include files, generated origins and visual rows pass; glyph IDs/positions/advances match markers off/on (TextItem grouping differs).
- [x] Fallback tests cover ordered before/after context, distance and repeated RTL/LTR beyond 200 occurrences; PDF reverse lookup uses cached page/file intervals. Frontend: 379 passed/1 skipped including real integration; typecheck passes, lint retains nine existing warnings.
- [x] Native 69 passed/5 ignored, including unchanged actual user-link rectangles with provenance enabled; links/ref/a/def/custom Typst handlers retain bounded fallback.
- [x] Final provenance payload-compaction/UTF-16 recomputation rerun: 69 passed/5 ignored; final engine sync 43 packages/78 tags.
- [x] Actual IAB 360/768/1280 px fa/en light/dark viewer menus/outlines pass after theme-grid height correction. Independent React SSR shell root fixes React 418; fresh-query browser has zero errors/warnings.
- [x] Real mobile HTML word-range reveal/click returns the same word/file (offset 18059→18060) and highlights only the wrapped-row word. Frontend 379 passed/1 skipped including real integration/artifacts; typecheck/build pass, lint has nine existing warnings; PDF matrix 25 passed.
- [x] HTML README maps every src file and describes live CSS variables versus render-time context snapshots and optional styled Panel versus plain section.
- [ ] Complete named visual/platform gates; real-device phone/tablet interaction is separate from desktop/harness evidence.

## Active: Post-migration PDF/HTML regressions (2026-11-12)

- [x] Reproduced `window is not defined` in the real IAB browser worker using the app's Vite React configuration. React Fast Refresh injected a window preamble into renderer TSX; excluding `formatex-html` from Refresh makes the same functional harness succeed.
- [x] Shared parser no longer treats paired `ref`/`cite` as hardcoded void tags, preserving their custom body. Pandoc-style `[@key]` becomes semantic citation IR. Parser regression suite: 11 passed.
- [x] PDF nested Tailwind div realization now preserves child/source metadata and excludes internal metadata as flex items; equal flex-1 widths, pill rows and card layouts are corrected.
- [x] Confirmed paired custom-ref text in PDF/HTML, semantic citations outside protected code/math, explicit ordered-marker restart versus ordinary loose continuation, and lexical direction for refs/inline definitions. Demo English section explicitly overrides forced RTL with `<dir ltr>`; native direction regression passes and full demo visual compilation has no convergence warnings.
- [x] Synchronized EN/FA guides and authoring/developer notes for the confirmed regression behavior; app predev/prebuild/pretest/pretypecheck sync automatically.
- [x] Current regression gates: parser 11; native 68 passed/5 ignored; frontend 372 passed/2 skipped plus opt-in real Typst→IR→HTML integration 1 passed; typecheck/build pass with existing bundle-size warnings. Native flex geometry is identical with markers off/on; full-demo English/flex visual compile has no convergence warnings.
- [x] Final CLI PDF matrix: all 25 cases pass (24 desktop theme/feel plus `page=mobile-20-9`) with zero stderr/warnings; mobile PNG confirms equal-width cards/pills. Standalone/app sync succeeds: 43 packages/78 tags.
- [ ] Real Android UI and the full component/property matrix remain open; mobile CLI page format is not native Android interaction.

## Active: Shared Typst core with PDF/HTML backends (2026-11-12)

Starting from restored main `29c4d2a` on `codex/shared-core-renderers`; the prior user backup `586d41b` stays untouched. [ADR 0013](../decisions/0013-shared-typst-core-pdf-html.md) and [the detailed plan](shared-core-pdf-html-plan.md) describe the target and verified checkpoint. Pending gates remain separate from the landed parser/core/PDF fixture.

- [x] Recorded ownership, Typst-internal Rust/WASM pulldown-cmark parser, shared IR/settings/maps, separate PDF/HTML backends, shared folder packages and generated standalone assembly in the plan/ADR.
- [x] Built the core Rust/WASM pulldown-cmark parser; nine Rust tests pass covering Markdown/tags, protected code/math, Unicode/source paths and settings namespaces. Core `document.typ` evaluates mapped source and invokes the parser inside Typst; no JS Markdown parser.
- [x] Moved 43 shared packages / 78 schema tags to core with `typst.typ`, `html.tsx`, `manifest.toml`, `docs.json`, `schema.json` and `html.css`; generated core+pdf assembly through `formatex-typ/tools/sync.mjs` and `core/tools/assemble.mjs`.
- [x] Direct PDF IR adapter and new normal `main.typ` path compile the full demo with includes/nesting: 261 root nodes, three source files, 903,229-byte PDF and zero errors, without cmarker in this normal path. This initial PDF fixture does not alone certify full component/property parity.
- [x] One-file bundle embeds parser WASM, JSON contracts and dark syntax theme; modular/bundled demo, isolated custom six-file package and relocated standalone tooling checks pass. Local tools consume the synced snapshot; sync builds core WASM first. Complete property parity remains open.
- [x] App direct core+pdf+html `engine:sync` and native `cargo check` pass. The core config template and four Markdown front matters use the `typ` namespace; root paged keys and incorrectly scoped HTML copy-button settings are rejected.
- [x] Updated app-generated EN/FA authoring/building instructions to six-file folder packages, separate schema/docs JSON, per-backend implementations, front-matter folder paths and shared/html/typ settings. Focused skill-generator tests: 19 passed; public language/level and kit-name APIs preserved.
- [x] Real IAB browser-worker large-IR/custom-TSX/manifest rendering succeeds without errors/warnings after browser-compatible `smol-toml` switch; final native gate: 66 passed/5 ignored.
- [x] Final rerun after smol-toml/bytes/index: frontend 373/373 (real integration and benchmark), production build with no Node externalization warnings, native 66 passed/5 ignored and latest 24 PDF combinations. Final bundled demo and relocated/isolated custom-package paths compile.
- [x] Shared-core app integration gates: frontend 373 passed (including real demo SVG/assets and large HTML benchmark), native 66 passed/5 ignored, typecheck and production build pass; lint has nine existing warnings.
- [x] Recorded repeated core/HTML benchmarks, 24 PDF theme/feel builds, mobile compilation, selected PDF visual inspection and 360/768/1280 px browser checks in [the current report](../shared-core-performance-2026-11-12.md).
- [ ] Complete every component-property/map/diagnostic/export fixture and real Android native clipboard/selection/interactive UI validation; aggregate integration tests do not close these gates.
- [x] Recorded reproducible baseline and repeated shared-core/HTML stage timings; broader syntax/component/layout/map fixture coverage remains a separate gate.
- [ ] Extend parser/core source-range/diagnostic fixtures and verify the embedded app host path; the nine Rust tests and Typst full-demo compilation are verified separately above.
- [ ] Complete the full core preparation/semantics/provenance and settings precedence/domain fixture matrix; implementation and named parser/integration fixtures pass.
- [ ] Complete shared-package behavior/user front-matter folder loading and every renderer availability case; the physical 43-package move is verified above.
- [ ] Complete PDF IR property parity; isolated `one.typ` with embedded WASM/external document inputs is verified; the direct demo adapter and generated core+pdf source assembly are verified above.
- [ ] Complete property-level HTML/SVG/font/math/cache fixture coverage; independent React/TSX/Tailwind/shadcn rendering and real demo SVG/assets integration are implemented and verified.
- [ ] Complete exact bidirectional preview-map, Markdown diagnostic and stale-result fixtures; direct app core/pdf/html sync and named integration gates pass.
- [ ] Complete clean-export/semantic-link/HTML page-value diagnostic matrix, including assertions against private source/map/preview-IPC payloads; named offline full-demo asset integration passes.
- [ ] Complete remaining property/map/export/platform gates beyond the named passing frontend/native/standalone/visual benchmarks; real Android native interactive UI remains unverified.
- [x] Synchronized EN/FA renderer checkpoints and authoring/developer skills for the verified Typst/WASM/core/PDF/package source ownership.
- [ ] Continue guide/skill synchronization as remaining configuration/HTML/app/map/export/bundle contracts land; do not publish pending APIs as completed support.

## HTML math bundle, font matching and native structures (2026-11-11)

- [x] Added `[html] math = native | katex` to the configuration schema and documented the CLI override and Export HTML choice.
- [x] KaTeX assets are bundled offline from `src/html/katex.assets.json` by `tools/bundle-katex.mjs`; measured generated payload is 456,963 bytes versus 664,415 bytes raw (about 31% smaller). The bundle is emitted only when KaTeX math markers occur. This compares asset sizes, not runtime speed.
- [x] The asynchronous math renderer exposes `window.__fxMathReady`; iframe paint reporting waits for mathematical layout on initial load and live content updates.
- [x] HTML font embedding tries the exact requested family before aliases and registers alias fallbacks under the requested CSS name; CMU Serif is not forced into every page and New Computer Modern is not duplicated under an unconditional CMU alias.
- [x] Fixed omitted CMU Serif weight-500 regular faces with independent nearest-weight selection per style; added browser-compatible HTML-only NewCM quadratic assets and their fontTools generator/notices, preserving original PDF fonts. Browser font-load checks pass for NewCM and CMU Serif.
- [x] Corrected the guides' outdated claim that steps and compare use a picture fallback; documented component-owned HTML/CSS handlers and the retained Typst SVG graphics path.
- [x] Added native HTML for cover, docheader, paragraph, letter, tree, exercise/choices/answers and collected todos. Existing native handlers now preserve comparison, chat, progress, definition links, LCS diffs, responsive grid, steps, image/figure sizing and code line-number/highlight behavior. Counters/digits/lists/citations/bibliography remain native content. The demo compiles with KaTeX through the CLI; charts, CeTZ, Lilaq and arbitrary Typst graphics intentionally retain Typst SVG output.
- [ ] Visually verify the expanded native component set, compact spacing, nested content and cover rendering on phone/tablet/desktop in both languages and light/dark themes.
- [x] Recorded the measured size and QA checkpoint in [HTML export improvements](../html-export-improvements-2026-11-11.md): 25 KaTeX formulas with zero errors and live re-rendering, three numbered equation references, full native footnotes, phone layout/cover/code highlights and feel/font checks; 24 PDF combinations plus mobile compile.
- [x] Visually inspected five PDF cover renders (paper formal/standard/friendly, midnight standard and mobile) without overlap/clipping. Inline textual `<typ>` now retains native selectable headings/styled text; source/vector code keeps SVG frames. Added explicit HTML spacing/page-break/rule behavior and corrected comparison markers/grid spans/alignment.
- [ ] Complete final automated reruns and 768/1280 px browser checks after the latest changes; real Android interaction/performance remains a separate check. The report distinguishes checkpoint test counts from final approval.

## List boundary detection and numbering restart (2026-11-11)

- [x] Implemented list separation in `list-attrs.typ` when a numbered list restarts (e.g. `1.` / `0.` / `۱.` / `١.`) after one or more blank lines, or when any list follows two or more blank lines.
- [x] Emitted `<!--raw-typst #none -->` between consecutive unstyled lists so CommonMark and Typst generate separate lists with fresh numbering.
- [x] Synchronized `listSplit.ts` in the app editor and added test coverage (`listSplit.test.ts`).
- [x] Verified in Rust unit tests (`compile_benchmark.rs`), Vitest (360 passed), HTML output, and visual PDF/SVG layout (rendering `۱. مختار`, `۲. بیست سال`, gap, `۱. nigg`).

## Cover as a body component (2026-11-10)

- [ ] Verify `<cover>` at its body position with optional Markdown information, explicit/`{{ }}` attributes, frame off by default and contextual direction (including surrounding `<dir>`).
- [ ] Verify one standalone PDF cover page without header/footer/number, one column and next body page 1; native HTML keeps effective A4/custom/mobile page height and internally scrolls extra information.
- [x] Migrated the actual English/Persian guide covers to body tags and documented the breaking migration from cover front matter/config/CLI switches; synchronized authoring/developer skills and generated writing guidance. Metadata remains top-level only, with no cover fallback.
- [x] Migrated `docs/vars-example.md` to a body cover with explicit variable/metadata attributes, and clarified current/final page-counter placeholders when a cover resets numbering in the middle of a document.
- [ ] Complete engine/app schema, native compile, HTML/browser and PDF appearance checks for the new tag. Old cover settings have no effect; callers must migrate fields to attributes and explicitly enable a frame when needed.

## Editor navigation, source search and native HTML settings (2026-11-10)

- [x] Implemented the fixed 2 px/line virtual minimap with source-scroll following and wheel/click/drag navigation. Browser source checks on 4500 lines at 1280/768 px report no sticky/minimap overlap; a 9000 px miniature scale is preserved against a 558 px viewport, and the map is removed at 360 px.
- [x] Implemented the first Search format-bar icon and shared Ctrl / Cmd + F translated, touch-sized shadcn panel on all text kinds, including Raw Typst: next/previous, case, regex, whole-word and optional replace. Browser source Find at 360 px selects `Line 3333`.
- [x] Implemented the HTML toolbar Find magnifier and Ctrl / Cmd + F: literal case-insensitive matches across text nodes, next/previous, localized count, Enter / Shift + Enter / Escape, and refreshed results after live content updates; excludes script/style text and copy controls. Six HTML browser cases pass, with localized `1/1` or `۱/۱` and one highlighted match.
- [x] Implemented native HTML merged direction across main/list/table/quote/alert wrappers, paragraph justification/spacing, table head/body alignment, heading look relative to the top outlined heading, and global/local list styles with text markers; PDF-only list guides are excluded. Native configuration regression passes forced RTL, front-matter auto, spacing, lists and tables.
- [x] Implemented transparent square selected sidebar/rail rows with an accent border. Frontend: 358 tests, typecheck/build pass; lint has nine existing warnings. Final HTML browser checks, complete Rust/PDF matrix and real-device verification are recorded separately below; historical measurements remain unchanged.

## Live HTML optimization implementation (2026-11-10)

- [x] Applied production engine preprocessing optimizations with unchanged authoring syntax; synchronized both guides and authoring skill. The final PDF/example matrix passed below.
- [x] Implemented retained HTML worlds, a single-flight/latest-only scheduler with 120–250 ms adaptive debounce, and skipping hidden paged builds in HTML mode (refresh pages when returning).
- [x] Implemented cached reusable preview font CSS; standalone Export keeps subset embedding.
- [x] Implemented persistent sandboxed iframe content updates through a validated token/source handshake; preserve scroll/viewer/font state for ordinary edits and reload on viewer-signature changes, custom main scripts or Raw Typst without `main.fx-doc`.
- [x] Full Rust rerun: 57 passed, zero failed, six ignored; `cargo check` passed. All 24 PDF theme/feel demo builds plus mobile passed; page 5 was visually checked in paper formal/standard/friendly, midnight standard and mobile, with readable content, square formal styling and no clipping.
- [x] Six HTML browser cases pass (English/paper and Persian/dracula at target 360/768/1280 px, actual 360/769/1281). Patches preserve toolbar/font nodes, scroll 500, zoom 1.1 and refreshed copy/outline controls; wrong-token traffic is ignored. Iframe patch/paint measured 115.4–174.0 ms, excluding native compilation and Tauri IPC; see [the improvement report](../performance-improvements-2026-11-10.md).
- [x] Final native release benchmark after other Cargo/PDF builds finished: live HTML warm edits 325.3–462.5 ms, median 363.2 ms versus historical 2537.8 ms (6.99× faster); warm font CSS omitted and cache work 0.0246–0.0313 ms. Paged-edit median 584.6 ms. Regex-control rerun passes byte-identical output, warm median 1261.0 → 271.2 ms. See [the improvement report](../performance-improvements-2026-11-10.md); browser and native timings are separate, not a measured end-to-end sum.
- [ ] Measure real Android hardware interaction/performance and the full Tauri IPC-to-WebView end-to-end path. These are not established by native or browser-harness checks.

## Large-document preview profiling (2026-11-10)

- [x] Added opt-in native release benchmarks and per-stage HTML timing logs. Measured a 196,716-byte bilingual fixture (24,116 words, 62 pages), paged changed-page rendering, HTML with/without fonts and retained-World controls; see [measurement report](../performance-2026-11-10.md).
- [x] Traced a retained-World HTML edit: inline regex construction in `mark-lines.typ:48` accounts for about 62% of compile time. An in-memory-only regex-hoist control reduces median warm edit compilation from 1201 to 264 ms with byte-identical HTML.
- [x] All three diagnostic runs passed; release Rust library tests: 55 passed, 6 ignored; `cargo check` and `git diff --check` passed. Frontend code was unchanged in this profiling task.
- [x] Applied the regex optimization in the production engine and synchronized both guides and authoring skill; implementation verification is tracked in the sections above.
- [x] Implemented reusable/coalesced HTML builds, avoidance of hidden paged builds and adaptive preview delay. Remaining WebView/IPC end-to-end and Android hardware measurements are tracked above; the historical profiling numbers remain unchanged.

## Android clipboard, selection and viewer language (2026-11-10)

- [x] HTML preview/export controls follow the app language through `uiLang` / `html-ui-lang`, independently of the document language; synchronized English/Persian guides and authoring skill.
- [x] Native text clipboard for editor and text-field menus through the official clipboard-manager plugin, with read-text / write-text permissions only ([ADR 0011](../decisions/0011-native-text-clipboard.md)).
- [x] Hidden project directories match the existing filesystem scopes (`requireLiteralLeadingDot = false`), avoiding Android `forbidden path` on `.cache` without expanding the allowed roots.
- [x] Touch selection is explicit, starts after the menu releases focus and uses native multiline selection without CodeMirror's drawn layer; the menu's long-press timer is disabled while native handles are active.
- [x] Aligned whitespace in the Rust HTML CSS registry output with the engine generator, found by the full Rust test suite.
- [x] Verification: frontend typecheck/build pass; lint passes with nine existing warnings; 344 frontend tests pass (13 new regression cases), `cargo check` passes, and Rust library tests pass (55 passed, 3 ignored). Compiled Persian-document/English-controls and English-document/Persian-copy-controls HTML and executed their scripts in happy-dom, including with all viewer panels off. Real-device Android and visual viewport checks remain pending.
- [ ] Verify on an Android device: a tap places the cursor; hold opens the menu without an automatic word selection; Select text starts native handles after the menu closes and they DRAG across wrapped and separate lines (reported not moving in Chrome on a phone); collapse and select again, cut/copy/paste text; reopen a project containing `.cache`; HTML controls follow both app languages.

## Done: Skeleton (M0)

- [x] Tauri v2 + React 19 + Vite + Tailwind v4 + shadcn/ui project, same stack as Docium
- [x] Design tokens (OKLCH), light / dark / system theme with no first-paint flash
- [x] i18n `fa` + `en`, typed keys, locale parity test, direction sync
- [x] Platform abstraction (`android | ios | desktop | web`), form factor (`phone | tablet | desktop`)
- [x] Responsive shell: bottom nav, icon rail, collapsible sidebar; safe areas
- [x] TanStack Router (memory history in app, browser history on web), Android back button
- [x] SQLite storage behind `Repository`, migrations, write queue, web fallback, tests on real SQLite
- [x] Library page (create, open, delete), editor placeholder, settings
- [x] Tauri Rust side, capabilities, icons, Android project generation verified, CI workflow
- [x] AGENTS.md, docs, step-by-step playbook

## Done: Editor (M1)

- [x] Native Typst engine in Rust: embedded engine, `World`, packages, fonts, `compile_project`, `export_pdf` ([ADR 0005](../decisions/0005-native-typst-engine.md)); a Rust test compiles the starter project end to end
- [x] Editor environment (fullscreen route): CodeMirror 6, Markdown + TOML, per-line RTL / LTR, theme from CSS variables
- [x] Autocomplete from `engine/tags.json`: tags, attributes, values, project files, closing tags, `{...}` options (33 tests)
- [x] Live SVG preview with problems list (click jumps to the line), last good pages kept
- [x] Project files: folder per project, Overleaf-style file tree, upload, rename, delete, main file, reserved engine names
- [x] Project settings: the gear opens `config.toml` in the editor (the old settings dialog is gone; a key is reset with its reset button)
- [x] PDF export through the Save dialog
- [x] Fonts: system fonts on desktop, imported fonts (Android and any OS), Settings → Fonts
- [x] App icons: desktop / iOS / favicon from `icon.png`, Android adaptive icon from `maskable.png` (`npm run icons`)
- [x] Compact & minimal design rules with measurable values ([guidelines §1](../design-roles/guidelines.md))

## Done: Editing tools (M1c)

- [x] Undo / redo buttons (per-file history) and a format bar: bold, italic, strikethrough, code, headings, lists, quote, link, table, code block, insert tag
- [x] File tree: multi-select (Ctrl / Shift), drag and drop (move, copy with Ctrl / Alt, files from the computer), copy / cut / paste, multi-delete, keyboard shortcuts
- [x] Autocomplete respects child rules: scoped tags only inside their parent; tags that take only child tags offer only those
- [x] Preview: kept per-project Typst world, compile from unsaved text, only changed pages sent, stable images (no jump to page 1)

## Done: Visual editor (M1d)

- [x] Source / Visual switch: live preview of Markdown, tags as chips and tinted blocks, headings, tables, KaTeX math ([features/visual-editor.md](../features/visual-editor.md))
- [x] Settings popover generated from the schema for tags, headings and tables; every change is written into the source
- [x] Side panel tabs Files / Tags; tag tiles (icon + name) that drag into the editor or insert on click
- [x] Resizable panels with drag handles (mouse, touch, keyboard), sizes remembered, right-to-left aware

## Done: Settings schema and editor text (M1f)

- [x] Autocomplete for `config.toml` and the YAML front matter, from a schema defined in the engine (`src/lib/config-schema.typ`, exported as `config`)
- [x] Editor direction button (automatic / RTL / LTR) and Vazir Code as the Persian font of the editor

## Next: Visual editor, part two (M1e)

- [ ] Validate `config.toml` and front matter against the config schema (unknown keys, wrong values) and show the problems
- [ ] A form view for `config.toml` and the front matter generated from the same schema

- [ ] Gears for lists, equations and spans; images drawn in the visual view; a form to insert a tag with its attributes from the palette
- [ ] Edit a table's cells in place (add / remove rows and columns, align)
- [ ] Per-tag icons for custom components (an `icon` entry in the schema) and tile groups / favourites
- [ ] Draw only the visible part of very large documents
- [ ] Verify drag and drop of tiles and files inside the real Tauri window

## Next: Editor polish (M1b)

- [ ] Multi-select on touch screens (long-press to select, then the menu acts on all)
- [ ] Undo / redo for file operations (rename, move, delete) as well as text
- [ ] Format bar: tag-specific tools (insert alert, box, figure with a form)
- [ ] Confirm drag and drop of files from the computer inside the real Tauri window (verified in the browser only)

- [ ] Check the font licenses (Font Awesome Pro, IRANSansX) before bundling any font; the app currently bundles none
- [ ] Android: compile the typst crates for `aarch64-linux-android` and test the preview on a device (memory, speed, `/system/fonts`); not verified yet
- [ ] Release-build timings of the first and later compilations on desktop and Android; decide whether a persistent `World` per project is needed
- [ ] Offline first run: ship the engine's Typst packages (`cmarker`, `mitex`, `cetz`, `lilaq`, `mmdr`, ...) with the app instead of downloading them
- [ ] Preview: zoom, page jump, scroll sync with the cursor; export of a page range
- [ ] Editor: tag hover docs, attribute validation (squiggles) from the schema, front-matter and `config.toml` key completion (needs a schema for them in the engine)
- [ ] Drag and drop of files onto the file tree; image paste
- [ ] Android: share sheet after export (the Save dialog is used today)
- [x] (done: `formatex-typ/tools/*.mjs`) Move `../tools/*.ps1` (registry generation, schema export, bundle) to something cross-platform; `engine:sync` already regenerates the schema with the `typst` CLI when it is installed
- [ ] Move `.github/workflows/ci.yml` to the repository root (GitHub reads only the root `.github`) with `working-directory: formatex-app`, and cache `src-tauri/target`

## Done: Components (M2)

- [x] Component library in Rust: built-in + user components, copy-on-write edit of built-ins, enable / disable, manifest with origins ([ADR 0007](../decisions/0007-component-library.md))
- [x] Registry generated by the app (port of `gen-registry.mjs`), checked equal to the engine's own; invalid components are left out and reported
- [x] Schema computed from the engine's `tools/schema.typ` and fed to autocomplete: new tags are completed as soon as the file is saved
- [x] Components screen: list, Typst editor, new from a template, revert, delete, problems with jump to line

## Next: Components, part two (M2b)

- [ ] Component store: manifest format, server API, install / update / remove, review or signing, dependencies between components (origin `store` is already recorded)
- [ ] Import / export a component or a set as a file (share without a store)
- [ ] Visual builder for simple tags (alias of an existing tag with preset attributes, attribute table) that writes the Typst
- [ ] Live preview of a component inside the Components screen (render a sample use)
- [ ] Hover docs for tags and attributes; squiggles for unknown attributes in documents
- [ ] Check that tag-function bodies work (run each component's example, if it declares one)
- [ ] Check whether `../src/preprocess/` depends on a fixed list of tag names

## Next: Platform (M3)

- [ ] Android: test on a real device (WebView version, keyboard / IME with Persian, file access)
- [ ] Android back button closes dialogs / drawers first (overlay stack in `androidBack.ts`)
- [ ] Web build: SQLite-WASM on OPFS behind `Repository`; deploy target; PWA decision
- [ ] CSP: replace `"csp": null` in `tauri.conf.json` with a real policy
- [ ] Code signing / notarization secrets in CI; Android release signing
- [ ] iOS (optional): `tauri ios init` on a Mac, test

## Editor round (done, not yet tested in the native app)

- [x] Preview: links (external via `tauri-plugin-opener`, internal jump) and click-to-source from compiler maps (`src-tauri/src/links.rs`, `sourceLookup.ts`)
- [x] Sidebar: Outline tab; sticky headings (3 levels) and minimap in the editor; themes are a global Settings section (stored in app settings, appended to config.toml at compile time)
- [x] Visual editor: bare attributes (`<align center>`, schema `bare: true`), gear on lists and fenced code, length number + unit fields, color field with presets and picker, hex swatches in the text
- [x] `config.toml` visual settings screen (`ConfigPanel`); custom themes in the engine (`[themes.<name>]`, `src/core.typ`)
- [x] Settings sections in the side bar, compact nav / toolbar / title bar, editable project title, colored logo
- [ ] Click-to-source is heuristic (text search); check long documents and repeated phrases
- [ ] The minimap and sticky headings are not adapted for RTL scrollbars on every platform

## Source to preview (done, not yet tested by hand in the native app)

- [x] Preview follows the typing: after the build that follows an edit it scrolls to the cursor's line; waits out builds, pauses 4 s after a manual scroll, toggle in the preview bar (`previewFollow`) ([ADR 0008](../decisions/0008-source-to-preview-mapping.md), `previewLookup.ts`, `followTyping.ts`, 11 tests)
- [x] Editor menu: **Go to here in preview** (scrolls and marks the line; brings the preview up on a narrow screen or when its panel is hidden)
- [ ] Heuristic (text search): check long documents, repeated phrases, tables and figures in the native app; text that Typst changes (numbering, hyphenation across runs) does not match
- [ ] A line with no words (image, bare tag) goes to the nearest line with text; the engine could carry Markdown positions to the layout for an exact mapping
- [x] Exact mapping to the block, both directions ([ADR 0009](../decisions/0009-exact-source-mapping.md) stage 1): invisible `fx-mark` markers from `mark-lines.typ` (preview builds only), reported by `links.rs`, used by `markerLookup.ts` for the menu, following and clicks (a click opens the right `<include>`d file); text search only inside the block. Layout checked on `doc_en.md` / `doc_fa.md` with and without markers
- [x] A click on the preview goes to the clicked word inside a paragraph (column from the x inside the run, reversed for RTL; `sourcePlaceAt`, `normalizeWithMap`); exact words from glyph advances in `links.rs` are not done
- [ ] Try the markers by hand in `tauri:dev` on a long multi-file document (click, right-click menu, typing); look for blocks without markers (tables inside tags, nested lists, `<steps>` and other components) and for a layout change in a component of the library
- [ ] ADR 0009 stage 2: a source map in the Markdown to Typst conversion (cmarker returns only a string that is `eval`ed, so it cannot carry positions; it would have to be forked or replaced)

## Library round (done, not yet tested in the native app)

- [x] Own context menus everywhere (editor, library cards, text fields); the browser menu never shows (`TextFieldMenu`, `EditorContextMenu`, `ui/context-menu.tsx`)
- [x] Library: folders (migration 3), copy / cut / paste, duplicate, drag and drop onto folders and the path bar, three-dot menu, first-page thumbnails (`project_preview` command, `projectThumbnails.ts`)
- [ ] Thumbnails are typeset one at a time and kept in memory only; consider caching them on disk
- [ ] Drag and drop is mouse-only; touch uses cut / paste

## Themes through the engine (done)

- [x] The user's themes (app settings) are handed to Rust (`themes_set`), which writes `<app data>/themes.json` and serves a generated `src/themes.typ` (built-in + user themes); the schema carries `themes` and the values of `theme`, so autocomplete and selects need no special case (`src-tauri/src/themes.rs`, `components.rs`)
- [x] Removed: the `config.toml` injection at compile time and `engine/themes.json`
- [ ] Not tested in the running app yet (the Rust test covers schema + compile)

## ZIP and Android

- [x] Export a project as ZIP (card menu) and import one (header, background menu): `lib/projects/zip.ts`, `fflate`; unsafe paths and engine paths are dropped, size limits
- [x] Android full screen (status and navigation bars hidden, swipe shows them): `scripts/android-immersive.mjs`, run by `npm run android:patch` and by the release workflow
- [ ] Android file access (picker, save dialog, content:// URIs) still needs a real-device test

## Editor fixes round (done, needs a check on a phone)

- [x] Edit / Preview on a narrow screen: both stay mounted, so each keeps its scroll, cursor and undo history
- [x] `<code>` followed at once by a fence works (engine step `code-tag-spacing.typ`); the wrap gear writes blank lines
- [x] New projects no longer start with `dir: auto` in the front matter (it overrode `dir` of config.toml)
- [x] The tag palette drags again (a `preventDefault` on mousedown stopped it)
- [x] Touch: "Select text" item in the editor menu (a long press opens the menu, the item selects the word); library cards: a long press then a move drags, a long press alone opens the menu (`useTouchDrag.ts`)
- [x] Sticky headings are a real panel (text starts below it), with level icons, compact
- [x] The front matter is a settings panel in the visual editor (`SettingsForm`, `yamlEdit.ts`, `FrontMatterPanel`), the same form as config.toml
- [ ] Not tried on a real phone: touch selection, touch drag in the library

## Editable tables (done)

- [x] Tables of the visual editor are edited in place (`tableEditor.ts`): type in a cell, Tab / Enter move, Tab in the last cell adds a row, a bar adds / removes rows and columns at the cell, plus strips after the last row and column; every change is written back as an aligned GFM table (`markdownTable.ts`)
- [ ] Not tried by touch; `contenteditable="plaintext-only"` needs a current WebView (Chrome 105+)

## Code files in the project (done, not yet tried in the native app)

- [x] `.py` and other source files (`CODE_EXTENSIONS` in `paths.ts`: Python, JS / TS, C family, Java, Go, Rust, shell, SQL, CSS, XML, and more, plus `Dockerfile` / `Makefile`) are file kind `code`: listed with a code icon, opened as text in the editor (always left-to-right) with that language's colors from `@codemirror/legacy-modes` (`codeLanguages.ts`), uploadable, and kept as text in ZIP import
- [ ] Languages without a mode there (for example `.php`, `.vb`, `.asm`, `.tex`, `.log`, `.bat`) open as plain text

## Library views (done, checked in a browser, not yet in the native app)

- [x] The library has three views, chosen with a switch in the header (setting `libraryView`, kept between runs): the cards, a full-width **table** of the folder being shown (name, items, updated; the first row `..` goes up one folder and takes drops), and a **tree** (every folder from the top, opened and closed in place like the editor's file tree; its header is the top level to drop on). Rows have the same menu, drag and drop (mouse and finger) as the cards
- [ ] Not tried by touch; the tree's opened folders are forgotten when the page is left

## Overridden settings (done, tests pass; not yet tried by hand in the native app)

- [x] A config.toml key that the main file's front matter also sets gets a blue info icon in the visual editor and in the code editor's gutter, with a popover (the document's value, jump to its line); pure logic in `overrides.ts` (9 tests)
- [ ] Also compare with the front matter of the file being edited when it is not the main file (config.toml is the only file with the marks today, so nothing to compare yet)

## Main file from config.toml (done, checked in a browser, not yet in the native app)

- [x] The file a project typesets is the `source` of its `config.toml`, always (`useEditorStore.resolveMain`, `configSource.ts`); the library's stored `mainFile` is only a copy. A missing `source` or a file that does not exist is an error at that line of `config.toml`, with no fallback to `main.md`; the file tree stars the file `source` names; "Set as main file", a rename or a move of the main file, and a ZIP import write the line
- [ ] The Rust commands still take the main file as an argument (they are given what config.toml names); they could read it themselves

## Folder projects (done, tests pass; not yet tried by hand in the native app)

- [x] `documents.location` + `FolderProjectFs` (`.formatex/config.toml`), `project_set_root` in Rust (scope + compiler), Rust test; [ADR 0010](../decisions/0010-project-in-a-user-folder.md)
- [x] New-project dialog: in the app / in a folder (an existing folder is opened; `.formatex` is created with the chosen main file)
- [x] File menu: move to a folder (conflicts: replace / skip / keep both), move to the app (tick the files), show the folder; library badge; lost-folder screen
- [ ] Watch the folder for changes made outside the app
- [ ] Android (SAF) and web (File System Access API) folders
- [ ] A recent-folders list / "Open folder" shortcut outside the new-project dialog

## File icons (done)

- [x] The file tree uses the Material Icon Theme icons (the set VS Code users know) by extension, name and folder name; only the ~70 SVGs the app needs are copied (no dependency), `.formatex` keeps the Formatex mark

## PDF viewer (done, not yet tried with a real PDF in the native app)

- [x] `.pdf` files open in the editor area with pdf.js (`pdfjs-dist`, loaded on demand): lazy-drawn pages, previous / next, page box, zoom, fit width
- [ ] Text selection and search inside the PDF

## CI / release

- [x] `.github/workflows/ci.yml` and `release.yml`: a release is built when the version in `tauri.conf.json` goes up, or the latest release is rebuilt when a commit message has `[build]`
- [ ] Not run yet: push to GitHub and watch the first run; set the Android secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`)
- [ ] Desktop signing / notarization secrets

## Known issues

- None yet.

## Title bar panels and menus
- [x] The title bar (desktop app) switches the side panel, the editor and the preview on and off; the last of editor / preview cannot be hidden; hidden panels stay mounted (history and scroll kept). A narrow window: the switches change the tab / open the files
- [x] File / Edit / View menus after the app name (settings, export, close; undo, clipboard, find; panels, visual editor, zoom); on the web they sit in the editor toolbar
- [x] Preview toolbar: page number box with previous / next, zoom out / in / fit, Ctrl+wheel zoom (stored)
- [x] Sticky headings never showed: the layout was read inside an update (threw); now read in the measure phase
- [x] Selecting Persian text in a left-to-right editor: the editor now knows about the isolated runs (`bidiIsolatedRanges`), so clicks and drags land where the browser drew the text
- [x] Menus (context, File / Edit / View) are frosted glass; the editor is its own stacking context, so its sticky panel (z-index 300) no longer paints over menus
- [x] Preview click to source: runs are searched in the whole text (over line breaks), repeats are settled by the neighbouring runs, then by position
- [ ] The click-to-source change is only unit-tested: try it in the desktop app on a document with repeated phrases
- [x] Preview zoom: the number opens a menu (fit width, fit page, 50-300%); steps (+/-, Ctrl+wheel) start from the size shown, also out of a fit mode
- [x] Problems in the user's text carry their line, from the code that finds them: every file is marked when it is read (`formatex-typ/src/preprocess/mark-lines.typ`: `_at` in tags, `md-at` in `{...}` lines, a `check-label` before `[text](#id)`), and the asserts of `wrap-tags`, tables, lists, headings, the components and `<ref>` / `<a>` say `@path:line message`; `compile.rs` reads that mark into the diagnostic's path and line (and drops Typst's own placeless duplicate of a missing label)
- [x] More lines: colors and lengths (`parse-length` / `resolve-color` / `pick-hue` / `chart-number` take `attrs:`), `<div>` tailwind classes (`at:`), mermaid options (the fence line is marked), `[text]{...}` spans, settings in config.toml and the front matter (`setting-at` finds the key's line in the front matter, else in config.toml), and an id defined twice for `[text](#id)`
- [ ] Still without a line: Typst's own `label occurs multiple times` for tags that are not `[text](#id)`, values given only as `--input`, a cell of a `<chart>` table (the `<chart>` line is given), and a new assert in a helper must take `attrs:` / `at:` like the others
- [x] `formatex-typ/src/kit.typ`: one import for a component (the prelude and every helper library); all built-in components, the new-component template and the docs use it. A name defined in two libraries would silently win by order: keep them distinct

## Skill for AI agents
- [x] Every engine component exports `<name>-docs` (what it is for in en and fa, key rules, an example): written for all 38 components in `formatex-typ/components/`; `gen-registry.mjs` requires it, `tools/schema.typ` checks it and exports `components` (tags + docs) in `tags.json`; the registry of `components.rs` generates the same lines (tested against the engine's own)
- [x] Skill page (`/skill`, side bar): size (minimal / compact / standard / full, with token counts), language (en / fa / both), the components to include, copy and download `SKILL.md`; `src/lib/skill/` generator and fixed text, tested
- [x] The new-component template writes a `-docs` starter
- [ ] Try the page in the desktop app (schema from `engine_schema`, so a user's own component with docs appears; `saveBytes` dialog) and read a generated skill with a real agent
- [ ] The docs of a user's component are only as good as the user writes them: no check beyond "the file loads"

## Page sizes and project components
- [x] Page sizes in the engine: `desktop-*` and `mobile-*` names, `custom` with `page-width` / `page-height` (a `length` field in the settings form); a custom page under 120 mm gets the phone rules (one column, own margins, no header center); `a4` / `mobile` still work
- [x] Skill page: two sections (writing documents, building components), each on / off with its own size and language; the `both` language is gone; `buildText.ts` and a test that the documented kit names exist in the engine
- [x] Components of one project: the `components` setting lists `.typ` files (any number of tags per file, any name); `local-components.typ` in the engine loads them, `project_schema` gives autocomplete, `convert_all` shows an error in both files
- [ ] Try in the desktop app: a project with `components`, autocomplete for a tag with a schema, an error raised in a component (two diagnostics), the Skill page's building section
- [x] The settings form has a Components section (config.toml and front matter): list, tags of each file, add from the project's `.typ` files, remove, missing-file warning
- [x] The file tree creates and renames in place (an inline field in the row), as in VS Code; only delete asks
- [ ] Try in the desktop app: new file / folder / rename in the tree (focus after the menu closes, a phone), and the Components section
- [x] The cursor entering an attribute value opens the list of its values to switch to (`completeValue`)
- [x] Project kinds: Formatex or Raw Typst ([features/project-kinds.md](../features/project-kinds.md)): `kind` in the library, a plain Typst compile (no engine), the new-project dialog with the kind, the switch from the library and the File menu
- [x] ZIP export / import keep the project kind (manifest `kind`), and a plain Typst import keeps `main.typ` and `src/`
- [x] Submenus of the dropdown menus are drawn in a portal, so a parent menu no longer cuts them off (the File menu's Main file and Project type)
- [x] Plain Typst tools: completions, click in the preview to the text, go to here in preview, follow typing (`typst-ide`, new dependency; `ide.rs`)
- [x] A mistake in the Typst of a `<typ>` block is shown on its own line of the Markdown file (`src-tauri/src/typ_blocks.rs`): Typst reports evaluated text at the engine's `eval`, so the app builds each block alone, as a small file with the kit, and turns its line into a Markdown line; a `<typ src>` file that is missing is told on its tag; a mistake inside a `src` file is named by Typst itself. At most 40 blocks are tried per failed build, and only a build that failed at `components/typ.typ` is looked at
- [x] Editor: tags fold and unfold (marker, keys); a bracket or quote typed over a selection wraps it (`tagFolding.ts`, `surround.ts`)
- [ ] Try in the desktop app: the fold markers next to line numbers in both directions, and a long document with many tags
- [x] Engine: a CeTZ label written as a string that is only a formula (`"$x_{n-1}$"`) is the formula (`latex-in-code`)
- [ ] Plain Typst: tooltips and go to definition; completions of package names; try it all in the desktop app (a long document, Persian text, an imported file)
- [ ] Raw Typst: try it in the desktop app (the dialog on a phone, a folder of `.typ` files)
- [ ] A screen listing every component of the project (library and project) in one place
- [x] The file tree has a right-click menu on a row (the same actions as its three-dot menu, built once by `ActionItems`) and on the empty part under the rows (new file / folder, upload, paste in the root)
- [x] Folder projects are live: the folder is watched (`watcher.rs`, new dependency `notify` 8), the list of files and the open files follow a change made outside the app, with a bar when both sides changed
- [x] Live folder safety: the editor's own writes are no longer taken for changes from outside (a false conflict could load a half-written or empty read), reads must agree twice, and a loss-like replacement can be undone with "Restore mine"
- [ ] Try the live folder in the desktop app: save a file from another editor, add and remove files, a git checkout of a branch, a change while typing (the bar)
- [x] Variables and code: `vars` (values) and `var-types` (rules: a list, `{ min, max }`, a type, json / data files) in the front matter or `[vars]`, and `{{ code }}` that is real Typst (`eval`) in the text, attribute values and the strings of the settings; `[ ... ]` is Markdown (with tags and `{{ }}` inside, to any depth); `let`, `if`, `for`, `json()`; `n += 1` changes a variable for what follows (includes see it); `PAGE`, `PAGES`, `SECTION`, `SECTION_NUMBER` run when the pages are made; `<if>` is gone (engine: `vars.typ`, `expr.typ`, `evaluate.typ`; a Rust test compiles one)
- [x] Editor for variables: colors for `{{ }}` over several lines (code, printed names, the values of the page), folding, autocomplete (variables, `setting.*` from the schema, quoted values after `==`), a *Variables* section in the settings screen (value + rule popover, `var-types`), an `fx` button on every attribute in the tag popover
- [ ] Try the variables in the desktop app: the colors in a long `{{ }}`, the Variables section in config.toml and in the front matter, the `fx` button in the tag popover, `PAGE` in a document, a data file, a build option for `var.name`
- [ ] Variables: errors of the Typst a `{{ }}` runs (a wrong type, a missing method) have no line (Typst cannot catch an error of `eval`); only names, brackets, rules and enum typos do. `<typ>` sees the variables as written, not as a `{{ }}` changed them. Rename a variable and completion of the keys of `var-types` are not done
- [x] Captions and numbering (engine): `[figure]`, `[table]`, `[code]`, `[list]` get `numbering` and `caption-position`; a figure is numbered by default, the others get a number as soon as they have a caption when their `numbering` is on; `numbering`, `caption-position` and `lof` / `lot` / `lol` per item; number only «شکل ۱», caption only, or «شکل ۱: توضیح»; one helper (`src/lib/captioned.typ`) for `<fig>`, tree, chart, tables, `<code>` and lists
- [x] `<p>` tag (font, size, weight, color, align, justify, line / letter / word spacing, indent, above / below, dir); `<hr>` with six line styles; `<digit>`; `[heading] max-numbering-level`
- [x] Comment fix: a `-->` inside a fenced block in a comment no longer ends it
- [x] Visual: the gear is always visible (headings, lists, equations, code, tables), `۱.` lists have it, display equations have a gear / `{#id}` chip, plain paragraphs have a gear on hover that wraps them in a `<p>`; typing `<` over a selection writes a tag around it with a linked closing name
- [ ] Try in the desktop app: the captions of every kind, `<p>` from the paragraph gear, `<` over a selection (a multi-line one, completion in the name), the equation gear, and a long comment with a code block in it
- [x] Bulleted lists: `guides = none | line | tree` (`[list]` and `{guides=...}` per list); every marker has the same width, so the levels of a nested list step by equal amounts (they did not: a bullet, a triangle and a dash are not equally wide)
- [x] Editor: indent guides behind every level of indentation
- [x] File tree: Save (a file as it is, a folder or a selection as a ZIP), Show in File Explorer for folder projects, and dropping a folder from the computer (it was only files)
- [ ] Try in the desktop app: Save on a file and a folder, Show in File Explorer on a file, a folder and the empty part, and dropping a folder (with sub-folders) from Explorer into the tree
- [x] Lists: two blank lines end a list (engine `list-attrs`, editor `listSplit.ts`), tree guides drawn as exact lines, indent guides only on the first row of a wrapped line
- [x] Outline click shows the heading in the preview; the main file can be renamed from the tree; images pasted from the clipboard go to `images/` (`.formatex/images/`) with a `<fig>` tag; files from the internet are downloaded once into `.cache/` with a sync button beside Export
- [ ] Try in the desktop app: paste a screenshot in the editor, in the tree and from the Paste menu; an `https://` image in `<img>`, `![]()` and `{{ json() }}` offline after the first compile, the sync button; the outline click scrolling the preview; renaming the main file
- [ ] Raw Typst preview feels slow in the desktop app: measured in release, the compile is about 320 ms cold and about 0 to 5 ms incremental, and an SVG page is about 400 KB (about 5 ms to make); next step is the time the preview footer shows, then rendering pages smaller or only the visible ones


## The `<counter>` tag (done, engine rendered and tests pass; not yet tried by hand in the native app)

- [x] Engine: `components/counter.typ`, a void tag `<counter of="ex" />` that steps a counter of its own and prints its number: `label` (`%1`, `%2`), `format` (the kinds of numbered lists, one or one per level; `format-number` in `src/lib/lists.typ`), `step`, `set`, `level`, `hide`; levels, `separator`, default `label` and `format` in `[counters.<name>]` of config.toml / `counters:` of the front matter; problems are said with their line
- [x] The editor completes it from the schema like every tag (icon `Hash` in `tagIcons.ts`)
- [ ] `[counters.<name>]` is not in the config schema (it has no support for tables named by the user, like `[themes.<name>]`), so the visual settings editor and the TOML completion do not know it
- [ ] Completing the value of `of` with the counter names already used in the document

## HTML export (experiment; written, not yet compiled or tried in the native app)

- [x] Engine: `--input target=html` (`html-mode` in `src/core.typ`) switches `main.typ` to `src/html/conf.typ` (language, stylesheet from the theme / feel / fonts, code blocks, tables, lists with `dir="auto"`); `src/html/tags.typ` gives alert, box, badge, kbd, icon, hr, ref, a, span / anchor (highlight, tailwind), fig, code, toc, lof / lot / lol an HTML form and draws every other tag as an inline picture (`html.frame`); `src/html/style.typ` has the CSS and the copy-button script
- [x] Rust: `export_html` (`compile.rs`) compiles with Typst's HTML feature (`ProjectWorld::new_html`), `html_export.rs` puts the fonts the page names (`<meta name="fx-fonts">`) in `@font-face` rules as base64 (whole files); tests for the font part
- [x] App: Export HTML dialog (`HtmlExportDialog.tsx`: copy button, fonts inside the file), toolbar icon and File menu item, `htmlExport` in the settings store
- [x] HTML export viewer (`formatex-typ/src/html/viewer.typ`): toolbar (zoom, theme, feel), reading-progress line, right-hand outline (drawer on phones); three switches in the dialog; SVG frames centered (`margin-inline: auto`). Not verified: `cargo check` (disk full on this machine); code colors / picture frames keep the original theme's colors when the reader switches theme (inverted when light/dark flips)
- [x] `[html]` table in config.toml (toolbar, progress, outline, copy-code, embed-fonts): the export dialog starts from it each time and can change it for one export; live HTML preview in the preview pane (`HtmlPreview.tsx`, a sandboxed iframe, globe button). Not done: click-to-source in the HTML preview; not tried in a running app
- [x] HTML output fixes: lists with `{numbers=abjad suffix=")"}` render (Typst's HTML export drops `align` with its content; ordered lists write their own labels), captioned tables get ids so `<ref>` works, `<picHeader>` has an HTML form, panels and badges mix their tints in CSS from a hue (a dark theme picked in the toolbar no longer leaves pastel boxes), viewer marks a changed theme / feel / zoom with a red dot and has "Back to default"; the preview keeps those choices across rebuilds. `formatex-typ/examples/demo.md` (+ `included.md`, `nested.md`, `references.bib`, `sample.py`, `images/`) is the test page for HTML, now with lists options, hr, p, digit, counter, anchor, old/new, chat, typ, lol. Not done: SVG pictures (charts, CeTZ, ...) keep the colors of the theme they were built with (inverted when light/dark flips)
- [ ] Not run: `cargo check` / `cargo test`, `npm run typecheck` / `lint` / `test`, and the dialog in the app
- [x] Replaced the old text/structural picture fallbacks with native handlers, including code line numbers and highlight bands; see the 2026-11-11 coverage entry. Charts, CeTZ, Lilaq and arbitrary Typst graphics intentionally retain Typst SVG rendering.
- [ ] Visually verify image data URIs and code-caption positioning in the expanded native HTML output.
- [ ] A subset of the font glyphs instead of whole files; Android is not looked at
- [x] The HTML form of a tag now lives in its own component file (`<name>-html`, with `<name>-css`), collected by `gen-registry.mjs` and by `components.rs` into `html-impls` / `html-css` of the registry; `src/html/kit.typ` (imported by `src/kit.typ`) holds the shared helpers, `src/html/tags.typ` only the picture fallback (`html-adapt`); a project's own components can export them too (`src/lib/local-components.typ`). Not compiled yet
