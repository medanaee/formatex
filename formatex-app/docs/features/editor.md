# Feature: Editor, Preview and Project Files

Decisions: [ADR 0005](../decisions/0005-native-typst-engine.md) (native Typst), [ADR 0006](../decisions/0006-project-files-and-editor-environment.md) (projects are folders, the editor is its own environment). Code: [`src/components/editor/`](../../src/components/editor), [`useEditorStore`](../../src/stores/useEditorStore.ts), [`src/lib/editor/`](../../src/lib/editor), [`src/lib/projects/`](../../src/lib/projects), [`src-tauri/src/`](../../src-tauri/src).

## What the user gets

- A **separate environment** (`/editor/$documentId`, `fullscreen`): no app navigation, its own toolbar.
- A **file tree** like Overleaf's: folders, create file / folder, rename, delete, upload images and data, mark the main Markdown file (★). It sits at the **start edge** (the right in Persian). Rows can be multi-selected, dragged into folders, copied, cut and pasted, and files can be dropped from the computer (see below).
- A **code editor** (CodeMirror 6) for Markdown and TOML with **autocomplete from the engine's schema**, **undo / redo** and a **format bar** above it.
- A **live preview** of the typeset pages (SVG) with a status bar: pages, time, errors and warnings; a click on a problem jumps to its line.
- **Project settings**: the project's `config.toml` (the user pastes or edits their own). The gear in the toolbar and File > Settings open it in the editor like any file (the visual settings panel, or the source): there is no settings dialog. The main file is chosen with the star menu of the file tree or the `source` key. **The main file is the `source` of that file**, as it is for the engine on the command line: no file has a special name (`main.md` is only what a new project starts with), the star in the file tree marks the file `source` names, and "Set as main file" writes it there. A missing `source`, or one that names a file not in the project, is an error on that line of `config.toml` (the preview keeps its last pages and nothing falls back to another file). `src/lib/projects/configSource.ts` reads and writes the line; renaming or moving the main file rewrites it; a ZIP whose config names no `source` gets the one it was exported with.
- **Export PDF** through the native Save dialog.

## Layout

On a desktop-width window the three panels are separated by **drag handles** and the side panel has **Files / Tags** tabs; the editor also has a **Visual** view. See [visual-editor.md](visual-editor.md).

### Desktop (≥ 1024 px)
Side panel (Files / Tags tabs) · editor · preview, side by side, with resizable handles. The side panel can be hidden with the files button.

### Tablet (640–1023 px)
One pane at a time: **Edit / Preview** switch in the toolbar. The files button opens the tree as a side panel at the start edge.

### Phone (< 640 px)
Same as tablet. The toolbar keeps icons only; the export button loses its label. Dialogs are bottom sheets.

## Toolbar (one row, `h-11`)
Back · title (editable) · save state icon · [Edit / Preview on narrow screens] · files · settings · **Export PDF** (the one filled button).

## Format bar and undo / redo

One slim bar (`h-10`, scrolls sideways on a narrow screen) above the editor. Every text file has **Search**, **Undo** and **Redo** (history buttons are disabled when there is nothing to do; each file keeps its own history while open; Ctrl / ⌘ + Z and Y or Shift + Z work as usual). Markdown additionally has the formatting tools below:

| Tool | Does | Shortcut |
| :--- | :--- | :--- |
| Search | Opens the translated find/replace panel; the first icon, available for all text file kinds and Raw Typst, including on a phone | Ctrl / ⌘ + F |
| Bold, Italic, Strikethrough, Code | Wrap the selection (or the word at the cursor); applying it again takes the marks off | Ctrl / ⌘ + B, I |
| Heading ▾ | Heading 1–4 or a plain paragraph on the current lines; another level replaces the first | |
| Bulleted / numbered list, Quote | Toggle the prefix on every selected line | |
| Link | `[text](https://)` with the cursor in the address | |
| Table | Rows × columns popover; inserts a Markdown table with a header | |
| Code block | A fenced block around the selection | |
| Insert tag | Types `<` and opens the tag suggestions | |

The commands are pure functions on the editor view ([`format.ts`](../../src/lib/editor/format.ts), tested in `format.test.ts`). On a phone the bar sits above the editor in the Edit tab.

## Touch selection and text clipboard

On a touch device the system owns selection: a tap places the caret, a long press selects a word with the native handles and toolbar, and dragging selected text moves it as usual. The editor's own context menu opens only on a long press on already selected text (Undo / Redo, Cut / Copy / Paste, Select all, formatting, Go to preview). The touch editor does not use CodeMirror's drawn selection layer.

The editor's and ordinary text fields' Cut / Copy / Paste actions use `@tauri-apps/plugin-clipboard-manager` in the native app, including Android, with only its read-text and write-text permissions ([ADR 0011](../decisions/0011-native-text-clipboard.md)). A browser uses `navigator.clipboard` as before. Image and file clipboard support remains separate from this plain-text path.

### Phone

Tap to place the cursor; hold to open the menu, choose **Select text**, then drag the native handles to select multiple lines.

The main editor uses [`touchSelection.ts`](../../src/lib/editor/touchSelection.ts) to track whether a range is selected, which is when the context menu may open on touch. Other embedded code editors keep ordinary native touch selection.

### Tablet

The same touch interaction applies when the primary pointer is coarse. A mouse uses the desktop interaction.

### Desktop

Mouse selection and CodeMirror's drawn selection layer are unchanged; the context menu also uses the native text clipboard inside Tauri.

