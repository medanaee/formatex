import { Icon, hasIcon, paintOf, textDir, textOf } from "formatex"

export default function Component({ node, context }) {
  const p = context.props(node)
  const paint = paintOf(p.color ?? "accent")
  const icon = hasIcon(p.icon) ? String(p.icon) : ""
  const dir = textDir(textOf(node))
  return (
    <span dir={dir} className={`lc-pill ${paint.className}`} style={paint.style}>
      {icon && <Icon name={icon} />}
      <span>{context.children(node)}</span>
    </span>
  )
}
