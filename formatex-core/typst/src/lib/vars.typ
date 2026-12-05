// The variables of a document: `vars:` in the front matter (or `[vars]` in config.toml) holds the values, `var-types:` the rules, and
// `{{ ... }}` in the text is Typst code that sees them (src/lib/expr.typ, src/preprocess/evaluate.typ).
//
//   vars:                                 var-types:
//     audience: teacher                     audience: [student, teacher, parent]   a list is the values it may have
//     level: 2                              level: { min: 1, max: 3 }
//     width: 12em                           width: length
//     exam: data/exam.json                  exam: json                              a file; an object written here is the data itself
//
// Imports only the settings schema (which imports nothing), so src/core.typ can use it before `config` exists.
#import "/src/lib/config-schema.typ": config-schemas
#import "/src/lib/remote.typ": is-remote, remote-path

#let name-re = regex("^[\\p{L}_][\\p{L}\\p{N}_-]*$")
#let state-name-re = regex("^[\\p{L}_$][\\p{L}\\p{N}_$]*$")
#let var-keywords = ("if", "else", "for", "while", "in", "and", "or", "not", "let", "set", "show", "import", "include", "return", "break", "continue", "context", "true", "false", "none", "auto", "setting")
#let state-keywords = ("if", "else", "for", "while", "do", "switch", "case", "default", "break", "continue", "return", "function", "const", "let", "var", "in", "of", "true", "false", "null", "undefined", "this", "new", "typeof", "void", "delete", "try", "catch", "finally", "throw", "class", "extends", "import", "export", "async", "await", "yield", "state", "set", "emit", "on", "setting")
#let metadata-names = ("title", "subtitle", "author", "date", "institution", "faculty", "department", "supervisor", "advisor")
#let number-re = regex("^-?\\d+(\\.\\d+)?$")
#let length-re = regex("^-?\\d+(\\.\\d+)?(pt|mm|cm|in|em|%)$")

#let fail(at, message) = assert(false, message: at + message)

// The text of a value, for comparing and for printing in a message
#let norm(v) = if v == none { "" } else if type(v) == str { v } else if type(v) == bool {
  if v { "true" } else { "false" }
} else if type(v) in (int, float) { str(v) } else { repr(v) }

// A value that came as text (`--input`) without a rule says what it is itself
#let infer(s) = if s == "true" { true } else if s == "false" { false } else if type(s) == str and s.match(number-re) != none {
  if s.contains(".") { float(s) } else { int(s) }
} else { s }

// Resolve a project path relative to `from` (a project-relative file path, e.g. "docs/ch1.md").
// Remote URLs / `file://` stay untouched; paths starting with `/` are anchored to the project root.
#let normalize-project-path(p, from: none) = {
  let clean-p = p.replace("\\", "/")
  let anchored = clean-p.starts-with("/")
  let parts = if anchored or from == none or from == "" { () } else {
    from.replace("\\", "/").trim("/", at: start).split("/").slice(0, -1).filter(s => s != "" and s != ".")
  }
  for seg in clean-p.trim("/", at: start).split("/") {
    if seg == "" or seg == "." { continue }
    if seg == ".." {
      if parts.len() > 0 { parts = parts.slice(0, -1) }
      else { parts.push("..") }
    } else {
      parts.push(seg)
    }
  }
  parts.join("/")
}

#let resolve-path(p, from: none) = if type(p) != str or is-remote(p) or p.contains("://") or p.starts-with("data:") or p.starts-with("blob:") {
  p
} else {
  normalize-project-path(p, from: from)
}

// Typst resolves a path from the file that runs it; user paths in a Markdown file are resolved
// relative to that Markdown file (or project root when `from` is none or the path starts with `/`).
#let rooted-path(p, from: none) = if is-remote(p) {
  remote-path(p)
} else if type(p) == str and not p.contains("://") and not p.starts-with("data:") and not p.starts-with("blob:") {
  "/" + normalize-project-path(p, from: from)
} else {
  p
}