## File tree: selection, drag and drop, clipboard

- **Save** (the row menu and the right-click menu): a file is saved as it is, a folder (or several rows) as a ZIP that keeps the folder names, with the Save dialog (`saveEntries.ts`; the text being typed counts, not only what is on the disk).
- **Show in File Explorer** (a project kept in a folder, desktop app): on a row it shows that file or folder in the system's file manager; the empty part of the tree shows the project's folder.
- **Select:** click opens a file (or folds a folder); **double-clicking** a `.md` file (or `.typ` in plain Typst projects) sets it as the main file (`setMainFile`); **Ctrl / ⌘ + click** adds or removes a row; **Shift + click** selects the range from the last clicked row; **Ctrl + A** selects all; **Esc** or a click on empty space clears.
- **Move:** drag rows onto a folder (or onto empty space for the root). Dragging a selected row drags the whole selection. Hold **Ctrl / Alt** to copy instead. A name that exists in the target gets ` 2`, ` 3`, ... A folder cannot go into itself, and engine names cannot be created at the root.
- **From the computer:** drop files **and folders** on a folder or on the tree; they are added there, a folder with everything in it (`.git`, `node_modules` and system files are left out, at most 5000 files; `readDropped` in `droppedFiles.ts`). A name that exists gets ` 2`, and the engine's own names at the top of a Formatex project are never taken. (`dragDropEnabled` is off in `tauri.conf.json`, so the window passes ordinary HTML5 drops to the page; with it on, WebView2 blocks drags inside the page.)
- **Clipboard:** **Ctrl / ⌘ + C / X / V** copy, cut and paste (into the selected folder, or the folder of the selected file). Cut rows are dimmed until pasted. The clipboard belongs to the app, not to one project: files copied or cut in one project (an app project or a folder) paste into another, in any combination, and a cut removes them from the source only after the copy is whole. The `⋯` menu of a row has Copy, Cut and Paste for touch screens.
- **New file, new folder and rename are typed in the tree itself**, as in VS Code: a row with a text field opens (under its folder; the folder opens for it), **Enter** keeps the name (a new file with no extension becomes `.md`), **Escape** drops it, leaving the field with a good name keeps it and a name that cannot be used is shown in red under the field. The field is `InlineName` in `FileTree.tsx`. A menu that started it gives the focus back to its button as it closes, so the field takes the focus again for its first 400 ms.
- **Switching a value that is already written**: when the cursor goes into the value of an attribute of a known tag (`kind="la|tte"`, by a click or a key along the line), the list opens with every value the attribute takes, the one written now first; a choice replaces the whole value, quotes kept. Typing there still filters. Up / Down belong to the list while it is open, so a move to another line by key does not open it. `completeValue` in `completion.ts`; `CodeEditor.tsx` opens the list.
- **A project in a folder of the user's is live**: the native app watches the folder while the project is open (`src-tauri/src/watcher.rs`, the `notify` crate; `.git` and `node_modules` are left out) and sends `project-changed` with the paths that changed and whether the list of files did, after a quiet moment of 200 ms. `onExternal` in `useEditorStore` reads the list of files again when it changed; an open file takes the text on disk, unless that is only what the editor wrote itself (`written`) or equal to what it shows; when the editor has typing waiting to be saved, a bar over the editor asks "load the new one / keep mine" (`conflicts`, `resolveConflict`); a file the document may use changed (an image, an included chapter, a `.typ`) builds the preview again; an open file that was removed is closed. A project in the app's own storage is not watched (only the app writes there). Safeguards: the editor's own writes are known from the moment they start (`writing`, `written`), because a write is several events on disk, the first of them with the file empty or half written; a text on disk is taken only when two reads a moment apart agree (`stableRead`), else it is looked at again when quiet; the bar of a conflict says how many lines each side has and warns when the file on disk is empty; and a text from disk that is empty or less than half as long (`shrankSuspiciously`) replaces the editor's only with a bar that puts the editor's text back (`replaced`, `restoreReplaced`), so loading from disk is never a loss.
- **Tags fold** in a Markdown file, as blocks do in a code editor: a tag alone on its line (`<alert type="info">`) has a marker beside it that hides the lines down to the line before its closing tag, which stays visible; tags of the same name inside are counted, so the right closing tag is found. Fenced code blocks, headings and lists fold through the Markdown language. Keys: Ctrl+Shift+[ fold, Ctrl+Shift+] unfold, Ctrl+Alt+[ and ] all of them (`tagFolding.ts`).
- **Bracket keys**, in every kind of file: Alt (Option) + 9, [ and ] put the selection, or the word at the cursor, in round, square or curly brackets, and take them off when it already has them, inside or just outside the selection (`bracketKeymap` in `format.ts`). No other key uses them; Alt+Shift is avoided because it switches the keyboard language on Windows. They work on a Persian layout too (the key is read by its place).
- **Arrows in the order of the text**: Left and Right move to the next or previous character of the text, not to the letter that stands beside the cursor on screen, so an English word in a Persian line is walked letter by letter instead of jumped over. The line's own direction picks the arrow that goes forward: Left in a right-to-left line, Right in a left-to-right one; Shift extends the selection the same way (`logicalCursor.ts`).
- **Several selections**, like VS Code: Ctrl+D adds the next match of the selection, Ctrl+Shift+L selects every match, and Alt+click (or Ctrl / Cmd + click) adds a cursor; typing and deleting happen at all of them, and Escape goes back to one (`multipleSelections` in `logicalCursor.ts`).
- **English phrases in a Persian line** (`Virtual Output Queuing`) are one isolated left-to-right run, so CodeMirror's idea of the visual order matches the browser's (`bidiIsolatedRanges`). A phrase of at most 40 characters is also kept on one line, with the brackets and punctuation touching it, while it fits in the line: the room is measured from the editor's width (watched with a `ResizeObserver`, since a width change moves no line height), so a narrow pane lets it break instead of scrolling sideways. Brackets stay outside the isolated run and take the Persian direction around it (`bidiIsolate.ts`). Template code (`{{ ... }}`, `{% ... %}`) is one left-to-right run whatever the editor direction; the Markdown inside its `[ ... ]` / `#[ ... ]` content blocks follows the editor: right to left when forced RTL, by its first letter in automatic mode (`templateRegions`; a `}}` inside a content block or a string does not end the code); code written inside a content block is found too). A line that holds nothing but template code is a left-to-right line (left-aligned, indentation as written, like a code block); with right to left forced and no wrapping it stays a right-to-left line like all the others, with its indentation at the right and the code itself still read left to right. The pieces are siblings, never nested in each other: isolates nested over the same text made the browser hang on a real document. Not done with an `inline-block` box: CodeMirror does not support text inside one.
- **Find** brings the next or previous match to the middle of the editor (`scrollToMatch` in `CodeEditor.tsx`), so it is never left at the bottom edge or under the search panel and the pinned headings.
- **Scrolling past the end**: the text scrolls on until its last line is at the top of the editor (`scrollPastEnd`), so the end of a document can be read and written at eye height.
- **Help menu** after File / Edit / View: Keyboard shortcuts lists every key of the app by group, with the keys of the running system (Ctrl or ⌘), and About shows the logo, the version and the platform. The list lives in `src/lib/shortcuts.ts`: keep it in step with the key bindings.
- **A bracket or a quote typed over a selection goes around it** instead of replacing it, as in VS Code: `(` `[` `{` `"` `'` `` ` `` and `$`; the text stays selected, so a second mark wraps it again; every cursor of a multi-selection does it (`surround.ts`, all file kinds).
- **Task-list keyboard editing** (`CodeEditor`): bare `[ ]` / `[x]` / `[X]` lines and `- [ ]` / `- [x]` lines support smart list editing — pressing **Tab** anywhere on a task line indents it into a nested subtask, **Shift + Tab** outdents it, and **Enter** continues `[ ] ` on the next line (or clears an empty task line).
- **Delete** removes the selection after a confirmation (the main file and `config.toml` are never removed); **F2** renames the selected row.
- Open files follow their moves: a moved or renamed file keeps its editor buffer, and, for the main file, the `source` in `config.toml` is updated.

Phone and tablet have no modifier keys: use the `⋯` menu (copy, cut, paste, rename, delete) and the buttons; multi-select with keyboard and mouse is a desktop feature.

## Autocomplete

Source of truth: the schema of the enabled components. It starts as `engine/tags.json` (`tags` and `options`, from `npm run engine:sync`) and, in the app, is replaced by `engine_schema` (computed from the component library), so **tags of the user's own components are completed too** ([features/components.md](components.md)). Pure logic in [`completion.ts`](../../src/lib/editor/completion.ts), tested in `completion.test.ts`; [`completionSource.ts`](../../src/lib/editor/completionSource.ts) adapts it to CodeMirror (snippets, boosts).

| Typed | Suggested |
| :--- | :--- |
| `<` + letters | Tags that fit where the cursor is. A `scoped` tag (`<item>`, `<step>`, `<pros>`, ...) is offered only directly inside its parent. Inside a tag that takes **only its own child tags** (every child is scoped: `<steps>`, `<grid>`, `<compare>`, `<diff>`, `<chat>`, `<docheader>`) only those children are offered. Inside tags whose children are ordinary tags too (`<fig>`, `<exercise>`) everything else is still offered, children first. Inserting writes the closing tag and the required attributes (`<img src="">`). |
| `<tag ` + letters | Attributes not yet used; required ones first; type shown as the detail, the doc as the description. |
| `<tag attr="` | Values of an `enum` / `bool` attribute; the **project's files** for a `path` attribute (images first for `<img>`); the default value otherwise. |
| `</` | The tags still open, innermost first. |
| `{` on a heading, table, list, equation or span | The engine's `{...}` options (`{width=full caption="..."}`), with their values. |

