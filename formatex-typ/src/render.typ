// The paged backend consumes data; it never parses the source Markdown again.
#import "/src/kit.typ": *
#import "/src/lib/vars.typ": rooted-path
#import "/components/_registry.typ": raw-tags, all-schemas, all-rules
#import "/components/_catalog.typ": html-only-tags
#import "/src/lib/local-components.typ": local-packages, local-schemas
#import "/src/lib/schema.typ": wrap-tags
#import "/src/lib/expr.typ": run-code, show-value

// The standalone bundler replaces this loader with evaluation against its embedded kit.
#let pdf-load-package(path) = {
  import "/" + path as implementation
  dictionary(implementation)
}

#let pdf-local-tags = {
  let out = (:)
  for (name, package) in local-packages {
    if package.typ == none { continue }
    for (key, value) in pdf-load-package(package.typ) {
      if key.ends-with("-tags") and type(value) == dictionary { out += value }
    }
  }
  out
}
#let pdf-tags = wrap-tags(raw-tags + pdf-local-tags, all-schemas + local-schemas)
#let pdf-html-only = html-only-tags + local-packages.values().filter(package => package.typ == none).map(package => package.schemas.keys()).flatten()

#let pdf-at(node) = "@" + node.at.file + ":" + str(node.at.line) + ":" + str(node.at.column) + " "
#let pdf-text(node) = node.at("value", default: node.at("children", default: ()).map(pdf-text).join())
#let pdf-utf16(value) = value.codepoints().map(ch => if ch.to-unicode() > 65535 { 2 } else { 1 }).sum(default: 0)
// Preview-only links carry provenance through Typst's own inline layout. Typst splits
// their rectangles at visual line/page boundaries without inserting boxes or spaces.
#let pdf-mapped-text(node) = {
  let value = node.at("value", default: "")
  if sys.inputs.at("markers", default: "0") != "1" or node.at("source", default: ()).len() == 0 { return value }
  let value-length = node.at("_source-length", default: pdf-utf16(value))
  let offset = node.at("_source-offset", default: 0)
  let pieces = value.matches(regex("\\s+|\\S+"))
  for piece in pieces {
    let end = offset + pdf-utf16(piece.text)
    let ranges = ()
    for origin in node.source {
      let a = calc.max(offset, origin.at("textStart", default: 0))
      let b = calc.min(end, origin.at("textEnd", default: value-length))
      if a >= b { continue }
      let mapped = (file: origin.file, utf16Start: origin.utf16Start, utf16End: origin.utf16End, generated: origin.generated)
      if not origin.generated and origin.utf16End - origin.utf16Start == origin.textEnd - origin.textStart {
        mapped.utf16Start = origin.utf16Start + a - origin.textStart
        mapped.utf16End = origin.utf16Start + b - origin.textStart
      }
      ranges.push(mapped)
    }
    if ranges.len() == 0 or piece.text.trim() == "" { piece.text } else {
      [#link("formatex-source:" + json.encode((source: ranges, node: node.key)), piece.text)<styled-link>]
    }
    offset = end
  }
}
#let pdf-direction-text(node) = if node.type in ("code", "inlineCode", "math", "inlineMath") { "" } else if node.type == "text" { node.at("value", default: "") } else { node.at("children", default: ()).map(pdf-direction-text).join() }
#let pdf-bool(value) = if type(value) == bool { value } else { value == "true" }
#let pdf-options(node, group: none) = {
  let local = node.at("props", default: (:))
  let shared = local.pairs().filter(((key, _)) => not key.starts-with("html.") and not key.starts-with("typ.") and key not in ("html", "typ")).to-dict()
  let overrides = local.at("typ", default: (:))
  for (key, value) in local { if key.starts-with("typ.") { overrides.insert(key.slice(4), value) } }
  let given = if group == none or group in ("html", "typ") { none } else { config.at(group, default: none) }
  let defaults = if type(given) == dictionary { given } else { (:) }
  let values = defaults + shared + overrides
  values.pairs().map(((key, value)) => (key, if type(value) == bool { if value { "true" } else { "false" } } else if type(value) in (int, float) { str(value) } else { value })).to-dict()
}
#let pdf-unfence(value) = {
  let lines = value.trim().split("\n")
  if lines.len() >= 2 and (lines.first().starts-with("```") or lines.first().starts-with("~~~")) { lines.slice(1, -1).join("\n") } else { value }
}

