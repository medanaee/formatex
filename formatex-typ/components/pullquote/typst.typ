#import "/src/kit.typ": *

#let pullquote-tags = (
  pullquote: (attrs, body) => context {
    let author = attrs.at("author", default: none)
    let source = attrs.at("source", default: none)
    let colors = resolve-color(attrs.at("color", default: "purple"), attrs: attrs)
    let dd = resolve-dir(attrs.at("dir", default: "auto"), body)
    let side = if dd == rtl { (right: 3pt * zoom + colors.icon) } else { (left: 3pt * zoom + colors.icon) }
    block(
      width: 100%,
      breakable: false,
      fill: colors.fill,
      stroke: side,
      radius: feel.alert,
      inset: (x: 13pt * zoom, y: 10pt * zoom),
      {
        set text(dir: dd)
        text(size: 1.05em, style: "italic", body)
        if author != none or source != none {
          v(4pt * zoom)
          align(end, text(size: 0.85em, fill: theme.muted, {
            "— "
            if author != none { text(weight: "bold", fill: theme.fg, author) }
            if author != none and source != none { "، " }
            if source != none { source }
          }))
        }
      },
    )
  },
)