#let load-data(path, at, from: none) = {
  let ext = lower(path.split(".").last())
  let p = rooted-path(path, from: from)
  if ext == "json" { json(p) } else if ext in ("yaml", "yml") { yaml(p) } else if ext == "toml" { toml(p) } else if ext == "csv" { csv(p) } else {
    fail(at, "a data file is .json, .yaml, .toml or .csv, got " + repr(path))
  }
}

// Parses a unified type specification into normalized dictionary `{ type, min?, max?, options?, elem?, persist? }`.
// Supported syntax (identical across `var-types` and `state-types`):
//   int | int(min) | int(, max) | int(min, max)
//   number | float | number(min, max) ...
//   bool | string | str | length | color | markdown | json | data | any
//   enum[a, b, c]  (or enum(a, b, c), or YAML array [a, b, c])
//   arr(T) | arr(any) | array(T) | list(T)
#let split-args(text) = {
  let parts = ()
  let cur = ""
  let paren = 0
  let brack = 0
  let quote = none
  for ch in text.clusters() {
    if quote != none {
      cur += ch
      if ch == quote { quote = none }
      continue
    }
    if ch in ("\"", "'") {
      quote = ch
      cur += ch
    } else if ch == "(" { paren += 1; cur += ch }
    else if ch == ")" { paren = calc.max(0, paren - 1); cur += ch }
    else if ch == "[" { brack += 1; cur += ch }
    else if ch == "]" { brack = calc.max(0, brack - 1); cur += ch }
    else if ch in (",", "،") and paren == 0 and brack == 0 {
      parts.push(cur.trim())
      cur = ""
    } else {
      cur += ch
    }
  }
  parts.push(cur.trim())
  parts
}

#let unquote-item(s) = {
  let t = s.trim()
  if t.len() >= 2 and ((t.starts-with("\"") and t.ends-with("\"")) or (t.starts-with("'") and t.ends-with("'"))) {
    t.slice(1, -1)
  } else { t }
}

#let parse-type-spec(raw-spec, name, at) = {
  if raw-spec == none { return none }
  if type(raw-spec) == array { return (type: "enum", options: raw-spec) }
  if type(raw-spec) == dictionary {
    let base = if "type" in raw-spec and raw-spec.type != none {
      let inner = raw-spec.type
      if type(inner) in (str, array) { parse-type-spec(inner, name, at) } else { (type: inner) }
    } else { (:) }
    let merged = base
    for (k, v) in raw-spec {
      if k != "type" { merged.insert(k, v) }
    }
    if "values" in merged and "options" not in merged { merged.insert("options", merged.values) }
    return merged
  }
  let s = str(raw-spec).trim()
  if s == "" { return none }
  if s == "float" { return (type: "number") }
  if s == "str" { return (type: "string") }
  if s in ("arr", "array", "list") { return (type: "array", elem: (type: "any")) }
  if s.starts-with("enum[") and s.ends-with("]") {
    let inner = s.slice(5, -1).trim()
    let opts = if inner == "" { () } else { split-args(inner).filter(x => x != "").map(x => infer(unquote-item(x))) }
    assert(opts.len() > 0, message: at + name + " enum[...] requires at least one item")
    return (type: "enum", options: opts)
  }
  if s.starts-with("enum(") and s.ends-with(")") {
    let inner = s.slice(5, -1).trim()
    let opts = if inner == "" { () } else { split-args(inner).filter(x => x != "").map(x => infer(unquote-item(x))) }
    assert(opts.len() > 0, message: at + name + " enum(...) requires at least one item")
    return (type: "enum", options: opts)
  }
  for prefix in ("arr(", "array(", "list(") {
    if s.starts-with(prefix) and s.ends-with(")") {
      let inner = s.slice(prefix.len(), -1).trim()
      assert(inner != "", message: at + name + " " + prefix + "...) requires an element type, e.g. arr(int) or arr(any)")
      return (type: "array", elem: parse-type-spec(inner, name, at))
    }
  }
  for prefix in ("int(", "number(", "float(") {
    if s.starts-with(prefix) and s.ends-with(")") {
      let kind = if prefix == "int(" { "int" } else { "number" }
      let inner = s.slice(prefix.len(), -1).trim()
      assert(inner != "", message: at + name + " " + kind + "(...) requires min or ,max")
      let parts = split-args(inner)
      assert(parts.len() <= 2, message: at + name + " " + kind + "(min, max) takes at most 2 arguments")
      let out = (type: kind)
      let parse-bound(raw-b, label) = {
        assert(raw-b.match(number-re) != none, message: at + name + " " + label + " bound must be a number, got " + repr(raw-b))
        let n = infer(raw-b)
        if kind == "int" { assert(type(n) == int, message: at + name + " " + label + " bound for int must be an integer, got " + repr(raw-b)) }
        n
      }
      if parts.at(0) != "" { out.insert("min", parse-bound(parts.at(0), "min")) }
      if parts.len() == 2 and parts.at(1) != "" { out.insert("max", parse-bound(parts.at(1), "max")) }
      return out
    }
  }
  (type: s)
}

