#import "/src/kit.typ": *

#let _term-styles = ("auto", "card", "minimal", "compact")
#let _term-surfaces = ("auto", "inverted")
#let _cmd-statuses = ("normal", "ok", "error", "warn")
#let _out-statuses = ("normal", "success", "error", "warn")

#let _parse-highlight(spec, attrs) = {
  let out = ()
  if spec == none or spec == "" { return out }
  for part in str(spec).split(",") {
    let p = part.trim()
    if p == "" { continue }
    if p.contains("-") {
      let bounds = p.split("-")
      assert(bounds.len() == 2, message: at-of(attrs) + "Invalid highlight range: " + repr(p))
      let a = int(bounds.at(0).trim())
      let b = int(bounds.at(1).trim())
      assert(a >= 1 and b >= a, message: at-of(attrs) + "Invalid highlight bounds: " + repr(p))
      for n in range(a, b + 1) { out.push(n) }
    } else {
      let n = int(p)
      assert(n >= 1, message: at-of(attrs) + "Highlight line must be >= 1, got " + repr(p))
      out.push(n)
    }
  }
  out
}

#let _is-rtl(s) = s.match(regex("[\p{Arabic}]")) != none

#let _mono(s) = {
  if s == "" { "\u{00a0}" } else { s.replace(" ", "\u{00a0}\u{200b}") }
}

#let _extract-lines(body) = {
  let r = find-raw(body)
  let txt = if r != none { r.text } else { plain-text(body) }
  let lines = txt.replace("\r\n", "\n").replace("\r", "\n").split("\n")
  while lines.len() > 0 and lines.at(0).trim() == "" { lines = lines.slice(1) }
  while lines.len() > 0 and lines.at(lines.len() - 1).trim() == "" { lines = lines.slice(0, lines.len() - 1) }
  lines
}

#let _status-hue(status) = {
  if status in ("ok", "success") { color-presets.green }
  else if status == "error" { color-presets.red }
  else if status == "warn" { color-presets.amber }
  else { none }
}

#let _build-palette(surface, accent-hue) = {
  let accent-tone = tinted(accent-hue)
  if surface == "inverted" {
    if theme.dark {
      // Light inverted console on a dark document
      let bg = rgb("#f6f8fa")
      let fg = rgb("#24292f")
      let muted = rgb("#6a737d")
      let p-fg = color.mix((accent-hue.darken(18%), 88%), (fg, 12%))
      (
        dark: false,
        bg: bg,
        hdr-bg: rgb("#eef1f5"),
        border: rgb("#d0d7de"),
        fg: fg,
        out-fg: color.mix((fg, 80%), (muted, 20%)),
        muted: muted,
        prompt-fg: p-fg,
        cmd-bg: color.mix((accent-hue, 6%), (bg, 94%)),
        hl-bg: color.mix((accent-hue, 12%), (bg, 88%)),
        sep: rgb("#d8dee4"),
      )
    } else {
      // Dark inverted console on a light document
      let bg = rgb("#161b22")
      let fg = rgb("#e6edf3")
      let muted = rgb("#8b949e")
      let p-fg = accent-hue.lighten(28%)
      (
        dark: true,
        bg: bg,
        hdr-bg: rgb("#1d232c"),
        border: rgb("#30363d"),
        fg: fg,
        out-fg: color.mix((fg, 82%), (muted, 18%)),
        muted: muted,
        prompt-fg: p-fg,
        cmd-bg: color.mix((accent-hue, 10%), (bg, 90%)),
        hl-bg: color.mix((accent-hue, 18%), (bg, 82%)),
        sep: rgb("#2b333d"),
      )
    }
  } else {
    // Theme-harmonious (default): adapts seamlessly to every Formatex theme
    let bg = theme.code-bg
    let hdr-bg = color.mix((theme.fg, if theme.dark { 4.5% } else { 3.5% }), (bg, if theme.dark { 95.5% } else { 96.5% }))
    (
      dark: theme.dark,
      bg: bg,
      hdr-bg: hdr-bg,
      border: theme.code-stroke,
      fg: theme.fg,
      out-fg: color.mix((theme.fg, 78%), (theme.muted, 22%)),
      muted: theme.muted,
      prompt-fg: accent-tone.icon,
      cmd-bg: color.mix((accent-hue, if theme.dark { 8% } else { 6% }), (bg, if theme.dark { 92% } else { 94% })),
      hl-bg: color.mix((accent-hue, if theme.dark { 14% } else { 11% }), (bg, if theme.dark { 86% } else { 89% })),
      sep: theme.code-stroke,
    )
  }
}

