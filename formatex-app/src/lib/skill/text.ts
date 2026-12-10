import type { SkillLevel } from "@/lib/skill/generate"

/** The two languages of a skill. */
export type FixedLanguage = "en" | "fa"

const NAME = "formatex"

const DESCRIPTION = {
  writing: {
    en: "Writes and edits documents for Formatex, an app that turns Markdown with HTML-like components into an exact bilingual Persian and English PDF or an interactive HTML document. Use it whenever a task touches a Formatex project: the main Markdown file, config.toml, front matter, components (tags), reactive state and {% %} JS/TS control flow, inline <react> TSX components, references, citations, figures, tables, lists, themes or direction.",
    fa: "برای نوشتن و ویرایش سند در فرمتکس (Formatex) به کار می‌رود، برنامه‌ای که Markdown را با کامپوننت‌های شبیه HTML به PDF دقیق دوزبانه (فارسی و انگلیسی) یا سند تعاملی HTML تبدیل می‌کند. هر وقت کاری به یک پروژهٔ فرمتکس مربوط شد از آن استفاده کنید: فایل اصلی Markdown، config.toml، front matter، کامپوننت‌ها (تگ‌ها)، وضعیت واکنش‌گرا و کنترل جریان {% %} با JS/TS، کامپوننت‌های <react>، ارجاع، استناد، شکل، جدول، فهرست، تم یا جهت متن.",
  },
  building: {
    en: "Builds Formatex folder packages with manifest.toml, schema.json, docs.json, typst.typ, html.tsx and html.css; shared data, per-output implementations and Markdown front-matter declarations. Use it when a task asks for a new tag or edits a component package.",
    fa: "بستهٔ پوشه‌ای فرمتکس با manifest.toml، schema.json، docs.json، typst.typ، html.tsx و html.css می‌سازد؛ دادهٔ مشترک، پیاده‌سازی جدا برای خروجی و معرفی در front matterِ Markdown. برای تگ تازه یا ویرایش بستهٔ کامپوننت به کار ببرید.",
  },
} as const

/** Which sections a skill holds. */
export interface SkillParts {
  writing: boolean
  building: boolean
}

const TITLE = {
  writing: { en: "# Writing documents in Formatex", fa: "# نوشتن سند در فرمتکس" },
  building: { en: "# Building Formatex components", fa: "# ساختن کامپوننت در فرمتکس" },
  both: { en: "# Formatex", fa: "# فرمتکس" },
} as const

/** The front matter that makes the file a skill, and the title. The language is that of the first section the file holds. */
export function skillHead(language: FixedLanguage, parts: SkillParts): string {
  const kinds = (["writing", "building"] as const).filter((kind) => parts[kind])
  const description = kinds.map((kind) => DESCRIPTION[kind][language]).join(" ")
  const title = kinds.length === 2 ? TITLE.both[language] : TITLE[kinds[0] ?? "writing"][language]
  return `---
name: ${NAME}
description: ${description}
---

${title}
`
}

