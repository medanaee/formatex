import type { CSSProperties, ReactNode } from "react"
import { textOf, type Settings } from "@formatex/core"
import { FA_ICONS } from "./fa-map"

export { textOf }
export { readNoteState, writeNoteState, subscribeNoteState, NOTE_STORAGE_PREFIX, readTaskState, writeTaskState, subscribeTaskState, TASK_STORAGE_PREFIX, documentStorageScope } from "./taskState"
export {
  emitEvent,
  useDocState,
  useDocStore,
  useBoundState,
  useEvent,
  useEventValue,
  fireClickAction,
  getDocStateValue,
  setDocState,
} from "./reactiveStore"

/** PDF body is 10pt, so a point length is 0.1em of the surrounding text. */
export function lengthCss(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") return undefined
  const match = /^\s*([0-9]*\.?[0-9]+)\s*(pt|mm|cm|in|em|%|px)?\s*$/.exec(String(value))
  if (!match) return undefined
  const n = Number(match[1])
  const unit = match[2]
  if (!unit || unit === "pt") return `${n / 10}em`
  return `${n}${unit}`
}

export function radiusStyle(value: unknown): CSSProperties {
  const css = lengthCss(value)
  return css ? { borderRadius: css } : {}
}

export function flowDir(value: unknown): "rtl" | "ltr" | "auto" | undefined {
  const dir = String(value ?? "")
  return dir === "rtl" || dir === "ltr" || dir === "auto" ? dir : undefined
}

const PERSIAN = "۰۱۲۳۴۵۶۷۸۹"
export function digits(value: number, persian: boolean): string {
  const text = String(value)
  return persian ? text.replace(/\d/g, digit => PERSIAN[Number(digit)] ?? digit) : text
}

export function arabicScript(text: string): boolean {
  const letter = text.match(/\p{L}/u)?.[0] ?? ""
  return /\p{Script=Arabic}/u.test(letter)
}

const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]
const PALETTE: Record<string, string> = {
  slate: "f8fafc f1f5f9 e2e8f0 cbd5e1 94a3b8 64748b 475569 334155 1e293b 0f172a 020617",
  gray: "f9fafb f3f4f6 e5e7eb d1d5db 9ca3af 6b7280 4b5563 374151 1f2937 111827 030712",
  zinc: "fafafa f4f4f5 e4e4e7 d4d4d8 a1a1aa 71717a 52525b 3f3f46 27272a 18181b 09090b",
  neutral: "fafafa f5f5f5 e5e5e5 d4d4d4 a3a3a3 737373 525252 404040 262626 171717 0a0a0a",
  stone: "fafaf9 f5f5f4 e7e5e4 d6d3d1 a8a29e 78716c 57534e 44403c 292524 1c1917 0c0a09",
  red: "fef2f2 fee2e2 fecaca fca5a5 f87171 ef4444 dc2626 b91c1c 991b1b 7f1d1d 450a0a",
  orange: "fff7ed ffedd5 fed7aa fdba74 fb923c f97316 ea580c c2410c 9a3412 7c2d12 431407",
  amber: "fffbeb fef3c7 fde68a fcd34d fbbf24 f59e0b d97706 b45309 92400e 78350f 451a03",
  yellow: "fefce8 fef9c3 fef08a fde047 facc15 eab308 ca8a04 a16207 854d0e 713f12 422006",
  lime: "f7fee7 ecfccb d9f99d bef264 a3e635 84cc16 65a30d 4d7c0f 3f6212 365314 1a2e05",
  green: "f0fdf4 dcfce7 bbf7d0 86efac 4ade80 22c55e 16a34a 15803d 166534 14532d 052e16",
  emerald: "ecfdf5 d1fae5 a7f3d0 6ee7b7 34d399 10b981 059669 047857 065f46 064e3b 022c22",
  teal: "f0fdfa ccfbf1 99f6e4 5eead4 2dd4bf 14b8a6 0d9488 0f766e 115e59 134e4a 042f2e",
  cyan: "ecfeff cffafe a5f3fc 67e8f9 22d3ee 06b6d4 0891b2 0e7490 155e75 164e63 083344",
  sky: "f0f9ff e0f2fe bae6fd 7dd3fc 38bdf8 0ea5e9 0284c7 0369a1 075985 0c4a6e 082f49",
  blue: "eff6ff dbeafe bfdbfe 93c5fd 60a5fa 3b82f6 2563eb 1d4ed8 1e40af 1e3a8a 172554",
  indigo: "eef2ff e0e7ff c7d2fe a5b4fc 818cf8 6366f1 4f46e5 4338ca 3730a3 312e81 1e1b4b",
  violet: "f5f3ff ede9fe ddd6fe c4b5fd a78bfa 8b5cf6 7c3aed 6d28d9 5b21b6 4c1d95 2e1065",
  purple: "faf5ff f3e8ff e9d5ff d8b4fe c084fc a855f7 9333ea 7e22ce 6b21a8 581c87 3b0764",
  fuchsia: "fdf4ff fae8ff f5d0fe f0abfc e879f9 d946ef c026d3 a21caf 86198f 701a75 4a044e",
  pink: "fdf2f8 fce7f3 fbcfe8 f9a8d4 f472b6 ec4899 db2777 be185d 9d174d 831843 500724",
  rose: "fff1f2 ffe4e6 fecdd3 fda4af fb7185 f43f5e e11d48 be123c 9f1239 881337 4c0519",
}

