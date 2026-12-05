# Components reference

Most built-in `html.tsx` files currently delegate to `renderBuiltin(node, context)`; the corresponding JSX/behavior still lives centrally in `formatex-html/src/components.tsx`. Package folders are editable extension points with shared contracts, but this is not completed per-component JSX ownership. Extracting each built-in renderer into its own package remains open; custom package TSX already uses the independent renderer API.

Shared component source packages now live in `formatex-core/components/<name>/` with separate `manifest.toml`, `schema.json`, `docs.json`, `typst.typ`, `html.tsx` and `html.css`. Core owns their common schema/docs, and the generated standalone distribution consumes shared IR through the PDF renderer. The full nested demo and named HTML/app integration fixtures pass; every component/option combination and real Android native interaction remain separate gates. Static HTML component content uses SSR alongside the hydrated React viewer shell, while interactive HTML components (`interactive = true` in `manifest.toml`, or React state/event handlers in `html.tsx`, such as `<tabs>`) hydrate as React Islands.

Every component is an HTML-like tag inside the Markdown. General rules (repeated from SKILL.md):

1. Always close tags: `<toc></toc>`, `<ref to="x"></ref>`. (`<img ...>` and `<include ... />` are the exceptions shown below.)
2. Attribute values are quoted strings: `radius="6"`, `break="true"`.
3. When a tag contains Markdown (paragraphs, bold, lists, math blocks, headings), leave a blank line after the opening tag and before the closing tag.
4. Lengths: bare number = points (`"12"`); `pt`, `mm`, `cm`, `in`, `em` allowed; `%` only where noted.
5. Colors: a preset name or a hex string (see [Color presets](#color-presets)).
6. Tags nest freely.
7. Unknown HTML/XML tags (such as `<details>`, `<summary>`, `<b>`, etc., not registered in the component schema) are ignored gracefully instead of raising an `Unknown component` error, and their inner Markdown/text renders normally.

Contents: [cover](#cover-standalone-cover-page) · [Standard Markdown](#standard-markdown) · [Footnotes](#footnotes-fn-and-markdown-footnotes) · [Tables](#tables) · [Lists](#lists) · [Numbered equations](#numbered-equations) · [Heading ids](#heading-ids-and-options) · [docheader](#docheader-title-block) · [picHeader](#picheader-picture-header) · [toc / lof / lot / lol](#toc-lof-lot-lol-contents-and-lists) · [alert](#alert-callout) · [box](#box-container) · [pullquote](#pullquote-highlighted-pull-quote) · [div](#div-container-with-tailwind-style-classes) · [Color presets](#color-presets) · [img](#img-image) · [fig + caption](#fig--caption-numbered-figure) · [cetz](#cetz-drawing) · [typ](#typ-typst-code-or-a-typst-file) · [lilaq](#lilaq-data-plots) · [Mermaid diagrams](#mermaid-diagrams) · [tree](#tree-file-and-folder-tree) · [chart](#chart-data-chart) · [grid + item](#grid--item-columns) · [align](#align-alignment) · [dir](#dir-text-direction-of-a-part) · [cite + bibliography](#cite--bibliography-citations) · [ref](#ref-cross-reference) · [span / def](#marking-text-and-defining-terms-span-anchor-def) · [code](#code-code-listing) · [diff](#diff-code-and-text-comparison) · [a and links](#links-and-a) · [kbd + badge](#kbd--badge) · [pill](#pill-inline-pill-label) · [stat](#stat-kpi-and-metric-card) · [steps + step](#steps--step-numbered-procedure) · [chat + user + ai](#chat--user--ai-ai-conversation) · [tabs + tab](#tabs--tab-interactive-tabbed-panels-html-only) · [note](#note-interactive-sticky-note-html-only) · [accordion + accitem](#accordion--accitem-collapsible-panels-html-only) · [reveal](#reveal-collapsible-hint-or-solution-html-only) · [flashcard](#flashcard-two-sided-study-flashcard-html-only) · [quiz](#quiz--question--qopt--explanation-interactive-quiz-html-only) · [copybox](#copybox-copyable-command-bar-html-only) · [stickynote](#stickynote-local-hashed-sticky-note-html-only) · [btn](#btn-interactive-button-html-only) · [toggle](#toggle-interactive-switch-or-checkbox-html-only) · [segmented](#segmented-segmented-single-choice-control-html-only) · [slider](#slider-interactive-range-slider-html-only) · [inputbox](#inputbox-single-line-validated-input-html-only) · [textbox](#textbox-multi-line-validated-text-box-html-only) · [toast](#toast-floating-event-notification-html-only) · [react](#react-inline-react-tsx-component-html-only) · [Theorem blocks](#theorem-blocks) · [include](#include-split-into-files)

---

## Native HTML behavior

Text and structural components render as native HTML, including cover, docheader, paragraph, letter, tree, exercise/choices/answers, todos, chat, comparison, diff, grid, steps, definitions, progress, pill, pullquote and stat. Interactive HTML components (`interactive = true` in `manifest.toml` or React state/event handlers in `html.tsx`), such as HTML-only `<tabs>` / `<tab>`, `<note>`, `<accordion>`, `<reveal>`, `<flashcard>`, `<quiz>`, `<copybox>`, `<stickynote>`, `<btn>`, `<toggle>`, `<segmented>`, `<slider>`, `<inputbox>`, `<textbox>`, `<toast>` and `<react>` (`typ = false`, omitted in PDF), hydrate as React Islands. Counters, digits, lists, citations and bibliography remain native content too. The existing documented attributes are shared with PDF; there is no alternate HTML authoring syntax. Charts and drawings (`<chart>`, `<cetz>`, `<lilaq>`) retain their Typst SVG rendering; arbitrary graphics in `<typ>` may use a frame too.

The same component and Markdown syntax is used for PDF and HTML. Native HTML wrappers for main content, lists, tables, quotes and alerts honor the merged document `dir`; automatic direction stays per block, while forced RTL/LTR remains forced. Paragraph justification and spacing, table `cols` / `head-align` / `body-align`, and heading look settings also apply to HTML. Heading `max-level` counts from the top outlined heading.

Global and local list options keep their numbering, prefixes/suffixes and markers in native HTML. Unordered markers are emitted as text instead of relying on browser-default bullets; `guides` (`line` / `tree`) are drawings for PDF and are not emitted around HTML lists. See [config.md](config.md#html-output-language).

The HTML toolbar's Find magnifier searches rendered document text literally and case-insensitively, including matches spanning text nodes; script/style text and copy controls are excluded. Ctrl / Cmd + F opens the same viewer panel. Native HTML word spacing uses the configured percentage where the browser supports it and an `em` fallback otherwise.

## Standard Markdown

- Headings `##` to `######` (sections start at `##`), **bold**, *italic*, lists (`-`, `1.`, and task lists `[ ]` / `[x]` / `- [ ]`), block quotes (`>`), horizontal rules (`---`), links, inline code, fenced code blocks, tables, LaTeX math `$...$` / `$$...$$`, Typst math `%...%` / `%%...%%` (percent-encoded `%` inside URLs and Markdown link destinations is never interpreted as Typst math).
- Block quotes get a colored bar on the start side (right for Persian).
- Fenced code blocks get line numbers. With a language (` ```python `) they also get a badge with the language name and icon. Aliases like `py`, `js`, `ts`, `sh`, `yml`, `md` work; an unknown language still shows its name.
- A ` ```mermaid ` block is not shown as code: it is drawn as a diagram (see [Mermaid diagrams](#mermaid-diagrams)).
- Numbered list items may use Persian digits (`۱.`, `۲)`); see [Lists](#lists).
- Pandoc-style citations `[@key]` create semantic citations outside protected code/math; inside code/math they stay literal. Keys must exist in the bibliography. `<cite>` is also available.
- Footnotes can be written using standard Markdown syntax or inline `<fn>` tags.
- Comments: `<!-- note -->` is removed before any other processing. It may sit mid-line or span lines (ends at the first `-->`; no nesting), so wrap a whole section in `<!--` … `-->` to switch it off: headings with `{#id}`, tables, components and `<include>` lines inside are ignored. A line holding only a comment disappears (a paragraph is not split). `<!--` inside fenced or inline code is plain text. Never write `-->` inside a comment you want to keep open. Use `<!--` for notes in the Markdown body; `#` comments belong to the YAML front matter only.

## Footnotes: `<fn>` and Markdown footnotes

```markdown
پاورقی معادل انگلیسی: <fn en="Artificial Intelligence">هوش مصنوعی</fn> و یادگیری ماشین<fn en="Machine Learning"></fn>.
پاورقی توضیحی فارسی: transformer<fn fa="معماری شبکه عصبی بر پایه خودتوجهی"></fn>.
پاورقی با متن دلخواه: <fn text="توضیحات تکمیلی">مفهوم</fn> یا پاورقی مستقل <fn>متن پاورقی</fn>.

پاورقی استاندارد Markdown: پاورقی فارسی[^fn-fa] و پاورقی انگلیسی[^fn-en].

[^fn-fa]: این یک پاورقی به زبان فارسی است.
[^fn-en]: This is an explanatory footnote in English.
```

| Tag / Syntax | Notes |
|--------------|-------|
| `[^label]` + `[^label]: ...` | Standard Markdown footnote. Definition appears at the bottom or anywhere in the file; multi-line continuations indented with 4 spaces or tab. |
| `<fn en="...">word</fn>` | Translation footnote in English (set LTR with Latin font). Body is optional. |
| `<fn fa="...">word</fn>` | Explanatory footnote in Persian (set RTL with Persian font). Body is optional. |
| `<fn text="...">word</fn>` | Footnote with arbitrary text, detecting direction automatically. Body is optional. |
| `<fn>body</fn>` | Direct inline footnote (alias: `<footnote>`). |

| Attribute | On | Values | Default |
|-----------|----|--------|---------|
| `en` | fn | English footnote text | none |
| `fa` | fn | Persian footnote text | none |
| `text` | fn | Custom footnote text | none |
| `dir` | fn | `rtl`, `ltr`, `auto` | `auto` |

- **Bidirectional numbers:** Footnote numbers automatically render with Persian digits (`۱`, `۲`, ...) in RTL context and Latin digits (`1`, `2`, ...) in LTR context.
- **Direction detection:** Footnote entries at the bottom of the page detect their own content direction, so English entries are left-aligned and Persian entries are right-aligned regardless of document direction.
- **HTML:** Markdown footnotes and inline `<fn>` / `<footnote>` tags keep their full content as native numbered references and a single endnotes section.

## Tables

A plain Markdown table. Optionally, one `{...}` line directly above it (a blank line in between is allowed):

```markdown
{width=full caption="مقایسهٔ روش‌ها" #tbl-compare}
| روش | دقت | زمان |
|:----|:---:|----:|
| الف | ۹۵٪ | ۱۲ |
```

| Option | Values | Default |
|--------|--------|---------|
| `width` | `auto` = as wide as the content; `full` = the full text width | from `config.toml` `[table] width` |
| `cols` | Comma-separated column widths, one per column: `auto`, `%` (`20%`, `50%`), `fr` (`1fr`, `2fr`) or plain positive numbers (`1,2,1`, treated as `fr`), and fixed lengths (`pt`, `mm`, `cm`, `in`, `em`, `px`) | automatic sizing |
| `align` | `center`, `left`, `right`, `start`, `end`: where an `auto`-width table sits | enclosing `<align>`, else `[table] align` |
| `caption` | Text above the table, quoted if it has spaces. Markdown and math inside it are not processed. | none |
| `#id` | Id for `<ref>` | none |
| `span` | `column` = stays in its text column; `all` = in a multi-column document, floats to the top or bottom of a page across all columns | `[table] span`, else `column` |
| `head-align` | Text alignment of the header row (`center`, `left`, `right`, `start`, `end`); overrides the `:---` / `---:` colons | the colons |
| `body-align` | The same for all other rows | the colons |

- Options are space-separated, in any order. Unknown options or values are errors.
- A table with `caption` or `#id` is numbered: «جدول ۱» or "Table 1", following the caption's language. Captioned tables appear in `<lot>`.
- Column alignment comes from the separator row: `:---` left, `---:` right, `:---:` center.
- Full-width tables size columns like a browser: narrow columns keep their width, wide ones share the rest and wrap.
- Explicit column widths (`cols="20%,50%,30%"`, `cols="1fr,2fr,auto"`, `cols="3cm,auto,1fr"`, `cols="1,2,1"`) work in both PDF and HTML. Using `%`, `fr`, or plain positive numbers automatically expands the table to full width; the count of widths must match the table's column count (a mismatch is a PDF compile error).
- In cells: don't write a literal `|` (in math use `\mid`). For tall math like fractions use `$\displaystyle\frac{a}{b}$`.
- The table look (rules, frame, stripes) comes from the feel; you don't style tables.

## Lists

Bulleted (`-`, `*`, `+`) and numbered (`1.`, `1)`) Markdown lists. Numbered items may be written with Persian (or Arabic-Indic) digits; `۱.` and `۲)` make a real numbered list, exactly like `1.`:

```markdown
۱. جمع‌آوری داده
۲. پاک‌سازی داده
```

- Only `.` and `)` after the number make an item; `۱- item` is plain text.
- After a blank-line separation, an explicit number differing from the expected next marker starts a new list at that value: `۱.`, `۲.`, blank, `۲.` restarts at 2. Loose `۱.`, blank, `۲.`, blank, `۳.` remains continuous. A paragraph or `{...}` line can also separate lists.
- How every list is numbered and bulleted comes from `[list]` in `config.toml` or front matter `list:` (numbers, prefix, suffix, marker, indent; see config.md). Default: Persian digits in a Persian list, Latin in an English one.

Optionally, one `{...}` line directly above a list (a blank line in between is allowed) sets options for that list:

```markdown
{numbers=abjad suffix=")" caption="مراحل داوری" #list-review}
1. خواندن مقاله
2. نوشتن گزارش
   - خلاصه
   - نقاط قوت و ضعف
3. ارسال تصمیم
```

| Option | Values | Default |
|--------|--------|---------|
| `numbers` | `auto`, `fa` (۱ ۲ ۳), `en` (1 2 3), `fatxt` (یک، دو، سه), `rome` (I II III), `abc` (a b c), `abjad` (الف ب ج د), `alefba` (الف ب پ ت) | `[list] numbers`, else `auto` |
| `prefix` | Text before the number: `"("` with `suffix=")"` gives «(۱)» | `[list] prefix`, else none |
| `suffix` | Text after the number: `"."`, `")"`, `"-"`, `":"`, `""` | `[list] suffix`, else `"."` |
| `marker` | Bullet: a character or `disc`, `circle`, `square`, `dash`, `triangle`, `arrow`, `check`, `star`, `none`; comma-separated = one per nesting level | `[list] marker` |
| `indent` | Extra indent: `2em`, `5mm` | `[list] indent` |
| `start` | First number (numbered lists only): `start=3` → «۳.», «ج)» | `1` |
| `caption` | Numbered caption below the list, quoted if it has spaces; Markdown inside is not processed | none |
| `#id` | Id for `<ref>`; numbers the list even without a caption | none |

- Options are space-separated, in any order, and also apply to lists nested inside. Unknown options, and `start` on a bulleted list, are compile errors.
- A list with `caption` or `#id` is a numbered block: «فهرست ۱: مراحل داوری» or "List 1: ...", following the caption's language. The list stays on the start side and can break across pages. `<ref to="list-review"></ref>` prints «فهرست ۱» / "List 1".
- The options cover the list up to the first line, after a blank line, that is neither indented nor a list item. A numbered list following after only a blank line merges into it and takes the same options.

### Task lists

Bare task-list lines (`[ ] task`, `[x] task`, `[X] task`) work natively without needing a leading `- `, alongside standard Markdown `- [ ]` / `- [x]`. Indent with `Tab` (or spaces) to nest subtasks to any depth:

```markdown
{progress=true color=teal strike=true}
[x] Prepare outline
[ ] Draft chapters
  [x] Introduction
  [ ] Methods
```

A `{...}` line directly above a task list supports standard list options (`guides`, `caption`, `numbering`, `caption-position`, `indent`, `#id`) plus:

| Option | Values | Default |
|--------|--------|---------|
| `color` | Accent color for checked boxes and progress bar (preset name, `accent`, or hex) | `accent` |
| `strike` | `true`: strike through and mute completed labels (without striking nested subtasks); `false`: plain text | `true` |
| `editable` | `true`: interactive checkbox toggling in HTML; `false`: read-only | `true` |
| `progress` | `true`: compact completion progress bar and counter above the list (live-updating in HTML); `false`: hidden | `false` |

- **PDF:** renders feel-matched vector checkboxes (sharp corners in `formal`, rounded in `standard`/`friendly`) without duplicate bullets.
- **HTML:** renders animated SVG checkboxes that are interactive when `editable=true`, persisting per-document state in `localStorage` (`fx-tasks:v1:<docHash>`, keyed by the embedded `fx-doc-id` hash or front matter `id` so copied/moved HTML exports keep their state) and in viewer state in live preview.

## Numbered equations

```markdown
$$e^{i\pi} + 1 = 0$$ {#eq-euler}

$$
\sum_{k=1}^{n} k = \frac{n(n+1)}{2}
$$ {#eq-sum}

طبق <ref to="eq-euler"></ref> ...
```

- `{#id}` goes on the line with the closing `$$` or `%%`, or alone on the next line. The number «(۱)» / "(1)" sits at the line end; `<ref>` prints «رابطهٔ (۱)» / "Equation (1)". Typst display math uses the same numbering: `%% e^(i pi) + 1 = 0 %% {#eq-euler}`.
- Whether unlabelled equations are numbered too is a config setting (`[equation] numbering`).

## Heading ids and options

```markdown
## روش پیشنهادی {#sec-method}
## سپاسگزاری {numbering=false}
## جمع‌بندی {#sec-summary fill=true underline=false color=purple}
```

- `{#id}` at the end of the heading line gives it an id; it's not printed anywhere.
- Other keys override the heading look for that heading only: `numbering` (`true`/`false`), `number-prefix` / `number-suffix` (quoted text before / after the number), `underline` (`true`/`false`), `fill` (`true`/`false`), `color` (preset or hex). An unnumbered heading does not use up a number.
- Braces that contain anything other than `#id` and `key=value` stay in the title as text.
- A heading without `{#id}` can still be referenced by its automatic anchor (slug: lowercase, punctuation removed, spaces → `-`). Links inside the heading are left out of it: `### پلتفرم Papers With Code ([paperswithcode.com](https://paperswithcode.com))` → `<ref to="پلتفرم-papers-with-code">`, `<a href="#پلتفرم-papers-with-code">` or `[...](#پلتفرم-papers-with-code)`. The full slug, link text included, also works.

## `<cover>`: standalone cover page

Place this block in the Markdown body exactly where the cover should appear, usually before `<toc>`:

```markdown
<cover institution="Example University" faculty="Engineering" department="Computing" type="Research report" title="Research title" subtitle="Optional subtitle" author="Author name" supervisor="Supervisor name" advisor="Advisor name" date="October 2026" frame="false" dir="auto">

**Additional information** can be written as Markdown here.

</cover>
```

| Attribute | Meaning | Default |
|---|---|---|
| `logo` | Image path relative to the `.md` file (or starting with `/` for the project root) | empty |
| `institution` | University or organization | empty |
| `faculty` | Faculty or school | empty |
| `department` | Department | empty |
| `type` | Document kind, such as thesis or report | empty |
| `title` | Main cover title | empty |
| `subtitle` | Subtitle | empty |
| `author` | Author text | empty |
| `supervisor` | Supervisor text | empty |
| `advisor` | Advisor text | empty |
| `date` | Date text | empty |
| `frame` | Draw a theme/feel-aware frame: `true` / `false` | `false` |
| `dir` | `auto`, `rtl` or `ltr`; `auto` resolves in context, including a surrounding `<dir>` | `auto` |

- All fields are optional; empty fields are omitted. Attribute values are strings, not list literals: use `author="A / B"` for several names or put multiline information in the Markdown body. Content is not filled from metadata automatically: write attributes explicitly or interpolate declared variables/metadata with `{{ }}`, such as `title="{{ course }}"` when `course` is defined.
- The optional body is ordinary Markdown for extra information; leave blank lines inside the block. Close an empty cover too: `<cover title="Title"></cover>`.
- **PDF:** exactly one standalone single-column page at the tag's position, with no header, footer or printed page number. It resets the page counter to zero, so the following body page is page 1, even when the tag occurs later in the document. Oversized PDF content is scaled down to keep the cover on that single page.
- **HTML:** a native section with the effective page height (297 mm for A4; custom and mobile heights are honored), responsive width and an internally scrolling content area, so extra information stays accessible without increasing the cover height. Its frame follows the theme and feel, with square corners in formal mode.
- Author/supervisor/advisor labels follow the resolved direction. A surrounding `<dir>` affects the cover unless its own `dir` explicitly overrides it.
- **Migration:** remove `cover:` front matter or `[cover]` settings and move their fields to this tag. Old cover settings and CLI switches have no effect. `frame` now defaults to `false`; use `frame="true"` to preserve a framed cover. Remove the tag itself to omit the cover.

## `<docheader>`: title block

```markdown
<docheader title="عنوان اصلی *با تأکید*" subtitle="زیرعنوان یا نام نویسندگان" subtitle2="زیرعنوان دوم، کوچک‌تر"></docheader>
```

The attributes are shortcuts for `<title>` of size 1, 2, 3 (Markdown and `$math$` allowed). For side images, more lines, extra text and a frame use the tags:

```markdown
<docheader color="blue" border="lrtb" fill="true">

<main>

<l-img src="images/logo.svg" height="2.5cm" />

<r-img src="images/ocean.svg" width="3cm" />

<title size="1">

عنوان *اصلی*

</title>

<title size="2">

زیرعنوان

</title>

<title size="3">

خط کوچک‌تر و خاکستری‌تر

</title>

</main>

<info>

نویسنده — دانشگاه — ۱۴۰۵

</info>

</docheader>
```

| Tag / attribute | Notes |
|-----------------|-------|
| `<main>` | Optional wrapper for the titles and images; its children may sit directly in `<docheader>`. |
| `<l-img src width height radius />` / `<r-img ... />` | Image at the physical left / right edge (same in Persian and English). Default height `4em` when no width. Self-closing. |
| `<title size="1\|2\|3" color>` | One line; lines stack in order. `1` large + heading color, `2` medium + muted, `3` small + more gray. A one-line title is plain text; for Markdown or math write the tag on its own line with blank lines inside. |
| `<info>` | Ordinary Markdown below the titles, not centered (follows the text direction); put `<align>` inside it to center. |
| `color` (on `<docheader>`) | Tailwind color name, preset or hex for both line and fill (theme-aware). Only picks the color; nothing is drawn by it. `border-color` / `fill-color` override it separately. |
| `border` | Sides with a line, letters of `lrtb` (left, right, top, bottom); default none. Corners are rounded only with all four sides or no line. |
| `fill` | `true` / `false`; default `false`. |
| `radius`, `padding` | Frame rounding (the feel's value, square in `formal`) and inner space (`1em`). |

Use it once, at the top of the body, when there is no cover page (or in addition to it). In a multi-column document it spans all columns. Images wider than 30% of the line shrink on small pages.

## `<picHeader>`: picture header

A full-width image with a black-to-transparent gradient rising from the bottom, a large white title and an optional subtitle. Self-closing.

```md
<picHeader src="images/ocean.svg" title="Title" subtitle="Optional subtitle" height="60mm" />
```

| Attribute | Meaning | Default |
|-----------|---------|---------|
| `src` | Image path (required) | |
| `title` | Large white title (required) | |
| `subtitle` | Optional smaller line under the title | none |
| `height` | Height of the picture (`mm`, `cm`, `pt`, ...) | `60mm` |
| `break` | `false`: placed where it is written. `before`: starts a new page | `false` |
| `margin-x` | `true`: spans the text width. `false`: bleeds across the page margins, corners become square | `true` |
| `dir` | Direction of the title and subtitle: `auto` (default: the document's setting, else the title's first letter), `rtl`, `ltr` | `auto` |
| `margin-y` | Only with `break="before"`. `true`: sits at the top margin. `false`: sticks to the top edge of the page, top corners become square | `true` |

- Title and subtitle follow the direction of the title's first letter.
- With several columns, `margin-x="false"` is ignored (the picture fills its column).
- With `margin-y="false"` the picture covers the page header.

## `<toc>`, `<lof>`, `<lot>`, `<lol>`: contents and lists

```markdown
<toc depth="2" break="true"></toc>

<lof></lof>

<lot></lot>

<lol break="after"></lol>
```

| Attribute | Values | Default |
|-----------|--------|---------|
| `dir` | `rtl` (all entries RTL), `ltr`, `auto` (each entry follows its own title) | `rtl` |
| `title` | Any text | `<toc>`: «فهرست مطالب» (`Contents` when `dir="ltr"`); `<lof>`: «فهرست شکل‌ها» / "List of Figures"; `<lot>`: «فهرست جدول‌ها» / "List of Tables"; `<lol>`: «فهرست کدها» / "List of Listings" |
| `numbers` | `rtl` = Persian digits (lists: «شکل ۱»), numbers on the right; `ltr` = Latin digits ("Figure 1") on the left; `auto` = each entry follows its title / caption | `<toc>`: `rtl` (`ltr` when `dir="ltr"`); lists: `auto` |
| `depth` | `<toc>` only: number of heading levels listed, counted from the document's top level (headings from `##`: `1` = sections, `2` = + subsections) | all levels |
| `pages` | `true` = dot leaders + page numbers, `false` = titles only | `true` |
| `break` | `true` (own page), `before`, `after`, `false` | `false` |

- `<toc>` lists the headings. `<lof>` lists figures (`<fig>`, `<tree>`, `<chart>`) that have a caption; `<lot>` tables that have a caption; `<lol>` `<code>` listings that have a caption.
- For an English document use `<toc dir="ltr"></toc>`.
- To keep the lists together on their own page(s): `break="true"` on `<toc>` (or `before` on the first), nothing on the middle ones, `break="after"` on the last.

## `<alert>`: callout

```markdown
<alert type="warning">

**توجه:** این کار داده‌ها را پاک می‌کند.

</alert>
```

| Attribute | Notes |
|-----------|-------|
| `type` | `note` (purple, note icon), `info` (blue, circle-info), `tip` (teal, lightbulb), `success` (green, circle-check), `warning` (yellow, triangle-exclamation), `danger` (red, circle-xmark), `important` (pink, circle-exclamation). Without a type: neutral gray, no icon. |
| `color` | Preset name or hex; overrides the type's color. |
| `icon` | A Font Awesome icon name (e.g. `rocket`, `heart`); overrides the type's icon. |
| `radius` | Corner radius as a **plain number** (`"6"`, not `"6pt"`). Default from the feel. |

The icon sits on the start side. Background, border and icon colors adapt to the theme.

## `<box>`: container

```markdown
<box color="blue">

متن داخل یک کادر آبی.

</box>

<box color="#e0efff" border="1" border-color="#2b8cc4" radius="6" padding="10pt">

Exact colors.

</box>
```

| Attribute | Default |
|-----------|---------|
| `color` | Background: preset or hex. Default transparent. |
| `border` | Border width: `0.6` when `color` is a preset, otherwise `0` (none). |
| `border-color` | Preset or hex. Default: the preset's hue, else the theme's rule color. |
| `radius` | Corner radius. Default from the feel. |
| `padding` | Inner spacing. Default `8pt`. |

A box takes the full available width; its height follows the content.

## `<pullquote>`: highlighted pull quote

```markdown
<pullquote author="Alan Kay" color="blue">

The best way to predict the future is to invent it.

</pullquote>

<pullquote author="سعدی" source="گلستان" color="purple">

بنی‌آدم اعضای یک پیکرند.

</pullquote>
```

| Attribute | Values | Default |
|-----------|--------|---------|
| `author` | Quote author name | none |
| `source` | Optional book, paper, or source title | none |
| `color` | <a href="#color-presets">Color preset</a> or hex | `purple` |
| `dir` | `auto`, `rtl`, `ltr` | `auto` |

- Leave blank lines inside `<pullquote>` so Markdown inside the quote body is parsed. Renders in both PDF and HTML.

## `<div>`: container with Tailwind-style classes

```markdown
<div tailwind="p-4 bg-blue rounded-lg border border-blue">

متن داخل یک کارت آبی.

</div>

<div tailwind="flex items-center justify-between gap-4 p-3 border-b">

<div tailwind="font-bold">عنوان</div>

<div tailwind="ml-auto px-2 bg-green rounded">جدید</div>

</div>
```

`tailwind` is a space-separated list of Tailwind-like classes. Block syntax: opening tag on its own line, blank lines inside. A `<div>` fills the available width; nest `<div>`s for rows and columns. Optional `dir="auto|rtl|ltr"` as on `<grid>`.

| Group | Classes |
|-------|---------|
| Display | `block`, `flex`, `inline-block`, `inline-flex` (shrink to content), `hidden` |
| Flex container | `flex-row`, `flex-row-reverse`, `flex-col`, `flex-col-reverse`, `flex-wrap`, `flex-wrap-reverse`, `flex-nowrap` |
| Alignment | `justify-start/end/center/between/around/evenly`, `items-start/end/center/stretch/baseline`, `content-*` (wrapped lines, needs `h-*`), `self-*` |
| Flex item | `flex-1`, `flex-auto`, `flex-initial`, `flex-none`, `grow`, `grow-0`, `shrink`, `shrink-0`, `basis-*`, `order-N`, `order-first`, `order-last` |
| Gap | `gap-N`, `gap-x-N`, `gap-y-N`, `space-x-N`, `space-y-N` |
| Padding / margin | `p-N`, `px-`, `py-`, `pt-` `pb-` `pl-` `pr-` `ps-` `pe-`; same with `m-`; `-mt-2`; `mx-auto`, `ml-auto` |
| Size | `w-N`, `w-1/2`, `w-full`, `w-fit`, `h-N`, `max-w-md` (`xs` to `7xl`, `prose`) |
| Colors | `bg-*`, `text-*`, `border-*` with a preset (`blue`), shade (`blue-200`), percent (`blue/20`), theme color (`accent`, `muted`, `secondary`, `rule`, `fg`, `heading`, `code`) or `[#hex]` |
| Text | `text-xs`..`text-9xl`, `text-[14pt]`, `font-thin`..`font-black`, `font-mono`, `italic`, `underline`, `line-through`, `leading-*`, `tracking-*`, `text-left/center/right/start/end/justify` |
| Border / rounding | `border`, `border-2`, `border-t/b/l/r/x/y/s/e`, `border-dashed`, `border-dotted`, `rounded`, `rounded-sm/md/lg/xl/2xl/3xl/full/none`, `rounded-t-lg`, `rounded-tl`, `rounded-s`, `rounded-[8pt]`, `overflow-hidden` |
| Variants | `dark:`, `light:`, `rtl:`, `ltr:`, `formal:`, `standard:`, `friendly:` before any class |

- Spacing is `0.25em` per step (`p-4` = `1em`) and follows `scale`; `[...]` takes any length (`p-[10pt]`).
- A color name without a shade is the same theme-aware tint as `<box color>`; a shade (`bg-blue-100`) is exactly Tailwind's color (the mirrored shade on a dark theme); `/N` mixes that percent into the page color (text color for `text-*`). `white` is the page color, `black` the text color.
- Rounding scales the feel's box radius, so `formal` stays square whatever the class says.
- Every nested `<div>` and every run of content between blank lines is one flex item; internal/source metadata does not count as another item. Equal `flex-1` children share available width, including nested card/pill rows. `flex-col` without `h-*` is normal flow and breaks across pages.
- An unknown class is a compile error naming it. Grid classes and shadows are not supported; use `<grid>`.
- In a `flex-col` text lines stack with no extra leading, so add `gap-1` or more between text items.

## Color presets

The whole Tailwind palette: `slate`, `gray`, `zinc`, `neutral`, `stone`, `red`, `orange`, `amber`, `yellow`, `lime`, `green`, `emerald`, `teal`, `cyan`, `sky`, `blue`, `indigo`, `violet`, `purple`, `fuchsia`, `pink` and `rose`. A name alone is the 500 shade; a shade (`blue-200`, `50` to `950`) names that exact one (only `<div tailwind>` uses it as is, on a dark theme the mirrored shade). Accepted by `color` / `border-color` on `<box>`, `color` on `<alert>`, `<badge>` and `<steps>`, and by heading `color`. Presets are tinted to match the active theme (light or dark), so they always look right; hex colors are used as given on light themes and softened on dark ones. An unknown name is an error.

## `<img>`: image

```markdown
<img src="images/ocean.png" alt="دریا" width="60%" radius="8">
```

| Attribute | Notes |
|-----------|-------|
| `src` | Required. Path relative to the current `.md` file (start with `/` for the project root), an `https://` URL, or an external `file://` URL. PNG, JPG or SVG. |
| `alt` | Alternative text. |
| `width`, `height` | Size (length or `%`). |
| `radius` | Corner rounding. Default from the feel. `50%` on a square image makes a circle. |
| `span` | `column` (default) or `all`: in a multi-column document, across all columns at the top or bottom of a page. Inside a `<fig>`, put it on the `<fig>`. |

`<img>` needs no closing tag. Use it alone or inside `<fig>`. Markdown image syntax `![alt](path)` also works for a plain image.

## `<fig>` + `<caption>`: numbered figure

```markdown
<fig id="fig-arch" height="6cm">
<img src="images/architecture.png" alt="معماری">
<caption>معماری کلی سامانه.</caption>
</fig>
```

| Attribute | Notes |
|-----------|-------|
| `id` | Id for `<ref>`. |
| `align` | `center` (default, or the enclosing `<align>`), `left`, `right`, `start`, `end`. |
| `width`, `height` | Size of the image or drawing. `%` width is relative to the text width. |
| `ratio` | `16/9`, `16:9` or `1.5`: crops the image to that ratio (images only). |
| `span` | `column` (default) or `all`: in a multi-column document, the figure goes across all columns, at the top or bottom of a page; a `%` width is then relative to the full text width. Use it for wide figures in two-column papers. |

- Instead of `<img>`, a `<fig>` can hold a `<cetz>` drawing or a ` ```mermaid ` block (with blank lines around the block). A `<cetz>` drawing in a `<fig>` is never wider than the line and `width` / `height` only shrink it; a Mermaid diagram is sized like an image (enlarged or shrunk).
- `<caption>` is optional; Markdown inside it is not processed. The label follows the caption's language: «شکل ۱» / "Figure 1". Captioned figures appear in `<lof>`.
- Two figures side by side: put each `<fig>` in an `<item>` of a `<grid cols="2">`.

## `<cetz>`: drawing

Draws a diagram from CeTZ drawing code placed in a ` ```typ ` fenced block inside the tag, usually inside a `<fig>`:

````markdown
<fig id="fig-axes" height="4cm">
<cetz unit="1cm">

```typ
line((-1.5, 0), (1.5, 0), mark: (end: ">"))
line((0, -1.5), (0, 1.5), mark: (end: ">"))
circle((0, 0), radius: 1, stroke: theme.accent)
content((1.2, 1.2), [نقطهٔ $P$])
```

</cetz>
<caption>یک دایره روی محورها.</caption>
</fig>
````

| Attribute | Notes |
|-----------|-------|
| `unit` | Length of one coordinate unit. Default `1cm`. |
| `src` | Load the drawing code from a file instead of the block. |

- Available without imports: `line`, `rect`, `circle`, `arc`, `bezier`, `content`, `grid`, `group`, `set-style`, and the rest of the CeTZ drawing functions, plus `let`, `for`, `calc.*`, `$math$` and `text(...)[...]`.
- Math in labels is written in **LaTeX**, as in the text: `content((0.7, 0.3), [کاشی‌های $B_r \times B_c$])`, `content((0, 0), $\frac{a}{b}$)`. Use `\$` for a literal dollar sign in a label.
- Label text is Typst markup, but Markdown habits are accepted: `[**bold**]` is bold, `[صفحهٔ #۰۳]` prints the `#`. Use `#name(...)` only to call a function, e.g. `[#text(fill: theme.accent)[...]]`.
- Labelled boxes: don't put a `content` on top of a fixed-size `rect`; long text spills out. Let the label draw its own frame so it grows with the text, and connect arrows to its anchors:
  ```typ
  content((0, 1.6), box(width: 2.8cm, align(center)[ضرب ماتریسی]), name: "mm",
    frame: "rect", padding: (x: 0.2, y: 0.15), fill: theme.bg, stroke: 0.8pt + theme.rule)
  content((0, 0), box(width: 2.8cm, align(center)[جمع سوگیری]), name: "bias",
    frame: "rect", padding: (x: 0.2, y: 0.15), fill: theme.bg, stroke: 0.8pt + theme.rule)
  line("mm.south", "bias.north", mark: (end: ">", fill: theme.fg))
  ```
  Several lines in one frame: `box(width: 5cm, stack(spacing: 0.8em, align(center)[...], align(center)[...]))`.
- Persian diagrams read right to left: put the first step on the right and point arrows leftwards.
- Don't give `height` to a `<fig>` that holds a drawing unless it is too big: it shrinks the whole drawing, text included. Size the drawing with `unit` and its coordinates instead.
- Colors: use `theme.fg`, `theme.bg`, `theme.accent`, `theme.heading`, `theme.muted`, `theme.rule` rather than fixed hex, so drawings work on dark themes. Default strokes already use `theme.fg`.
- Each `content(...)` label gets its own direction from its first letter.
- Inside `<fig>`, `width`/`height` are maximums (a large drawing shrinks to fit; a small one keeps its size). Outside `<fig>` it is centered at natural size.
- Use drawings only for real diagrams; for an existing picture use `<img>`. For standard diagram types (flowchart, sequence, class, state, ER, pie), a Mermaid block is usually quicker.

## `<lilaq>`: data plots

For plots of data (axes, ticks, grid, filled areas, scatter, bars) use [Lilaq](https://typst.app/universe/package/lilaq) 0.6.0 instead of `<cetz>`. Put the code in a fenced code block inside the tag. The block is Typst code and its last expression must be an `lq.diagram(...)`:

````markdown
<lilaq>

```typ
let xs = range(0, 17).map(i => i * 1000)
let ys = (1.45, 1.45, 0.37, 0.84, 0.92, 1.07, 1.27, 1.14, 1.15, 1.25, 1.4, 1.39, 1.37, 1.36, 1.38, 1.43, 1.45)
lq.diagram(
  title: strong[Syscall impact on user-mode IPC],
  xlabel: [Time (in cycles)], ylabel: [User-mode IPC],
  width: 11cm, height: 5cm,
  xaxis: (exponent: none),
  lq.fill-between(xs, ys, y2: xs.map(_ => 1.45), fill: theme.accent.transparentize(45%)),
  lq.plot(xs, ys, color: theme.fg, stroke: 1.6pt),
  lq.place(8800, 0.62, [Lost performance], align: left),
)
```

</lilaq>
````

| Attribute | Notes |
|-----------|-------|
| `src` | Load the code from a file (`src="plots/x.typ"`) instead of the code block. |

- **Scope:** `lq` (the Lilaq module, also `lilaq`), the active `theme` dictionary and `zoom` are available without importing. Everything in the [Lilaq documentation](https://lilaq.org) works: `lq.plot`, `lq.scatter`, `lq.bar`, `lq.fill-between`, `lq.hlines`, `lq.place`, `lq.colormesh` and so on.
- **Theme-aware:** text, axis lines and ticks use the theme's text color, the grid uses its rule color, so plots stay visible on dark themes. Colors you pass yourself should come from `theme` too (`theme.accent`, `theme.fg`, ...).
- **LaTeX math in labels** works as in `<cetz>`: `[$B_r \times B_c$]`.
- **Inside `<fig>`** a plot behaves like a drawing: it supports `id`, `align` and a caption, and a plot wider than the line is shrunk to fit. On its own it is centered.
- **Plot or drawing?** Lilaq draws data with real axes. For boxes, arrows and hand-placed shapes use `<cetz>`; for a quick bar, line or pie chart from a table use `<chart>`.
- **Gotchas:** `range` takes a named step (`range(0, 10, step: 2)`), and `lq.place(x, y, ...)` uses data coordinates. Typst fetches the package on the first build, so that build needs internet access.

## `<typ>`: Typst code or a Typst file

In HTML, inline textual Typst is native selectable content, including headings and styled text. A `src` file or code containing vector-drawing operations retains framed SVG output. This affects rendering only; the tag syntax is unchanged.

Puts Typst straight into the document: a fenced code block of Typst markup inside the tag, or `src="file.typ"` for a file. The result is set in place, as if the text of that file stood there.

````markdown
<typ src="parts/intro.typ"></typ>

<typ>

```typ
== A section written in Typst

The accent is #text(fill: theme.accent)[this color].

#include "parts/table.typ"
```

</typ>
````

- `src` is a Typst file relative to the current `.md` file (start with `/` for the project root, like `src` of `<img>`), or the code block; `dir="auto|rtl|ltr"` sets the text direction of the result (default `auto`).
- **Nested includes work.** A `src` file is included by Typst itself: the `#include "..."` / `#import "..."` lines inside it resolve relative to the file that holds them, at any depth, and each file is set where it is included.
- **Relative `#include` / `#import` paths in a code block** resolve relative to the `.md` file that holds the `<typ>` tag (start a path with `/` for the project root). `@preview/...` packages and URLs stay as written.
- **Scope:** a code block sees `theme`, `zoom` and `feel`; anything else it imports (`#import "/src/kit.typ": *` brings the engine's whole kit). A `src` file sees nothing by default: start it with that import when it needs the theme.
- It is markup, so headings, lists, `#figure`, `#table` and the rest work, and the document's rules apply: headings join the numbering and the table of contents, text takes the theme. `#set` / `#show` inside a file or block stay inside it.

## Mermaid diagrams

A fenced ` ```mermaid ` block anywhere in the document is drawn as a diagram. Inside a `<fig>` it becomes a numbered figure:

````markdown
<fig id="fig-review">

```mermaid
flowchart LR
    A["ورود مقاله"] --> B{"معتبر است؟"}
    B -->|بله| C["داوری"]
    B -->|خیر| D["رد اولیه"]
    C --> E["تصمیم نهایی<br>سردبیر"]
```

<caption>روند بررسی مقاله.</caption>
</fig>
````

- **Alone:** placed like other blocks, centered (or on the side of the enclosing `<align>`).
- **Size options** on the fence line: ` ```mermaid width=60% ` or ` ```mermaid height="4cm" ` (same units as `<img>`: `%` of the line width, `cm`, `mm`, `pt`, `em`, bare number = points). The diagram is sized exactly like an image, enlarged or shrunk, text included; with both it fits inside that box, keeping its proportions, no cropping. Only `width` and `height` are allowed; anything else is an error.
- **Without a size:** natural size (labels 12pt, pie title 15pt, both follow `scale`), shrunk to the line width if wider.
- **In `<fig>`:** `id`, `align`, `span="all"` and `<caption>` work as for images. The `<fig>`'s `width` / `height` size the diagram the same way as the fence options and win over them; `ratio` is ignored. Leave a blank line before and after the code block.
- **Corners** follow the feel: square in `formal`, slightly rounded in `standard`, clearly rounded in `friendly` (nodes, subgraphs, actors; edge labels like badges). Round `A(...)` and stadium `A([...])` nodes keep their own shape.
- **Colors** come from the theme automatically (nodes = light accent tint, lines = muted, subgraphs = code background, notes = secondary tint, pie slices = accent/secondary tints). `%%{init: ...}%%` theme settings are replaced by the template theme, so leave them out; also avoid fixed colors (`style`, `classDef`), which don't adapt to dark themes.
- **Persian labels:** quote any label with Persian text or spaces (`A["ورود مقاله"]`, edge labels `-->|بله|`). Long labels wrap automatically, each line right to left in the Persian font. `<br>` inside a quoted label forces a break.
- **Types:** `flowchart` / `graph` (`TD`, `LR`, ...), `sequenceDiagram`, `classDiagram`, `stateDiagram-v2`, `erDiagram`, `pie`, `gantt`, `mindmap` and the rest of what the renderer (mmdr) supports.
- **Limitations:**
  - The layout is mmdr's, not mermaid.js's; positions differ from the Mermaid Live Editor and not every Mermaid feature works.
  - Wide diagrams (long `LR` chains, sequence diagrams with many participants) shrink to the line width and their text gets small: prefer `TD`, short labels, or `span="all"` in two-column documents.
  - Some edge labels have no background box; mindmaps keep their own colors.
  - Syntax errors are not reported: the diagram comes out empty or incomplete. Keep the syntax simple and standard.

## `<tree>`: file and folder tree

Draws a folder structure from a fenced code block (any language or none) inside the tag, one file or folder per line, nested by indentation:

````markdown
<tree caption="ساختار پروژه" id="fig-tree">

```text
formatex/
  main.typ        # نقطهٔ ورود
  docs/
    doc_fa.md
  images/
    logo.png
  references.bib
```

</tree>
````

| Attribute | Notes |
|-----------|-------|
| `src` | Read the listing from a file (relative to the current `.md` file, or starting with `/` for the project root) instead of the code block. |
| `icons` | `true` (default) or `false`. Without icons, folders show a trailing `/`. |
| `caption` | Numbered caption below: «شکل ۱» / "Figure 1" by the caption's language. Listed in `<lof>`. No Markdown inside. |
| `id` | Id for `<ref>` (numbered even without a caption). |
| `span` | `column` (default) or `all`: across all columns in a multi-column document. |

- Blank lines around the code block (after the opening tag, before the closing tag).
- Indentation nests a line under the line above; a tab = 4 spaces. A name ending in `/` is a folder, and so is any line with indented children; the `/` is not printed.
- `name  # note` adds a muted note after the name.
- Output pasted from the `tree` command works unchanged: the `│ ├── └──` drawing (or ASCII `|`, `+--`, `\--`, `` ` ``) counts as indentation.
- Looks like a code block (code background, border, feel corners), code font, connector lines (rounded elbows, square in `formal`). Folders are bold with an accent folder icon (open when it has children); files get an icon by extension (programming languages, images, PDF, archives, CSV, text, `.bib`, `.lock`, video, audio, Office; `.git*` / `.env*` get a gear). Always laid out left to right, like code.

## `<chart>`: data chart

Draws a bar, line, pie or donut chart from a Markdown table inside the tag: the first column holds the category labels, the header row the series names, each other column is one series:

```markdown
<chart caption="تعداد دانشجویان ورودی" id="fig-chart-bar" y-title="نفر" values="true">

| رشته | ۱۴۰۲ | ۱۴۰۳ | ۱۴۰۴ |
|------|------|------|------|
| کامپیوتر | ۱۲۰ | ۱۴۵ | ۱۶۰ |
| برق | ۹۰ | ۸۵ | ۹۵ |

</chart>

<chart type="donut" caption="Time spent" values="true" unit="h" dir="ltr">

| Task | Hours |
|------|-------|
| Coding | 14 |
| Writing | 9 |
| Meetings | 4 |

</chart>
```

| Attribute | Notes |
|-----------|-------|
| `type` | `bar` (default), `line`, `pie`, `donut`. Pie / donut take exactly one value column; values ≥ 0, total > 0. |
| `src` | CSV file (relative to the current `.md` file, or starting with `/` for the project root) with the same layout (first row = header) instead of the table. |
| `values` | `false` (default) / `true`: print values on bars and points; on pie / donut also in the legend, and a donut shows the total in its centre. Slices of 22° or more always show their percentage. |
| `legend` | `auto` (default: shown for pie / donut or more than one series), `true`, `false`. |
| `unit` | Suffix for values and axis ticks (`%`, `h`, ...). In RTL charts `%` becomes `٪` and digits are Persian. |
| `width` | Length or `%`. Default `100%`. |
| `height` | Bare number (points) or length. Default `150` for pie / donut, `170` otherwise. |
| `x-title`, `y-title` | Axis titles (bar / line); the y title is rotated. |
| `min`, `max` | Fix the value axis range; otherwise a round scale is chosen (bar charts always include 0). |
| `colors` | Comma-separated presets, `accent` or hex `#rrggbb`, one per series (per slice on pie / donut), cycled. Default: theme accent, teal, pink, yellow, purple, green, red, blue. |
| `dir` | `auto` (default: from the caption, else the labels; follows the `dir` setting and `<dir>`), `rtl`, `ltr`. In RTL categories run right to left and pies go counter-clockwise. |
| `caption` | Numbered caption below: «شکل ۱» / "Figure 1". Listed in `<lof>`. No Markdown inside. |
| `id` | Id for `<ref>` (numbered even without a caption). |
| `span` | `column` (default) or `all`. |

- **Blank line after the opening tag and before the closing tag**, or the table is not parsed.
- Numbers may use Persian / Arabic digits, `٫` decimals, `,` / `٬` thousands separators and `%` / `٪` (stripped). An empty cell is a missing value (skipped).
- The look follows the feel: `formal` uses a sober palette (accent shades alternating with greys), square bars, outlined square markers, thin lines, a y-axis line, and sharp pie/donut slices with hairline gaps; `standard` uses the colorful palette, slightly rounded bar tops, small square markers, and slices with small gaps and slightly rounded corners; `friendly` uses the colorful palette, rounded bars, round markers and legend swatches, and slices with wide gaps, rounded corners and a thinner donut ring. Colors adapt to dark themes; slice percentages pick dark or light text for contrast; `colors` overrides the palette in any feel.
- Use a chart for real numeric data; for flowcharts and other diagrams use Mermaid, for a plain table of numbers keep the Markdown table.

## `<grid>` + `<item>`: columns

```markdown
<grid cols="2" gap-x="12pt">
<item>

ستون اول.

</item>
<item>

ستون دوم.

</item>
</grid>
```

| Attribute | On | Default |
|-----------|----|---------|
| `cols` | grid | `2` |
| `gap-x`, `gap-y` | grid | `1em` |
| `dir` | grid: `rtl`, `ltr`, `auto` | `auto` (from the content) |
| `span` | grid: `column`, `all` (multi-column documents: across all columns, at the top or bottom of a page) | `column` |
| `span` | item: number of columns it covers | `1` |
| `width` | item: `fill` (the box is as wide as the cell) or `auto` (as wide as its content) | `fill` |
| `height` | item: `fill` (the box is as tall as the row) or `auto` (as tall as its content) | `fill` |
| `halign` | item: `start`, `center`, `end` (also `left`, `right`) | surrounding alignment |
| `valign` | item: `start` (top), `center`, `end` (bottom) | `start` |

Items fill row by row, starting top-right in RTL and top-left in LTR. An item that doesn't fit the rest of a row moves to the next row.

- `width`, `height`, `halign` and `valign` act on the `<box>` or `<alert>` inside the item. By default boxes fill their cells, so boxes side by side get equal height; that is usually what you want.
- `halign` / `valign` only matter with `auto` (a box smaller than its cell): 3 × 3 positions. The text inside the box keeps its own alignment.
- Example: `<item width="auto" height="auto" halign="center" valign="center">` puts a small box in the middle of its cell.

## `<align>`: alignment

```markdown
<align>

این پاراگراف وسط‌چین است.

</align>

<align to="left">

Left-aligned, even if it is Persian.

</align>
```

- `to`: `center` (default), `left`, `right` (physical sides), `start`, `end` (follow each paragraph's direction). The value may also be a bare attribute: `<align right>`.
- Affects paragraphs, headings, lists, images, grid cells, the text inside alerts, boxes and theorem blocks, auto-width tables and figures. Code blocks stay left-aligned. It never changes text direction (use `<dir>` for that).

## `<dir>`: text direction of a part

```markdown
<dir to="ltr">

این پاراگراف فارسی از چپ به راست چیده می‌شود.

</dir>

<dir rtl>

This English paragraph is laid out right to left.

</dir>
```

- `to`: `auto` (default), `rtl`, `ltr`. The value may also be a bare attribute: `<dir rtl>`.
- `rtl` / `ltr` force that direction on everything inside, whatever its language: paragraphs, headings, lists, tables and cells, quotes, captions, alerts, boxes, steps, badges. Code stays LTR; `<cetz>` labels, Mermaid diagrams and `<kbd>` keep their own direction.
- `auto` brings back per-block detection (first letter) inside a document whose `dir` setting is `rtl` or `ltr` (config.md).
- Write it like `<align>`: tag on its own line, blank line, content, blank line, closing tag. Tags nest; the innermost wins.
- The page header and footer are not affected; they follow only the document's `dir`. `<cover>` resolves direction inside the surrounding `<dir>` unless its own `dir` overrides it.
- For a single paragraph, rephrasing or an RLM/LRM mark is usually enough; use `<dir>` for longer parts, e.g. a Persian section full of lines that start with English terms (`<dir rtl>`), or an English abstract inside a `dir: rtl` document (`<dir ltr>` or `<dir auto>`).

## `<cite>` + `<bibliography>`: citations

```markdown
ترنسفورمرها بر پایهٔ توجه‌اند <cite key="vaswani2017attention"></cite>.
چند منبع <cite key="knuth1984texbook, vaswani2017attention"></cite>.
با شمارهٔ صفحه <cite key="knuth1984texbook" page="ص. ۱۲"></cite>.
As <cite key="vaswani2017attention" form="prose"></cite> showed ...

<bibliography></bibliography>
```

| Attribute | On | Notes |
|-----------|----|-------|
| `key` | cite | BibTeX key(s), comma-separated. Must exist in the `.bib` file. |
| `page` | cite | Text added inside the brackets: `[2, ص. ۱۲]`. |
| `form` | cite | `normal` (default, e.g. `[2]` in IEEE style), `prose` (author name in the sentence), `author`, `year`, `full`. |
| `file`, `style`, `title`, `dir` | bibliography | Override the front matter `bibliography:` settings for this list. |

- Exactly one `<bibliography></bibliography>`, at the end of the document. Only cited entries are listed.
- If you write the `.bib` file too: standard BibTeX (`@article`, `@inproceedings`, `@book`, `@misc` with `url`, ...). Keys are free-form, e.g. `hewitt1977viewing`.

## `<ref>`: cross-reference

```markdown
طبق <ref to="thm-main"></ref> و <ref to="fig-arch"></ref>، در <ref to="sec-method"></ref> ...
<ref to="thm-main">این قضیه</ref>
```

- Targets: headings with `{#id}`, `<fig id>`, tables with `#id`, lists with `#id`, equations with `{#id}`, `<code id>`, `<diff id>`, theorem blocks with `id`.
- Printed text follows the language of the surrounding paragraph: «شکل ۱», «جدول ۲», «فهرست ۱», «رابطهٔ (۳)», «بخش ۴», «قضیه ۵», «کد ۱», «تغییرات ۱» or "Figure 1", "Table 2", "List 1", "Equation (3)", "Section 4", "Theorem 5", "Listing 1", "Diff 1".
- Paired `<ref to="id">custom text</ref>` preserves its body in PDF and HTML, replacing the generated label while retaining the link; empty paired tags use the generated label.
- Inline refs and definitions inherit their own lexical paragraph/scope direction. In a forced-RTL document, explicitly wrap English sections in `<dir ltr> ... </dir>` or `<dir to="ltr"> ... </dir>`; auto direction does not silently override the forced document setting.
- A heading without an id can be referenced by its exact text (`to="روش پیشنهادی"`), but an id is more robust.

## Marking text and defining terms: `<span>`, `<anchor>`, `<def>`

```markdown
یک <span id="term-ai">هوش مصنوعی</span> یا [شبکه‌های پیچیده]{#term-net} داخل پاراگراف. ارجاع: <ref to="term-ai"></ref>.

ما از <def id="term-ai" color="teal">شبیه‌سازی هوش انسانی</def> استفاده می‌کنیم.

<def id="fig-ocean" mode="block" title="اقیانوس" color="blue">
توضیح تعریف در یک بلوک.
</def>
```

- `<span highlight="true">text</span>` highlights text (`highlight` = `true` for yellow, a color preset, Tailwind name or hex; works with or without `id`; follows line breaks; the Markdown form takes it too: `[text]{highlight=green}`, `[text]{#x highlight=true}`). `<span id="x">text</span>` and the Markdown form `[text]{#x}` mark a piece of text inside a paragraph as a reference target; `<anchor id="x">` is the same (`name` works instead of `id`). `<ref to="x"></ref>` then shows that text as a link. `{#...}` inside fenced code is left alone.
- `<def>` shows a reference to any element with an id (heading, figure, table, equation, theorem, listing, diff, text fragment) together with a definition: `mode="inline"` (default) is a small badge inside the sentence, `mode="block"` is an icon and title above the body. An unknown `id` is a compile error.

| Attribute | Notes |
|-----------|-------|
| `id` (or `to`) | Required. The element it refers to. |
| `mode` | `inline` (default) or `block`. |
| `title` | Bold title; Markdown allowed. Default: the generated reference text («شکل ۱»), else the id. |
| `color` | Color preset, `accent` (default), `secondary`, `heading`, `muted` or hex. |
| `icon` | Font Awesome name; default `circle-question`. |
| `dir` | `rtl`, `ltr` or `auto` (default). |

## `<code>`: code listing

````markdown
<code src="examples/sample.py" lines="6-16" highlight="9-10,15" caption="فیبوناچی با حافظه" id="code-fib"></code>

<code highlight="2" caption="تعریف یک بازیگر" id="code-actor">

```python
class Actor:
    def receive(self, msg): ...
```

</code>
````

| Attribute | Notes |
|-----------|-------|
| `src` | File to load (relative to the current `.md` file, or starting with `/` for the project root). Without it, the fenced block inside the tag is used. |
| `lang` | Highlighting language. Default: the file extension or the fence language. |
| `lines` | `10-20`: show only these lines; line numbers keep the file's numbering. |
| `highlight` | `3` or `3,7-9`: lines drawn with a tinted band (shown line numbers). |
| `caption` | Numbered caption above: «کد ۱: ...» / "Listing 1: ...". Not processed as Markdown. |
| `id` | Id for `<ref>`; numbers the listing even without a caption. |
| `span` | `column` (default) or `all`: in a multi-column document, across all columns at the top or bottom of a page. Use it for long code lines in two-column papers. |

A plain fenced block is enough for code that needs no caption, number, range or highlight. HTML code remains selectable text with syntax coloring, line numbers and highlight bands; a `lines` slice preserves original file numbers. The language badge and copy button have their own header above the code rows.

## `<diff>`: code and text comparison

Give the two versions; the template finds the changes itself:

````markdown
<diff caption="مقایسهٔ فاکتوریل بازگشتی و تکراری" id="diff-fact">
<before title="بازگشتی (قدیم)">

```python
def fact(n):
    if n <= 1:
        return 1
    return n * fact(n - 1)
```

</before>
<after title="تکراری (جدید)">

```python
def fact(n):
    res = 1
    for i in range(2, n + 1):
        res *= i
    return res
```

</after>
</diff>

متن با تغییرات درون‌خطی: این مقدار <del>قدیمی</del> به <ins>جدید</ins> تغییر یافت.
````

- **Automatic diff:** `<before>` (alias `<old>`) and `<after>` (alias `<new>`) each hold a fenced code block, or `src="file"` (language from the extension). A line-by-line LCS diff (trailing spaces ignored) finds unchanged, removed (red) and added (green) lines. Never mark lines with `+` / `-`; there is no ```` ```diff ```` patch input. Exactly one `<before>` and one `<after>` (otherwise a compile error).
- **Blank lines** after the `<before>` / `<after>` opening tag and before its closing tag (Markdown inside a tag).
- **`mode="split"`** (default): side by side in one frame, halves joined by a thin divider, each with its own line numbers. Rows are equally tall on both sides (long lines wrap, the other side grows). Removed lines tinted red on the old side, added green on the new side; a changed block's removed and added lines share rows, the shorter side padded with empty, faintly hatched cells. Header row: titles with − / +. RTL: old version on the right (read first); LTR: on the left.
- **`mode="unified"`:** looks like an ordinary code block (left-aligned, same background, language badge top right, highlighting) with two line-number columns (old, new) and a sign column; removed rows red with −, added rows green with +.
- **Inline:** `<del>` = red tinted badge with strikethrough; `<ins>` = green tinted badge with underline.

| Attribute | On | Values | Default |
|-----------|----|--------|---------|
| `mode` | diff | `split`, `unified` (other values: compile error) | `split` |
| `lang` | diff | Highlighting language; overrides the fence/extension | fence of `<before>`, else `<after>` |
| `caption` | diff | Numbered caption «تغییرات ۱: ...» / "Diff 1: ..." | none |
| `id` | diff | Id for `<ref>` («تغییرات ۱» / "Diff 1") | none |
| `dir` | diff | `rtl`, `ltr`, `auto`: side order and default titles | `auto` |
| `span` | diff | `column`, `all` (across all columns) | `column` |
| `title` | before, after | Header title (split mode) | «نسخه قبل» / «نسخه بعد» or "Before" / "After", by direction |
| `src` | before, after | File to compare; language from its extension | none |

- Corners follow the feel's code-block radius (`feel.code`; square in `formal`). Colors come from the theme's red/green presets (light and dark themes).

## Links and `<a>`

```markdown
[مستندات Typst](https://typst.app/docs) یا <https://typst.app>
<a href="https://github.com/typst/typst">مخزن Typst</a>
<a href="#sec-method">بخش روش</a>
```

- Web links are colored, underlined and get a link icon.
- `<a href="#id">` links to an id in the document (heading, figure, table, code, equation), styled like `<ref>`.
- An empty `<a href="..."></a>` shows the address.

## `<kbd>` + `<badge>`

```markdown
برای ذخیره <kbd>Ctrl+S</kbd> را بزنید.
<badge color="green" icon="circle-check">پایدار</badge> <badge color="yellow">beta</badge> <badge>خنثی</badge>
```

- `<kbd>`: each `+`-separated key is drawn as a key cap; the shortcut always reads left to right.
- `<badge>`: small inline label. `color` = preset or hex (default neutral gray); `icon` = Font Awesome name; `size` = text size (default `1em` = same as the sentence, `0.8em` = a little smaller).

## `<pill>`: inline pill label

```markdown
Release status: <pill color="green" icon="check">Ready</pill> <pill color="blue">v2.0</pill>
```

| Attribute | Values | Default |
|-----------|--------|---------|
| `color` | Color preset, `accent`, or hex color | `accent` |
| `icon` | Optional Font Awesome icon name | none |

- Compact tinted inline pill label (renders in both PDF and HTML); detects direction from its text automatically.

## `<stat>`: KPI and metric card

```markdown
<grid cols="2">
<item>

<stat value="98.4%" label="Model accuracy" trend="+3.1%" color="green" />

</item>
<item>

<stat value="14 ms" label="Median latency" trend="-18%" color="blue" />

</item>
</grid>
```

| Attribute | Values | Default |
|-----------|--------|---------|
| `value` | Main metric value (required, e.g. `98.4%`) | — |
| `label` | Short description below the value (required) | — |
| `trend` | Optional change indicator (e.g. `+4.2%`) | none |
| `color` | <a href="#color-presets">Color preset</a>, `accent`, or hex color | `accent` |
| `dir` | `auto`, `rtl`, `ltr` | `auto` |

- Self-closing void tag (`<stat ... />`); renders in both PDF and HTML and pairs nicely with `<grid>`.

## `<counter>`

```markdown
<counter of="ex" label="تمرین %1." /> معادله را حل کنید.
<counter of="ex" label="تمرین %1." /> آن را ثابت کنید.
```

- Each `<counter of="ex" />` prints the next number of the counter `ex` (1, 2, 3 ...); every `of` name is its own counter. `label` is the printed text with `%1` (first level), `%2` ... in it; `label=""` or `hide` counts without printing.
- `format` as in numbered lists (auto, fa, en, fatxt, rome, abc, abjad, alefba), or a comma-separated list with one per level. `step` (default 1; `0` shows without adding), `set` (this use becomes that number), `level` (which level to step, default 1; the levels below go back to zero).
- Levels, a default `label`, `format` and the `separator` between the numbers are written once in `[counters.<name>]` of config.toml or under `counters:` in the front matter (`levels = 2`).

## `<icon>`

```markdown
انجام شد <icon name="check" color="green" /> و <icon name="triangle-exclamation" color="orange" size="1.3em" /> هشدار.
```

- Font Awesome icon inside a sentence. `name` (required); `color` = preset, Tailwind name or hex (default: surrounding text color); `size` (default `1em`); `solid="true"` for the solid style. The line height never changes.

## `<v>` + `<pagebreak>`

```markdown
<v size="2cm" />

<pagebreak />
<pagebreak to="odd" />
```

- `<v size="1em" weak="false" />`: vertical gap, on its own line. `size` is a length; `weak="true"` drops it at a page edge and next to other spacing.
- `<pagebreak weak="false" to="" />`: new page. `weak="true"` skips it on an empty page; `to="odd"` / `"even"` continues on the next odd or even page (may leave a blank one).

## `<steps>` + `<step>`: numbered procedure

```markdown
<steps>
<step title="جمع‌آوری داده">

داده‌ها از سه منبع گردآوری می‌شوند.

</step>
<step title="پاک‌سازی">

رکوردهای تکراری حذف می‌شوند.

</step>
</steps>
```

| Attribute | On | Notes |
|-----------|----|-------|
| `title` | step | Bold title next to the marker (optional). |
| `start` | steps | First number. Default `1`. |
| `color` | steps | Preset or hex. Default from the theme. |
| `dir` | steps | `rtl`, `ltr`, `auto` (default, from the content). |

Markers sit on a vertical line on the start side. A step body may contain lists, code, alerts.

## `<chat>` + `<user>` + `<ai>`: AI conversation

```markdown
<chat title="مرور ادبیات">

<user>

برای مرور ادبیات پایان‌نامه‌ام از کجا شروع کنم؟

</user>

<ai>

سه قدم اول:

1. **کلیدواژه‌ها** را از سؤال پژوهش دربیاورید.
2. منابع را با `Zotero` مدیریت کنید.

</ai>

</chat>
```

| Attribute | On | Values | Default |
|-----------|----|--------|---------|
| `style` | chat | `auto`, `transcript` (named turns with a bar on the start side), `assistant` (ChatGPT-like: your message in a bubble at the end side, the answer full width beside an avatar), `bubbles` (messenger: both sides in bubbles with avatars) | `auto` = from the feel: `formal` → `transcript`, `standard` → `assistant`, `friendly` → `bubbles` |
| `user-name` / `ai-name` | chat | Name over the messages | «شما» / "You", «هوش مصنوعی» / "AI" (by the chat's language) |
| `user-icon` / `ai-icon` | chat | Font Awesome name | `user` / `robot` |
| `user-color` / `ai-color` | chat | Preset or hex | Theme accent / secondary color |
| `frame` | chat | `true`, `false` | `true` (rules above and below in `formal`, a rounded panel otherwise) |
| `title` | chat | Heading with a chat icon above the messages | none |
| `width` | chat | Widest a bubble gets: `"80%"` of the line or a length (`"12cm"`) | `80%` |
| `dir` | chat | `rtl`, `ltr`, `auto` | `auto` = from the first message |
| `name` / `icon` | user, ai | Overrides the name / icon for this message only | the chat's |

- Every `<chat>` attribute can also be set in `[chat]` in `config.toml` or a `chat:` map in front matter (see config.md); attributes on the tag win.
- Messages hold any Markdown (lists, code blocks, math), with blank lines inside every tag. Put everything in `<user>` / `<ai>`: text between messages is not shown.
- Unknown attributes, styles or color names, and a `<chat>` without messages, are compile errors.

## `<tabs>` + `<tab>`: interactive tabbed panels (HTML only)

Interactive tabbed panels for HTML output (`typ = false` — omitted in PDF): `<tabs>` holds one or more `<tab title="...">` sections and hydrates as a React Island (`interactive = true`).

````markdown
<tabs variant="pill">
<tab title="Overview" icon="book">

Introductory Markdown, math, or code.

</tab>
<tab title="Code" icon="code">

```ts
console.log("hello")
```

</tab>
</tabs>
````

| Attribute | On | Values | Default |
|-----------|----|--------|---------|
| `variant` | tabs | `line` (underline bar), `card` (connected panel), or `pill` (segmented pills) | `line` |
| `color` | tabs | <a href="#color-presets">Color preset</a> or hex | Active theme accent |
| `active` | tabs | 1-based index of the initially active tab | `1` |
| `full` | tabs | `true`: stretch tab buttons evenly across the full width; `false` | `false` |
| `dir` | tabs | `auto`, `rtl`, `ltr` | `auto` |
| `title` | tab | Label displayed in the tab button | `"Tab N"` / «زبانه N» |
| `icon` | tab | Optional Font Awesome icon name shown beside the tab title | none |

- Switch tabs by clicking or with `Left` / `Right` / `Home` / `End` keyboard arrows (arrows respect RTL/LTR direction).
- Leave blank lines inside each `<tab>` so Markdown, math, and fenced code blocks inside it are parsed.
- Because `typ = false`, `<tabs>` is HTML-only and is omitted from PDF output.

## `<note>`: interactive sticky note (HTML only)

Interactive sticky note pad for HTML output (`typ = false` — omitted in PDF): `<note>` hydrates as a React Island (`interactive = true`) and auto-saves edits to `localStorage` keyed by the note ID and the document's content hash (`<meta name="fx-doc-id" ...>` / `meta.docHash`, overridable via front matter `id`).

```markdown
<note id="lecture-notes" title="My Study Notes" placeholder="Write personal takeaways here..." color="amber" />
```

| Attribute | Values | Default |
|-----------|--------|---------|
| `id` | Optional ID used as the note's storage key | Auto-generated node key |
| `title` | Header title for the note card | `"Personal Note"` / «یادداشت شخصی» |
| `placeholder` | Placeholder text shown when empty | localized prompt |
| `color` | <a href="#color-presets">Color preset</a> or hex | `amber` |
| `rows` | Minimum visible rows (auto-grows) | `3` |
| `dir` | `auto`, `rtl`, `ltr` | `auto` |

- Saved edits (`fx-notes:v1:<docHash>`) and `[ ]` task checkboxes (`fx-tasks:v1:<docHash>`) persist across copied, renamed, or moved standalone HTML exports.
- Optional body text inside `<note>...</note>` sets the initial default text; readers get Copy and Reset/Clear controls.
- Because `typ = false`, `<note>` is HTML-only and is omitted from PDF output.

## `<accordion>` + `<accitem>`: collapsible panels (HTML only)

Smooth animated collapsible panels for HTML output (`typ = false`, `interactive = true`):

```markdown
<accordion single="true" variant="separated" color="blue">
<accitem title="Overview" open="true" icon="sparkles" badge="New">

Content here, with full Markdown, math, or code.

</accitem>
<accitem title="Details">

Second collapsible panel.

</accitem>
</accordion>
```

| Attribute | On | Type / Values | Default |
|-----------|----|---------------|---------|
| `single` | accordion | `bool`: allow only one open panel at a time | `false` |
| `variant` | accordion | `bordered`, `separated`, `minimal` | `bordered` |
| `color` | accordion | <a href="#color-presets">Color preset</a> or hex | `accent` |
| `dir` | accordion | `auto`, `rtl`, `ltr` | `auto` |
| `title` | accitem | `string` (required): header title | — |
| `open` | accitem | `bool`: start expanded | `false` |
| `icon` | accitem | `string`: optional Font Awesome icon name | none |
| `badge` | accitem | `string`: optional trailing short badge text | none |

- Leave blank lines inside each `<accitem>` so Markdown inside is parsed.

## `<reveal>`: collapsible hint or solution (HTML only)

Smooth toggleable spoiler, hint, or solution drawer (`typ = false`, `interactive = true`):

```markdown
<reveal title="Detailed Proof" show-label="Show Solution" hide-label="Hide Solution" color="teal">

Here is the full proof.

</reveal>
```

| Attribute | Type / Values | Default |
|-----------|---------------|---------|
| `title` | `string`: optional label shown inside the revealed box header | none |
| `show-label` | `string`: toggle button label when closed | localized default |
| `hide-label` | `string`: toggle button label when open | localized default |
| `icon` | `string`: optional icon name | none |
| `open` | `bool`: start revealed | `false` |
| `color` | <a href="#color-presets">Color preset</a> or hex | `amber` |
| `dir` | `auto`, `rtl`, `ltr` | `auto` |

## `<flashcard>`: two-sided study flashcard (HTML only)

Interactive two-sided study flashcard (`typ = false`, `interactive = true`); the body holds the back side with full Markdown and math:

```markdown
<flashcard front="What is Typst?" tag="Engine" hint="Think compilation speed" color="purple">

A modern programmable typesetting system.

</flashcard>
```

| Attribute | Type / Values | Default |
|-----------|---------------|---------|
| `front` | `string` (required): question or prompt on the front face | — |
| `tag` | `string`: optional category chip | none |
| `hint` | `string`: optional subtitle under the front prompt | none |
| `color` | <a href="#color-presets">Color preset</a> or hex | `purple` |
| `dir` | `auto`, `rtl`, `ltr` | `auto` |

## `<quiz>` + `<question>` + `<qopt>` + `<explanation>`: interactive quiz (HTML only)

Interactive multiple-choice self-check quiz (`typ = false`, `interactive = true`) with rich Markdown `<question>`, `<qopt>`, and `<explanation>` child tags:

```markdown
<quiz points="2" persist="quiz-1">
<question>

Which file marks an HTML-only package?

</question>
<qopt>`schema.json`</qopt>
<qopt correct="true">`manifest.toml` with `typ = false`</qopt>
<explanation>

Setting `typ = false` in `manifest.toml` omits the tag cleanly in PDF.

</explanation>
</quiz>
```

| Attribute | On | Type / Values | Default |
|-----------|----|---------------|---------|
| `markers` | quiz | `letters` (ا-د / A-D), `numbers` | `letters` |
| `points` | quiz | `number`: optional point value badge | none |
| `persist` | quiz | `string`: storage key (`localStorage`) to remember chosen answer | none |
| `color` | quiz | <a href="#color-presets">Color preset</a> or hex | `indigo` |
| `dir` | quiz | `auto`, `rtl`, `ltr` | `auto` |
| `question` | quiz | `string`: optional plain-text fallback when `<question>` child tag is omitted | none |
| `explanation` | quiz | `string`: optional plain-text fallback when `<explanation>` child tag is omitted | none |
| `correct` | qopt | `bool`: mark this option as correct | `false` |

- Leave blank lines inside `<question>` and `<explanation>` for Markdown, math, or code blocks.

## `<copybox>`: copyable command bar (HTML only)

Command, token, or URL bar with one-click copy (`typ = false`, `interactive = true`):

```markdown
<copybox label="Install" prompt="$" icon="terminal" text="pnpm install formatex" color="sky" />
```

| Attribute | Type / Values | Default |
|-----------|---------------|---------|
| `text` | `string` (required): exact text copied to clipboard | — |
| `label` | `string`: optional tag label | none |
| `prompt` | `string`: optional terminal prompt prefix (e.g. `$` or `>`) | none |
| `icon` | `string`: optional Font Awesome icon beside label | none |
| `color` | <a href="#color-presets">Color preset</a> or hex | `sky` |
| `dir` | `auto`, `rtl`, `ltr` (surrounding label/button) | `auto` |

## `<stickynote>`: local hashed sticky note (HTML only)

Local persistent sticky note saved per document hash and note ID in `localStorage` via Formatex's storage helpers (`typ = false`, `interactive = true`):

```markdown
<stickynote id="local-scratch" title="Local Scratchpad" color="teal" rows="4" />
```

| Attribute | Type / Values | Default |
|-----------|---------------|---------|
| `id` | `string`: stable unique ID preserving saved text across edits | auto-generated |
| `title` | `string`: header title for the card | localized default |
| `placeholder` | `string`: placeholder text when empty | localized default |
| `color` | <a href="#color-presets">Color preset</a> or hex | `teal` |
| `rows` | `int`: minimum visible rows | `3` |
| `dir` | `auto`, `rtl`, `ltr` | `auto` |

## `<btn>`: interactive button (HTML only)

Interactive button supporting variants, icons, reactive `onclick` expressions, and event emission (`typ = false`, `interactive = true`):

```markdown
<btn label="Save" variant="solid" icon="floppy-disk" emit="notify" payload="Saved!" />
```

| Attribute | Type / Values | Default |
|-----------|---------------|---------|
| `label` | `string`: button text (falls back to inner text `<btn>...</btn>`) | none |
| `icon` | `string`: optional Font Awesome icon name | none |
| `color` | <a href="#color-presets">Color preset</a> or hex | `accent` |
| `variant` | `solid`, `soft`, `outline`, `ghost` | `soft` |
| `size` | `sm`, `md`, `lg` | `md` |
| `disabled` | `bool`: disable interaction | `false` |
| `emit` | `string`: event name emitted on click | none |
| `payload` | `string`: payload sent when emitting `emit` | none |

## `<toggle>`: interactive switch or checkbox (HTML only)

Interactive switch or tick checkbox synchronized via `bind`, controlled `value`, or `emit` (`typ = false`, `interactive = true`):

```markdown
<toggle variant="switch" bind="agreed" label="Enable details" description="Show extra diagnostics" />
```

| Attribute | Type / Values | Default |
|-----------|---------------|---------|
| `variant` | `switch` (pill) or `checkbox` (tick) | `switch` |
| `bind` | `string`: document boolean state variable name | none |
| `value` | `bool`: controlled boolean value | none |
| `default` | `bool`: initial boolean fallback | `false` |
| `label` | `string`: main toggle label | none |
| `description` | `string`: optional helper subtitle | none |
| `color` | <a href="#color-presets">Color preset</a> or hex | `accent` |
| `disabled` | `bool`: disable interaction | `false` |
| `emit` | `string`: event name emitted with new boolean value | none |

## `<segmented>`: segmented single-choice control (HTML only)

Segmented control bar for single-choice switching bound to document state or events (`typ = false`, `interactive = true`):

```markdown
<segmented bind="view" options="Table, Chart, Card" label="Display mode" />
```

| Attribute | Type / Values | Default |
|-----------|---------------|---------|
| `options` | `string` (required): comma-separated option labels | — |
| `bind` | `string`: document state variable name | none |
| `value` | `string`: controlled active option | none |
| `default` | `string`: initial option when uncontrolled | none |
| `label` | `string`: optional label beside/above the control | none |
| `color` | <a href="#color-presets">Color preset</a> or hex | `accent` |
| `full` | `bool`: stretch across the full line width | `false` |
| `size` | `sm`, `md` | `md` |
| `emit` | `string`: event name emitted with selected option | none |

## `<slider>`: interactive range slider (HTML only)

Range slider with live value pill, two-way `bind`, and event emission (`typ = false`, `interactive = true`):

```markdown
<slider bind="volume" label="Volume" min="0" max="100" step="5" unit="%" />
```

| Attribute | Type / Values | Default |
|-----------|---------------|---------|
| `bind` | `string`: document state variable name | none |
| `value` | `number`: controlled numeric value | none |
| `default` | `number`: initial fallback numeric value | none |
| `min` | `number`: minimum value | `0` |
| `max` | `number`: maximum value | `100` |
| `step` | `number`: step increment | `1` |
| `label` | `string`: descriptive label above the slider | none |
| `unit` | `string`: unit displayed beside the live value | none |
| `icon` | `string`: optional Font Awesome icon name | none |
| `color` | <a href="#color-presets">Color preset</a> or hex | `accent` |
| `show-value` | `bool`: show live value pill | `true` |
| `emit` | `string`: event name emitted with value on change | none |

## `<inputbox>`: single-line validated input (HTML only)

Compact single-line interactive input box with two-way `bind`, type/range/length/regex filtering, prefix/suffix, and live validation (`typ = false`, `interactive = true`):

```markdown
<inputbox bind="username" label="Username" type="alnum" allow="[a-zA-Z0-9_]" min-length="3" max-length="16" prefix="@" placeholder="ali_dev" color="blue" />
```

| Attribute | Type / Values | Default |
|-----------|---------------|---------|
| `bind`, `value`, `default` | `string`: state key, controlled value, or initial fallback | `""` |
| `label`, `placeholder`, `description` | `string`: header label, empty hint, and helper caption | none |
| `type` | `text`, `int`, `number`, `email`, `url`, `tel`, `alpha`, `alnum`, `persian`, `latin`, `password` | `text` |
| `filter` | `bool`: strip disallowed characters automatically while typing | `true` |
| `allow`, `pattern` (`regex`), `flags` | `string`: char-level regex filter, full-value validation regex, and regex flags | `flags`: `"u"` |
| `min`, `max` | `number`: numeric range bounds (for `int` / `number`) | none |
| `min-length`, `max-length` | `int`: character count limits | none |
| `required`, `trim`, `error` | `bool` / `bool` / `string`: require non-empty, trim on blur, custom error message | `false` / `false` / none |
| `icon`, `prefix`, `suffix` | `string`: leading Font Awesome icon, leading chip, trailing chip/unit | none |
| `size`, `clearable`, `color` | `sm`\|`md`\|`lg`, `bool`, <a href="#color-presets">color preset</a> or hex | `md`, `true`, `accent` |
| `disabled`, `readonly` | `bool`: disable editing / read-only | `false` |
| `emit`, `dir` | `string`, `auto`\|`rtl`\|`ltr` | none, `auto` |

## `<textbox>`: multi-line validated text box (HTML only)

Large multi-line interactive text box with two-way `bind`, type/length/regex filtering, auto-grow height, live character counter, and validation (`typ = false`, `interactive = true`):

```markdown
<textbox bind="summary" label="Executive Summary" rows="5" min-length="20" max-length="500" placeholder="Write a concise summary..." color="teal" />
```

| Attribute | Type / Values | Default |
|-----------|---------------|---------|
| `bind`, `value`, `default` | `string`: state key, controlled value, or initial fallback | `""` |
| `label`, `placeholder`, `description` | `string`: header label, empty hint, and helper caption | none |
| `type` | `text`, `alpha`, `alnum`, `persian`, `latin`, `int`, `number` | `text` |
| `filter` | `bool`: strip disallowed characters while typing | `true` |
| `allow`, `pattern` (`regex`), `flags` | `string`: char-level regex filter, full-value validation regex, and regex flags | `flags`: `"u"` |
| `min-length`, `max-length` | `int`: character count limits | none |
| `required`, `trim`, `error` | `bool` / `bool` / `string`: require non-empty, trim on blur, custom error message | `false` / `false` / none |
| `rows`, `auto-grow`, `show-count` | `int`, `bool`, `bool`: minimum lines, auto-expand height, live character counter | `4`, `true`, `true` |
| `color`, `disabled`, `readonly` | <a href="#color-presets">color preset</a> or hex, `bool`, `bool` | `accent`, `false`, `false` |
| `emit`, `dir` | `string`, `auto`\|`rtl`\|`ltr` | none, `auto` |

## `<toast>`: floating event notification (HTML only)

Floating notification toast stack listening to event bus messages from `<btn emit="..." />` or `emit(...)` (`typ = false`, `interactive = true`):

```markdown
<toast listen="notify" position="top" duration="3500" />
```

| Attribute | Type / Values | Default |
|-----------|---------------|---------|
| `listen` | `string`: event name to listen for | `notify` |
| `position` | `top`, `bottom` | `top` |
| `color` | <a href="#color-presets">Color preset</a> or hex | `teal` |
| `icon` | `string`: default Font Awesome icon name | `bell` |
| `duration` | `int`: auto-dismiss delay in milliseconds (`0` keeps open) | `3500` |
| `max` | `int`: maximum visible simultaneous notifications | `3` |

- Accepts either a plain string payload or an object (`{ title, message, color, icon }`).

## `<react>`: inline React (TSX) component (HTML only)

Raw-body interactive React (`TSX`) component for HTML output (`typ = false`, `interactive = true`): write TypeScript + JSX directly inside `<react>...</react>` or load an external `.tsx` file via `src`.

```markdown
<react start="0">
import { useState } from "react"

export default function Counter({ start = 0 }) {
  const [n, setN] = useState(Number(start))
  return (
    <button onClick={() => setN(n + 1)} className="px-3 py-1.5 rounded-lg border">
      Clicks: {n}
    </button>
  )
}
</react>

<react src="widgets/MyWidget.tsx" label="{% title %}" />
```

| Attribute | Type / Values | Default |
|-----------|---------------|---------|
| `src` | `path`: load the TSX component from a project file (e.g. `src="widgets/MyWidget.tsx"`) instead of an inline body | none |
| `inline` | `bool`: render inline (`<span>`) instead of block (`<div>`) | `false` |
| *(custom)* | Any other attributes (including reactive `{% ... %}` attributes) are passed directly as React `props` | — |

- **Supported body forms:** `export default function MyComp(props) { ... }`, a shorthand body with `return (...)`, or a pure JSX expression.
- **Props:** attributes on `<react>` (including reactive `{% ... %}` attributes) are passed as standard React `props`, alongside `node` and `context`.
- **Imports:** supports `import` from `"react"` (`useState`, `useEffect`, `useRef`, `useMemo`, `useCallback`, ...) and `"formatex"` (`useDocState`, `emitEvent`, `subscribeEvent`, `Icon`, ...).
- Omitted in PDF (`typ = false`).

## Theorem blocks

```markdown
<definition id="def-actor" title="بازیگر">

بازیگر واحدی از محاسبه است که ...

</definition>

<theorem id="thm-main" title="یکتایی حد">

حد یک دنبالهٔ همگرا یکتاست.

</theorem>

<proof>

برهان ...

</proof>
```

| Tag | Label (fa / en) | Numbered |
|-----|-----------------|----------|
| `<definition>` | تعریف / Definition | yes |
| `<theorem>` | قضیه / Theorem | yes |
| `<lemma>` | لم / Lemma | yes |
| `<corollary>` | نتیجه / Corollary | yes |
| `<example>` | مثال / Example | yes |
| `<remark>` | نکته / Remark | yes |
| `<proof>` | اثبات / Proof | no, ends with ∎ |

| Attribute | Notes |
|-----------|-------|
| `title` | Optional, shown in parentheses after the label. |
| `id` | Id for `<ref>`. |
| `dir` | `rtl`, `ltr`, `auto` (default: from the title, else the body). |

Each kind is numbered separately. The label language follows the block's direction.

## `<include>`: split into files

```markdown
## مقدمه

<include src="chapters/intro.md"></include>

<include src="chapters/method.md" />
```

- The tag is replaced by that file's content. Numbering, ids and references continue across files.
- The tag must be alone on its line with blank lines around it. Relative paths resolve relative to the `.md` file containing the tag; start a path with `/` for the project root. Inside an included file, its own relative paths resolve relative to that included file.
- Included files' front matter is ignored; only the main file's settings count. Write headings in included files at their final level.