const INTRO_EN = `You write the **content** of a Formatex document: one Markdown file (with a YAML front matter block on top) and, when asked, the project's \`config.toml\`. Formatex turns them into a typeset bilingual PDF and an interactive HTML document, Persian and English side by side, right to left and left to right. You never touch how the typesetting works; you only use what this skill lists. **Use only the tags, attributes, settings and values listed here. Do not invent any.**

## The project

A project is a folder of real files:

- \`config.toml\`: the settings of the whole project. Its \`source\` key names the Markdown file that is compiled (\`main.md\` in a new project). Read it first.
- The main Markdown file, and any chapters it pulls in with \`<include>\`.
- Images (\`images/...\`), \`.bib\` files, CSV data and code files the document uses.
- Shared component folder packages declared in Markdown front matter (their schema/docs supply the reference below).

**Every relative path in a \`.md\` file is resolved relative to that \`.md\` file's own folder** (\`images/fig1.png\`, \`chapters/intro.md\`, including inside \`<include>\`d files); start a path with \`/\` (e.g. \`/images/logo.svg\`) to anchor it to the project root. Paths in \`config.toml\` remain relative to the project root. External OS paths use \`file://...\` and remote assets use \`https://...\` where supported. The app compiles as the user types and shows each error with its file and line; there is nothing for you to build.

Use one \`config.toml\` for project defaults and YAML front matter for document overrides. Shared values stay at the root/common tables; output-specific values use \`html\` / \`typ\`. Paged-only keys such as page, margin, columns, header and footer must be under \`typ\`; root paged keys are rejected. HTML-only properties require the \`html\` prefix: \`[html.code] copy-button = true\`, or local \`html.copy-button="true"\`, not bare copy-button.

After schema defaults the order is project shared -> project output -> document shared -> document output -> local shared -> local output, merged by key. \`{{ setting.html.code.copy-button }}\` and \`{{ setting.typ.page }}\` keep their kebab-case Typst field access. Local props do not mutate document-wide \`setting\`. Ordinary \`{{ }}\` runs in the shared Typst core; neither output adds a JavaScript Markdown parser.

Declare component **folder paths in Markdown front matter** (\`components: ["extras/note"]\`), not standalone \`.typ\` files. Each package contains \`manifest.toml\`, \`schema.json\`, \`docs.json\`, \`typst.typ\`, \`html.tsx\`, \`html.css\`; shared schema/docs stay separate from the two implementations. A cover remains an explicit body \`<cover>\` tag, not configuration. Readonly metadata is top-level, without a cover fallback.

\`PAGE\` / \`PAGES\` use actual paged layout and are source errors in active HTML expressions; \`SECTION\` / \`SECTION_NUMBER\` may use the shared section context. Preview mapping/private source files/IPC must not be included in exported output. HTML/native/visual/performance parity still requires verification; one successful fixture is not full approval.

## How to work

1. Read \`config.toml\` and the existing document first: the language, the theme, the feel, what is already there. Keep the document's style.
2. Decide the document's main language. Write the front matter first, then the body.
3. Write plain Markdown. Use a component **only when plain Markdown cannot say it**: a numbered figure, a callout, side-by-side columns, a citation, a cross-reference, a theorem. Do not decorate for its own sake.
4. Give an \`id\` to everything you will refer to, and refer with \`<ref>\`.
5. Before you finish, go through the checklist at the end of this skill.

A document skeleton:

\`\`\`markdown
---
typ:
  header:
    style: line
    start: "Short document title"
    end: "{section}"
  footer:
    center: "{page}"
bibliography:
  file: references.bib
  style: ieee
---

<docheader title="Full title of the document" subtitle="Author"></docheader>

## Introduction

Text ...

## Method {#sec-method}

Text ... (see <ref to="sec-method"></ref>)

<bibliography></bibliography>
\`\`\`

The front matter must be the very first thing in the file, between two \`---\` lines; leave it out when the document needs no header, footer or bibliography. Sections are \`##\`; \`#\` is not used for sections (the title goes in \`<docheader>\` or the cover).

## Rules that matter most

### Direction, Persian and English

- With the default \`dir: auto\`, every paragraph, heading, list item, table cell and caption takes its direction from its **first letter**: a Persian letter means right to left, any other letter means left to right. Code and math are skipped when finding the first letter. \`dir: rtl\` or \`ltr\` forces one direction on the whole document (code stays left to right); \`<dir to="rtl|ltr|auto">\` does it for one part.
- **A Persian paragraph, heading or list item must start with a Persian word.** If it would start with an English word, a Latin number, code or a tag, rephrase it («زبان Python ...» not «Python زبانی ...»), or put an RLM mark (\`&rlm;\`) first. In a list item the mark goes **after** the marker: \`- &rlm;Docker ...\`. A mark before \`-\` or \`1.\` breaks the list.
- An English paragraph in a Persian document just starts with an English word. Force left to right with \`&lrm;\` if needed.

### Headings

- Headings are numbered automatically (when numbering is on). **Never type numbers into headings**: \`## Introduction\`, not \`## 1. Introduction\`.
- End a heading line with \`{#id}\` to give it an id (it is not printed): \`## Results {#sec-results}\`. The same braces can set that heading's look: \`## Appendix {#sec-app numbering=false toc=false}\`, \`## Summary {fill=true color=purple}\`.

### Writing components (tags)

- Open and close every tag: \`<alert type="tip"> ... </alert>\`. Empty tags still need the closing tag: \`<toc></toc>\`, \`<ref to="x"></ref>\`. Only the self-closing tags the reference shows with \`/>\` may be written that way.
- **Blank lines:** whenever a tag contains Markdown (paragraphs, bold, lists, headings, math, tables), leave an empty line after the opening tag and before the closing tag. Without them the Markdown is printed as raw text.
- Attribute values are always quoted strings: \`radius="6"\`, \`break="true"\`. Lengths: a bare number is points (\`"12"\`); \`pt\`, \`mm\`, \`cm\`, \`in\`, \`em\` work, and \`%\` where noted. Colors: a preset name (\`purple\`, \`blue\`, \`teal\`, \`green\`, \`yellow\`, \`red\`, \`pink\`, or any Tailwind color, optionally with a shade: \`blue-200\`) or a hex string (\`"#e0efff"\`). Prefer presets: they adapt to every theme.
- Tags nest: a \`<fig>\` inside an \`<item>\`, a \`<box>\` inside a \`<grid>\`, an \`<alert>\` inside a \`<step>\`.

### Ids and references

- Ids use letters, digits and \`_ - . :\`, no spaces, and are unique. Use prefixes: \`sec-\`, \`fig-\`, \`tbl-\`, \`list-\`, \`eq-\`, \`code-\`, \`thm-\`, \`def-\`.
- \`<ref to="id"></ref>\` prints «شکل ۱» / "Figure 1", «جدول ۲», «رابطهٔ (۳)», «بخش ۴», «قضیه ۵», following the language of the surrounding sentence. An unknown id is a compile error: never refer to something you did not define.

### Lists, tables, math

- Lists are Markdown. Numbered items may use Persian digits (\`۱.\`, \`۲)\`). Two numbered lists separated only by a blank line merge into one: put a paragraph or a \`{...}\` line between them. Do not type letters or words as numbers; choose the numbering style (\`[list] numbers\`, or a \`{numbers=abjad suffix=")"}\` line directly above one list).
- Tables are Markdown tables (\`:---\`, \`---:\`, \`:---:\` align a column). For a caption, an id or a width put one \`{...}\` line directly above: \`{caption="Results" #tbl-results}\`. No literal \`|\` inside a cell (use \`\\mid\` in math); for fractions in cells write \`$\\displaystyle\\frac{a}{b}$\`. In a two-column document add \`span=all\` to a table too wide for a column.
- Math is LaTeX: inline \`$a^2+b^2$\`, display \`$$ ... $$\` on its own lines. Number a display equation by ending its closing line with \`{#id}\`.

### Citations, images, diagrams

- Put BibTeX entries in the \`.bib\` file named in the front matter (\`bibliography: file:\`) and cite with \`<cite key="key1"></cite>\`. A document that cites needs exactly one \`<bibliography></bibliography>\`, at the end, and every key must exist in the \`.bib\` file.
- A numbered figure is \`<fig id="fig-x"> <img src="images/x.png"> <caption>...</caption> </fig>\`. Instead of \`<img>\`, a \`<fig>\` can hold a \`<cetz>\` drawing, a \`<lilaq>\` plot or a \`\`\`mermaid block.
- For flowcharts, sequence, class, state, ER and pie diagrams prefer a \`\`\`mermaid block; quote its labels that have Persian text or spaces (\`A["ورود مقاله"]\`) and keep the diagram narrow. Use \`<cetz>\` for custom geometric drawings.

### Interactive HTML, reactive flow \`{% %}\` and \`<react>\`

- **\`{{ ... }}\` vs \`{% ... %}\`:** \`{{ ... }}\` runs in Typst at compile time for both PDF and HTML (reading \`vars\`, \`setting.*\`, etc.). \`{% ... %}\` runs live JavaScript/TypeScript in HTML (TS types are stripped automatically). In PDF, \`state\` uses its fixed initial values and HTML-only interactive tags are omitted.
- **Reactive \`state\` and \`state-types\`:** declare initial reactive values in YAML front matter or \`config.toml\` under \`state:\`, and optional validation/persistence rules under \`state-types:\` (same syntax as \`var-types\`: \`int(min, max)\`, \`number(min, max)\`, \`bool\`, \`string\`, \`length\`, \`color\`, \`json\`, \`enum[a, b]\`, \`arr(T)\`; use \`{ type: int(0, 10), persist: true }\` to persist in \`localStorage\`).
- **Inline expressions & flow control with \`{% ... %}\`:** write inline expressions (\`Total: {% count * price %}\`) or block control flow on its own line (\`if\`/\`else\`, \`for\`, \`while\`, \`.map(...)\`). Inside \`{% ... %}\`, wrap Markdown or components in \`#[ ... ]\` slots (which can nest \`{% ... %}\` again):
  \`\`\`markdown
  {% if (score >= 50) #[
  <alert type="success">Passed with **{% score %}**!</alert>
  ] else #[
  <alert type="warning">Try again.</alert>
  ] %}

  {% for (const item of items) #[
  - {% item %}
  ] %}
  \`\`\`
- **Scope inside \`{% ... %}\`:** all \`state\` and \`vars\` keys directly as variables, plus \`state\`, \`vars\`, \`set(name, valueOrUpdater)\`, \`emit(event, payload?)\`, \`on(event, reducer?, initial?)\`, and \`code(val)\` (renders inline code).
- **Interactive components, binding & events:** inputs (\`<slider>\`, \`<toggle>\`, \`<segmented>\`, \`<inputbox>\`, \`<textbox>\`) support two-way \`bind="stateKey"\`. Use \`emit="eventName"\` / \`listen="eventName"\` for the event bus (e.g. \`<btn emit="notify" payload="Saved!" />\` with \`<toast listen="notify" />\`), event handlers (\`onclick="{% set('count', c => c + 1) %}"\`, \`onchange\`, \`oninput\`, \`onsubmit\`), and reactive attribute interpolation (\`color="{% ok ? 'green' : 'red' %}"\`).
- **Real React (TSX) with \`<react>\`:** write a TypeScript + JSX component inside \`<react>...</react>\` or load a project file with \`<react src="widgets/Counter.tsx" />\` (add \`inline="true"\` for inline \`<span>\`). Custom attributes on \`<react start="0">\` are passed as React \`props\` (along with \`node\` and \`context\`). Allowed imports are \`"react"\`, \`"formatex"\` (\`useDocState\`, \`useDocStore\`, \`useBoundState\`, \`useEvent\`, \`useEventValue\`, \`emitEvent\`, \`getDocStateValue\`, \`setDocState\`, \`Icon\`, ...), and \`"formatex/ui"\`. If \`export default\` is omitted, the body is auto-wrapped in a default component with common React hooks and \`useDocState\` / \`emitEvent\` / \`Icon\` pre-imported. HTML-only (skipped in PDF).`