/** Tailwind preset used by PDF `color-presets`. Bare names are shade 500. */
export function presetHex(name: string): string | undefined {
  const dash = name.lastIndexOf("-")
  const family = dash > 0 ? name.slice(0, dash) : name
  const row = PALETTE[family]
  if (!row) return undefined
  const parts = row.split(" ")
  const shade = dash > 0 ? Number(name.slice(dash + 1)) : 500
  const index = SHADES.indexOf(shade)
  return index >= 0 && parts[index] ? `#${parts[index]}` : undefined
}

export function isPresetColor(color: unknown): boolean {
  if (color === undefined || color === null || color === "") return false
  const value = String(color)
  return !value.startsWith("#") && !!presetHex(value)
}

/** Hue goes in `--fx-paint`. CSS mixes it with the live theme, including a reader theme change. */
export function paintOf(color: unknown): { className: string; style: CSSProperties } {
  if (color === undefined || color === null || color === "") return { className: "fx-tint fx-tint-muted", style: {} }
  const value = String(color)
  if (value.startsWith("#")) return { className: "fx-tint fx-tint-hex", style: { ["--fx-paint" as string]: value } }
  const hex = presetHex(value)
  if (!hex) return { className: "fx-tint fx-tint-muted", style: {} }
  return { className: "fx-tint", style: { ["--fx-paint" as string]: hex } }
}

/** Resolves a preset, theme role or hex color as `--fx-paint` so `fx-tint` mixes it with `--bg`. */
export function hueOf(color: unknown, fallback: string): { className: string; style: CSSProperties } {
  const raw = color === undefined || color === null ? "" : String(color).trim()
  let resolved = fallback
  if (raw === "accent") resolved = "var(--accent)"
  else if (raw === "secondary") resolved = "var(--secondary)"
  else if (raw === "heading") resolved = "var(--heading)"
  else if (raw.startsWith("#")) resolved = raw
  else if (raw) resolved = presetHex(raw) ?? fallback
  return { className: "fx-tint", style: { ["--fx-paint" as string]: resolved } }
}

export function textDir(text: string): "rtl" | "ltr" | undefined {
  const match = /[\p{L}\u200F\u061C\u200E]/u.exec(text)
  if (!match) return undefined
  return /[\p{Script=Arabic}\u200F\u061C]/u.test(match[0]) ? "rtl" : "ltr"
}

export function resolveDir(given: unknown, sample: string, language?: string): "rtl" | "ltr" {
  if (given === "rtl") return "rtl"
  if (given === "ltr") return "ltr"
  return textDir(sample) ?? (language === "fa" ? "rtl" : "ltr")
}

const DIGIT_MAP: Record<string, string> = {
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
}

export function parseNumeric(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined
  if (value === undefined || value === null) return undefined
  const normalized = String(value)
    .trim()
    .replace(/[۰-۹٠-٩]/g, ch => DIGIT_MAP[ch] ?? ch)
    .replaceAll("٫", ".")
    .replaceAll("−", "-")
    .replace(/[,٬\s%٪]/g, "")
  if (!normalized || !/^-?\d*\.?\d+$/.test(normalized)) return undefined
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : undefined
}

