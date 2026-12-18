# Feature: Components (user-defined tags)

Decision: [ADR 0007](../decisions/0007-component-library.md). Code: [`ComponentsPage`](../../src/routes/ComponentsPage.tsx), [`useComponentsStore`](../../src/stores/useComponentsStore.ts), [`useSchemaStore`](../../src/stores/useSchemaStore.ts), [`src/lib/components/`](../../src/lib/components), [`components.rs`](../../src-tauri/src/components.rs).

## What a component is

The component editor shows package files in a horizontally scrollable strip. Each file has its Material Icon Theme icon, and the selected file has an underline.

One Typst file, `components/<name>.typ`:

```typst
#import "/src/kit.typ": *       // everything a component needs: the template, the helpers, the packages

#let shout-tags = (                 // the code of each tag
  shout: (attrs, body) => text(weight: "bold", body),
)

#let shout-schema = (               // what autocomplete knows about it
  "shout": (
    kind: "inline",                 // inline | block | void
    description: (en: "Loud text", fa: "متن بلند"),
    attrs: (
      "size": (type: "length", default: "1em", doc: (en: "Text size", fa: "اندازهٔ متن")),
    ),
  ),
)
```

Also allowed: `<name>-docs = (en: (about: "..."), fa: (about: "..."), example: (en: "...", fa: "..."))`: what the tag is for (Markdown, both languages) and an example. The [Skill](skill.md) page builds a file for AI agents from it and from the schema; a component without it is described from its schema alone. The new-component template writes a starter.

The HTML export (an experiment) takes two more optional names from a component: `<name>-html` (the HTML form of its tags, same `(attrs, body)` as the PDF form, built with `html.elem`) and `<name>-css` (a string of CSS); the app's registry generator (`components.rs`) imports them like the others. A tag without an `-html` is a picture of its PDF look in the HTML. The helpers (`css-color`, `css-len`, `style-of`, `panel-style`, `html-icon`, `find-target`, `in-frame`, ...) come from the engine's kit; see `extending.md` of the engine's skill. A project's own component files can export them too.

Also allowed: `<name>-rules(doc)` (show rules for the whole document; order with `// rules-order: N`) and `<name>-scope` (names for the Markdown scope). Schema entries: `kind`, `description`, `attrs` (`type`: enum, color, string, number, length, path, bool, int, id; `values`, `default`, `required`, `doc`), `children`, `scoped`, and `ref` (`{ fa, en, numbering?: "auto" | "always" | "opt-in", counter? }`). See the built-in components for examples.

## Cross-references (`<ref>`), numbering, and captions

Any custom component that defines `id`, `caption`, and optional `numbering` can participate in `<ref to="...">` with its own independent counter — without being counted as a Figure (`<lof>`):

- **Schema (`schema.json`)**: add `"ref": { "fa": "ترمینال", "en": "Terminal", "numbering": "auto" }` on the tag entry (`numbering` may be `"auto"` [default: numbered when `caption` or `id` is set unless `numbering="false"`], `"always"`, or `"opt-in"`; optional `counter` lets multiple tags share one counter).
- **Typst (`typst.typ`)**:
  - **Free-form placement (`numbered-ref`)**: call `numbered-ref("<kind>", attrs, n => ...)` — it reads `ref.fa`, `ref.en`, `ref.counter`, and `ref.numbering` directly from `schema.json` (no duplication), steps the independent counter, attaches `#label(id)`, and passes `n` (`int` or `none`) to your render callback so you can place the number anywhere (header, badge, custom caption, etc.) while `<ref to="...">` automatically renders `ترمینال ۱` / `Terminal 1`.
  - **Standard caption (`captioned`)**: wrap the element in `captioned("<group>", "<kind>", "ترمینال", "Terminal", body, caption: ..., id: ..., numbering: caption-flag(attrs, "numbering"), position: ..., listed: false)` with `show figure.where(kind: "<kind>"): set block(breakable: true)`. `refs.typ` reads `local-schemas` / `el.supplement` so `<ref>` renders `ترمینال ۱` / `Terminal 1`.
- **HTML (`html.tsx`)**: render `id={p.id || undefined}` on the outer wrapper and read `context.numbers.get(node.key)` (formatted with `digits(n, isFa)`) for the caption number. `render.tsx` and `<ref>` automatically count and resolve any tag declaring `ref` in `schema.json` (and for tags without `ref`, `<ref>` falls back to `caption`, `title`, or `id` rather than dumping raw component body text).

## Components of one project

