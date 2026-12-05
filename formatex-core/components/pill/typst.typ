#import "/src/kit.typ": *

#let pill-tags = (
  pill: (attrs, body) => context {
    let given = attrs.at("color", default: "accent")
    let colors = resolve-color(given, attrs: attrs)
    let icon-name = attrs.at("icon", default: none)
    let d = content-dir(body)
    let ink = if theme.dark { colors.icon } else { color.mix((colors.icon, 75%), (theme.fg, 25%)) }
    box(
      fill: colors.fill,
      stroke: 0.6pt * zoom + colors.border,
      radius: feel.badge * 2,
      inset: (x: 6pt * zoom, y: 1.5pt * zoom),
      outset: (y: 1.5pt * zoom),
      text(size: 0.85em, weight: "bold", fill: ink, ..if d != none { (dir: d) }, {
        if icon-name != none { fa-icon(icon-name) + h(3pt * zoom) }
        body
      }),
    )
  },
)
