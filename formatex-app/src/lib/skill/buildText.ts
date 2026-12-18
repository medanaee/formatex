import type { SkillLevel } from "@/lib/skill/generate"
import type { FixedLanguage } from "@/lib/skill/text"

const ORDER: readonly SkillLevel[] = ["minimal", "compact", "standard", "full"]

/** A piece of the skill for building components, with the smallest size that shows it. */
interface Block {
  min: SkillLevel
  text: string
}

/**
 * The names of the engine this text documents (what `/src/kit.typ` gives a component). A test checks that the engine still defines each
 * of them, so the skill cannot describe a helper that is gone.
 */
export const KIT_NAMES = ["theme", "zoom", "feel", "feel-name", "doc-dir", "content-dir", "is-phone", "column-count", "color-presets", "at-of", "setting-prefix", "parse-length", "resolve-color", "tinted", "panel", "root-path", "plain-text", "span-columns", "flag-attr", "pick-hue", "tag", "untag", "find-raw", "resolve-dir", "captioned", "numbered-ref", "latin-font", "persian-font", "code-font", "code-persian-font"] as const

const EXAMPLE = `\`\`\`text
extras/note/
  manifest.toml
  schema.json
  docs.json
  typst.typ
  html.tsx
  html.css
\`\`\`

manifest.toml:
\`\`\`toml
name = "note"
version = "1.0.0"
typ = "typst.typ"
html = "html.tsx"
css = "html.css"
schema = "schema.json"
docs = "docs.json"
\`\`\`

schema.json:
\`\`\`json
{
  "note": {
    "kind": "block",
    "description": { "en": "A note", "fa": "یادداشت" },
    "attrs": {}
  }
}
\`\`\`

docs.json:
\`\`\`json
{
  "en": { "about": "A note containing ordinary Markdown." },
  "fa": { "about": "یادداشت با محتوای معمولی Markdown." },
  "example": { "en": "<note>Text</note>", "fa": "<note>متن</note>" }
}
\`\`\`

typst.typ:
\`\`\`typst
#import "/src/kit.typ": *
#let note-tags = (
  note: (attrs, body) => context {
    let tone = tinted(theme.accent)
    block(width: 100%, inset: 8pt * zoom, fill: tone.fill,
      stroke: 0.6pt * zoom + tone.border, radius: feel.box,
      text(fill: theme.fg, body))
  },
)
\`\`\`

html.tsx:
\`\`\`tsx
export default function Note({ node, context }) {
  return <aside className="border-s-2 border-primary bg-muted/40 p-3 text-foreground">{context.children(node)}</aside>
}
\`\`\`

html.css:
\`\`\`css
/* Optional package-specific styles; preserve the document's tokens and direction. */
\`\`\`
`