export function formatNumber(value: number, persian: boolean, unit?: string): string {
  const rounded = Math.abs(value - Math.round(value)) < 1e-9
    ? String(Math.round(value))
    : String(Number(value.toFixed(3)))
  let out = rounded.replaceAll("-", "−")
  if (persian) out = out.replace(/\d/g, d => PERSIAN[Number(d)] ?? d).replaceAll(".", "٫")
  if (!unit) return out
  return out + (persian && unit === "%" ? "٪" : unit)
}

export function edgeOf(color: unknown): { className: string; style: CSSProperties } {
  const value = String(color ?? "")
  if (value.startsWith("#")) return { className: "fx-edge fx-edge-hex", style: { ["--fx-edge-hue" as string]: value } }
  const hex = presetHex(value)
  if (!hex) return { className: "", style: {} }
  return { className: "fx-edge", style: { ["--fx-edge-hue" as string]: hex } }
}

export const alertTypes: Record<string, { color: string; icon: string }> = {
  note: { color: "purple", icon: "note-sticky" },
  info: { color: "blue", icon: "circle-info" },
  tip: { color: "teal", icon: "lightbulb" },
  success: { color: "green", icon: "circle-check" },
  warning: { color: "yellow", icon: "triangle-exclamation" },
  danger: { color: "red", icon: "circle-xmark" },
  important: { color: "pink", icon: "circle-exclamation" },
}

export function hasIcon(name: unknown): boolean {
  const key = String(name ?? "").trim()
  return !!key && !!FA_ICONS[key]
}

export function Icon({ name, solid = false }: { name?: unknown; solid?: boolean }): ReactNode {
  const key = String(name ?? "").trim()
  const glyph = FA_ICONS[key]
  if (!glyph) return null
  return (
    <span className={solid ? "fx-icon-svg fx-icon-solid" : "fx-icon-svg"} data-fa={glyph} aria-hidden="true">
      {glyph}
    </span>
  )
}

function groupValue(settings: Settings, group: string, key: string): unknown {
  const table = settings[group]
  if (!table || typeof table !== "object" || Array.isArray(table)) return undefined
  return (table as Settings)[key]
}

/** A captioned figure is numbered from its own `numbering`, or from the group default only when it has a caption. */
export function captionedNumber(settings: Settings, group: string, local: Settings): boolean {
  const own = local.numbering
  if (own === false || own === "false") return false
  if (own === true || own === "true") return true
  const global = groupValue(settings, group, "numbering")
  const caption = local.caption
  return (global === true || global === "true") && caption !== undefined && caption !== null && String(caption) !== ""
}

export function captionPosition(settings: Settings, group: string, props: Settings, fallback: "above" | "below"): "above" | "below" {
  const own = props["caption-position"]
  const value = own === undefined || own === null || own === "" ? groupValue(settings, group, "caption-position") : own
  if (value === "above" || value === "below") return value
  return fallback
}

/** PDF numbers a listing from the item's own `numbering`, or from `[code] numbering` only when that listing has a caption. */
export function codeIsNumbered(settings: Settings, local: Settings): boolean {
  return captionedNumber(settings, "code", local)
}

export function codeCaptionPosition(settings: Settings, props: Settings): "above" | "below" {
  return captionPosition(settings, "code", props, "above")
}

const LANGUAGE_META: Record<string, { name: string; icon: string }> = {
  python: { name: "Python", icon: "python" },
  javascript: { name: "JavaScript", icon: "js" },
  typescript: { name: "TypeScript", icon: "typescript" },
  java: { name: "Java", icon: "java" },
  c: { name: "C", icon: "c" },
  cpp: { name: "C++", icon: "code" },
  csharp: { name: "C#", icon: "code" },
  go: { name: "Go", icon: "golang" },
  rust: { name: "Rust", icon: "rust" },
  php: { name: "PHP", icon: "php" },
  ruby: { name: "Ruby", icon: "gem" },
  swift: { name: "Swift", icon: "swift" },
  kotlin: { name: "Kotlin", icon: "code" },
  julia: { name: "Julia", icon: "julia" },
  r: { name: "R", icon: "r-project" },
  matlab: { name: "MATLAB", icon: "square-root-variable" },
  bash: { name: "Bash", icon: "terminal" },
  powershell: { name: "PowerShell", icon: "terminal" },
  sql: { name: "SQL", icon: "database" },
  html: { name: "HTML", icon: "html5" },
  css: { name: "CSS", icon: "css3" },
  json: { name: "JSON", icon: "file-code" },
  yaml: { name: "YAML", icon: "file-lines" },
  toml: { name: "TOML", icon: "gear" },
  xml: { name: "XML", icon: "file-code" },
  markdown: { name: "Markdown", icon: "markdown" },
  latex: { name: "LaTeX", icon: "square-root-variable" },
  typst: { name: "Typst", icon: "file-code" },
  dockerfile: { name: "Dockerfile", icon: "docker" },
  nginx: { name: "Nginx", icon: "server" },
}
const LANGUAGE_ALIASES: Record<string, string> = {
  py: "python", js: "javascript", ts: "typescript", "c++": "cpp", cs: "csharp", "c#": "csharp",
  golang: "go", rs: "rust", rb: "ruby", kt: "kotlin", sh: "bash", shell: "bash", zsh: "bash",
  ps1: "powershell", pwsh: "powershell", yml: "yaml", md: "markdown", tex: "latex", typ: "typst",
  docker: "dockerfile",
}