// A value as the rule says: `raw` is what was written (or typed in `--input`); the result is a Typst value, or an error naming `name`.
#let convert(name, raw, rule, at, from: none) = {
  if raw == none { return none }
  if rule == none { return if type(raw) == str { infer(raw) } else { raw } }
  let spec = parse-type-spec(rule, name, at)
  if spec == none { return if type(raw) == str { infer(raw) } else { raw } }
  let options = spec.at("options", default: none)
  let has-constraint = "type" in spec or "options" in spec or "min" in spec or "max" in spec or "elem" in spec
  if not has-constraint { return if type(raw) == str { infer(raw) } else { raw } }
  let kind = spec.at("type", default: if options == none { "number" } else { "enum" })
  if kind == "any" { return if type(raw) == str { infer(raw) } else { raw } }
  let value = raw
  if kind == "bool" {
    if type(raw) == str {
      assert(raw in ("true", "false"), message: at + name + " must be true or false, got " + repr(raw))
      value = raw == "true"
    }
    assert(type(value) == bool, message: at + name + " must be true or false, got " + repr(raw))
  } else if kind in ("int", "number") {
    if type(raw) == str {
      assert(raw.match(number-re) != none, message: at + name + " must be a number, got " + repr(raw))
      value = infer(raw)
    }
    assert(type(value) in (int, float), message: at + name + " must be a number, got " + repr(raw))
    if kind == "int" { assert(type(value) == int, message: at + name + " must be a whole number, got " + repr(raw)) }
  } else if kind == "length" {
    if type(raw) == str {
      assert(raw.match(length-re) != none, message: at + name + " must be a length such as 12em, 2cm or 80%, got " + repr(raw))
      value = eval(raw, mode: "code")
    }
  } else if kind == "color" {
    if type(raw) == str and raw.starts-with("#") { value = rgb(raw) }
  } else if kind in ("json", "data") {
    if type(raw) == str { value = load-data(raw, at, from: from) }
  } else if kind in ("array", "list", "arr") {
    assert(type(value) == array, message: at + name + " must be an array, got " + repr(raw))
    let elem = spec.at("elem", default: none)
    if elem != none and elem.at("type", default: "any") != "any" {
      value = value.enumerate().map(((i, item)) => convert(name + "[" + str(i) + "]", item, elem, at, from: from))
    }
  } else if kind in ("dict", "object", "map") {
    assert(type(value) == dictionary, message: at + name + " must be an object, got " + repr(raw))
  } else if kind in ("string", "markdown") {
    if type(raw) != str { value = norm(raw) }
  } else if kind == "enum" {
    // checked by `options` block below
  } else {
    fail(at, "unknown type " + repr(kind) + " for " + name)
  }
  if options != none {
    assert(type(options) == array, message: at + name + " lists its values as enum[a, b, c] or [a, b, c]")
    let found = options.find(option => norm(option) == norm(value))
    assert(found != none, message: at + name + " must be one of " + options.map(norm).join(", ") + ", got " + repr(norm(raw)))
    value = found
  }
  let low = spec.at("min", default: none)
  let high = spec.at("max", default: none)
  if low != none or high != none {
    assert(type(value) in (int, float), message: at + name + " must be a number, got " + repr(norm(raw)))
    if low != none { assert(value >= low, message: at + name + " must be " + str(low) + " or more, got " + str(value)) }
    if high != none { assert(value <= high, message: at + name + " must be " + str(high) + " or less, got " + str(value)) }
  }
  value
}

