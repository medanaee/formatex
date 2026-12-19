#import "/src/kit.typ": *

#let timeline-tags = (
  milestone: (attrs, body) => tag("timeline-item", attrs, body),
  timeline: (attrs, body) => {
    let items = untag(body, "timeline-item").tagged
    assert(items.len() > 0, message: at-of(attrs) + "<timeline> needs at least one <milestone>")
    let color-val = attrs.at("color", default: "")
    let hue = pick-hue(if color-val == "" { none } else { color-val }, "timeline", theme.accent, attrs: attrs)
    let tone = tinted(hue)
    let caption-val = str(attrs.at("caption", default: "")).trim()
    let id-val = str(attrs.at("id", default: "")).trim()

    let body-el = context {
      let dir-val = str(attrs.at("dir", default: "auto"))
      let d = if dir-val == "rtl" { rtl } else if dir-val == "ltr" { ltr } else if doc-dir == rtl or str(doc-dir) == "rtl" { rtl } else { ltr }
      set text(dir: d)
      set par(justify: false)
      let start-side = if d == rtl { "right" } else { "left" }
      let dot-align = if d == rtl { top + right } else { top + left }
      let dot-dx = if d == rtl { 14.9pt * zoom } else { -14.9pt * zoom }
      let rows = items.enumerate().map(((idx, m)) => {
        let dt = str(m.attrs.at("date", default: "")).trim()
        let tt = str(m.attrs.at("title", default: "")).trim()
        let is-last = idx == items.len() - 1
        block(
          width: 100%,
          above: 0pt,
          below: 0pt,
          inset: ((start-side): 12pt * zoom, bottom: if is-last { 2pt * zoom } else { 9pt * zoom }),
          stroke: ((start-side): 1.2pt * zoom + if is-last { tone.border.transparentize(60%) } else { tone.border }),
          {
            place(dot-align, dx: dot-dx, dy: 2.5pt * zoom, circle(radius: 2.4pt * zoom, fill: tone.icon))
            if dt != "" or tt != "" {
              block(below: 3pt * zoom, {
                if dt != "" {
                  box(fill: tone.fill, stroke: 0.45pt * zoom + tone.border, radius: feel.badge, inset: (x: 4.5pt * zoom, y: 1pt * zoom), text(size: 7.5pt * zoom, weight: "semibold", fill: tone.icon, dt))
                  if tt != "" { h(6pt * zoom) }
                }
                if tt != "" { text(weight: "bold", fill: theme.heading, tt) }
              })
            }
            m.body
          },
        )
      }).join()
      block(width: 100%, above: 0.8em, below: 0.8em, rows)
    }

    show figure.where(kind: "timeline"): set block(breakable: true)
    captioned(
      "timeline",
      "timeline",
      "خط زمانی",
      "Timeline",
      body-el,
      caption: if caption-val != "" { caption-val } else { none },
      id: if id-val != "" { id-val } else { none },
      listed: false,
    )
  },
)
