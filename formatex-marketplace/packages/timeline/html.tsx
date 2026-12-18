import { digits, hueOf, resolveDir, textOf } from "formatex"

function Timeline({ node, context }: { node: any; context: any }) {
  const p = context.props(node) ?? {}
  const items = (node.children ?? []).filter((c: any) => c.name === "milestone")
  const dir = resolveDir("auto", items[0] ? textOf(items[0]) : "", context.language)
  const tint = hueOf(p.color ? String(p.color) : "", "var(--accent)")
  const caption = p.caption ? String(p.caption).trim() : ""
  const num = context.numbers?.get(node.key)
  const isFa = dir === "rtl"
  const numLabel = num !== undefined ? `${isFa ? "خط زمانی" : "Timeline"} ${digits(num, isFa)}` : ""

  return (
    <div id={p.id ? String(p.id) : undefined} className={`fx-timeline-wrap ${tint.className}`} style={tint.style} dir={dir}>
      <ol className="fx-timeline">
        {items.map((m: any, idx: number) => {
          const mp = context.props(m) ?? {}
          const date = mp.date ? String(mp.date).trim() : ""
          const title = mp.title ? String(mp.title).trim() : ""
          return (
            <li key={m.key ?? idx} className="fx-timeline-item">
              <span className="fx-timeline-dot" aria-hidden="true" />
              <div className="fx-timeline-content">
                {(date || title) && (
                  <div className="fx-timeline-head">
                    {date && <span className="fx-timeline-date">{date}</span>}
                    {title && <span className="fx-timeline-title">{title}</span>}
                  </div>
                )}
                <div className="fx-timeline-body">{context.children(m)}</div>
              </div>
            </li>
          )
        })}
      </ol>
      {(caption || numLabel) && (
        <div className="fx-timeline-caption">
          {numLabel && <strong>{numLabel}</strong>}
          {numLabel && caption ? ": " : ""}
          {caption}
        </div>
      )}
    </div>
  )
}

function Milestone({ node, context }: { node: any; context: any }) {
  return <div>{context.children(node)}</div>
}

export default { timeline: Timeline, milestone: Milestone }