const INTRO_FA = `شما **محتوای** یک سند فرمتکس را می‌نویسید: یک فایل Markdown (با یک بلوک YAML front matter در بالا) و، اگر خواسته شد، فایل \`config.toml\` پروژه. فرمتکس آن‌ها را به یک PDF حروف‌چینی‌شده و یک سند تعاملی HTML تبدیل می‌کند، فارسی و انگلیسی کنار هم، راست‌به‌چپ و چپ‌به‌راست. به چگونگی حروف‌چینی کاری ندارید؛ فقط از چیزهایی استفاده می‌کنید که این skill فهرست کرده است. **فقط از تگ‌ها، ویژگی‌ها، تنظیم‌ها و مقدارهایی استفاده کنید که اینجا آمده؛ هیچ‌کدام را از خودتان نسازید.**

## پروژه

پروژه یک پوشه از فایل‌های واقعی است:

- \`config.toml\`: تنظیم‌های کل پروژه. کلید \`source\` آن نام فایل Markdownی را می‌دهد که ساخته می‌شود (در پروژهٔ تازه \`main.md\`). اول آن را بخوانید.
- فایل اصلی Markdown و فصل‌هایی که با \`<include>\` به آن می‌آیند.
- تصویرها (\`images/...\`)، فایل‌های \`.bib\`، دادهٔ CSV و فایل‌های کدی که سند به کار می‌برد.
- بسته‌های پوشه‌ای کامپوننت که در front matterِ Markdown معرفی می‌شوند (schema/docs آن‌ها مرجع زیر را می‌سازد).

**هر مسیر نسبی در یک فایل \`.md\` نسبت به پوشهٔ خود همان فایل \`.md\` حل می‌شود** (\`images/fig1.png\`، \`chapters/intro.md\`، از جمله درون فایل‌های درج‌شده با \`<include>\`)؛ برای لنگر انداختن به ریشهٔ پروژه مسیر را با \`/\` شروع کنید (مثلاً \`/images/logo.svg\`). مسیرهای درون \`config.toml\` همچنان نسبت به ریشهٔ پروژه‌اند. فایل‌های بیرون از پروژه با \`file://...\` و دارایی‌های اینترنتی با \`https://...\` در جاهای پشتیبانی‌شده کار می‌کنند. برنامه همزمان با تایپ می‌سازد و هر خطا را با فایل و شمارهٔ خط نشان می‌دهد؛ چیزی برای ساختن به عهدهٔ شما نیست.

یک \`config.toml\` برای پیش‌فرض پروژه و YAML front matter برای بازنویسی سند داشته باشید. مقدار مشترک در ریشه/جدول مشترک می‌ماند و مقدار ویژهٔ خروجی زیر \`html\` / \`typ\` است. کلید فقط صفحه‌بندی مثل page، margin، columns، header و footer باید زیر \`typ\` باشد؛ کلید صفحه‌بندی در ریشه رد می‌شود. ویژگی فقط HTML پیشوند \`html\` می‌خواهد: \`[html.code] copy-button = true\` یا \`html.copy-button="true"\` محلی، نه copy-button تنها.

بعد از پیش‌فرض schema تقدم این است: مشترک پروژه -> خروجی پروژه -> مشترک سند -> خروجی سند -> مشترک محلی -> خروجی محلی، با ادغام کلیدبه‌کلید. \`{{ setting.html.code.copy-button }}\` و \`{{ setting.typ.page }}\` نام kebab-case و دسترسی Typst را حفظ می‌کنند. ویژگی محلی \`setting\` سراسری را عوض نمی‌کند. \`{{ }}\` معمولی در هستهٔ مشترک Typst اجرا می‌شود؛ هیچ خروجی پارسر Markdown جاوااسکریپتی اضافه نمی‌کند.

**مسیر پوشهٔ کامپوننت را در front matterِ Markdown** معرفی کنید (\`components: ["extras/note"]\`)، نه فایل \`.typ\` مستقل. هر بسته \`manifest.toml\`، \`schema.json\`، \`docs.json\`، \`typst.typ\`، \`html.tsx\` و \`html.css\` دارد؛ schema/docs مشترک از دو پیاده‌سازی جدا می‌مانند. جلد همچنان تگ صریح \`<cover>\` در متن است، نه تنظیم. فرادادهٔ فقط‌خواندنی در سطح بالا است و به جلد برنمی‌گردد.

\`PAGE\` / \`PAGES\` از صفحه‌آرایی واقعی می‌آیند و در عبارت فعال HTML خطای منبع‌اند؛ \`SECTION\` / \`SECTION_NUMBER\` می‌توانند از بافت بخش مشترک بیایند. نگاشت پیش‌نمایش/فایل خصوصی منبع/IPC نباید داخل خروجی صادرشده باشند. برابری HTML/بومی/ظاهر/کارایی همچنان بررسی می‌خواهد؛ یک نمونهٔ موفق تأیید کامل نیست.

## شیوهٔ کار

1. اول \`config.toml\` و سند موجود را بخوانید: زبان، تم، حالت (feel) و آنچه از پیش هست. سبک سند را حفظ کنید.
2. زبان اصلی سند را تعیین کنید. اول front matter را بنویسید، بعد متن.
3. Markdown ساده بنویسید. کامپوننت را **فقط جایی** به کار ببرید که Markdown ساده نتواند بگوید: شکل شماره‌دار، کادر هشدار، ستون‌بندی، استناد، ارجاع، قضیه. برای تزئین به کار نبرید.
4. به هر چیزی که بعداً به آن ارجاع می‌دهید \`id\` بدهید و با \`<ref>\` ارجاع دهید.
5. پیش از پایان، فهرست بررسی انتهای این skill را مرور کنید.

اسکلت یک سند:

\`\`\`markdown
---
typ:
  header:
    style: line
    start: "عنوان کوتاه سند"
    end: "{section}"
  footer:
    center: "{page}"
    digits: fa
bibliography:
  file: references.bib
  style: ieee
  title: "منابع"
---

<docheader title="عنوان کامل سند" subtitle="نام نویسنده"></docheader>

## مقدمه

متن ...

## روش {#sec-method}

متن ... (ارجاع: <ref to="sec-method"></ref>)

<bibliography></bibliography>
\`\`\`

front matter باید اولین چیز فایل باشد، میان دو خط \`---\`؛ اگر سند سربرگ، پابرگ یا فهرست منابع نمی‌خواهد حذفش کنید. بخش‌ها با \`##\` نوشته می‌شوند؛ \`#\` برای بخش به کار نمی‌رود (عنوان در \`<docheader>\` یا جلد می‌آید).

## قاعده‌های مهم

### جهت: فارسی و انگلیسی

- با پیش‌فرض \`dir: auto\` هر پاراگراف، تیتر، آیتم فهرست، خانهٔ جدول و عنوان جهتش را از **اولین حرف** می‌گیرد: حرف فارسی یعنی راست‌به‌چپ و هر حرف دیگر چپ‌به‌راست. هنگام پیدا کردن اولین حرف، کد و ریاضی کنار گذاشته می‌شوند. \`dir: rtl\` یا \`ltr\` یک جهت را بر کل سند اجبار می‌کند (کد چپ‌به‌راست می‌ماند)؛ \`<dir to="rtl|ltr|auto">\` همین را برای یک بخش انجام می‌دهد.
- **پاراگراف، تیتر یا آیتم فارسی باید با یک واژهٔ فارسی شروع شود.** اگر با واژهٔ انگلیسی، عدد لاتین، کد یا تگ شروع می‌شود، جمله را بازنویسی کنید («زبان Python ...» نه «Python زبانی ...») یا اول یک علامت RLM (\`&rlm;\`) بگذارید. در آیتم فهرست علامت **بعد از** نشانهٔ فهرست می‌آید: \`- &rlm;Docker ...\`. علامتِ پیش از \`-\` یا \`1.\` فهرست را خراب می‌کند.
- پاراگراف انگلیسی در سند فارسی فقط با واژهٔ انگلیسی شروع می‌شود. در صورت نیاز با \`&lrm;\` چپ‌به‌راست را اجبار کنید.

### تیترها

- تیترها خودکار شماره می‌خورند (اگر شماره‌گذاری روشن باشد). **هرگز شماره را در تیتر ننویسید**: \`## مقدمه\`، نه \`## ۱. مقدمه\`.
- با گذاشتن \`{#id}\` در انتهای خط تیتر به آن شناسه بدهید (چاپ نمی‌شود): \`## نتایج {#sec-results}\`. همین آکولادها ظاهر همان تیتر را هم تعیین می‌کنند: \`## پیوست {#sec-app numbering=false toc=false}\`، \`## خلاصه {fill=true color=purple}\`.

### نوشتن کامپوننت‌ها (تگ‌ها)

- هر تگ را باز و بسته کنید: \`<alert type="tip"> ... </alert>\`. تگ خالی هم تگ بسته می‌خواهد: \`<toc></toc>\`، \`<ref to="x"></ref>\`. فقط تگ‌های خودبسته‌ای که مرجع با \`/>\` نشان داده می‌توانند آن‌طور نوشته شوند.
- **خط خالی:** هر وقت داخل تگ Markdown هست (پاراگراف، ضخیم، فهرست، تیتر، ریاضی، جدول) بعد از تگ بازکننده و پیش از تگ بسته‌کننده یک خط خالی بگذارید. بدون آن Markdown به‌شکل متن خام چاپ می‌شود.
- مقدار ویژگی‌ها همیشه رشتهٔ داخل گیومه است: \`radius="6"\`، \`break="true"\`. طول: عدد تنها یعنی پوینت (\`"12"\`)؛ \`pt\`، \`mm\`، \`cm\`، \`in\`، \`em\` کار می‌کنند و \`%\` جایی که گفته شده. رنگ: نام یک رنگ آماده (\`purple\`، \`blue\`، \`teal\`، \`green\`، \`yellow\`، \`red\`، \`pink\` یا هر رنگ Tailwind، اختیاراً با سایه: \`blue-200\`) یا رشتهٔ hex (\`"#e0efff"\`). رنگ آماده را ترجیح بدهید: با هر تم می‌خواند.
- تگ‌ها تودرتو می‌شوند: \`<fig>\` داخل \`<item>\`، \`<box>\` داخل \`<grid>\`، \`<alert>\` داخل \`<step>\`.

### شناسه و ارجاع

- شناسه از حرف، رقم و \`_ - . :\` ساخته می‌شود، بدون فاصله و یکتا. پیشوند بگذارید: \`sec-\`، \`fig-\`، \`tbl-\`، \`list-\`، \`eq-\`، \`code-\`، \`thm-\`، \`def-\`.
- \`<ref to="id"></ref>\` «شکل ۱» / "Figure 1"، «جدول ۲»، «رابطهٔ (۳)»، «بخش ۴»، «قضیه ۵» را به زبان جملهٔ اطرافش می‌نویسد. شناسهٔ ناشناخته خطای ساخت است: هرگز به چیزی که تعریف نکرده‌اید ارجاع ندهید.

### فهرست، جدول، ریاضی

- فهرست‌ها Markdown هستند. آیتم‌های شماره‌دار می‌توانند ارقام فارسی داشته باشند (\`۱.\`، \`۲)\`). دو فهرست شماره‌دار که فقط یک خط خالی میانشان است یکی می‌شوند: میانشان پاراگراف یا یک خط \`{...}\` بگذارید. حرف یا واژه را به‌جای عدد تایپ نکنید؛ سبک شماره‌گذاری را انتخاب کنید (\`[list] numbers\` یا یک خط \`{numbers=abjad suffix=")"}\` درست بالای یک فهرست).
- جدول‌ها جدول Markdown‌اند (\`:---\`، \`---:\`، \`:---:\` یک ستون را تراز می‌کنند). برای عنوان، شناسه یا عرض یک خط \`{...}\` درست بالایش بگذارید: \`{caption="نتایج" #tbl-results}\`. در خانه نویسهٔ \`|\` نگذارید (در ریاضی \`\\mid\`)؛ برای کسر در خانه \`$\\displaystyle\\frac{a}{b}$\` بنویسید. در سند دو‌ستونه به جدولِ پهن \`span=all\` بدهید.
- ریاضی LaTeX است: درون‌خطی \`$a^2+b^2$\`، نمایشی \`$$ ... $$\` در خط‌های جدا. برای شماره‌دار کردن معادلهٔ نمایشی انتهای خط بستنش \`{#id}\` بگذارید.

### استناد، تصویر، نمودار

- ورودی‌های BibTeX را در فایل \`.bib\` بگذارید که در front matter آمده (\`bibliography: file:\`) و با \`<cite key="key1"></cite>\` استناد دهید. سندی که استناد دارد دقیقاً یک \`<bibliography></bibliography>\` در پایان لازم دارد و هر کلید باید در فایل \`.bib\` باشد.
- شکل شماره‌دار \`<fig id="fig-x"> <img src="images/x.png"> <caption>...</caption> </fig>\` است. به‌جای \`<img>\` یک \`<fig>\` می‌تواند رسم \`<cetz>\`، نمودار \`<lilaq>\` یا یک بلوک \`\`\`mermaid بگیرد.
- برای نمودار گردش، توالی، کلاس، حالت، ER و دایره‌ای بلوک \`\`\`mermaid را ترجیح بدهید؛ برچسب‌هایی که متن فارسی یا فاصله دارند را در گیومه بگذارید (\`A["ورود مقاله"]\`) و نمودار را باریک نگه دارید. برای رسم‌های هندسیِ دلخواه \`<cetz>\` را به کار ببرید.

### خروجی تعاملی HTML، کنترل جریان \`{% %}\` و \`<react>\`

- **تفاوت \`{{ ... }}\` و \`{% ... %}\`:** \`{{ ... }}\` در زمان ساخت درون Typst برای هر دو خروجی PDF و HTML اجرا می‌شود (دسترسی به \`vars\`، \`setting.*\` و ...). \`{% ... %}\` کد زندهٔ JavaScript/TypeScript در خروجی HTML است (انواع TS خودکار حذف می‌شوند). در PDF مقدار اولیهٔ ثابت \`state\` اعمال می‌شود و تگ‌های فقط HTML حذف می‌شوند.
- **وضعیت واکنش‌گرا (\`state\` و \`state-types\`):** مقدارهای اولیه را در YAML front matter یا \`config.toml\` زیر \`state:\` و قاعده‌های نوع/ذخیره‌سازی را زیر \`state-types:\` بنویسید (هم‌شکل \`var-types\`: \`int(min, max)\`، \`number(min, max)\`، \`bool\`، \`string\`، \`length\`، \`color\`، \`json\`، \`enum[a, b]\`، \`arr(T)\`؛ برای ذخیره در \`localStorage\` بنویسید \`{ type: int(0, 10), persist: true }\`).
- **عبارت درون‌خطی و کنترل جریان با \`{% ... %}\`:** هم به‌صورت درون‌خطی (\`جمع: {% count * price %}\`) و هم به‌صورت بلوکی در خط جداگانه (\`if\`/\`else\`، \`for\`، \`while\`، \`.map(...)\`) کار می‌کند. درون \`{% ... %}\`، محتوای Markdown یا کامپوننت را داخل \`#[ ... ]\` بگذارید (داخل آن دوباره \`{% ... %}\` مجاز است):
  \`\`\`markdown
  {% if (score >= 50) #[
  <alert type="success">قبول با نمرهٔ **{% score %}**!</alert>
  ] else #[
  <alert type="warning">دوباره تلاش کنید.</alert>
  ] %}

  {% for (const item of items) #[
  - {% item %}
  ] %}
  \`\`\`
- **متغیرها و توابع داخلی \`{% ... %}\`:** همهٔ کلیدهای \`state\` و \`vars\` مستقیم به‌عنوان متغیر، به‌علاوهٔ \`state\`، \`vars\`، \`set(name, valueOrUpdater)\`، \`emit(event, payload?)\`، \`on(event, reducer?, initial?)\` و \`code(val)\` (نمایش به‌صورت کد درون‌خطی).
- **کامپوننت‌های تعاملی، اتصال و رویدادها:** ورودی‌ها (\`<slider>\`، \`<toggle>\`، \`<segmented>\`، \`<inputbox>\`، \`<textbox>\`) از اتصال دوطرفهٔ \`bind="stateKey"\` پشتیبانی می‌کنند. برای گذرگاه رویداد از \`emit="eventName"\` و \`listen="eventName"\` (مثلاً \`<btn emit="notify" payload="ذخیره شد!" />\` همراه با \`<toast listen="notify" />\`)، از هندلرهای \`onclick="{% set('count', c => c + 1) %}"\` / \`onchange\` / \`oninput\` / \`onsubmit\` و از درج واکنش‌گرا در هر ویژگی (\`color="{% ok ? 'green' : 'red' %}"\`) استفاده کنید.
- **کامپوننت واقعی React (TSX) با \`<react>\`:** کد TypeScript + JSX را مستقیم داخل \`<react>...</react>\` بنویسید یا از فایل پروژه بخوانید: \`<react src="widgets/Counter.tsx" />\` (با \`inline="true"\` درون \`<span>\` رندر می‌شود). هر ویژگی دلخواه روی \`<react start="0">\` به‌عنوان \`props\` به کامپوننت می‌رسد (به‌همراه \`node\` و \`context\`). importهای مجاز \`"react"\`، \`"formatex"\` (\`useDocState\`، \`useDocStore\`، \`useBoundState\`، \`useEvent\`، \`useEventValue\`، \`emitEvent\`، \`getDocStateValue\`، \`setDocState\`، \`Icon\` و ...) و \`"formatex/ui"\` هستند. اگر \`export default\` ننویسید، بدنه خودکار داخل یک کامپوننت پیش‌فرض با هوک‌های رایج React و \`useDocState\` / \`emitEvent\` / \`Icon\` پیچیده می‌شود. فقط مخصوص HTML است و در PDF نادیده گرفته می‌شود.`

