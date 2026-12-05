import { paintOf, resolveDir } from "formatex"

export default function Component({ node, context }) {
  const p = context.props(node)
  const value = String(p.value ?? "")
  const label = String(p.label ?? "")
  const trend = p.trend ? String(p.trend) : ""
  const paint = paintOf(p.color ?? "accent")
  const dir = resolveDir(p.dir, label, context.language)
  return (
    <div dir={dir} className={`lc-stat ${paint.className}`} style={paint.style}>
      <div className="lc-stat-top">
        <span className="lc-stat-value">{value}</span>
        {trend && <span className="lc-stat-trend">{trend}</span>}
      </div>
      <div className="lc-stat-label">{label}</div>
    </div>
  )
}