Besides the library, a project can list Typst files of its own in the `components` setting (config.toml, or the front matter of a document; the two lists are added). A file is any `.typ` file of the project (not under `main.typ`, `src/`, `components/`, `tools/`), may define any number of unrelated tags and its name means nothing; `<x>-schema` and `<x>-docs` are optional (a schema gives autocomplete and attribute checks). The engine loads them (`formatex-typ/src/lib/local-components.typ`: a computed `import` and `dictionary(module)`), so the project also compiles with plain `typst compile`.

In the app:

- `project_schema` (`components.rs`, `schema_in`) compiles `tools/schema.typ` in the project's world, with the unsaved texts, so autocomplete knows the tags of the listed files that have a schema. `useEditorStore` asks for it after a compile when `config.toml`, the front matter or an open `.typ` file changed (and only while something sets `components`); `useSchemaStore` keeps `base` (the library) and `project`, and `schema` is the project's when there is one.
- An error raised inside a component file about a tag of the document is shown **twice** (`convert_all` in `compile.rs`): at the line of the tag in the Markdown file and at the line of the code in the component file. A listed file that does not exist is reported on `config.toml`.
- The visual settings of `config.toml` and of the front matter have a **Components** section of their own (`ComponentsSection` in `SettingsForm.tsx`, the list logic in `src/lib/editor/componentList.ts`): the listed files with the tags each gives (from the schema), a button to take one out, a menu of the project's other `.typ` files to add, and a warning on a listed file that is not in the project. The list is written on one line (`["a.typ", "b.typ"]`); an array over several lines is shown as it is and not rewritten.
- Not done: a screen that lists every component of the project (library and project) in one place.

## Mistakes inside `<typ>`

`<typ>` sets the code of its block with `eval`, and Typst puts a mistake in evaluated text at the `eval` call (a line of `components/typ.typ`), without the line in the block. `typ_blocks.rs` repairs that when a build fails there: it finds every `<typ>` of the project's Markdown files (not the ones shown inside a fenced code block of the document), builds each alone as `#import "/src/kit.typ": *` plus its code, and the block that fails gives real lines, which become lines of the Markdown file; an import of a file that is not there is told on its import line, and a `<typ src="...">` whose file is not there on its tag. A mistake inside a `src` file is named by Typst with its own file and line.

## The screen

- **List**: search, each component's name and tags, badges (*Custom*, *Modified*, a warning when it is invalid), and an **enable switch**. A disabled component is left out of the registry: its tags stop working everywhere.
- **Editor**: the component's Typst source (autosaved after a pause), save state, the enable switch and a `⋯` menu: **Revert to built-in** (a modified built-in) or **Delete** (a custom component).
- **New component**: a name (lowercase letters, digits, `-`) and a kind; creates a working template and opens it.
- **Problems** under the editor: errors of the last check, each with `components/<name>.typ:line` that jumps there (or to the other component at fault). A banner says when the library does not load.

### Phone / tablet / desktop
Desktop and tablet: list (288 px) beside the editor. Phone: the list, then the editor with a back button; the new-component dialog is a bottom sheet.

## What happens when you save

1. The file is written to `$APPDATA/components/<name>.typ` and the registry is regenerated.
2. The whole library is checked by compiling `tools/schema.typ`; problems are returned with their place.
3. If it loads, the schema is cached and the editor's autocomplete (`useSchemaStore`) is refreshed: **the new tag appears in `<` completion with its attributes and values**.
4. A problem in one component (no `-tags`, a tag declared twice) leaves that component out, with the reason on its row, and the rest keep working.

A mistake inside a tag's function body is not found by the check (nothing calls it yet); it appears as an ordinary problem in the preview when a document uses the tag, and clicking it opens the component.

## Files

- `$APPDATA/components/<name>/`: **every** global component package — built-ins are materialized here on startup (and auto-updated on app upgrades via `seeded_hashes` in `manifest.json` when unmodified, while preserving any user edits), alongside user-created and marketplace packages. A live file watcher (`watcher::watch_components`) monitors this folder recursively and reloads the registry, autocomplete schema, and open editor preview immediately when edited externally.
- Optional `manifest.toml` metadata: `readme = "README.md"` and `icon = "icon.svg"` (single-segment filenames inside the package folder) are exposed on `ComponentInfo` for the Components Manager and Marketplace.
- Optional tag prefixing (`manifest.json` `prefixes` / `component_set_prefix`): non-built-in packages can be assigned a tag prefix (e.g. `ui-` → `<ui-card>`) to resolve tag collisions; the `f-` prefix is reserved for Formatex built-in components.
- `$APPDATA/components/manifest.json`: `disabled` names, `origins` (`user`, `store`), `prefixes`, and `seeded_hashes`.

## Browser

Components are kept in localStorage; the registry is not generated and nothing is checked (no compiler), so new tags do not reach autocomplete there.