#let pdf-mark-first(nodes, at) = {
  let result = ()
  let marked = false
  for node in nodes {
    if not marked and node.type == "text" {
      let word = node.value.match(regex("^\\S+"))
      if word != none {
        // Both slices still refer to the original node's source coordinates.
        let source-length = pdf-utf16(node.value)
        result.push(node + (value: node.value.slice(0, word.end), _source-length: source-length))
        result.push((type: "sourceMarker", at: at))
        if word.end < node.value.len() { result.push(node + (value: node.value.slice(word.end), _source-offset: pdf-utf16(node.value.slice(0, word.end)), _source-length: source-length)) }
        marked = true
        continue
      }
    }
    if not marked and "children" in node {
      let nested = pdf-mark-first(node.children, at)
      node.children = nested.nodes; marked = nested.marked
      if nested.marked and node.type == "paragraph" { node.insert("_list", true) }
    }
    result.push(node)
  }
  (nodes: result, marked: marked)
}

#let render-document(document) = {
  let collect(nodes) = {
    let found = (:)
    for node in nodes {
      if node.type == "footnoteDefinition" { found.insert(node.identifier, node.children) }
      if "children" in node { found += collect(node.children) }
    }
    found
  }
  let footnotes = collect(document.children)
  let rt-state = {
    let toks = document.at("tokens", default: (:))
    let st = toks.at("state", default: (:)).at("initial", default: (:))
    let vs = toks.at("vars", default: (:))
    vs + st
  }
  let rt-is-reactive-prop-name(k) = k in ("bind", "emit", "listen", "onclick", "onClick", "onchange", "on-change", "onChange", "oninput", "on-input", "onInput", "onsubmit") or k.starts-with("on-")
  let rt-has-expr(v) = type(v) == str and v.contains("{%") and v.contains("%}")
  let eval-rt-js(code, state, prop: false, at: none) = {
    let res = json(plugin("/src/parser.wasm").eval_rt(bytes(json.encode((code: code, state: state, prop: prop)))))
    assert(res.ok, message: (if at != none { at } else { "" }) + "Invalid {% %} expression: " + res.at("error", default: "error"))
    res
  }
  let rt-eval-prop(raw, holes, state, at: none) = {
    if type(raw) == str and raw.starts-with("__fx_hole:") {
      let idx = int(raw.slice(10))
      return (ok: true, isFunction: false, value: holes.at(idx, default: none))
    }
    let t = raw.trim()
    let single = t.starts-with("{%") and t.ends-with("%}") and t.matches("{%").len() == 1
    let code = if single { t.slice(2, -2) } else {
      let out = raw
      while out.contains("{%") and out.contains("%}") {
        let m = out.match(regex("\\{%([\\s\\S]*?)%\\}"))
        if m == none { break }
        let res = eval-rt-js(m.captures.first(), state, prop: true, at: at)
        let piece = if res.at("isFunction", default: false) { "" } else {
          let v = res.at("value", default: none)
          if v == none { "" } else if type(v) == str { v } else { str(v) }
        }
        out = out.slice(0, m.start) + piece + out.slice(m.end)
      }
      return (ok: true, isFunction: false, value: out)
    }
    eval-rt-js(code, state, prop: true, at: at)
  }
  let source(node, body) = {
    if sys.inputs.at("markers", default: "0") == "1" { fx-mark(node.at.file + ":" + str(node.at.line)) }
    body
  }
  let count-tasks(node) = {
    let done = 0
    let total = 0
    for child in node.at("children", default: ()) {
      if child.type == "listItem" and "checked" in child {
        total += 1
        if child.checked { done += 1 }
      }
      if "children" in child {
        let sub = count-tasks(child)
        done += sub.done
        total += sub.total
      }
    }
    (done: done, total: total)
  }
  let render-node(node, parent: none, scope-dir: doc-dir, map-text: true, task-accent: none, task-strike: true, rt-holes: ()) = {
    let child-dir = if node.type == "component" and node.name == "dir" {
      let opts = pdf-options(node, group: "dir")
      let bare = opts.keys().filter(key => key in ("rtl", "ltr", "auto"))
      opts.at("to", default: if bare.len() > 0 { bare.first() } else { "auto" })
    } else { scope-dir }
    if node.type in ("paragraph", "heading") and child-dir == "auto" {
      let detected = text-dir(pdf-direction-text(node))
      if detected != none { child-dir = if detected == rtl { "rtl" } else { "ltr" } }
    }
    // Nested PDF links override the outer destination. Preserve real links and let
    // their labels use the bounded fallback instead of stealing their hit areas.
    let child-mapping = map-text and node.type != "link" and not (node.type == "component" and (node.name in ("a", "ref", "def") or node.name in pdf-local-tags))
    let is-blank-text(n) = n.type == "text" and n.at("value", default: "").trim() == ""
    let near-math(nodes, i) = {
      let prev = none
      let j = i - 1
      while j >= 0 {
        let sibling = nodes.at(j)
        if sibling.type != "sourceMarker" and not is-blank-text(sibling) { prev = sibling; break }
        j -= 1
      }
      let next = none
      let k = i + 1
      while k < nodes.len() {
        let sibling = nodes.at(k)
        if sibling.type != "sourceMarker" and not is-blank-text(sibling) { next = sibling; break }
        k += 1
      }
      (prev != none and prev.type == "math") or (next != none and next.type == "math")
    }
    let render-nodes(nodes, accent: task-accent, strike-done: task-strike, holes: rt-holes) = {
      nodes.enumerate().filter(((i, child)) => not (is-blank-text(child) and near-math(nodes, i))).map(((_, child)) => render-node(child, parent: node.at("name", default: node.type), scope-dir: child-dir, map-text: child-mapping, task-accent: accent, task-strike: strike-done, rt-holes: holes)).join()
    }
    let kind = node.type
    if kind == "sourceMarker" { return if sys.inputs.at("markers", default: "0") == "1" { fx-mark(node.at.file + ":" + str(node.at.line)) } }
    let children() = render-nodes(node.at("children", default: ()))
    if kind == "text" { return if map-text { pdf-mapped-text(node) } else { node.value } }
    if kind == "paragraph" { return if node.at("_list", default: false) { [#children()#parbreak()] } else { source(node, [#children()#parbreak()]) } }
    if kind == "strong" { return strong(children()) }
    if kind == "emphasis" { return emph(children()) }
    if kind == "delete" { return strike(children()) }
    if kind == "inlineCode" { return raw(node.value) }
    if kind == "break" { return linebreak() }
    if kind == "thematicBreak" { return source(node, divider()) }
    if kind == "heading" {
      return {
      let opts = pdf-options(node)
      let local = opts.pairs().map(((key, value)) => (key, if key in ("fill", "underline", "toc", "numbering") { pdf-bool(value) } else { value })).to-dict()
      heading-options.update(local)
      source(node, heading(level: node.depth, outlined: local.at("toc", default: true), numbering: if local.at("numbering", default: heading-numbered) { heading-numbering } else { none }, children()))
      if "id" in opts { [#metadata((heading-id: opts.id))#label(opts.id)] }
      for id in node.at("props", default: (:)).at("_aliases", default: ()) { [#metadata((heading-id: id))#label(id)] }
      heading-options.update((:))
      }
    }
    if kind == "list" {
      let opts = pdf-options(node)
      let is-task = node.children.any(item => "checked" in item)
      let accent = if "color" in opts { pick-hue(opts.color, "list", theme.accent, attrs: opts) } else { task-accent }
      let strike-done = if "strike" in opts { pdf-bool(opts.strike) } else { task-strike }
      let show-progress = is-task and pdf-bool(opts.at("progress", default: false))
      let items = node.children.map(item => {
        let nodes = pdf-mark-first(item.at("children", default: ()), item.at).nodes
        if "checked" in item {
          let label-nodes = nodes.filter(n => n.type != "list")
          let sub-nodes = nodes.filter(n => n.type == "list")
          let label = render-nodes(label-nodes, accent: accent, strike-done: strike-done)
          let styled-label = if item.checked and strike-done { text(fill: theme.muted, strike(label)) } else { label }
          let subs = render-nodes(sub-nodes, accent: accent, strike-done: strike-done)
          [#task-checkbox(item.checked, accent: accent)#h(0.45em)#styled-label#subs]
        } else {
          render-nodes(nodes, accent: accent, strike-done: strike-done)
        }
      })
      let body = if node.at("ordered", default: false) {
        enum(start: node.at("start", default: 1), ..items)
      } else if is-task {
        list(marker: [], ..items)
      } else {
        list(..items)
      }
      let full = if show-progress {
        let counts = count-tasks(node)
        [#task-progress-bar(counts.done, counts.total, accent: accent)#body]
      } else { body }
      return if opts.len() > 0 { list-block(opts, full) } else { full }
    }
    if kind == "listItem" or kind == "tableCell" or kind == "tableRow" or kind == "group" { return children() }
    if kind == "blockquote" { return source(node, quote(block: true, children())) }
    if kind == "code" {
      return {
      let opts = pdf-options(node)
      code-options.update(opts)
      let language = node.at("lang", default: none)
      if language == "mermaid" { language += " " + node.at("meta", default: "") + " md-at=\"" + node.at.file + ":" + str(node.at.line) + "\"" }
      let block-align = node.at("props", default: (:)).at("_align", default: none)
      let code-node = source(node, raw(node.at("value", default: ""), block: true, lang: language))
      if block-align != none and block-align in align-names {
        align-stack.update(s => s + (block-align,))
        align(align-names.at(block-align), code-node)
        align-stack.update(s => s.slice(0, -1))
      } else { code-node }
      code-options.update((:))
      }
    }
    if kind == "math" or kind == "inlineMath" {
      return {
      let opts = pdf-options(node)
      let id = opts.at("id", default: none)
      let typst-syntax = node.at("lang", default: none) == "typst"
      // HTML draws the equation number beside the SVG, so the fragment stays unnumbered.
      let bare = typst-syntax and sys.inputs.at("graphic", default: "0") == "1"
      if id != none and not bare { equation-next.update(id) }
      source(node, if typst-syntax { typst-math(node.value, block: kind == "math", bare: bare) } else { mitex(node.value, block: kind == "math") })
      if id != none and not bare { [#metadata((equation-id: id))#label(id)] }
      }
    }
    if kind == "table" {
      return {
      let opts = pdf-options(node)
      table-options.update(opts)
      let rows = node.children
      let count = rows.first().children.len()
      let cols = if "cols" in opts { parse-table-cols(opts.cols, count, pdf-at(node)) } else { count }
      let alignments = node.at("align", default: ())
      let cell-align(x, y) = if x < alignments.len() and alignments.at(x) in ("left", "right", "center") { align-names.at(alignments.at(x)) + horizon } else { auto }
      let cells = rows.slice(1).map(row => row.children.map(cell => render-nodes(cell.at("children", default: ())))).flatten()
      source(node, table(columns: cols, align: cell-align, table.header(..rows.first().children.map(cell => render-nodes(cell.at("children", default: ())))), ..cells))
      }
    }
    if kind == "link" { return link(node.url, children()) }
    if kind == "image" { return image(rooted-path(node.url, from: node.at.file), alt: node.at("alt", default: "")) }
    if kind == "footnoteDefinition" { return }
    if kind == "footnoteReference" { return footnote(render-nodes(footnotes.at(node.identifier, default: ()))) }
    if kind == "component" {
      if node.name == "br" { return linebreak() }
      if node.name in pdf-html-only { return }
      let raw-props = node.at("props", default: (:))
      let eval-props = (:)
      for (k, v) in raw-props {
        if rt-is-reactive-prop-name(k) { continue }
        if rt-has-expr(v) or (type(v) == str and v.starts-with("__fx_hole:")) {
          let evaluated = rt-eval-prop(v, rt-holes, rt-state, at: pdf-at(node))
          if evaluated.at("isFunction", default: false) { continue }
          eval-props.insert(k, evaluated.at("value", default: none))
        } else {
          eval-props.insert(k, v)
        }
      }
      let eval-node = node + (props: eval-props)
      let attrs = pdf-options(eval-node, group: node.name)
      attrs.insert("_at", node.at.file + ":" + str(node.at.line))
      // Inline labels need their own paragraph's lexical direction, not the previous
      // paragraph's state or a state update inside a measurement pass.
      if node.name in ("ref", "def") and scope-dir != "auto" { attrs.insert("_context-dir", scope-dir) }
      if "rich" in node { attrs.insert("_rich", node.rich.pairs().map(((key, nodes)) => (key, render-nodes(nodes))).to-dict()) }
      let body = if "value" in node { raw(pdf-unfence(node.value), block: true, lang: if node.name == "tree" { none } else { "typ" }) } else { children() }
      let handler = pdf-tags.at(node.name, default: none)
      assert(handler != none, message: pdf-at(node) + "No Typst implementation for <" + node.name + ">")
      let rendered = if type(handler) == array { (handler.at(1))(attrs) } else { handler(attrs, body) }
      // A figure consumes drawing metadata; a standalone drawing displays its intrinsic canvas.
      if parent != "fig" and type(rendered) == content and rendered.func() == metadata and type(rendered.value) == dictionary and rendered.value.at("component-tag", default: none) == "drawing" { rendered = rendered.value.body }
      let box-align = eval-props.at("_align", default: none)
      if box-align != none and box-align in align-names {
        rendered = {
          align-stack.update(s => s + (box-align,))
          align(align-names.at(box-align), rendered)
          align-stack.update(s => s.slice(0, -1))
        }
      }
      return source(node, rendered)
    }
    if kind == "slotHole" {
      let idx = int(node.value)
      let v = rt-holes.at(idx, default: none)
      return if v == none { [] } else if type(v) == dictionary and v.at("__fxCode", default: false) == true { raw(str(v.at("value", default: ""))) } else if type(v) == str { [#v] } else if type(v) in (int, float) { [#str(v)] } else if type(v) == bool { [#{ if v { "true" } else { "false" } }] } else { [#repr(v)] }
    }
    if kind == "reactive" {
      let record = json(bytes(node.value))
      let res = eval-rt-js(record.code, rt-state, prop: false, at: pdf-at(node))
      let slots = node.at("children", default: ())
      let pieces = res.at("pieces", default: ())
      return source(node, pieces.map(piece => {
        if piece.kind == "text" { [#piece.at("value", default: "")] }
        else if piece.kind == "code" { raw(str(piece.at("value", default: ""))) }
        else if piece.kind == "slot" {
          let idx = int(piece.at("index", default: 0))
          let slot-node = slots.at(idx, default: none)
          if slot-node != none {
            render-nodes(slot-node.at("children", default: ()), holes: piece.at("holes", default: ()))
          }
        }
      }).join())
    }
    if kind == "deferred" {
      return context {
        let record = json(bytes(node.value))
        let section = current-section()
        let page-values = (PAGE: counter(page).get().first(), PAGES: counter(page).final().first(), SECTION: if section == none { "" } else { plain-text(section.body) }, SECTION_NUMBER: if section == none or section.numbering == none { "" } else { counter(heading).at(section.location()).map(str).join(".") })
        let result = run-code(record.code, var-env + (values: eval(record.values, mode: "code")), extra: page-values, from: node.at.file)
        // Contextual values are text; a contextual Markdown fragment is parsed by the same core plugin.
        let value = show-value(result.first())
        let fragment = json(plugin("/src/parser.wasm").parse(bytes(json.encode((text: value, file: node.at.file, schemas: all-schemas + local-schemas)))))
        assert(fragment.ok, message: pdf-at(node) + "Invalid contextual Markdown")
        render-nodes(fragment.document.children)
      }
    }
    panic(pdf-at(node) + "Unknown document node " + kind)
  }
  document.children.map(render-node).join()
}
