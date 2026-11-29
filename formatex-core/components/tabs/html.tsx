"use client"
import { useId, useRef, useState } from "react"
import { flowDir, hasIcon, hueOf, Icon } from "formatex"

export default function Component({ node, context }) {
  if (node.name === "tab") {
    return <div className="fx-tab-panel">{context.children(node)}</div>
  }
  const p = context.props(node)
  const tabs = (node.children ?? []).filter(child => child.name === "tab")
  const initialRaw = Number(p.active ?? 1)
  const initialIndex = tabs.length > 0 && Number.isFinite(initialRaw)
    ? Math.max(0, Math.min(tabs.length - 1, Math.trunc(initialRaw) - 1))
    : 0
  const [active, setActive] = useState(initialIndex)
  const safeActive = tabs.length > 0 ? Math.max(0, Math.min(tabs.length - 1, active)) : 0
  const baseId = useId()
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([])

  const dir = flowDir(p.dir)
  const rtl = dir === "rtl" || (dir !== "ltr" && context.language === "fa")
  const variant = p.variant === "card" || p.variant === "pill" ? String(p.variant) : "line"
  const full = p.full === true || p.full === "true"
  const feel = String(context.document.settings.feel ?? "formal")
  const paint = hueOf(p.color, "var(--accent)")

  if (tabs.length === 0) return null

  const activeEdge = tabs.length === 1
    ? "both"
    : safeActive === 0
      ? "start"
      : safeActive === tabs.length - 1
        ? "end"
        : "middle"

  const activate = (index: number, focus = false) => {
    const clamped = ((index % tabs.length) + tabs.length) % tabs.length
    setActive(clamped)
    if (focus) buttonRefs.current[clamped]?.focus()
  }

  const onTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === "ArrowRight") {
      event.preventDefault()
      activate(rtl ? index - 1 : index + 1, true)
    } else if (event.key === "ArrowLeft") {
      event.preventDefault()
      activate(rtl ? index + 1 : index - 1, true)
    } else if (event.key === "Home") {
      event.preventDefault()
      activate(0, true)
    } else if (event.key === "End") {
      event.preventDefault()
      activate(tabs.length - 1, true)
    }
  }

  return (
    <section
      id={p.id ? String(p.id) : undefined}
      dir={dir}
      data-active-edge={activeEdge}
      className={`fx-tabs fx-tabs-${variant}${full ? " fx-tabs-full" : ""} fx-tabs-feel-${feel} ${paint.className}`}
      style={paint.style}
    >
      <div className="fx-tabs-bar" role="tablist" aria-orientation="horizontal">
        {tabs.map((tab, index) => {
          const tp = context.props(tab)
          const selected = index === safeActive
          const title = tp.title ? String(tp.title) : `${rtl ? "زبانه" : "Tab"} ${index + 1}`
          const icon = hasIcon(tp.icon) ? String(tp.icon) : ""
          return (
            <button
              key={tab.key}
              ref={el => { buttonRefs.current[index] = el }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${index}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${index}`}
              tabIndex={selected ? 0 : -1}
              className={`fx-tab-btn${selected ? " is-active" : ""}`}
              onClick={() => activate(index)}
              onKeyDown={event => onTabKeyDown(event, index)}
            >
              {icon && <Icon name={icon} />}
              <span>{title}</span>
            </button>
          )
        })}
      </div>
      <div className="fx-tabs-panels">
        {tabs.map((tab, index) => {
          const selected = index === safeActive
          return (
            <div
              key={tab.key}
              role="tabpanel"
              id={`${baseId}-panel-${index}`}
              aria-labelledby={`${baseId}-tab-${index}`}
              hidden={!selected}
              className={`fx-tab-panel${selected ? " is-active" : ""}`}
            >
              {context.children(tab)}
            </div>
          )
        })}
      </div>
    </section>
  )
}