// ---- the settings, as `setting.theme`, `setting.chat.frame`: what is written, else the default of the schema, typed by the schema
#let typed-setting(raw, spec) = {
  if raw == none { return none }
  let kind = spec.at("type", default: "string")
  if type(raw) != str { return raw }
  if kind == "bool" and raw in ("true", "false") { raw == "true" } else if kind in ("int", "number") and raw.match(number-re) != none {
    infer(raw)
  } else if kind == "length" and raw.match(length-re) != none { eval(raw, mode: "code") } else { raw }
}

#let build-settings(config, inputs) = {
  let path-value(object, parts) = {
    let value = object
    for part in parts { value = if type(value) == dictionary { value.at(part, default: none) } else { none } }
    value
  }
  let with-path(object, parts, value) = {
    let key = parts.first()
    object.insert(key, if parts.len() == 1 { if type(value) == dictionary and type(object.at(key, default: none)) == dictionary { object.at(key) + value } else { value } } else { with-path(object.at(key, default: (:)), parts.slice(1), value) })
    object
  }
  let document = config-schemas.at("front-matter")
  let attrs = config-schemas.config.attrs + document.attrs
  let out = (:)
  for (key, spec) in attrs {
    let raw = if key in inputs { inputs.at(key) } else { config.at(key, default: none) }
    let value = typed-setting(raw, spec)
    out.insert(key, if value == none { typed-setting(spec.at("default", default: none), spec) } else { value })
  }
  for (table, spec) in document.tables {
    let parts = table.split(".")
    let written = path-value(config, parts)
    let part = if type(written) == dictionary { written } else { (:) }
    for (key, attr) in spec.attrs {
      let raw = if type(written) == dictionary { written.at(key, default: none) } else { none }
      let value = typed-setting(raw, attr)
      let resolved = if value == none { typed-setting(attr.at("default", default: none), attr) } else { value }
      if resolved != none { part.insert(key, resolved) }
    }
    out = with-path(out, parts, part)
  }
  for (key, value) in config {
    if key not in out { out.insert(key, value) }
  }
  out
}

// ---- the environment
// `base` / `front` are `vars` of config.toml and of the front matter, `base-types` / `front-types` their `var-types`, `config` the merged
// settings, `inputs` is sys.inputs (`--input var.audience=teacher` wins over both), `locate(..path)` says where a setting is written.
#let make-env(base, front, base-types, front-types, config, inputs, locate, from: none) = {
  let tables(a, b, what) = {
    let out = (:)
    for layer in (a, b) {
      if layer == none { continue }
      assert(type(layer) == dictionary, message: what + " must be `name: value` lines")
      for (key, value) in layer { out.insert(key, value) }
    }
    out
  }
  let given = tables(base, front, "vars")
  let rules = tables(base-types, front-types, "var-types")
  let front-keys = if type(front) == dictionary { front.keys() } else { () }
  let names = ()
  for key in given.keys() + rules.keys() + inputs.keys().filter(k => k.starts-with("var.")).map(k => k.slice(4)) {
    if key not in names { names.push(key) }
  }
  let values = (:)
  for name in names {
    let at = locate("vars", name)
    assert(name.match(name-re) != none and name not in var-keywords, message: at + "a variable name is letters, digits, - and _ (and not " + var-keywords.join(", ") + "), got " + repr(name))
    assert(upper(name) != name or lower(name) == name, message: at + "a name in capitals (" + name + ") is for a value of the page (PAGE, PAGES, SECTION); give the variable a lower case letter")
    let rule = rules.at(name, default: none)
    let from-input = "var." + name in inputs
    let raw = if from-input { inputs.at("var." + name) } else { given.at(name, default: none) }
    let var-from = if not from-input and name in front-keys { from } else { none }
    values.insert(name, convert(name, raw, rule, at, from: var-from))
  }
  let settings = build-settings(config, inputs)
  // Read-only document metadata is independent of the cover component.
  let scope = (setting: settings)
  for name in metadata-names {
    scope.insert(name, config.at(name, default: none))
  }
  (values: values, rules: rules, settings: settings, scope: scope)
}

