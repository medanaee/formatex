#import "/src/kit.typ": *

#let stat-tags = (
  stat: (attrs, body) => context {
    let val = attrs.at("value", default: "")
    let lbl = attrs.at("label", default: "")
    let trend = attrs.at("trend", default: none)
    let colors = resolve-color(attrs.at("color", default: "accent"), attrs: attrs)
    let dd = resolve-dir(attrs.at("dir", default: "auto"), lbl)
    let ink = if theme.dark { colors.icon } else { color.mix((colors.icon, 75%), (theme.fg, 25%)) }
    block(
      width: 100%,
      breakable: false,
      fill: colors.fill,
      stroke: 0.7pt * zoom + colors.border,
      radius: feel.box,
      inset: (x: 11pt * zoom, y: 9pt * zoom),
      {
        set text(dir: dd)
        grid(
          columns: (1fr, auto),
          align: horizon,
          text(size: 1.55em, weight: "bold", fill: ink, val),
          if trend != none {
            box(
              fill: theme.bg,
              stroke: 0.5pt * zoom + colors.border,
              radius: feel.badge,
              inset: (x: 5pt * zoom, y: 2pt * zoom),
              text(size: 0.78em, weight: "bold", fill: ink, trend),
            )
          },
        )
        v(3pt * zoom)
        text(size: 0.88em, fill: theme.muted, lbl)
      },
    )
  },
)