const INTRO_SHORT_EN = `You write the **content** of a Formatex document: one Markdown file (YAML front matter on top) and, when asked, \`config.toml\`. **Use only the tags, attributes and settings listed here; do not invent any.** Relative paths in a \`.md\` file resolve relative to that file's folder (start with \`/\` for the project root); paths in \`config.toml\` are relative to the project root. Read \`config.toml\` (its \`source\` is the compiled file) and the existing document first, and keep its style.

Settings: shared root/tables, output overrides under \`html\` / \`typ\`; paged keys/header/footer under \`typ\`, HTML-only props with \`html\` prefix. Keep \`setting.html.code.copy-button\`. Declare six-file component folder packages in Markdown front matter.

Rules: open and close every tag (\`<toc></toc>\`); leave a blank line after an opening tag and before a closing tag whenever it contains Markdown; quote every attribute value (\`radius="6"\`); give an \`id\` to what you refer to and use \`<ref to="id"></ref>\`; never type numbers into headings; a Persian paragraph must start with a Persian word; front matter is the first thing in the file, between two \`---\` lines.

Interactive HTML: declare reactive \`state\` / \`state-types\` in front matter or \`config.toml\`. Use \`{% ... %}\` for live JS/TS expressions, control flow (\`if\`/\`for\` with \`#[ ... ]\` Markdown slots), and helpers (\`set\`, \`emit\`, \`on\`, \`code\`); use \`bind\`, \`emit\`, \`listen\`, \`onclick\`/\`onchange\` on interactive tags; write inline or \`src="..."\` TSX components with \`<react>\` (HTML-only; omitted in PDF).`