It is silent in front matter, fenced code and inline code. Descriptions follow the interface language (`en` / `fa`).

## Variables and code

The engine reads `vars` (values) and `var-types` (rules) from the front matter or `config.toml`, and `{{ code }}` in the text and in attribute values: Typst that sees the variables, with Markdown in its `[ ... ]` (`formatex-typ/src/lib/vars.typ`, `expr.typ`, `src/preprocess/evaluate.typ`; docs in `doc_en.md`, "Variables and code"). The app adds:

- **Colors.** [`variableMarks.ts`](../../src/lib/editor/variableMarks.ts), from the pure scanner `variableSyntax.ts` (a `{{ }}` may take several lines and hold `[ ... ]` texts of Markdown with `{{ }}` of their own), colors a printed name (`--syntax-var`, teal), code (`--syntax-cond`, magenta; the Markdown inside its brackets keeps the colors of Markdown) and the values of the page `PAGE`, `PAGES`, `SECTION`, `SECTION_NUMBER` (`--syntax-page`, amber). Inside an attribute value they also get a soft background, and code an outline, so a conditional property shows in a long tag. Code, math, comments and `\{{` are skipped (`maskText`).
- **Folding.** A `{{` that closes on a later line folds up to the line of its `}}` (`expressionFold`, with the tag folding).
- **Autocomplete.** In the code of a `{{ }}` (over several lines; not inside a `[ ]` text, where tags complete as usual): the variables of the document (`variables.ts` reads `vars` and `var-types`), the top-level readonly metadata (with no cover fallback), the values of the page, every setting as `setting.theme` / `setting.chat.frame` (from the settings schema), and the keywords; after `==` / `!=` the values the variable lists in `var-types`, quoted.
- **Settings screen.** A *Variables* section beside *Components* (`VariablesSection.tsx`, config.toml and front matter): the value of each variable with a control of its kind (menu for a list, switch, number, data file, text), a popover for its rule (type, values it may have, range of a number) that writes `var-types`, add and remove. A value that is more than one line (a list, a table) is shown and not rewritten.
- **Tag popover.** Every attribute has an `fx` button: it turns the fixed value into `{{ if var { 'value' } else { 'value' } }}` (the first variable of the document) shown in the code color, and back to the first value.

