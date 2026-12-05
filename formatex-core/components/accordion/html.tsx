"use client"
import { useId, useState } from "react"
import { flowDir, hasIcon, hueOf, Icon } from "formatex"

export default function Component({ node, context }) {
  if (node.name === "accitem") return <div className="lc-acc-body">{context.children(node)}</div>
  const p = context.props(node)
  const items = (node.children ?? []).filter(ch => ch.name === "accitem")
  const single = p.single === true || p.single === "true"
  const variant = p.variant === "separated" || p.variant === "minimal" ? String(p.variant) : "bordered"
  const feel = String(context.document.settings.feel ?? "formal")
  const paint = hueOf(p.color, "var(--accent)")
  const dir = flowDir(p.dir)
  const baseId = useId()

  const [openKeys, setOpenKeys] = useState<string[]>(() => {
    const initial = items.filter(it => {
      const ip = context.props(it)
      return ip.open === true || ip.open === "true"
    }).map(it => it.key)
    return single && initial.length > 1 ? [initial[0]] : initial
  })

  if (items.length === 0) return null

  const toggle = (key: string) => {
    setOpenKeys(prev => {
      const isOpen = prev.includes(key)
      if (single) return isOpen ? [] : [key]
      return isOpen ? prev.filter(k => k !== key) : [...prev, key]
    })
  }

  return (
    <div dir={dir} className={`lc-acc lc-acc-${variant} lc-feel-${feel} ${paint.className}`} style={paint.style}>
      {items.map((item, idx) => {
        const ip = context.props(item)
        const isOpen = openKeys.includes(item.key)
        const icon = hasIcon(ip.icon) ? String(ip.icon) : ""
        const badge = ip.badge ? String(ip.badge) : ""
        const headId = `${baseId}-h-${idx}`
        const panelId = `${baseId}-p-${idx}`
        return (
          <section key={item.key} className={`lc-acc-item${isOpen ? " is-open" : ""}`}>
            <button
              type="button"
              id={headId}
              className="lc-acc-head"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => toggle(item.key)}
            >
              <span className="lc-acc-title-wrap">
                {icon && <span className="lc-acc-icon"><Icon name={icon} /></span>}
                <span className="lc-acc-title">{String(ip.title ?? `Item ${idx + 1}`)}</span>
              </span>
              <span className="lc-acc-meta">
                {badge && <span className="lc-acc-badge">{badge}</span>}
                <span className="lc-acc-chevron" aria-hidden="true">
                  <Icon name="chevron-down" />
                </span>
              </span>
            </button>
            <div id={panelId} role="region" aria-labelledby={headId} className="lc-acc-collapse">
              <div className="lc-acc-collapse-inner">
                <div className="lc-acc-body">{context.children(item)}</div>
              </div>
            </div>
          </section>
        )
      })}
    </div>
  )
}