const INTRO_SHORT_FA = `شما **محتوای** یک سند فرمتکس را می‌نویسید: یک فایل Markdown (با YAML front matter در بالا) و، اگر خواسته شد، \`config.toml\`. **فقط از تگ‌ها، ویژگی‌ها و تنظیم‌هایی استفاده کنید که اینجا آمده؛ هیچ‌کدام را نسازید.** مسیرهای نسبی در هر فایل \`.md\` نسبت به پوشهٔ همان فایل‌اند (با \`/\` در ابتدا از ریشهٔ پروژه)؛ مسیرهای \`config.toml\` نسبت به ریشهٔ پروژه‌اند. اول \`config.toml\` (کلید \`source\` فایلِ ساخته‌شده است) و سند موجود را بخوانید و سبکش را نگه دارید.

تنظیم: ریشه/جدول مشترک و بازنویسی خروجی زیر \`html\` / \`typ\`؛ کلید صفحه/سربرگ/پابرگ زیر \`typ\` و ویژگی فقط HTML با پیشوند \`html\`. \`setting.html.code.copy-button\` را نگه دارید. پوشهٔ بستهٔ شش‌فایلی را در front matterِ Markdown معرفی کنید.

قاعده‌ها: هر تگ را باز و بسته کنید (\`<toc></toc>\`)؛ هر وقت داخل تگ Markdown هست بعد از تگ بازکننده و پیش از تگ بسته‌کننده خط خالی بگذارید؛ مقدار هر ویژگی را در گیومه بنویسید (\`radius="6"\`)؛ به آنچه ارجاع می‌دهید \`id\` بدهید و \`<ref to="id"></ref>\` بنویسید؛ در تیتر شماره تایپ نکنید؛ پاراگراف فارسی باید با واژهٔ فارسی شروع شود؛ front matter اولین چیز فایل است، میان دو خط \`---\`.

خروجی تعاملی HTML: متغیرهای \`state\` / \`state-types\` را در front matter یا \`config.toml\` تعریف کنید. برای عبارت و کنترل جریان زندهٔ JS/TS (مثل \`if\`/\`for\` با بلوک‌های \`#[ ... ]\`) و توابع \`set\`، \`emit\`، \`on\`، \`code\` از \`{% ... %}\`، روی تگ‌های تعاملی از \`bind\`، \`emit\`، \`listen\`، \`onclick\`/\`onchange\`، و برای کامپوننت TSX درون‌خطی یا با \`src="..."\` از \`<react>\` استفاده کنید (فقط HTML؛ در PDF حذف می‌شود).`