## Settings gears, paragraphs and wrapping in the visual view

- **The gear is always there** (quiet until the line is looked at) on headings, every list (bulleted, numbered, and numbered with Persian or Arabic digits such as `۱.`, which the Markdown parser does not know as a list but the engine does), display equations (`$$ ... $$ {#id}`), code blocks and tables, whether or not they have settings yet. A plain paragraph's gear shows when its line is hovered.
- **Paragraphs:** the gear of a paragraph that is not in a `<p>` opens the `<p>` settings (font, size, weight, color, alignment, spacing, direction). The first change wraps the paragraph: `<p size="16pt">`, a blank line, the text, a blank line, `</p>`. A paragraph already in a `<p>` has the gear of that tag's chip.
- **Wrapping a selection in a tag** (`tagWrap.ts`): with text selected, typing `<` writes `<>text</>` with the cursor in the name (a selection over several lines puts the tags on lines of their own). What is typed in the opening name goes into the closing one; a space, `>`, Tab, Enter or Escape leaves the name. Tag completion works in the name as usual. Markdown files only.
- **Comments:** a `<!-- -->` ends at the first `-->`, except inside a fenced block that stands in the comment (a mermaid arrow `A --> B` is code, not the end). The engine (`strip-comments`, `blank-comments`) and the editor (`blankComments`) use the same rule.

## Images: paste and the internet