export function codeLanguageInfo(lang: unknown): { name: string; icon: string } | undefined {
  const raw = String(lang ?? "").trim()
  if (!raw) return undefined
  const key = LANGUAGE_ALIASES[raw.toLowerCase()] ?? raw.toLowerCase()
  return LANGUAGE_META[key] ?? { name: raw, icon: "code" }
}

export function codeLanguage(lang: unknown): string | undefined {
  return codeLanguageInfo(lang)?.name
}

export interface TextFieldRules {
  type?: string
  filter?: boolean
  allow?: string
  pattern?: string
  flags?: string
  min?: number
  max?: number
  minLength?: number
  maxLength?: number
  required?: boolean
  error?: string
  rtl?: boolean
}

const PERSIAN_TO_ASCII: Record<string, string> = {
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
  "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
  "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  "٫": ".",
}

function toAsciiDigits(text: string): string {
  return text.replace(/[۰-۹٠-٩٫]/g, ch => PERSIAN_TO_ASCII[ch] ?? ch)
}

function filterNumeric(raw: string, allowDecimal: boolean, allowNegative: boolean): string {
  const norm = toAsciiDigits(raw)
  let out = ""
  let hasDot = false
  for (let i = 0; i < norm.length; i++) {
    const ch = norm[i]
    if (ch >= "0" && ch <= "9") {
      out += ch
    } else if (ch === "-" && allowNegative && out.length === 0) {
      out += ch
    } else if (allowDecimal && ch === "." && !hasDot) {
      out += ch
      hasDot = true
    }
  }
  return out
}

const CHAR_FILTER_RE: Record<string, RegExp> = {
  tel: /^[+\d()\s-۰-۹٠-٩]$/,
  alpha: /^[\p{L}\s\u200c]$/u,
  alnum: /^[\p{L}\p{N}\s\u200c]$/u,
  persian: /^[\p{Script=Arabic}\p{Script_Extensions=Arabic}\p{N}\s\u200c،؛؟«»\-_.!():٬٫٪]$/u,
  latin: /^[\x20-\x7E\r\n]$/,
}

/** Filters typed or pasted text according to `type`, `allow` regex, and `maxLength`. */
export function filterTextFieldInput(raw: string, rules: TextFieldRules): string {
  let out = raw
  if (rules.filter !== false) {
    const type = String(rules.type ?? "text").toLowerCase()
    const allowNeg = rules.min === undefined || rules.min < 0
    if (type === "int") {
      out = filterNumeric(out, false, allowNeg)
    } else if (type === "number") {
      out = filterNumeric(out, true, allowNeg)
    } else if (CHAR_FILTER_RE[type]) {
      const re = CHAR_FILTER_RE[type]
      out = Array.from(out).filter(ch => re.test(ch)).join("")
    }
    if (rules.allow) {
      try {
        const allowFlags = (rules.flags ?? "u").replace(/g/g, "")
        const re = new RegExp(rules.allow, allowFlags)
        out = Array.from(out).filter(ch => re.test(ch)).join("")
      } catch {}
    }
  }
  if (rules.maxLength !== undefined && Number.isFinite(rules.maxLength) && rules.maxLength >= 0) {
    out = out.slice(0, Math.trunc(rules.maxLength))
  }
  return out
}