const OUTRO_EN = `## Common mistakes

- A tag that holds Markdown with no blank line after it or before its closing tag: the Markdown shows up as raw text.
- A tag opened and never closed, or an empty tag written without its closing tag (\`<toc>\` instead of \`<toc></toc>\`).
- A \`<ref>\`, \`<a href="#...">\` or \`<cite>\` to an id or key that does not exist.
- Numbers typed into headings, or letters and words typed as list numbers.
- A Persian paragraph that starts with an English word, a Latin number, code or a tag.
- An attribute or value that is not in this reference, or a tag copied from another tool.
- A broken relative path (remember: paths in a \`.md\` file resolve relative to that file's folder, or from the project root when starting with \`/\`), or an OS absolute path without \`file://\`.
- Confusing compile-time Typst \`{{ ... }}\` with HTML runtime JS/TS \`{% ... %}\`, leaving a \`#[ ... ]\` slot unclosed inside \`{% ... %}\`, or referencing an HTML-only target in PDF.

## Checklist

Before you finish, check every line. Fix what fails.

- [ ] Every tag and attribute is in this reference, and every enum value is one of those listed.
- [ ] The front matter is first, between \`---\` lines; text containing \`{\`, \`: \` or \` #\` is quoted.
- [ ] Every tag is closed; every tag that contains Markdown has blank lines inside it.
- [ ] Every Persian paragraph, heading and list item starts with a Persian letter (or an RLM mark).
- [ ] No typed numbers in headings; list numbering comes from \`[list]\` or a \`{...}\` line.
- [ ] Two numbered lists meant to be separate are not separated by only a blank line.
- [ ] Every \`<ref to>\` and \`<a href="#...">\` points at an id that exists; ids are unique.
- [ ] Every \`<cite key>\` exists in the \`.bib\` file, and \`<bibliography>\` appears once, at the end.
- [ ] Image, data, code and \`<include>\` paths resolve correctly relative to each \`.md\` file (or with leading \`/\` from the project root) and the files exist.
- [ ] Shared/output/local precedence and \`html\` / \`typ\` domains are correct; no root paged keys or bare HTML-only props.
- [ ] Any \`{% ... %}\` expressions/slots (\`#[...]\`), \`state\`/\`state-types\`, \`bind\`/\`emit\`/\`listen\` props and \`<react>\` blocks use valid syntax and do not break PDF references.
- [ ] Components are used only where plain Markdown is not enough.
- [ ] The text of the user's request is done, and nothing else was changed.`

