"use client"
import { digits, hueOf, Icon, resolveDir, useBoundState } from "formatex"

export default function Component({ node, context }) {
  const p = context.props(node)
  const min = Number(p.min ?? 0)
  const max = Number(p.max ?? 100)
  const step = Number(p.step ?? 1) || 1
  const [rawVal, setVal] = useBoundState<number>(p, min, v => {
    const n = Number(v)
    return Number.isFinite(n) ? n : min
  })
  const clamped = Math.max(min, Math.min(max, rawVal))
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 0
  const label = p.label ? String(p.label) : ""
  const unit = p.unit ? String(p.unit) : ""
  const showValue = p["show-value"] !== false && p["show-value"] !== "false"
  const dir = resolveDir("auto", label || unit, context.language)
  const rtl = dir === "rtl"
  const paint = hueOf(p.color ?? "accent", "var(--accent)")

  return (
    <div className={`lc-slider ${paint.className}`} dir={dir} style={paint.style}>
      {(label || showValue) && (
        <div className="lc-slider-head">
          <div className="lc-slider-title">
            {p.icon ? <Icon name={String(p.icon)} className="lc-slider-icon" /> : null}
            {label ? <span>{label}</span> : null}
          </div>
          {showValue && (
            <span className="lc-slider-badge">
              {digits(clamped, rtl)}{unit ? ` ${unit}` : ""}
            </span>
          )}
        </div>
      )}
      <div className="lc-slider-track-wrap">
        <input
          type="range"
          className="lc-slider-input"
          style={{ ["--pct" as string]: `${pct}%` }}
          min={min}
          max={max}
          step={step}
          value={clamped}
          onChange={e => setVal(Number(e.target.value))}
        />
      </div>
      <div className="lc-slider-bounds">
        <span>{digits(min, rtl)}{unit ? ` ${unit}` : ""}</span>
        <span>{digits(max, rtl)}{unit ? ` ${unit}` : ""}</span>
      </div>
    </div>
  )
}
