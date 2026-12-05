"use client"
import { hueOf, resolveDir, useBoundState } from "formatex"

export default function Component({ node, context }) {
  const p = context.props(node)
  const parseRawOptions = (raw: unknown): string[] => {
    if (Array.isArray(raw)) return raw.map(String)
    const str = String(raw ?? "").trim()
    if (str.startsWith("[")) {
      try {
        const parsed = JSON.parse(str)
        if (Array.isArray(parsed)) return parsed.map(String)
      } catch {}
    }
    return str.split(/[,،]/).map(s => s.trim()).filter(Boolean)
  }
  const rawOptions = parseRawOptions(p.options)
  const first = rawOptions[0] ?? ""
  const [selected, setSelected] = useBoundState<string>(p, first, v => {
    const s = v === undefined || v === null ? first : String(v)
    return rawOptions.includes(s) ? s : first
  })
  const full = p.full === true || p.full === "true"
  const size = p.size === "sm" ? "sm" : "md"
  const label = p.label ? String(p.label) : ""
  const dir = resolveDir("auto", label || rawOptions.join(" "), context.language)
  const paint = hueOf(p.color ?? "accent", "var(--accent)")

  return (
    <div className={`lc-seg lc-seg-${size}${full ? " is-full" : ""} ${paint.className}`} dir={dir} style={paint.style}>
      {label ? <div className="lc-seg-label">{label}</div> : null}
      <div className="lc-seg-track" role="tablist">
        {rawOptions.map(opt => {
          const active = opt === selected
          return (
            <button
              key={opt}
              type="button"
              role="tab"
              aria-selected={active}
              className={`lc-seg-btn${active ? " is-active" : ""}`}
              onClick={() => setSelected(opt)}
            >
              {opt}
            </button>
          )
        })}
      </div>
    </div>
  )
}