// The values a `{{ }}` left, checked against the rules of their variables
#let check-vars(after, env, at, from: none) = {
  let out = (:)
  for (name, value) in after {
    let rule = env.rules.at(name, default: none)
    out.insert(name, if rule == none { value } else { convert(name, value, rule, at, from: from) })
  }
  out
}

#let to-json-value(value) = {
  let t = type(value)
  if t == color { value.to-hex() }
  else if t in (length, ratio, relative, angle, fraction) { repr(value) }
  else if t == array { value.map(to-json-value) }
  else if t == dictionary { value.pairs().map(((k, v)) => (k, to-json-value(v))).to-dict() }
  else { value }
}

#let make-state-env(base, front, base-types, front-types, var-names, inputs, locate, from: none) = {
  let tables(a, b, what) = {
    let out = (:)
    for layer in (a, b) {
      if layer == none { continue }
      assert(type(layer) == dictionary, message: what + " must be `name: value` lines")
      for (key, value) in layer { out.insert(key, value) }
    }
    out
  }
  let given = tables(base, front, "state")
  let rules = tables(base-types, front-types, "state-types")
  let front-keys = if type(front) == dictionary { front.keys() } else { () }
  let names = ()
  for key in given.keys() + rules.keys() + inputs.keys().filter(k => k.starts-with("state.")).map(k => k.slice(6)) {
    if key not in names { names.push(key) }
  }
  let values = (:)
  let json-values = (:)
  let persist-map = (:)
  let rule-meta = (:)
  for name in names {
    let at = locate("state", name)
    assert(not name.starts-with("_"), message: at + "a state name cannot start with `_`, got " + repr(name))
    assert(name.match(state-name-re) != none and name not in state-keywords, message: at + "a state name must be a valid JS identifier (letters, digits, _, $, no `-`, and not reserved `" + name + "`), got " + repr(name))
    assert(name not in var-names, message: at + "state variable `" + name + "` cannot reuse a `vars` name")
    assert(upper(name) != name or lower(name) == name, message: at + "a name in capitals (" + name + ") is reserved")
    let rule = rules.at(name, default: none)
    let from-input = "state." + name in inputs
    let raw = if from-input { inputs.at("state." + name) } else { given.at(name, default: none) }
    let var-from = if not from-input and name in front-keys { from } else { none }
    let converted = convert(name, raw, rule, at, from: var-from)
    values.insert(name, converted)
    json-values.insert(name, to-json-value(converted))
    let spec = parse-type-spec(rule, name, locate("state-types", name))
    let persist = if spec != none and type(spec) == dictionary {
      let p = spec.at("persist", default: false)
      assert(type(p) == bool, message: locate("state-types", name) + name + ".persist must be true or false, got " + repr(p))
      p
    } else { false }
    persist-map.insert(name, persist)
    let serialize-spec(sp) = {
      if sp == none { return (:) }
      let m = (:)
      if "type" in sp { m.insert("type", sp.at("type")) }
      if "min" in sp { m.insert("min", sp.at("min")) }
      if "max" in sp { m.insert("max", sp.at("max")) }
      if "options" in sp { m.insert("options", sp.at("options").map(to-json-value)) }
      if "elem" in sp and sp.at("elem") != none { m.insert("elem", serialize-spec(sp.at("elem"))) }
      m
    }
    let meta = (persist: persist) + serialize-spec(spec)
    rule-meta.insert(name, meta)
  }
  (values: values, json-values: json-values, persist: persist-map, rules: rule-meta)
}
