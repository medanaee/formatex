#import "/src/prelude.typ": *
#import "/src/lib/basics.typ": *
#import "/components/_catalog.typ": all-schemas as built-in-schemas
#import "/src/lib/local-components.typ": local-schemas

#let _ref-schemas = built-in-schemas + local-schemas

// Shared look of everything that points somewhere else: <ref> and citations.
#let reference-style(body, offset: 2.5pt * zoom) = underline(
  stroke: 0.6pt * zoom + theme.accent,
  offset: offset,
  text(fill: theme.accent, body),
)

// style: "boxed" (tinted block with a bar on the start side), "plain" (dashed bar), "proof" (ends with ∎)
#let theorem-kinds = (
  definition: (fa: "تعریف", en: "Definition", numbered: true, style: "boxed"),
  theorem: (fa: "قضیه", en: "Theorem", numbered: true, style: "boxed"),
  lemma: (fa: "لم", en: "Lemma", numbered: true, style: "boxed"),
  corollary: (fa: "نتیجه", en: "Corollary", numbered: true, style: "boxed"),
  example: (fa: "مثال", en: "Example", numbered: true, style: "plain"),
  remark: (fa: "نکته", en: "Remark", numbered: true, style: "plain"),
  proof: (fa: "اثبات", en: "Proof", numbered: false, style: "proof"),
)