const OUTRO_FA = `## اشتباهات رایج

- تگی که Markdown دارد اما بعد از آن یا پیش از تگ بسته‌کننده‌اش خط خالی نیست: Markdown به‌شکل متن خام دیده می‌شود.
- تگی که باز شده و بسته نشده، یا تگ خالی که بدون تگ بسته‌کننده نوشته شده (\`<toc>\` به‌جای \`<toc></toc>\`).
- \`<ref>\`، \`<a href="#...">\` یا \`<cite>\` به شناسه یا کلیدی که وجود ندارد.
- شماره تایپ‌شده در تیتر، یا حرف و واژه‌ای که به‌جای شمارهٔ فهرست تایپ شده.
- پاراگراف فارسی که با واژهٔ انگلیسی، عدد لاتین، کد یا تگ شروع می‌شود.
- ویژگی یا مقداری که در این مرجع نیست، یا تگی که از ابزار دیگری آورده شده.
- مسیر نسبی نادرست (مسیرها در هر فایل \`.md\` نسبت به پوشهٔ همان فایل‌اند یا با \`/\` از ریشهٔ پروژه)، یا مسیر مطلق سیستم‌عامل بدون \`file://\`.
- اشتباه گرفتن \`{{ ... }}\` (Typst در زمان ساخت) با \`{% ... %}\` (JS/TS در زمان اجرا در HTML)، باز ماندن \`#[ ... ]\` داخل \`{% ... %}\` یا ارجاع به هدف فقط HTML در PDF.

## فهرست بررسی

پیش از پایان هر خط را بررسی کنید. آنچه رد می‌شود درست کنید.

- [ ] هر تگ و ویژگی در این مرجع هست و هر مقدار enum یکی از مقدارهای آمده است.
- [ ] front matter اول فایل است، میان خط‌های \`---\`؛ متنی که \`{\`، \`: \` یا \` #\` دارد در گیومه است.
- [ ] هر تگ بسته شده؛ هر تگی که Markdown دارد داخلش خط خالی دارد.
- [ ] هر پاراگراف، تیتر و آیتم فارسی با حرف فارسی (یا علامت RLM) شروع می‌شود.
- [ ] در تیتر شمارهٔ تایپ‌شده نیست؛ شماره‌گذاری فهرست از \`[list]\` یا یک خط \`{...}\` می‌آید.
- [ ] دو فهرست شماره‌داری که باید جدا باشند فقط با یک خط خالی از هم جدا نشده‌اند.
- [ ] هر \`<ref to>\` و \`<a href="#...">\` به شناسه‌ای اشاره می‌کند که هست؛ شناسه‌ها یکتا هستند.
- [ ] هر \`<cite key>\` در فایل \`.bib\` هست و \`<bibliography>\` یک بار و در پایان آمده.
- [ ] مسیر تصویر، داده، کد و \`<include>\` نسبت به هر فایل \`.md\` (یا با \`/\` از ریشهٔ پروژه) درست است و فایل‌ها هستند.
- [ ] تقدم مشترک/خروجی/محلی و حوزهٔ \`html\` / \`typ\` درست است؛ کلید صفحه‌بندی در ریشه یا ویژگی فقط HTML بدون پیشوند نیست.
- [ ] عبارت‌ها و بلوک‌های \`{% ... %}\` / \`#[...]\`، \`state\`/\`state-types\`، ویژگی‌های \`bind\`/\`emit\`/\`listen\` و \`<react>\` نحو درست دارند و ارجاع PDF را خراب نمی‌کنند.
- [ ] کامپوننت فقط جایی آمده که Markdown ساده کافی نبود.
- [ ] خواستهٔ کاربر انجام شده و چیز دیگری عوض نشده است.`