#let _tone-on(hue, pal) = {
  let fill = color.mix((hue, if pal.dark { 10% } else { 8% }), (pal.bg, if pal.dark { 90% } else { 92% }))
  let fg = if pal.dark { hue.lighten(28%) } else { color.mix((hue.darken(22%), 85%), (pal.fg, 15%)) }
  let bar = if pal.dark { hue.lighten(12%) } else { hue }
  (fill: fill, fg: fg, bar: bar)
}

#let render-terminal(attrs, body) = {
  let title-val = str(attrs.at("title", default: "")).trim()
  let default-prefix = str(attrs.at("prefix", default: ""))
  let raw-style = flag-attr(attrs, "style", "auto", _term-styles, "terminal")
  let style = if raw-style == "auto" {
    if feel-name == "formal" { "minimal" } else { "card" }
  } else {
    raw-style
  }
  let shell-val = str(attrs.at("shell", default: "")).trim()
  let surface = flag-attr(attrs, "surface", "auto", _term-surfaces, "terminal")
  let color-val = attrs.at("color", default: none)
  let show-nums = repr(attrs.at("line-numbers", default: false)) in ("true", "\"true\"")
  let caption-val = str(attrs.at("caption", default: "")).trim()
  let id-val = str(attrs.at("id", default: "")).trim()
  let pos-val = attrs.at("caption-position", default: "below")

  let accent-hue = pick-hue(if color-val == "" { none } else { color-val }, "terminal", theme.accent, attrs: attrs)
  let pal = _build-palette(surface, accent-hue)

  let items = untag(body, "term-item").tagged
  let has-structured = items.len() > 0

  let render-cmd(item, prev-kind) = {
    let i-attrs = item.attrs
    let raw-p = if "prefix" in i-attrs { str(i-attrs.prefix) } else { default-prefix }
    let p-clean = if raw-p.trim() == "none" { "" } else { raw-p.trim(at: end) }
    let status = flag-attr(i-attrs, "status", "normal", _cmd-statuses, "cmd")
    let is-hl = repr(i-attrs.at("highlight", default: false)) in ("true", "\"true\"")
    let lines = _extract-lines(item.body)
    if lines.len() == 0 { return none }

    let s-hue = _status-hue(status)
    let row-fill = if is-hl { pal.hl-bg } else if style == "minimal" { none } else { pal.cmd-bg }
    let left-stroke = if is-hl { 2pt * zoom + accent-hue } else if style != "minimal" { 1.5pt * zoom + pal.prompt-fg.transparentize(45%) } else { none }
    let top-gap = if prev-kind == none or prev-kind == "sep" or prev-kind == "comment" { 0pt } else if style == "compact" { 2.5pt * zoom } else { 4.5pt * zoom }

    let status-dot = if s-hue != none {
      let st = _tone-on(s-hue, pal)
      box(
        inset: (x: 4pt * zoom, y: 1pt * zoom),
        radius: feel.badge,
        fill: st.fill,
        text(size: 6.6pt * zoom, weight: "bold", fill: st.fg, if status == "ok" { "OK" } else if status == "error" { "ERR" } else { "WARN" }),
      )
    } else { none }

    let cmd-lines = lines.enumerate().map(((idx, ln)) => {
      let lead = if idx == 0 {
        if p-clean != "" {
          text(fill: pal.prompt-fg, weight: "bold", p-clean) + h(0.48em)
        } else {
          text(fill: pal.prompt-fg, weight: "bold", "›") + h(0.45em)
        }
      } else {
        text(fill: pal.muted.transparentize(30%), "·") + h(0.55em)
      }
      [#lead#text(fill: pal.fg, weight: "semibold", _mono(ln))]
    }).join(linebreak())

    block(
      width: 100%,
      above: top-gap,
      below: 0pt,
      fill: row-fill,
      stroke: if left-stroke != none { (left: left-stroke) } else { none },
      inset: (
        left: if style == "compact" { 7pt * zoom } else { 9pt * zoom },
        right: if style == "compact" { 7pt * zoom } else { 9pt * zoom },
        y: if style == "compact" { 2.6pt * zoom } else { 3.8pt * zoom },
      ),
      {
        if status-dot != none {
          grid(columns: (1fr, auto), column-gutter: 6pt * zoom, align: (left, right + horizon), cmd-lines, status-dot)
        } else {
          cmd-lines
        }
      },
    )
  }

  let render-out(item, prev-kind) = {
    let i-attrs = item.attrs
    let status = flag-attr(i-attrs, "status", "normal", _out-statuses, "out")
    let hl-lines = _parse-highlight(i-attrs.at("highlight", default: ""), i-attrs)
    let lbl = str(i-attrs.at("label", default: "")).trim()
    let lines = _extract-lines(item.body)
    if lines.len() == 0 { return none }

    let s-hue = _status-hue(status)
    let st = if s-hue != none { _tone-on(s-hue, pal) } else { none }
    let text-col = if st != none { st.fg } else { pal.out-fg }
    let pad-x = if style == "compact" { 8pt * zoom } else { 11pt * zoom }

    let rows = lines.enumerate().map(((idx, ln)) => {
      let n = idx + 1
      let is-hl = n in hl-lines
      let content = text(fill: text-col, _mono(ln))
      block(
        width: 100%,
        above: 0pt,
        below: 0pt,
        fill: if is-hl { pal.hl-bg } else { none },
        stroke: if is-hl { (left: 1.5pt * zoom + accent-hue) } else { none },
        inset: (left: if is-hl { pad-x - 1.5pt * zoom } else { pad-x }, right: pad-x, y: 1.3pt * zoom),
        {
          if show-nums {
            grid(
              columns: (18pt * zoom, 1fr),
              column-gutter: 6pt * zoom,
              align(right, text(fill: pal.muted.transparentize(40%), size: 7.2pt * zoom, str(n))),
              content,
            )
          } else {
            content
          }
        },
      )
    }).join()

    let label-el = if lbl != "" {
      block(
        width: 100%,
        above: 0pt,
        below: 2pt * zoom,
        inset: (x: pad-x),
        text(size: 6.8pt * zoom, weight: "bold", fill: if st != none { st.fg } else { pal.muted }, upper(lbl)),
      )
    } else { none }

    block(
      width: 100%,
      above: if prev-kind == "cmd" { 1pt * zoom } else if prev-kind == none { 0pt } else { 3pt * zoom },
      below: 0pt,
      fill: if st != none { st.fill } else { none },
      stroke: if st != none { (left: 1.8pt * zoom + st.bar) } else { none },
      inset: (y: if style == "compact" { 2.5pt * zoom } else { 3.5pt * zoom }),
      [#label-el#rows],
    )
  }

  let render-comment(item, prev-kind) = {
    let txt = plain-text(item.body).trim()
    if txt == "" { return none }
    let is-rtl = _is-rtl(txt)
    block(
      width: 100%,
      above: if prev-kind == none { 0pt } else { 5pt * zoom },
      below: 1.5pt * zoom,
      inset: (x: if style == "compact" { 9pt * zoom } else { 11pt * zoom }, y: 1.8pt * zoom),
      {
        set text(dir: if is-rtl { rtl } else { ltr }, font: if is-rtl { (persian-font, latin-font) } else { (code-font, code-persian-font) }, size: if is-rtl { 8.8pt * zoom } else { 8.4pt * zoom }, fill: pal.muted, style: if is-rtl { "normal" } else { "italic" })
        align(if is-rtl { right } else { left }, [#text(font: code-font, fill: pal.muted.transparentize(35%), "#")#h(0.45em)#item.body])
      },
    )
  }

  let render-sep(item, prev-kind) = {
    let t = str(item.attrs.at("title", default: "")).trim()
    block(
      width: 100%,
      above: if prev-kind == none { 0pt } else { 6.5pt * zoom },
      below: 3.5pt * zoom,
      inset: (x: if style == "compact" { 9pt * zoom } else { 11pt * zoom }),
      if t == "" {
        line(length: 100%, stroke: 0.5pt * zoom + pal.sep)
      } else {
        let is-rtl = _is-rtl(t)
        let sep-fg = color.mix((pal.fg, 35%), (pal.muted, 65%))
        set text(dir: if is-rtl { rtl } else { ltr }, font: (latin-font, persian-font), size: 8.3pt * zoom, weight: "medium", fill: sep-fg)
        grid(
          columns: (auto, 1fr),
          column-gutter: 7pt * zoom,
          align: horizon,
          t,
          line(length: 100%, stroke: 0.5pt * zoom + pal.sep),
        )
      },
    )
  }

  let body-content = if has-structured {
    let rendered = ()
    let prev = none
    for item in items {
      let k = item.attrs.at("_kind", default: "out")
      let el = if k == "cmd" {
        render-cmd(item, prev)
      } else if k == "out" {
        render-out(item, prev)
      } else if k == "comment" {
        render-comment(item, prev)
      } else if k == "sep" {
        render-sep(item, prev)
      } else { none }
      if el != none {
        rendered.push(el)
        prev = k
      }
    }
    rendered.join()
  } else {
    // Graceful fallback when a plain fenced code block is placed directly inside <terminal>
    let lines = _extract-lines(body)
    let pad-x = if style == "compact" { 8pt * zoom } else { 10pt * zoom }
    lines.enumerate().map(((idx, ln)) => {
      let content = text(fill: pal.out-fg, _mono(ln))
      block(
        width: 100%,
        above: 0pt,
        below: 0pt,
        inset: (x: pad-x, y: 1.4pt * zoom),
        if show-nums {
          grid(
            columns: (18pt * zoom, 1fr),
            column-gutter: 6pt * zoom,
            align(right, text(fill: pal.muted.transparentize(40%), size: 7.2pt * zoom, str(idx + 1))),
            content,
          )
        } else { content },
      )
    }).join()
  }

  let has-header = style != "compact" and (title-val != "" or shell-val != "")

  let shell-pill = if shell-val != "" {
    text(font: (code-font, latin-font), size: 6.8pt * zoom, weight: "medium", fill: pal.muted, upper(shell-val))
  } else { none }

  let title-el = if title-val != "" {
    let is-rtl = _is-rtl(title-val)
    set text(dir: if is-rtl { rtl } else { ltr }, font: (latin-font, persian-font), size: 8pt * zoom, weight: "semibold", fill: pal.fg)
    align(if is-rtl { right } else { left }, title-val)
  } else { [] }

  let header-bar = if not has-header {
    none
  } else if style == "minimal" {
    block(
      width: 100%,
      above: 0pt,
      below: 4pt * zoom,
      inset: (left: 10pt * zoom, right: 6pt * zoom, bottom: 3pt * zoom),
      stroke: (bottom: 0.45pt * zoom + pal.border),
      {
        set text(dir: ltr)
        grid(
          columns: (auto, 1fr, auto),
          column-gutter: 6pt * zoom,
          align: horizon,
          text(font: code-font, size: 7.6pt * zoom, weight: "bold", fill: pal.prompt-fg, ">_"),
          title-el,
          if shell-pill != none { shell-pill } else { [] },
        )
      },
    )
  } else {
    let lead-glyph = text(font: code-font, size: 7.8pt * zoom, weight: "bold", fill: pal.prompt-fg, ">_")
    block(
      width: 100%,
      above: 0pt,
      below: 0pt,
      fill: pal.hdr-bg,
      stroke: (bottom: 0.5pt * zoom + pal.border),
      inset: (x: 10pt * zoom, y: 5pt * zoom),
      {
        set text(dir: ltr)
        grid(
          columns: (auto, 1fr, auto),
          column-gutter: 7pt * zoom,
          align: horizon,
          lead-glyph,
          title-el,
          if shell-pill != none {
            box(
              inset: (x: 4.5pt * zoom, y: 1.2pt * zoom),
              radius: feel.badge,
              stroke: 0.45pt * zoom + pal.border,
              shell-pill,
            )
          } else { [] },
        )
      },
    )
  }

  let session-body = block(
    width: 100%,
    above: 0pt,
    below: 0pt,
    inset: (y: if style == "compact" { 4.5pt * zoom } else { 6pt * zoom }),
    {
      set text(dir: ltr, font: (code-font, code-persian-font, persian-font), size: 8pt * zoom, fill: pal.fg, tracking: 0pt)
      set par(leading: 0.55em, spacing: 0pt, justify: false)
      set align(left)
      body-content
    },
  )

  let terminal-box = {
    set text(dir: ltr)
    show raw.where(block: false): it => _mono(it.text)
    if style == "minimal" {
      block(
        width: 100%,
        breakable: true,
        fill: if surface == "inverted" { pal.bg } else { none },
        stroke: (left: 1.5pt * zoom + pal.prompt-fg.transparentize(25%)),
        inset: (left: 2pt * zoom, y: 2pt * zoom),
        [#header-bar#session-body],
      )
    } else {
      block(
        width: 100%,
        breakable: true,
        clip: true,
        radius: feel.code,
        fill: pal.bg,
        stroke: 0.5pt * zoom + pal.border,
        [#header-bar#session-body],
      )
    }
  }

  let num-flag = caption-flag(attrs, "numbering")
  let is-numbered = if num-flag != none { num-flag } else { caption-val != "" or id-val != "" }
  let wrapped = {
    show figure.where(kind: "terminal"): set block(breakable: true)
    captioned(
      if "terminal" in caption-defaults { "terminal" } else { "code" },
      "terminal",
      "ترمینال",
      "Terminal",
      terminal-box,
      caption: if caption-val != "" { caption-val } else { none },
      id: if id-val != "" { id-val } else { none },
      numbering: is-numbered,
      position: if pos-val in ("above", "below") { pos-val } else { "below" },
      listed: false,
    )
  }

  span-columns(attrs, "terminal", block(width: 100%, above: 0.85em, below: 0.85em, wrapped))
}

#let terminal-tags = (
  terminal: render-terminal,
  cmd: (attrs, body) => tag("term-item", attrs + (_kind: "cmd"), body),
  out: (attrs, body) => tag("term-item", attrs + (_kind: "out"), body),
  comment: (attrs, body) => tag("term-item", attrs + (_kind: "comment"), body),
  sep: ("void", attrs => tag("term-item", attrs + (_kind: "sep"), none)),
)
