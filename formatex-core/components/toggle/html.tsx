"use client"
import { hueOf, Icon, resolveDir, textOf, useBoundState } from "formatex"

export default function Component({ node, context }) {
  const p = context.props(node)
  const [checked, setChecked] = useBoundState<boolean>(p, false, v => v === true || v === "true")
  const variant = p.variant === "checkbox" ? "checkbox" : "switch"
  const disabled = p.disabled === true || p.disabled === "true"
  const label = p.label ? String(p.label) : textOf(node).trim()
  const desc = p.description ? String(p.description) : ""
  const dir = resolveDir("auto", `${label} ${desc}`, context.language)
  const paint = hueOf(p.color ?? "accent", "var(--accent)")

  const handleToggle = () => {
    if (disabled) return
    setChecked(prev => !prev)
  }

  return (
    <div
      role={variant === "switch" ? "switch" : "checkbox"}
      aria-checked={checked}
      aria-disabled={disabled}
      tabIndex={disabled ? -1 : 0}
      className={`lc-toggle${checked ? " is-checked" : ""}${disabled ? " is-disabled" : ""} ${paint.className}`}
      dir={dir}
      style={paint.style}
      onClick={handleToggle}
      onKeyDown={e => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault()
          handleToggle()
        }
      }}
    >
      {variant === "checkbox" && (
        <span className="lc-check-box" aria-hidden="true">
          {checked ? <Icon name="check" /> : null}
        </span>
      )}
      <div className="lc-toggle-copy">
        {label ? <div className="lc-toggle-label">{label}</div> : null}
        {desc ? <div className="lc-toggle-desc">{desc}</div> : null}
      </div>
      {variant === "switch" && (
        <span className="lc-switch-track" aria-hidden="true">
          <span className="lc-switch-thumb" />
        </span>
      )}
    </div>
  )
}