- **Paste an image** (Ctrl + V, the Paste menu items, in a Markdown file of a Formatex project): the image is kept as `image_<n>.<ext>` (the next number) in `images/`, or in `.formatex/images/` in a project kept in a folder of the user's, and `<fig>` with an `<img>` inside is written at the cursor. The image wins when the clipboard has text as well (`pasteImage.ts`; `addImage` in the editor store; formats Typst cannot read are redrawn as PNG). Ctrl + V in the file tree with files or folders copied in the system's file manager adds them to the selected folder (the folder of the selected file, else the root), as in VS Code; the letter is read from the physical key (`event.code`), so it works on a Persian keyboard (in the desktop app, Ctrl + V and the Paste menu item both read the system clipboard natively: `clipboard.rs`, with `clipboard-rs`, copies files and folders into the project and gives a picture as a PNG; in a browser only Ctrl + V can bring files, and the menu takes images and the tree's own copies). Pasting an image in the file tree only copies the file (copying files in the tree puts their names on the system clipboard, so an older image is not taken for newer).
- **Addresses** (`https://...` in `<img>`, `![](...)`, or a data function in `{{ }}`): the engine writes an address as a path under `/.remote/` (`src/lib/remote.typ` in the engine; Typst cannot open an address), and the native world downloads it the first time and reads it from `.cache/` (`.formatex/.cache/` in a folder project) after that (`remote.rs`, `world.rs`). A file outside the project is written `file:///...` (`/x` stays the project's root, as in Typst), goes under `/.external/` and into the same cache: copied again when its modification time or size changes, the kept copy is used when the original is gone, only pictures and data files are allowed, and one inside the project folder is read where it is. The file tree shows the cache folder (it appears after the first compile that needs it). The sync button beside Export (desktop) downloads every kept address again (`remote_sync`); a failed one keeps its old copy. The arrow beside it opens the list of everything kept (`RemoteFilesMenu.tsx`: a small picture for images, the size, and a button that downloads just that one again; `remote_list`, `remote_file`, and `remote_sync` with a `url`).
- The Outline moves the editor and the preview to a heading; the main file can be renamed from the tree (the project follows it).

## Tailwind completion

In the value of a `tailwind="..."` (on a tag, or in the `{...}` of a span) the editor completes the word being typed, as VS Code's Tailwind extension does, with the classes the tag takes only (`tailwindComplete.ts`): a `<div>` all groups, a `<span>` padding, background, text color, text, border and rounding. The engine says what exists: `src/lib/tailwind.typ` is the catalog (values, variants and groups), exported as `tailwind` in `tags.json`, and a tag lists its groups in `classes` of the attribute. A word after `dark:` (or another variant) is completed without the prefix, and the variants are offered before a class. The same file makes `<span>` reject a class of a group it does not take (`tailwind-check`).

## Zoom of the code and previews

View menu (zoom in, zoom out, reset) and Ctrl + plus / minus / 0, or Ctrl + wheel, in the editor: 50 to 300 %, saved in the settings (`editorZoom`). The theme multiplies the editor's font size by `--editor-zoom` (set on the editor's element, `editorZoom.ts`); the keys are read by their place on the keyboard (`event.code`), so a Persian layout works. On a touch screen, pinching with two fingers over the editor zooms it the same way (the zoom follows the spread of the fingers; the page itself does not zoom there). The sticky heading bar scales with the zoom too. The icons and their buttons (fold chevrons, tag chips, settings gears, table tools, override marks) are sized with the same `--editor-zoom`. In the visual editor the paragraph with the cursor always shows its settings gear (a touch screen has no hover; a mouse also shows it on hover).

The previews have their own zoom: zooming in the PDF/pages preview (`PreviewPane`), the PDF viewer (`PdfViewer`), and the HTML preview/export (`DocumentShell`) preserves the focal point — anchoring to the cursor position on `Ctrl + wheel` and to the viewport center on toolbar/menu zoom — instead of jumping to another page.

## Find and replace

The first format-bar icon and Ctrl / ⌘ + F open the same custom [`EditorSearchPanel`](../../src/components/editor/EditorSearchPanel.tsx). It uses translated shadcn controls with touch-sized targets: find next/previous, case sensitivity, regular expressions, whole-word matching, and an optional replace row with Replace next / Replace all. Escape closes the panel. This is source search, available for Markdown, TOML, code and Raw Typst files.

Phone, tablet and desktop share the panel and its commands; the icon makes it reachable without a hardware keyboard on a phone. Interface direction and labels follow the app language; the query text follows its own direction.

The HTML viewer has its own **Find** magnifier when its toolbar is enabled, including on a phone. Ctrl / Cmd + F inside that viewer opens the same HTML panel. It searches rendered text literally and case-insensitively across DOM text nodes, with previous/next and a localized match count. Enter / Shift + Enter move next/previous and Escape closes it. It excludes script/style text and copy-button chrome, and refreshes matches after live `fx-content-updated` events. This viewer search has no replace operation; use the source panel to edit matches.

## Minimap and sticky headings

The source minimap (`minimap.ts`, geometry in `minimapGeometry.ts`) uses a fixed **2 px per source line** scale and draws only the visible miniature viewport on its canvas. A long document slides through that viewport instead of being compressed into the available height. It follows source scrolling; wheel scrolling, clicking a location and dragging the viewport band move the source editor.

The sticky-heading top panel reserves the minimap width, so headings and top-panel controls do not cover the map. Tablet and desktop show the map; the phone layout leaves it out to keep the editor width. A dynamic CodeMirror compartment reconfigures the map when resizing crosses the phone breakpoint, without reopening the file. Search remains available on all three form factors. Browser checks on a 4500-line source at 1280/768 px reported no overlap; at 360 px the minimap was removed and source Find selected `Line 3333`. Real Android touch behavior remains unverified.

## Selection background

With a mouse the selection is drawn by `selectionLayer.ts` (CodeMirror's `drawSelection` stays for the cursor; its own selection layer is hidden). CodeMirror works out each piece from the coordinates of the ends of a bidi run, which on a line mixing directions (English line ending in Persian, a tag with `{{ }}` isolates in an RTL paragraph) come out backwards and are drawn with no width. The layer asks the browser instead: the client rectangles of a DOM range over the selected text, joined per row, filled to the full line height of the line (its computed line-height, centered on the glyph boxes, so the rows of a wrapped line meet) and, where the line break is selected, to the edge where the line ends.

## Horizontal scroll (no wrap)

With line wrapping off in an RTL editor, the view used to jump sideways to the far end in the middle of a plain vertical scroll when a wider line came into the drawn lines. `overflow-anchor: none` on `.cm-scroller` (theme.ts) stops it; a `min-width` guard that was tried on top of it made things worse and was removed.

## Indent guides

A thin vertical line stands behind every level of indentation, in every file (Markdown lists, TOML, Typst), as in VS Code (`indentGuides.ts`). Each line draws them on the side it starts on: lines that read left to right on the left, lines that read right to left on the right, so a run of lines of the same side has continuous guides; a blank line takes them from the neighbouring line (the previous one when the two sides differ), so they are not continuous across a change of side, as in VS Code (`indentGuides.ts`). A line that wraps gets them on its first row only (`1lh` high): the rows below start at the edge, so a guide there would cross the text. A level is the editor's indent unit (two spaces; a tab counts as the tab size). A blank line between two indented lines carries the lines on. Persian lines draw them from the right. They are line backgrounds in `ch`, so they need the editor's monospace font.

## Settings the document overrides

The engine merges the front matter of the document over `config.toml` (`merge-config`), so a key set in both is read from the document and a change in `config.toml` does nothing. Both places where `config.toml` is edited say so for the **main file's** front matter: a blue info icon (`text-info`) in front of the key in the visual editor (`ConfigPanel`, via `SettingsForm`'s `overrides` prop) and in the gutter of the code editor (`overrideGutter.ts`). A mouse resting on the icon, or a tap, opens a popover that says the document sets the setting too, shows the document's value and jumps to its front-matter line. Keys are compared by dotted path (`heading.color`, `themes.ocean.bg`); a value set on a parent (`list: ...`) covers everything below it, while a block (`header:`) covers only the keys it lists. It follows both files live and does nothing for a missing or broken front matter. The logic is pure ([`overrides.ts`](../../src/lib/editor/overrides.ts), 9 tests). The file being edited is not compared (it is `config.toml` itself).

## Autocomplete for `config.toml` and the front matter

The settings files have their own schema, defined **in the engine next to the option schema**: [`src/lib/config-schema.typ`](../../../src/lib/config-schema.typ) (the `formatex` repository, one folder up). It has the same entry shape as a tag's attributes (`type`, `values`, `default`, `doc: (en, fa)`) and is exported by `tools/schema.typ` as `config` in `engine/tags.json`, so it reaches the app through `npm run engine:sync` and, in the app, through `engine_schema` like every other schema. Nothing in the editor lists a setting by hand: add or change a key in that file and the suggestions follow.

Two schemas come from it: `config` (config.toml: every document) and `front-matter` (one document, which can override anything in config.toml and also holds the header, footer and bibliography). Keys that mean the same in both are written once.

| In | Typed | Suggested |
| :--- | :--- | :--- |
| `config.toml` | `[` | The tables: `font`, `paragraph`, `heading`, `table`, `list`, `chat`, `equation` |
| `config.toml` | a line start | The keys of the current table (or the top-level keys before any table), minus those already written there |
| `config.toml` | `key = ` | An enum's values (quoted for you, closing quote added only when missing), `true` / `false`, a suggested value or the default |
| front matter | a line start | The settings and the blocks (`header:`, `footer:`, `bibliography:`, ...) at the top level; the keys of a block when indented under it, minus those already there |
| front matter | `key: ` | The values of that key, by its schema |

It is silent in comments and outside the `---` block (the rest of the file uses the tag autocomplete). The logic is pure ([`configCompletion.ts`](../../src/lib/editor/configCompletion.ts), 18 tests) and the `config.toml` code editor uses it too.

The engine's code does not read this schema: it documents the settings. When the engine gains or changes a setting, update `config-schema.typ` in the same change.

## Text direction and font of the editor

- **Line wrap button** in the format bar (after the direction button): turns the wrapping of long lines on and off in the main editor (on by default, remembered as `editorWrap`; off, a long line runs on and the editor scrolls sideways). With the automatic direction the wrap is always on and the button is disabled; with a forced direction it can be turned off. Forced right to left with the wrap off makes every line start at the right, code blocks, math and the front matter included; with the wrap on they stay left to right.
- **Direction button** in the format bar (after undo / redo): cycles **A** (automatic: every line follows its own first letter, so Persian and English lines both read correctly), **RTL** and **LTR** (the whole editor, gutter included, is forced to that direction); front matter, fenced code blocks and math blocks stay left to right in forced RTL). On a wide screen the format bar wraps onto a second row when the pane is too narrow; on a phone it scrolls sideways. Remembered; applies to every text file.
- **Font:** a monospace Latin font first (`ui-monospace`, Cascadia Mono, Menlo, Consolas), then **Vazir Code** (bundled, public domain; [`src/assets/fonts`](../../src/assets/fonts)). The browser takes each character from the first font that has its glyph, so Latin comes from the monospace font and Persian (and any other character it lacks) from Vazir Code.