const EN: Block[] = [
  {
    min: "minimal",
    text: `## Building your own components

A component is a **folder package**. Use one only when ordinary Markdown and existing tags cannot express the document. Shared packages contain these six named files: \`manifest.toml\`, \`schema.json\`, \`docs.json\`, \`typst.typ\`, \`html.tsx\`, \`html.css\`.

Declare component **folder paths in Markdown front matter** (relative to the \`.md\` file, or starting with \`/\` for the project root):
\`\`\`yaml
---
components:
  - extras/note
---
\`\`\`

Tag names use lowercase letters, digits and \`-\`, beginning with a letter. Check existing schemas to avoid duplicate tags.`,
  },
  {
    min: "minimal",
    text: `### Shared contract and two implementations

- \`manifest.toml\` declares a required unique \`id\` (e.g. \`id = "my-note"\`), \`name\`, a required \`version\` (e.g. \`version = "1.0.0"\`), a required \`prefix\` (e.g. \`prefix = "ui"\` -> namespace alias \`<ui:note>\`; empty \`""\` is reserved for Formatex built-ins so bare tags prioritize core, and ambiguous bare top-level tags between multiple prefixed packages require \`<prefix:tag>\`), and references \`typ\`, \`html\`, \`css\`, \`schema\`, \`docs\` (plus optional \`readme\`, \`icon\` — either a Lucide icon name like \`"terminal"\` or an image file like \`"icon.svg"\`, \`author\`, \`description\`, \`license\`, \`categories\`). Use \`typ = "typst.typ"\` and \`html = "html.tsx"\`; \`typ = false\` or \`html = false\` declares an absent implementation. Set \`interactive = true\` when \`html.tsx\` needs live client-side React island hydration (for one-off document widgets, prefer inline \`<react>\` over a full package).
- \`schema.json\` owns tag kinds, properties, defaults, allowed values, domains and scoped-child rules. \`docs.json\` owns English/Persian Markdown descriptions and usage examples. Keep these data separate from both implementations.
- \`typst.typ\` exports the package's \`<name>-tags\` dictionary \`(tag: (attrs, body) => content)\` for PDF; import \`/src/kit.typ\` and use its helpers. \`html.tsx\` exports either a default React component \`({ node, context }) => JSX\` (single-tag packages) or a tag-to-component dictionary \`export default { tagA: ComponentA, tagB: ComponentB }\` (preferred for multi-tag packages); render \`context.children(node)\` rather than parsing Markdown.
- \`html.css\` contains component styles; Tailwind classes in TSX are compiled into the required static CSS.

The common pipeline executes in Typst and invokes Rust/WASM pulldown-cmark once to build shared IR.`,
  },
  {
    min: "minimal",
    text: `### One configuration and output namespaces

Use one \`config.toml\`: shared root/tables plus \`[html]\` / \`[typ]\` overrides. Front matter follows the same structure. An HTML-only property must have the \`html\` prefix: \`[html.code] copy-button = true\` or local \`html.copy-button="true"\`, never bare \`copy-button\`. Paged-only settings belong under \`typ\`, for example \`[typ] page = "desktop-a4"\`; header/footer belong under \`typ.header\` / \`typ.footer\`.

After schema defaults, precedence is project shared -> project output -> document shared -> document output -> local shared -> local output, merged by key. Keep kebab-case: \`{{ setting.html.code.copy-button }}\` is valid Typst field access. Local props do not mutate document-wide \`setting\`; vars/var-types stay shared language facilities.`,
  },
  {
    min: "minimal",
    text: `### Let the document decide the look

PDF uses \`theme\`, \`zoom\`, \`feel\`, \`feel-name\` and \`content-dir(body)\`; HTML uses the shared document CSS tokens, logical CSS and semantic Tailwind classes. Always harmonize with the active document theme by default (\`theme.code-bg\` / \`theme.code-stroke\` / \`theme.fg\` / \`theme.accent\` in Typst; \`var(--code-bg)\` / \`var(--code-stroke)\` / \`var(--fg)\` / \`var(--accent)\` in HTML) — never hardcode a dark surface or gimmicky OS chrome (such as macOS traffic-light dots) as the default.

Keep text on a readable tint, not on a solid accent fill. Take radii from \`feel\` / \`var(--fx-radius-*)\` (\`formal\` is square \`0pt\`/\`0em\`, \`standard\` gently rounded, \`friendly\` softer) and lengths from \`zoom\` or \`em\`.

When a component has distinct structural parts (e.g. commands vs outputs, or user vs AI turns), define explicit scoped child tags (\`children\` + \`scoped: true\`) rather than dumping everything into one raw block and guessing structure with regexes. Never wrap non-image components in \`figure(..., kind: image)\` — that registers them as figures and pollutes the List of Figures (\`<lof>\`).

Use start/end sides rather than fixed left/right, and responsive widths rather than a fixed width that overflows a phone. Test light/dark, Persian/English and all feels in both outputs. Renderer availability and full application parity still need verification for a new package.`,
  },
  {
    min: "compact",
    text: `### schema.json and docs.json

\`schema.json\` maps each tag name to a JSON object with \`kind\` (\`inline\`, \`block\`, \`void\` or a supported mixed kind), bilingual \`description\`, \`attrs\`, optional \`children\`, \`scoped\`, and optional \`ref\` (\`{ "fa": "...", "en": "...", "numbering": "auto" | "always" | "opt-in", "counter"?: "..." }\`). Adding \`ref\` gives the tag its own independent counter, automatic \`<ref to="...">\` resolution (e.g., \`ترمینال ۱\` / \`Terminal 1\`) in both PDF and HTML, and caption numbering (\`numbering: "auto"\` numbers whenever \`caption\` or \`id\` is present unless \`numbering="false"\`). An attribute describes \`type\`, optional \`default\`, \`required\`, \`values\`, bilingual \`doc\` and \`domain\` (\`shared\`, \`html\` or \`typ\`). Types include string, number, int, bool, length, color, path and enum. JSON booleans are \`true\` / \`false\`; keep values/defaults consistent with their types and the resolver.

\`docs.json\` has \`en\` / \`fa\` objects with Markdown \`about\` and optional \`more\`, plus \`example.en\` / \`example.fa\` strings. Write descriptions, rules and examples in both languages. JSON uses double quotes and escaped newlines; do not place executable code or raw Typst declarations in these data files.

The manifest is the authority for filenames and implementation availability. A package with neither renderer is invalid. Typst-only packages use SVG fallback in HTML; an HTML-only subtree is omitted from PDF without reserving space/counters/list entries. Diagnose references to omitted targets; an existing broken implementation is an error, not an automatic fallback.`,
  },
  {
    min: "standard",
    text: `### Typst implementation and kit

\`#import "/src/kit.typ": *\` supplies \`theme\`, \`zoom\`, \`feel\`, \`feel-name\`, \`doc-dir\`, \`content-dir\`, \`is-phone\`, \`column-count\`, \`latin-font\`, \`persian-font\`, \`code-font\`, \`code-persian-font\` and the shared helpers:
- \`theme\` is a dictionary: \`dark\` (bool), \`bg\`, \`fg\`, \`heading\`, \`muted\`, \`accent\`, \`secondary\`, \`rule\`, \`code-bg\`, \`code-stroke\`.
- \`feel\` is a dictionary of radii/defaults (\`feel.box\`, \`feel.code\`, \`feel.alert\`, \`feel.badge\`, \`feel.inline\`, \`feel.image\`, \`feel.frame\`, \`feel.heading\`) — **not** a string! Compare the string \`feel-name\` (\`"formal"\`, \`"standard"\`, \`"friendly"\`).
- \`resolve-color(value, attrs: attrs)\` and \`tinted(hue)\` return a **dictionary** \`(fill, border, icon, hue/hex)\`, **not** a bare \`color\` (never call \`.transparentize()\` or \`.lighten()\` on their result). Use \`pick-hue(value, tag-name, fallback, attrs: attrs)\` when you need a bare \`color\`.
- \`parse-length(value, attrs: attrs)\` parses lengths; \`panel(...)\` builds panels; \`root-path(path)\` resolves project assets; \`plain-text(body)\` extracts text; \`find-raw(body)\` extracts a fenced \`raw\` block; \`resolve-dir(d, body)\` (inside \`context\`) resolves \`"auto" | "rtl" | "ltr"\`; \`span-columns(attrs, tag-name, body)\` takes **3 arguments**; \`flag-attr\`, \`color-presets\`, \`at-of\` and \`setting-prefix\` handle options and diagnostics.
- **Scoped child tags & void tags**: child tags return \`tag("kind", attrs, body)\` and the parent collects them with \`untag(body, "kind").tagged\` (array of \`(attrs, body)\`). Register void tags as \`name: ("void", attrs => content)\`.
- **Captions, free-form numbering & \`<ref>\`**: declare \`"ref": { "fa": "...", "en": "...", "numbering": "auto" }\` **once** in \`schema.json\`. Then in \`typst.typ\` choose either:
  - \`numbered-ref(kind, attrs, n => ...)\` (free-form): reads \`fa\`/\`en\`/\`numbering\` from \`schema.json\`, steps the independent counter, attaches \`#label(id)\`, and passes \`n\` (\`int\` or \`none\`) to your render callback so you can place the number anywhere (header, badge, custom caption, ...).
  - \`captioned(group, kind, supplement-fa, supplement-en, body, caption: ..., id: ..., numbering: ..., position: ..., listed: false)\` for a standard above/below caption (add \`show figure.where(kind: "<kind>"): set block(breakable: true)\` for multi-line blocks). Never use \`kind: image\` for non-image components.
- **Avoid inline \`raw(line)\` inside custom code/terminal blocks**: Formatex's global \`show raw.where(block: false)\` rule wraps every inline \`raw\` in a bordered pill box. Render monospace lines with \`font: (code-font, code-persian-font, persian-font)\` and \`line.replace(" ", "\\u{00a0}\\u{200b}")\` instead.

Typst strings use double quotes; use ASCII digits in numeric code. Code inside \`( )\` / \`{ }\` does not take \`#\`, while code embedded in \`[ ]\` content does. Do not shadow built-in names such as \`text\`, \`box\`, \`grid\`, \`h\` or \`v\`. An \`em\` length needs context before comparison with \`pt\`; use \`context\` and \`.to-absolute()\` when necessary. Read handler attributes with \`attrs.at(...)\` and the appropriate conversion helper instead of assuming a numeric input.

Core owns common preparation/parser/IR/schema; the PDF backend owns layout. Do not edit generated \`formatex-typ\` source copies or add another expression/include evaluation in the component.`,
  },
  {
    min: "standard",
    text: `### HTML implementation

\`html.tsx\` renders the shared IR node with \`{ node, context }\`. Export a single default function for one tag (\`export default function Component({ node, context })\`) or, for multi-tag packages, export a tag-to-component dictionary (\`export default { tagA: ComponentA, tagB: ComponentB }\`). Use \`context.props(node)\` for resolved typed props and \`context.children(node)\` for structured children; parent tags with scoped children inspect \`node.children\` (filtering by \`child.name\`) and render each child with \`context.children(child)\` or extract text with \`textOf(child)\`.

Allowed imports are \`"react"\`, \`"formatex"\` (\`useDocState\`, \`useDocStore\`, \`useBoundState\`, \`useEvent\`, \`useEventValue\`, \`emitEvent\`, \`fireClickAction\`, \`getDocStateValue\`, \`setDocState\`, \`renderBuiltin\`, \`hueOf\`, \`paintOf\`, \`lengthCss\`, \`radiusStyle\`, \`flowDir\`, \`resolveDir\`, \`digits\`, \`textOf\`, \`hasIcon\`, and UI primitives such as \`Icon\`), and \`"formatex/ui"\`, with Tailwind and \`html.css\`; it must not import app/Tauri/editor state or parse source Markdown.
- \`hueOf(color, fallback)\` and \`paintOf(color)\` return \`{ className, style }\` (spread onto an element to set \`--fx-fill\`, \`--fx-border\`, \`--fx-icon\`), **not** a CSS color string!
- \`radiusStyle(value)\` takes a radius argument and returns \`CSSProperties\` (omit it when using \`--fx-radius-*\`).
- **Document CSS tokens** (never invent \`--fx-bg\`, \`--fx-fg\`, \`--fx-accent\` or \`--fx-radius\`): palette uses \`var(--bg)\`, \`var(--fg)\`, \`var(--heading)\`, \`var(--muted)\`, \`var(--accent)\`, \`var(--secondary)\`, \`var(--rule)\`, \`var(--code-bg)\`, \`var(--code-stroke)\`; fonts use \`var(--font-body)\`, \`var(--font-code)\`; radii use \`var(--fx-radius-box)\`, \`var(--fx-radius-code)\`, \`var(--fx-radius-alert)\`, \`var(--fx-radius-badge)\`, \`var(--fx-radius-inline)\`; spacing uses \`var(--fx-space)\`, \`var(--fx-line-height)\`; adapt to dark mode with \`html.dark\` and feels with \`html[data-feel="formal"|"standard"|"friendly"]\`.
- **Cross-references & numbering in HTML**: declare \`"ref": { "fa": "...", "en": "...", "numbering": "auto" }\` in \`schema.json\`, set \`id={p.id || undefined}\` on the wrapper element, and read \`context.numbers.get(node.key)\` with \`digits(n, isFa)\` to display the number in the caption; \`<ref to="...">\` resolves automatically to the bilingual supplement + number.

HTML owns reflow and displayed asset dimensions; Typst owns a requested drawing's interior. Preserve intrinsic dimensions and aspect ratio and avoid duplicate captions/SVG IDs. Use the existing context/asset service rather than starting a compiler process or reading arbitrary host files.

The base shell/viewer belongs to the independent React HTML engine, not each tag. Offline export includes its supported runtime/assets, hydrated island modules, and required static Tailwind CSS, without a Tailwind CDN/compiler on the reader's device. Set \`interactive = true\` in \`manifest.toml\` (and \`"interactive": true\` in \`schema.json\`) whenever a component uses React hooks, document state, event bus, or DOM event handlers; otherwise it is rendered as static markup.`,
  },
  {
    min: "standard",
    text: `### Diagnostics and page values

Report a Typst document error with \`assert(..., message: at-of(attrs) + "...")\` and pass \`attrs: attrs\` to helpers so errors retain the Markdown tag/property location. Keep the implementation-file trace as useful extra context, not the only diagnostic. Schema errors should name the invalid property/value and its original source.

PDF resolves actual \`PAGE\` / \`PAGES\`. HTML must report an explicit source error for active expressions requiring page values; do not invent browser page counts. \`SECTION\` / \`SECTION_NUMBER\` may use the shared IR's section context. Deferred expressions cannot mutate ordinary document vars. Preview mapping uses core provenance; export must strip source maps/private source files/preview IPC.

A complete package check includes parsing, output-domain/default validation, PDF/HTML behavior, known source errors, Unicode/RTL, offline assets and the requested phone/tablet/desktop layouts. Do not call all of these verified merely because one demo compiles.`,
  },
  {
    min: "full",
    text: `### A complete package

` + EXAMPLE + `

Use it in Markdown with the front-matter folder declaration:
\`\`\`markdown
---
components:
  - extras/note
---

<note>

Check the totals.

</note>
\`\`\`

### Mistakes to avoid

- Omitting \`manifest.toml\` or mismatching the six package filenames (\`manifest.toml\`, \`schema.json\`, \`docs.json\`, \`typst.typ\`, \`html.tsx\`, \`html.css\`).
- Duplicating schema/docs inside renderer code instead of keeping them in \`schema.json\` and \`docs.json\`.
- Bare HTML-only props, root paged settings, invalid typed JSON defaults, or precedence based on source attribute order.
- Hardcoded dark surfaces or OS traffic-light chrome by default, rounded corners in formal mode, non-existent CSS variables (\`--fx-bg\` / \`--fx-fg\` / \`--fx-accent\`), treating \`feel\` as a string or \`resolve-color\` / \`paintOf\` as a color string, calling \`span-columns(body)\` with 1 argument, or wrapping non-image tags in \`figure(..., kind: image)\` so they get counted as figures.
- Dumping structured content into one raw block and regex-guessing parts instead of defining scoped child tags with \`tag\`/\`untag\` and \`node.children\`.
- Fixed-width overflow, duplicated captions or unmapped errors.
- A second Markdown parser or repeated \`{{ }}\` execution; shipping private source/map/preview payloads in export.
- Assuming full HTML/native/source-map/performance parity from one successful PDF build.`,
  },
]