/** Validates the current text field value against type, length, numeric bounds, and `pattern` regex. */
export function validateTextFieldValue(val: string, rules: TextFieldRules): string | null {
  const rtl = Boolean(rules.rtl)
  const custom = rules.error?.trim()
  const fail = (fa: string, en: string) => custom || (rtl ? fa : en)

  if (rules.required && val.trim() === "") {
    return fail("پر کردن این فیلد الزامی است.", "This field is required.")
  }
  if (val === "") return null

  if (rules.minLength !== undefined && Number.isFinite(rules.minLength) && val.length < rules.minLength) {
    return fail(`حداقل ${digits(rules.minLength, true)} کاراکتر وارد کنید.`, `Enter at least ${rules.minLength} characters.`)
  }
  if (rules.maxLength !== undefined && Number.isFinite(rules.maxLength) && val.length > rules.maxLength) {
    return fail(`حداکثر ${digits(rules.maxLength, true)} کاراکتر مجاز است.`, `Maximum ${rules.maxLength} characters allowed.`)
  }

  const type = String(rules.type ?? "text").toLowerCase()
  const ascii = toAsciiDigits(val.trim())
  if (type === "int") {
    if (!/^-?\d+$/.test(ascii)) return fail("فقط عدد صحیح مجاز است.", "Enter a valid integer.")
    const num = Number(ascii)
    if (rules.min !== undefined && Number.isFinite(rules.min) && num < rules.min) {
      return fail(`مقدار نباید کمتر از ${digits(rules.min, true)} باشد.`, `Value must be at least ${rules.min}.`)
    }
    if (rules.max !== undefined && Number.isFinite(rules.max) && num > rules.max) {
      return fail(`مقدار نباید بیشتر از ${digits(rules.max, true)} باشد.`, `Value must be at most ${rules.max}.`)
    }
  } else if (type === "number") {
    if (!/^-?(\d+(\.\d+)?|\.\d+)$/.test(ascii) || !Number.isFinite(Number(ascii))) {
      return fail("فقط مقدار عددی معتبر مجاز است.", "Enter a valid number.")
    }
    const num = Number(ascii)
    if (rules.min !== undefined && Number.isFinite(rules.min) && num < rules.min) {
      return fail(`مقدار نباید کمتر از ${digits(rules.min, true)} باشد.`, `Value must be at least ${rules.min}.`)
    }
    if (rules.max !== undefined && Number.isFinite(rules.max) && num > rules.max) {
      return fail(`مقدار نباید بیشتر از ${digits(rules.max, true)} باشد.`, `Value must be at most ${rules.max}.`)
    }
  } else if (type === "email") {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim())) {
      return fail("نشانی ایمیل معتبر نیست.", "Enter a valid email address.")
    }
  } else if (type === "url") {
    try {
      const parsed = new URL(val.trim())
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("scheme")
    } catch {
      return fail("نشانی اینترنتی (http/https) معتبر نیست.", "Enter a valid http/https URL.")
    }
  } else if (type === "tel") {
    if (!/^[+\d()\s-]{5,}$/.test(ascii)) return fail("شماره تماس معتبر نیست.", "Enter a valid phone number.")
  } else if (type === "alpha") {
    if (!/^[\p{L}\s\u200c]+$/u.test(val)) return fail("فقط حروف مجاز است.", "Letters only.")
  } else if (type === "alnum") {
    if (!/^[\p{L}\p{N}\s\u200c]+$/u.test(val)) return fail("فقط حروف و اعداد مجاز است.", "Letters and digits only.")
  } else if (type === "persian") {
    if (!/^[\p{Script=Arabic}\p{Script_Extensions=Arabic}\p{N}\s\u200c،؛؟«»\-_.!():٬٫٪]+$/u.test(val)) {
      return fail("فقط متن فارسی و اعداد مجاز است.", "Persian characters only.")
    }
  } else if (type === "latin") {
    if (!/^[\x20-\x7E\r\n]+$/.test(val)) return fail("فقط کاراکترهای انگلیسی/لاتین مجاز است.", "Latin ASCII characters only.")
  }

  if (rules.pattern) {
    try {
      const patFlags = (rules.flags ?? "u").replace(/g/g, "")
      const re = new RegExp(rules.pattern, patFlags)
      if (!re.test(val)) {
        return fail("مقدار با الگوی تعریف‌شده مطابقت ندارد.", "Value does not match the required pattern.")
      }
    } catch {}
  }

  return null
}