## Source to preview

Decision: [ADR 0008](../decisions/0008-source-to-preview-mapping.md). Logic: [`previewLookup.ts`](../../src/lib/editor/previewLookup.ts) (`previewPlaceOf`, tested), [`followTyping.ts`](../../src/lib/editor/followTyping.ts), [`usePreviewScrollStore`](../../src/stores/usePreviewScrollStore.ts).

- **Follow typing:** once the pages rebuilt after an edit arrive, the preview scrolls to the cursor's line (unless that is already in the middle part of the pane). It does not move while a build runs. Scrolling the preview by hand (wheel, touch, scrollbar) pauses it for 4 seconds. The locate button in the preview bar turns it off and on (remembered; on by default). It works for Markdown files, including files brought in with `<include>`.
- **Go to here in preview** (last item of a Markdown file's right-click menu): scrolls the preview to the place of the press and marks the line for a moment. It brings the preview up first when it is hidden (a hidden panel on desktop, the Preview tab on a narrow screen). Disabled while there are no pages.
- **Block fallback:** preview block markers retain file/context identity; text/context search can locate content when direct source geometry is unavailable ([ADR 0009](../decisions/0009-exact-source-mapping.md)).
- **Horizontal rules:** Markdown thematic breaks (`---`) carry their own preview block marker, so clicking a divider reveals its source line instead of the preceding block. The renderer change requires engine sync and a native rebuild in an already running desktop app.

### Word provenance upgrade (in progress)

[ADR 0014](../decisions/0014-preview-word-source-geometry.md) adds direct provenance before search in both directions. PDF preview-only `formatex-source:` word annotations supply native link-frame rectangles, split at visual lines/pages, as `PageMap.sources` with node, original file/UTF-16 ranges and generated provenance. Internal annotations are excluded from user links and absent with `markers=0`; exports must not contain preview provenance.

List-item block markers split the first text node after its first word. Both fragments retain the original source length, and the remainder retains its UTF-16 offset within that node, so subsequent word annotations keep their source positions instead of jumping earlier in the item. This preserves Unicode surrogate pairs and ZWNJ without changing list authoring syntax.

Divider/list regression checkpoint (2026-11-13): five targeted native PDF tests pass, covering divider markers, list word offsets in Persian/ZWNJ and emoji-first English, ordered/nested lists, rich text, included files and unchanged marker-off/on glyph geometry. The full native suite passes 71 tests/five ignored. Frontend: 380 passed/two skipped, including bidirectional divider-marker lookup; TypeScript, lint, production build and `cargo check` pass with existing warnings. App and standalone engine sync pass (43 packages/78 tags). Actual GUI clicks, a distributable native rebuild and restart of the running app were not performed.

HTML reverse lookup computes a DOM word range at the source caret and scrolls/highlights that word rectangle rather than the whole text node. Shared core text/source helpers use half-open ranges. The initial supported scope is ordinary text and rich inline descendants; raw code, math and generated component labels retain block/context fallback unless finer support is tested. Implementation/test work is ongoing; no full precision or platform gate is closed by this description.

Word annotations are suppressed inside Markdown links, `ref`/`a`/`def` and custom Typst handlers because nested provenance links can steal real destination hit areas. These regions retain bounded context fallback to preserve user links. Raw code, math and generated component labels also retain fallback without finer geometry.

Targeted native provenance verification passes for ordinary bilingual repeated words with exact UTF-16 starts, included files, generated-expression origins and multiple visual rows. Glyph IDs, positions and advances match `markers=0` versus `1`; TextItem grouping can differ. PDF reverse lookup uses a cached per-page/per-file interval index. Fallback ranks ordered before/after context plus distance and removes the former first-200-occurrences cap; repeated RTL/LTR and >200-occurrence tests pass. Frontend checkpoint: 379 passed/one skipped including real Typst→IR→HTML integration and preview artifacts; typecheck/build pass, lint retains nine existing warnings. Native: 69 passed/five ignored, including unchanged actual user-link rectangles. The final payload-compaction/UTF-16 recomputation rerun also passes 69 tests/five ignored; this does not expand the exact-mapping scope. Final engine sync succeeds with 43 packages/78 tags. The PDF matrix passes 25 cases. Actual IAB 360/768/1280 px Persian/English light/dark viewer checks pass, including menus/outlines and a fresh hydration run with zero errors/warnings.

A real mobile HTML source reveal targeted word «تمدید» at source offset 18059; clicking the revealed word returned offset 18060 in the same correct Markdown file. The Range highlight covered only that word on its wrapped visual row. This verifies the named word/line case, not character-perfect mapping of every component. The viewer shell now uses an independent React SSR hydration root, eliminating the reproduced React 418 mismatch in a fresh-query browser run.

Phone, tablet and desktop use the same direct-provenance-first policy and fall back when no exact source geometry exists. Real-device touch interaction remains a separate check.


## Saving and compiling

For a measured breakdown of compilation, SVG, HTML, fonts and scheduling on a large bilingual document, see [the 2026-11-10 performance report](../performance-2026-11-10.md). It distinguishes native backend time from unmeasured WebView/IPC/paint time.

1. Typing updates the store at once; a **400 ms pause** writes the file (`ProjectFs.writeText`).
2. Paged preview compilation (`compile_project`) is requested independently of the 400 ms save delay. Compilations are serial and latest-wins: a change made while one runs triggers exactly one more. In HTML preview mode, edits build HTML instead of scheduling a hidden paged build; returning to pages requests a fresh paged compile.
3. A successful build replaces the pages. A failed build **keeps the last good pages** (dimmed) and lists the errors.
4. Export saves pending edits first, then `export_pdf`, then asks where to save (desktop and Android: native dialog; browser: download).

## Files and names

- Paths are project-relative with `/`. Names cannot contain `\ / : * ? " < > |`, cannot end with `.`, are at most 120 characters, and cannot be `main.typ`, `src`, `components` or `code-dark.tmTheme` at the top level (they belong to the engine).
- A new file without an extension becomes `.md`. An uploaded file whose name exists gets ` 2`, ` 3`, ... before the extension.
- The main file and `config.toml` cannot be deleted from the tree.

## Behavior without the app

In a browser there is no compiler: the preview says so, and the files live in localStorage. The editor, autocomplete and file tree still work, which is what the browser build is for during development.

## Export HTML (experiment)

Text and structural components render as native HTML with the same attributes used for PDF: cover, title block, paragraphs, letters, file trees, exercise/answers, todos, layout, chat, comparison, diff, definitions, progress and task lists. Task lists (`[ ]` / `[x]` / `- [ ]`) render animated SVG checkboxes that are interactive when `editable=true` (updating any `progress=true` counter/bar live), persisting per-file state in `localStorage` (`fx-tasks:v1:<pathname>`) in standalone HTML and in viewer state during live preview. Code has selectable syntax-colored rows, original line numbers for slices and highlighted lines, with a separate language/copy header. Charts, CeTZ, Lilaq and arbitrary Typst graphics intentionally retain Typst SVG rendering. Native structures use compact spacing and adapt to the viewport; visual checks of the expanded coverage remain distinct from successful CLI compilation.

Math references use their own equation metadata and counter values. Standard Markdown and inline tag footnotes keep a numbered marker beside the word. In the viewer, hovering or clicking that marker opens the shared shadcn popover above it. A page opened without the viewer script still shows the note on hover. Notes are not repeated at the end of the page. The [2026-11-11 HTML report](../html-export-improvements-2026-11-11.md) records font compatibility, package sizes and the current browser/automated verification checkpoint.

The dialog's KaTeX choice maps to `[html] math = "katex"`; the default `"native"` retains Typst's HTML math. KaTeX includes its compressed renderer, stylesheet and WOFF2 fonts only when the document contains its math markers. The file works offline without a CDN. The iframe bridge waits for the asynchronous math renderer before reporting paint, both on initial load and on content updates. Charts and drawings may remain Typst SVG output; native HTML text and structural components do not require changing that graphics path.

The HTML preview and exported file use the app's current language for the viewer's toolbar, menus, outline controls and code-copy buttons. `exportHtml` passes `uiLang` to Rust, which supplies the engine's `html-ui-lang` build input. The document's language and direction are independent of these controls.

The toolbar's code-file icon and **File > Export HTML (experimental)** open a dialog (`HtmlExportDialog.tsx`) with the HTML-only settings: a **copy button on code blocks** and **fonts inside the file** (subset to the glyphs the page needs; off, the page names the fonts and the reader's own are used). The choices are kept in the settings store (`htmlExport`). **Export** runs the Rust command `export_html` (`compile.rs`) and saves `<title>.html`; the page is written by the engine's `src/html/` and reflows with the width of the window. The same status as the PDF button shows (`exportStatus`). Phone / tablet / desktop: the dialog is a `ResponsiveDialog` (a bottom sheet on a phone).