// Text for <ref>: kind word + number in the language of the sentence it appears in.
#let reference-text(el, r) = {
  if el.func() == heading {
    let number = if el.numbering != none { heading-number(counter(heading).at(el.location()), r) }
    if number != none {
      [#if r [بخش] else [Section] #number]
    } else {
      el.body
    }
  } else if el.func() == figure and el.numbering == none {
    // Not numbered: the caption is all there is to say
    if el.caption == none { [] } else { el.caption.body }
  } else if el.func() == figure {
    let n = counter(figure.where(kind: el.kind)).at(el.location()).first()
    let schema-ref = if type(el.kind) == str { _ref-schemas.at(el.kind, default: (:)).at("ref", default: none) } else { none }
    let word = if el.kind == table { if r [جدول] else [Table] }
      else if el.kind == raw { if r [کد] else [Listing] }
      else if el.kind == "list" { if r [فهرست] else [List] }
      else if el.kind == "diff" { if r [تغییرات] else [Diff] }
      else if el.kind == image { if r [شکل] else [Figure] }
      else if schema-ref != none { if r [#schema-ref.at("fa", default: el.kind)] else [#schema-ref.at("en", default: el.kind)] }
      else if el.supplement != none and el.supplement != auto { el.supplement }
      else { if r [شکل] else [Figure] }
    [#word #digits(n, r)]
  } else if el.func() == math.equation {
    let n = counter(math.equation).at(el.location()).first()
    [#if r [رابطهٔ] else [Equation] #equation-number(n, r)]
  } else if el.func() == metadata and type(el.value) == dictionary and "equation-id" in el.value {
    let n = counter(math.equation).at(el.location()).first()
    [#if r [رابطهٔ] else [Equation] #equation-number(n, r)]
  } else if el.func() == metadata and type(el.value) == dictionary and "theorem-kind" in el.value {
    let kind = el.value.theorem-kind
    let spec = theorem-kinds.at(kind)
    let n = counter("theorem-" + kind).at(el.location()).first()
    [#if r { spec.fa } else { spec.en } #digits(n, r)]
  } else if el.func() == metadata and type(el.value) == dictionary and "exercise-name" in el.value {
    let n = counter("exercise").at(el.location()).first()
    let word = el.value.exercise-name
    [#if word != none { word } else if r [تمرین] else [Exercise] #digits(n, r)]
  } else if el.func() == metadata and type(el.value) == dictionary and "ref-kind" in el.value {
    let v = el.value
    let word = if r { v.at("ref-fa", default: v.ref-kind) } else { v.at("ref-en", default: v.ref-kind) }
    if v.at("ref-num", default: none) != none {
      [#word #digits(v.ref-num, r)]
    } else if v.at("ref-caption", default: "") != "" {
      [#v.ref-caption]
    } else if v.at("ref-title", default: "") != "" {
      [#v.ref-title]
    } else {
      [#word]
    }
  } else if el.func() == metadata and type(el.value) == dictionary and "span-text" in el.value {
    el.value.span-text
  } else {
    none
  }
}

// `break` on <toc> / <lof> / <lot> / <lol>: "true" (page break before and after), "before", "after", "false".
#let page-breaks(attrs) = {
  let b = attrs.at("break", default: "false")
  assert(b in ("true", "false", "before", "after"), message: at-of(attrs) + "break must be true, false, before or after, got " + repr(b))
  (b in ("true", "before"), b in ("true", "after"))
}

// `pages` on <toc> / <lof> / <lot> / <lol>: "false" drops the dot leaders and page numbers.
#let list-pages-on(attrs, tag-name) = {
  let p = attrs.at("pages", default: "true")
  assert(p in ("true", "false"), message: at-of(attrs) + "<" + tag-name + "> pages must be true or false, got " + repr(p))
  p == "true"
}

// `numbers` on the lists: "rtl" Persian, "ltr" Latin, "auto" each entry like its own title.
#let list-numbers(attrs, tag-name, default) = {
  let nums = attrs.at("numbers", default: default)
  assert(nums in ("rtl", "ltr", "auto"), message: at-of(attrs) + "<" + tag-name + "> numbers must be rtl, ltr or auto, got " + repr(nums))
  nums
}

// Free-form numbering & <ref> anchor for custom components.
// Reads `ref` ({ fa, en, counter?, numbering?: "auto" | "always" | "opt-in" }) once from the tag's schema.json,
// steps its independent counter when numbered, attaches #label(id), and passes the number `n` (int or none)
// to `render(n)` so the component can place the number anywhere in its own layout (header, badge, caption, ...).
#let numbered-ref(kind, attrs, render, fa: none, en: none, counter-name: none) = {
  let spec = _ref-schemas.at(kind, default: (:)).at("ref", default: (:))
  let fa-word = if fa != none { fa } else { spec.at("fa", default: kind) }
  let en-word = if en != none { en } else { spec.at("en", default: kind) }
  let c-name = "fx-ref-" + str(if counter-name != none { counter-name } else { spec.at("counter", default: kind) })
  let id-val = str(attrs.at("id", default: "")).trim()
  let caption-val = str(attrs.at("caption", default: "")).trim()
  let title-val = str(attrs.at("title", default: "")).trim()
  let local-raw = attrs.at("numbering", default: none)
  let local-num = if local-raw == none or local-raw == "" { none } else if type(local-raw) == bool { local-raw } else { local-raw == "true" }
  let group-cfg = config.at(kind, default: none)
  let group-num = if type(group-cfg) == dictionary { group-cfg.at("numbering", default: none) } else { none }
  let mode = spec.at("numbering", default: "auto")
  let has-meta = caption-val != "" or id-val != ""
  let is-numbered = if local-num != none {
    local-num
  } else if group-num != none {
    if group-num == true { mode == "always" or has-meta } else { false }
  } else {
    mode == "always" or (mode == "auto" and has-meta)
  }

  let step-el = if is-numbered { counter(c-name).step() } else { none }
  [#step-el#context {
    let n = if is-numbered { counter(c-name).get().first() } else { none }
    let anchor = if id-val != "" {
      [#metadata((ref-kind: kind, ref-fa: fa-word, ref-en: en-word, ref-num: n, ref-caption: caption-val, ref-title: title-val))#label(id-val)]
    } else { none }
    [#anchor#render(n)]
  }]
}

// Page number of `el` with Persian or Latin digits. Must be called inside `context`.
#let page-digits(el, fa) = numbering(if fa { "۱" } else { "1" }, counter(page).at(el.location()).first())