const FA: Block[] = [
  {
    min: "minimal",
    text: `## ساختن کامپوننت دلخواه

کامپوننت یک **بستهٔ پوشه‌ای** است. فقط وقتی بسازید که Markdown و تگ‌های موجود کافی نیستند. هر بسته این شش فایل را دارد: \`manifest.toml\`، \`schema.json\`، \`docs.json\`، \`typst.typ\`، \`html.tsx\` و \`html.css\`.

**مسیر پوشهٔ کامپوننت را در front matter فایل Markdown** معرفی کنید (نسبت به پوشهٔ همان فایل \`.md\`، یا با \`/\` از ریشهٔ پروژه):
\`\`\`yaml
---
components:
  - extras/note
---
\`\`\`

نام تگ با حرف کوچک شروع می‌شود و حرف کوچک، رقم و \`-\` دارد. schema موجود را برای تگ تکراری بررسی کنید.`,
  },
  {
    min: "minimal",
    text: `### قرارداد مشترک و دو پیاده‌سازی

- \`manifest.toml\` شناسهٔ یکتای الزامی \`id\` (مثلاً \`id = "my-note"\`)، نام بسته، فیلد الزامی \`version\` (مثلاً \`version = "1.0.0"\`)، پیشوند الزامی \`prefix\` (مثلاً \`prefix = "ui"\` برای نام مستعار \`<ui:note>\`؛ رشتهٔ خالی \`""\` رزرو هستهٔ فرمتکس است تا در نبود پیشوند اولویت با فرمتکس باشد و در صورت ابهام بین دو پکیج پیشونددار، مشخص کردن \`<prefix:tag>\` الزامی است) و فایل‌های \`typ\`، \`html\`، \`css\`، \`schema\` و \`docs\` (و در صورت نیاز \`readme\`، \`icon\` به‌صورت نام آیکون Lucide مثل \`"terminal"\` یا فایل تصویر مثل \`"icon.svg"\`، \`author\`، \`description\`، \`license\`، \`categories\`) را معرفی می‌کند. از \`typ = "typst.typ"\` و \`html = "html.tsx"\` استفاده کنید؛ \`typ = false\` یا \`html = false\` یعنی آن پیاده‌سازی وجود ندارد. اگر \`html.tsx\` به هیدراته‌شدن زندهٔ React (island) نیاز دارد \`interactive = true\` بگذارید (برای ویجت تک‌مصرفی در یک سند، \`<react>\` درون‌خطی ساده‌تر از بستهٔ کامل است).
- \`schema.json\` نوع تگ، ویژگی، پیش‌فرض، مقدار مجاز، حوزه و قاعدهٔ فرزند محدود به والد را دارد. \`docs.json\` توضیح Markdown و نمونهٔ فارسی/انگلیسی را نگه می‌دارد. این داده‌ها را از هر دو پیاده‌سازی جدا نگه دارید.
- \`typst.typ\` دیکشنری \`<name>-tags\` به‌شکل \`(tag: (attrs, body) => content)\` برای PDF دارد؛ \`/src/kit.typ\` و کمک‌کننده‌هایش را به کار ببرید. \`html.tsx\` یا یک کامپوننت پیش‌فرض React با \`{ node, context }\` می‌دهد (برای پکیج تک‌تگی) یا یک دیکشنری از نام تگ به کامپوننت \`export default { tagA: ComponentA, tagB: ComponentB }\` (روش تمیزتر و پیشنهادی برای پکیج‌های چندتگی)؛ \`context.children(node)\` را رندر کنید.
- \`html.css\` سبک کامپوننت است؛ کلاس‌های Tailwind در TSX به CSS ثابت لازم تبدیل می‌شوند.

خط لولهٔ مشترک در Typst اجرا می‌شود و پارسر Rust/WASM مبتنی بر pulldown-cmark را یک بار برای IR مشترک فراخوانی می‌کند.`,
  },
  {
    min: "minimal",
    text: `### یک تنظیم و حوزه‌های خروجی

یک \`config.toml\` داشته باشید: مقدارهای مشترک ریشه/جدول‌ها و بازنویسی‌های \`[html]\` / \`[typ]\`. front matter همین ساختار را دارد. ویژگی فقط HTML پیشوند \`html\` می‌خواهد: \`[html.code] copy-button = true\` یا \`html.copy-button="true"\` محلی، نه \`copy-button\` تنها. تنظیم فقط صفحه‌بندی زیر \`typ\` است؛ مثلاً \`[typ] page = "desktop-a4"\` و سربرگ/پابرگ زیر \`typ.header\` / \`typ.footer\`.

بعد از پیش‌فرض schema، تقدم دقیق این است: مشترک پروژه -> خروجی پروژه -> مشترک سند -> خروجی سند -> مشترک محلی -> خروجی محلی، با ادغام کلیدبه‌کلید. kebab-case را نگه دارید: \`{{ setting.html.code.copy-button }}\` دسترسی معتبر Typst است. ویژگی محلی \`setting\` سراسری را عوض نمی‌کند؛ vars/var-types ابزار مشترک زبان‌اند.`,
  },
  {
    min: "minimal",
    text: `### ظاهر را سند تعیین می‌کند

PDF از \`theme\`، \`zoom\`، \`feel\`، \`feel-name\` و \`content-dir(body)\` استفاده می‌کند؛ HTML از توکن‌های CSS مشترک سند، CSS منطقی و Tailwind معنایی. پیش‌فرض همیشه باید با تم فعلی سند هماهنگ باشد (\`theme.code-bg\` / \`theme.code-stroke\` / \`theme.fg\` / \`theme.accent\` در Typst و \`var(--code-bg)\` / \`var(--code-stroke)\` / \`var(--fg)\` / \`var(--accent)\` در HTML) — هرگز پس‌زمینهٔ تیرهٔ ثابت یا تزئینات سیستم‌عاملی (مثل سه دایرهٔ رنگی macOS) را به‌عنوان پیش‌فرض نگذارید.

متن را روی ته‌رنگ خوانا بگذارید، نه رنگ تأکید توپُر. شعاع گوشه‌ها را از \`feel\` / \`var(--fx-radius-*)\` (\`formal\` مربع \`0pt\`/\`0em\` است، \`standard\` اندکی گرد و \`friendly\` نرم‌تر) و اندازه‌ها را از \`zoom\` یا \`em\` بگیرید.

وقتی کامپوننت بخش‌های ساختاری متمایز دارد (مثل دستور و خروجی، یا پیام کاربر و هوش مصنوعی)، به‌جای ریختن همهٔ متن در یک بلوک خام و حدس زدن با regex، تگ‌های فرزند محدود به والد (\`children\` + \`scoped: true\`) تعریف کنید. هرگز کامپوننت‌های غیرتصویری را در \`figure(..., kind: image)\` نپیچید؛ این کار باعث می‌شود به‌عنوان «شکل» شمارش شوند و فهرست شکل‌ها (\`<lof>\`) را خراب کنند.

سمت شروع/پایان را به‌جای چپ/راست ثابت و پهنای واکنش‌گرا را به‌جای پهنای بیرون‌زننده از گوشی به کار ببرید. روشن/تیره، فارسی/انگلیسی و همهٔ حالت‌ها را در هر دو خروجی بررسی کنید. وجود پیاده‌سازی و برابری کامل اپ برای بستهٔ تازه نیازمند آزمون است.`,
  },
  {
    min: "compact",
    text: `### schema.json و docs.json

\`schema.json\` هر نام تگ را به شیء JSON با \`kind\` (inline، block، void یا نوع ترکیبی پشتیبانی‌شده)، \`description\` دوزبانه، \`attrs\`، و در صورت نیاز \`children\` / \`scoped\` و \`ref\` (\`{ "fa": "...", "en": "...", "numbering": "auto" | "always" | "opt-in", "counter"?: "..." }\`) وصل می‌کند. افزودن \`ref\` به تگ شمارندهٔ مستقل، پشتیبانی خودکار از \`<ref to="...">\` (مثلاً \`ترمینال ۱\` / \`Terminal 1\`) در هر دو خروجی PDF و HTML و شماره‌گذاری کپشن می‌دهد (\`numbering: "auto"\` هرگاه \`caption\` یا \`id\` وجود داشته باشد شماره‌گذاری می‌کند، مگر \`numbering="false"\`). ویژگی \`type\`، \`default\`، \`required\`، \`values\`، \`doc\` دوزبانه و \`domain\` (shared، html یا typ) دارد. نوع‌ها string، number، int، bool، length، color، path و enum هستند. bool در JSON مقدار \`true\` / \`false\` دارد؛ مقدار و پیش‌فرض را با نوع و حل‌کننده هماهنگ نگه دارید.

\`docs.json\` شیءهای \`en\` / \`fa\` با Markdownِ \`about\` و \`more\` اختیاری و رشته‌های \`example.en\` / \`example.fa\` دارد. توضیح، قاعده و نمونه را دوزبانه بنویسید. JSON گیومهٔ دوتایی و خط جدید escape‌شده می‌خواهد؛ در این فایل‌های داده کد اجرایی یا تعریف Typst نگذارید.

manifest مرجع نام فایل و وجود پیاده‌سازی است. بستهٔ بدون هر دو رندرکننده نامعتبر است. فقط Typst در HTML از SVG استفاده می‌کند؛ زیرشاخهٔ فقط HTML از PDF بدون فضا/شمارنده/ورودی فهرست کنار می‌رود. ارجاع به هدف حذف‌شده خطای روشن می‌خواهد؛ پیاده‌سازی موجودِ خراب خطاست، نه مجوز fallback خودکار.`,
  },
  {
    min: "standard",
    text: `### پیاده‌سازی Typst و kit

\`#import "/src/kit.typ": *\` مقدارهای \`theme\`، \`zoom\`، \`feel\`، \`feel-name\`، \`doc-dir\`، \`content-dir\`، \`is-phone\`، \`column-count\`، \`latin-font\`، \`persian-font\`، \`code-font\`، \`code-persian-font\` و کمک‌کننده‌های مشترک را می‌دهد:
- \`theme\` دیکشنری است: \`dark\` (بولی)، \`bg\`، \`fg\`، \`heading\`، \`muted\`، \`accent\`، \`secondary\`، \`rule\`، \`code-bg\` و \`code-stroke\`.
- \`feel\` دیکشنری شعاع‌ها و پیش‌فرض‌هاست (\`feel.box\`، \`feel.code\`، \`feel.alert\`، \`feel.badge\`، \`feel.inline\`، \`feel.image\`، \`feel.frame\`، \`feel.heading\`) و **رشته نیست**! برای مقایسهٔ نام حالت از رشتهٔ \`feel-name\` (\`"formal"\`، \`"standard"\`، \`"friendly"\`) استفاده کنید.
- \`resolve-color(value, attrs: attrs)\` و \`tinted(hue)\` یک **دیکشنری** \`(fill, border, icon, hue/hex)\` برمی‌گردانند، **نه** یک \`color\` خام (هرگز روی خروجی آن‌ها \`.transparentize()\` یا \`.lighten()\` صدا نزنید). وقتی رنگ خام می‌خواهید از \`pick-hue(value, tag-name, fallback, attrs: attrs)\` استفاده کنید.
- \`parse-length(value, attrs: attrs)\` برای طول، \`panel(...)\` برای پنل، \`root-path(path)\` برای دارایی پروژه، \`plain-text(body)\` برای متن، \`find-raw(body)\` برای استخراج بلوک \`raw\`، \`resolve-dir(d, body)\` (داخل \`context\`) برای جهت، \`span-columns(attrs, tag-name, body)\` با **۳ آرگومان**، و \`flag-attr\`، \`color-presets\`، \`at-of\` و \`setting-prefix\` برای گزینه‌ها و خطاها هستند.
- **تگ‌های فرزند محدود به والد و تگ‌های void**: تگ فرزند \`tag("kind", attrs, body)\` برمی‌گرداند و والد با \`untag(body, "kind").tagged\` آرایهٔ \`(attrs, body)\` را می‌گیرد. تگ void به‌شکل \`name: ("void", attrs => content)\` ثبت می‌شود.
- **کپشن، شماره‌گذاری آزاد و \`<ref>\`**: فیلد \`"ref": { "fa": "...", "en": "...", "numbering": "auto" }\` را **یک بار** در \`schema.json\` تعریف کنید؛ سپس در \`typst.typ\` بسته به نیاز یکی را انتخاب کنید:
  - \`numbered-ref(kind, attrs, n => ...)\` (آزاد): \`fa\`/\`en\`/\`numbering\` را خودکار از \`schema.json\` می‌خواند، شمارندهٔ مستقل را جلو می‌برد، \`#label(id)\` می‌گذارد و عدد \`n\` (\`int\` یا \`none\`) را به تابع رندر می‌دهد تا عدد را هر کجای ظاهر کامپوننت (هدر، برچسب، کپشن دلخواه و...) بگذارید.
  - \`captioned(group, kind, supplement-fa, supplement-en, body, caption: ..., id: ..., numbering: ..., position: ..., listed: false)\` برای کپشن استاندارد بالا/پایین (برای بلوک چندخطی \`show figure.where(kind: "<kind>"): set block(breakable: true)\` اضافه کنید). هرگز برای کامپوننت غیرتصویری \`kind: image\` نگذارید.
- **پرهیز از \`raw(line)\` درون‌خطی در بلوک‌های کد/ترمینال سفارشی**: قانون سراسری \`show raw.where(block: false)\` در فرمتکس دور هر \`raw\` درون‌خطی کادر قرصی می‌کشد. خطوط monospace را با \`font: (code-font, code-persian-font, persian-font)\` و \`line.replace(" ", "\\u{00a0}\\u{200b}")\` رندر کنید.

رشتهٔ Typst گیومهٔ دوتایی دارد و عدد کد رقم ASCII می‌خواهد. کد در \`( )\` / \`{ }\` پیشوند \`#\` ندارد؛ کد داخل محتوای \`[ ]\` دارد. نام تابع آماده مثل \`text\`، \`box\`، \`grid\`، \`h\` یا \`v\` را نپوشانید. طول \`em\` پیش از مقایسه با \`pt\` نیازمند بافت است؛ در صورت نیاز از \`context\` و \`.to-absolute()\` استفاده کنید. ویژگی را با \`attrs.at(...)\` و کمک‌کنندهٔ تبدیل بخوانید، نه با فرض عدد بودن.

هسته مالک آماده‌سازی/پارسر/IR/schema است و PDF مالک صفحه‌آرایی. نسخهٔ تولیدشدهٔ \`formatex-typ\` را ویرایش نکنید و عبارت/include را دوباره در کامپوننت اجرا نکنید.`,
  },
  {
    min: "standard",
    text: `### پیاده‌سازی HTML

\`html.tsx\` گرهٔ IR مشترک را با \`{ node, context }\` رندر می‌کند. برای پکیج تک‌تگی یک تابع پیش‌فرض (\`export default function Component({ node, context })\`) و برای پکیج‌های چندتگی یک دیکشنری از نام تگ به کامپوننت (\`export default { tagA: ComponentA, tagB: ComponentB }\`) خروجی دهید. ویژگی حل‌شدهٔ نوع‌دار را با \`context.props(node)\` و فرزند ساختاری را با \`context.children(node)\` بگیرید؛ تگ والد دارای فرزند محدود به والد می‌تواند \`node.children\` را بر اساس \`child.name\` بررسی کرده و هر فرزند را با \`context.children(child)\` رندر یا متنش را با \`textOf(child)\` استخراج کند.

importهای مجاز \`"react"\`، \`"formatex"\` (\`useDocState\`، \`useDocStore\`، \`useBoundState\`، \`useEvent\`، \`useEventValue\`، \`emitEvent\`، \`fireClickAction\`، \`getDocStateValue\`، \`setDocState\`، \`renderBuiltin\`، \`hueOf\`، \`paintOf\`، \`lengthCss\`، \`radiusStyle\`، \`flowDir\`، \`resolveDir\`، \`digits\`، \`textOf\`، \`hasIcon\` و اجزای UI مثل \`Icon\`) و \`"formatex/ui"\` همراه با Tailwind و \`html.css\` هستند؛ import وضعیت اپ/Tauri/ویرایشگر یا پارس Markdown منبع مجاز نیست.
- \`hueOf(color, fallback)\` و \`paintOf(color)\` یک شیء \`{ className, style }\` برمی‌گردانند (روی عنصر قرار دهید تا \`--fx-fill\`، \`--fx-border\` و \`--fx-icon\` تنظیم شوند)، **نه** رشتهٔ رنگ CSS!
- \`radiusStyle(value)\` یک مقدار شعاع می‌گیرد و \`CSSProperties\` برمی‌گرداند (وقتی از \`--fx-radius-*\` استفاده می‌کنید، نیازی به آن نیست).
- **توکن‌های واقعی CSS سند** (هرگز متغیرهای غیرموجود مثل \`--fx-bg\`، \`--fx-fg\`، \`--fx-accent\` یا \`--fx-radius\` نسازید): رنگ‌ها \`var(--bg)\`، \`var(--fg)\`، \`var(--heading)\`، \`var(--muted)\`، \`var(--accent)\`، \`var(--secondary)\`، \`var(--rule)\`، \`var(--code-bg)\`، \`var(--code-stroke)\`؛ فونت‌ها \`var(--font-body)\`، \`var(--font-code)\`؛ شعاع‌ها \`var(--fx-radius-box)\`، \`var(--fx-radius-code)\`، \`var(--fx-radius-alert)\`، \`var(--fx-radius-badge)\`، \`var(--fx-radius-inline)\`؛ فاصله‌ها \`var(--fx-space)\`، \`var(--fx-line-height)\`؛ حالت تیره با \`html.dark\` و حالت ظاهر با \`html[data-feel="formal"|"standard"|"friendly"]\`.
- **ارجاع متقابل و شماره‌گذاری در HTML**: در \`schema.json\` فیلد \`"ref": { "fa": "...", "en": "...", "numbering": "auto" }\` را تعریف کنید، \`id={p.id || undefined}\` را روی ظرف بیرونی بگذارید و شماره را با \`context.numbers.get(node.key)\` و \`digits(n, isFa)\` در کپشن نمایش دهید؛ \`<ref to="...">\` به‌طور خودکار به برچسب دوزبانه + شماره تبدیل می‌شود.

HTML مالک جریان متن و اندازهٔ نمایشی دارایی است و Typst مالک داخل رسم درخواستی. اندازه و نسبت ذاتی را نگه دارید و عنوان یا شناسهٔ SVG را دوباره نسازید. از سرویس بافت/دارایی موجود استفاده کنید، نه فرایند کامپایلر یا خواندن دلخواه فایل میزبان.

پوسته/نمایشگر متعلق به موتور React مستقل است، نه هر تگ. خروجی آفلاین زمان اجرا/دارایی پشتیبانی‌شده، ماژول‌های island و CSS ثابت Tailwind را همراه دارد؛ CDN یا کامپایلر Tailwind در دستگاه خواننده ندارد. هر وقت کامپوننت از هوک‌های React، وضعیت سند، گذرگاه رویداد یا event handler استفاده می‌کند، در \`manifest.toml\` مقدار \`interactive = true\` (و در \`schema.json\` مقدار \`"interactive": true\`) بگذارید؛ وگرنه به‌صورت HTML ایستا رندر می‌شود.`,
  },
  {
    min: "standard",
    text: `### خطاها و مقدارهای صفحه

خطای سند در Typst را با \`assert(..., message: at-of(attrs) + "...")\` گزارش کنید و \`attrs: attrs\` به کمک‌کننده بدهید تا مکان اصلی تگ/ویژگی Markdown بماند. ردگیری فایل پیاده‌سازی اطلاعات تکمیلی است، نه تنها خطا. خطای schema باید نام ویژگی/مقدار و منبع اصلی را مشخص کند.

PDF مقدار واقعی \`PAGE\` / \`PAGES\` را دارد. HTML برای عبارت فعالِ نیازمند این مقدارها خطای منبع روشن می‌دهد؛ تعداد صفحهٔ مرورگر نسازید. \`SECTION\` / \`SECTION_NUMBER\` می‌توانند از بافت بخش در IR مشترک بیایند. عبارت دیرهنگام vars عادی را تغییر نمی‌دهد. نگاشت پیش‌نمایش از منبع هسته است؛ خروجی باید نگاشت/فایل خصوصی منبع/IPC پیش‌نمایش را حذف کند.

بررسی کامل بسته شامل پارس، حوزه/پیش‌فرض نوع‌دار، PDF/HTML، خطاهای منبع، Unicode/راست‌به‌چپ، دارایی آفلاین و چیدمان گوشی/تبلت/دسکتاپ است. با کامپایل یک دمو همهٔ این‌ها را تأییدشده ننامید.`,
  },
  {
    min: "full",
    text: `### یک بستهٔ کامل

` + EXAMPLE + `

در Markdown با پوشهٔ معرفی‌شده در front matter به کار ببرید:
\`\`\`markdown
---
components:
  - extras/note
---

<note>

جمع‌ها را بررسی کنید.

</note>
\`\`\`

### اشتباه‌هایی که باید از آن‌ها پرهیز کرد

- نبودن \`manifest.toml\` یا ناهماهنگی نام شش فایل بسته (\`manifest.toml\`، \`schema.json\`، \`docs.json\`، \`typst.typ\`، \`html.tsx\`، \`html.css\`).
- تکرار schema/docs درون کد رندرکننده به‌جای نگهداری در \`schema.json\` و \`docs.json\`.
- ویژگی فقط HTML بدون پیشوند، تنظیم صفحه در ریشه، پیش‌فرض JSON با نوع غلط یا تقدم وابسته به ترتیب ویژگی‌ها.
- پس‌زمینهٔ تیرهٔ ثابت یا دایره‌های macOS به‌عنوان پیش‌فرض، گوشهٔ گرد در حالت رسمی، متغیرهای CSS غیرموجود (\`--fx-bg\` / \`--fx-fg\` / \`--fx-accent\`)، برخورد با \`feel\` به‌عنوان رشته یا \`resolve-color\` / \`paintOf\` به‌عنوان رشتهٔ رنگ، فراخوانی تک‌آرگومانی \`span-columns(body)\`، یا پیچیدن تگ غیرتصویری در \`figure(..., kind: image)\` تا به‌عنوان شکل شمارش شود.
- ریختن محتوای ساختاری در یک بلوک خام و حدس با regex به‌جای تعریف تگ‌های فرزند محدود به والد با \`tag\`/\`untag\` و \`node.children\`.
- پهنای بیرون‌زننده، عنوان تکراری یا خطای بدون منبع.
- پارسر Markdown دوم یا اجرای دوبارهٔ \`{{ }}\`؛ فایل خصوصی منبع/نگاشت/IPC پیش‌نمایش در خروجی.
- نتیجه‌گیری برابری کامل HTML/بومی/نگاشت/کارایی از یک PDF موفق.`,
  },
]

/** The skill for building components: the blocks of the size asked for, in one language. */
export function buildingSkill(language: FixedLanguage, level: SkillLevel): string {
  const reach = ORDER.indexOf(level)
  const blocks = (language === "fa" ? FA : EN).filter((block) => ORDER.indexOf(block.min) <= reach)
  return blocks.map((block) => block.text).join("\n\n")
}