### Live HTML preview

The globe button opens the live HTML view. It uses the same document and `[html]` controls, but has a separate preview pipeline:

- `previewHtml()` invokes the native `preview_html` command; `render_preview_html` returns HTML, timings, a `fontKey` and optional `fontCss`. `compile.rs::kept_world_for` retains an HTML `ProjectWorld` in a separate slot from the paged world, refreshing changed files and rebuilding it when its inputs, main file, component generation or fonts change.
- [`latestTaskQueue.ts`](../../src/lib/editor/latestTaskQueue.ts) allows one preview request in flight, including across preview remounts. Further changes replace the pending snapshot, so the next build uses the latest text. Its debounce adapts between 120 and 250 ms rather than waiting a fixed 700 ms after every edit.
- `html_export.rs::preview_fonts` caches full WOFF font faces by a weak `FontStore` identity, required family list and italic need. A font import/reload supplies a new store and invalidates the old entries. The response omits CSS when the frontend already knows its key. Preview therefore reuses complete faces rather than subsetting the same fonts on every edit; standalone Export retains subset embedding.
- [`htmlFrame.ts`](../../src/lib/editor/htmlFrame.ts) splits ordinary document content from its viewer shell (`splitHtml`), builds the first frame (`initialFrame`) and supplies the sandbox bridge (`frameBridge`). The sandboxed iframe stays mounted. A validated parent/frame `postMessage` handshake delivers `fxPatch` content and optional font CSS; the source window and a per-document channel token prevent stale frames from applying messages after a reload. Ordinary edits replace only the main document content, preserving scroll, viewer controls and the font-style node. `fx-content-updated` refreshes the outline and code-copy controls.
- A changed viewer signature (theme, scripts, options or UI language) reloads the shell so its viewer initializes consistently. Custom scripts inside the main document and Raw Typst output without `main.fx-doc` also fall back to a full reload rather than patching interactive content without initialization.
- HTML mode avoids an additional hidden paged compile. Returning to paged preview compiles the latest text rather than showing it as current without rebuilding.