const OUTRO_SHORT_EN = `## Checklist

- [ ] Every tag and attribute is in this reference; every tag is closed; blank lines inside tags that hold Markdown.
- [ ] Front matter first; Persian paragraphs start with a Persian letter; no typed numbers in headings.
- [ ] Every \`<ref>\`, \`<a href="#...">\` and \`<cite>\` points at an id or key that exists; relative paths resolve from each \`.md\` file's folder (leading \`/\` = project root).`

const OUTRO_SHORT_FA = `## فهرست بررسی

- [ ] هر تگ و ویژگی در این مرجع هست؛ هر تگ بسته شده؛ داخل تگ‌هایی که Markdown دارند خط خالی هست.
- [ ] front matter اول است؛ پاراگراف فارسی با حرف فارسی شروع می‌شود؛ در تیتر شمارهٔ تایپ‌شده نیست.
- [ ] هر \`<ref>\`، \`<a href="#...">\` و \`<cite>\` به شناسه یا کلیدی اشاره می‌کند که هست؛ مسیرهای نسبی نسبت به پوشهٔ هر فایل \`.md\` حل می‌شوند (\`/\` در ابتدا = ریشهٔ پروژه).`

/** The text that opens a skill, after its head: who writes, the project, the way of working and the rules. Short at the smallest size. */
export function skillIntro(language: FixedLanguage, level: SkillLevel): string {
  const short = level === "minimal"
  if (language === "fa") return short ? INTRO_SHORT_FA : INTRO_FA
  return short ? INTRO_SHORT_EN : INTRO_EN
}

/** The text that closes a skill: the common mistakes and the checklist. */
export function skillOutro(language: FixedLanguage, level: SkillLevel): string {
  const short = level === "minimal"
  if (language === "fa") return short ? OUTRO_SHORT_FA : OUTRO_FA
  return short ? OUTRO_SHORT_EN : OUTRO_EN
}