Phone, tablet and desktop use this same pipeline; their surrounding pane layouts remain as described above. Six HTML browser cases passed in English/paper and Persian/dracula at phone/tablet/desktop target widths: patches retained the toolbar, font node, scroll and zoom, refreshed copy/outline/Find controls, and ignored wrong-token messages. Browser patch/paint is separate from native compilation and Tauri IPC; see [the improvement report](../performance-improvements-2026-11-10.md). Real Android hardware and full Tauri end-to-end measurements remain pending.

## Standalone cover component

A cover is a `<cover ...></cover>` block in the Markdown body, so the editor inserts it from the tag palette/autocomplete at the desired position and its attributes are edited through the component schema. There is no cover configuration form or front-matter/CLI cover switch. This is a breaking migration: move fields from old `cover:` / `[cover]` settings to tag attributes; old cover settings have no effect. Frame defaults to `false`; use `frame="true"` explicitly when migrating a framed cover.

The tag accepts logo, institution, faculty, department, type, title, subtitle, author, supervisor, advisor, date, frame and direction, plus optional Markdown information in its body. PDF makes one standalone unnumbered, header/footer-free single-column page and resets the following body page to 1. Native HTML uses the effective page height with internal scrolling and responsive width. Automatic direction respects a surrounding `<dir>`. Top-level readonly metadata stays separate: attributes must be explicit or use declared `{{ }}` values, and the tag does not provide a metadata fallback.

Phone, tablet and desktop use the same tag/schema and retain their existing editor layouts. Cover PDF/HTML rendering and migration checks are pending for this update.


## HTML viewer reading controls (2026-11-13)

The independent React HTML viewer shows localized document scroll percentage in its toolbar instead of a title derived from the first heading. Phone widths retain the percentage while hiding the accompanying label; tablet/desktop show both. Appearance options reserve an equal check slot so all labels share the same start position in RTL and LTR.

`formatex-html/src/reading.ts` caches heading geometry and selects the heading above the reading line. Clicking an outline entry pins that exact destination through smooth-scroll frames and bottom-clamped scrolling. Manual document wheel/touch/keyboard input, Find and authenticated source navigation release the pin; scrolling the outline itself does not. Font/image loads, resize and preview patches refresh geometry. See the HTML package README for ownership. Browser validation covers 360/768/1280 px, Persian/English and light/dark controls; real-device Android remains separate.
