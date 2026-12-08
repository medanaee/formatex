import { describe, expect, it } from "vitest"
import { detectMarkdownLineDir, templateRegions } from "./bidiIsolate"

describe("detectMarkdownLineDir", () => {
  it("detects RTL when Persian prose follows leading Markdown markers or inline code", () => {
    expect(detectMarkdownLineDir("## اسلاید ۱ تا ۴ - مفهوم بین‌شبکه‌سازی")).toBe("rtl")
    expect(detectMarkdownLineDir("- `Network 1 (Wireless)`: یک شبکه بی‌سیم شامل میزبان‌ها")).toBe("rtl")
    expect(detectMarkdownLineDir("1. `TTL` (۸ بیت): طول عمر بسته است")).toBe("rtl")
    expect(detectMarkdownLineDir("> **نکته:** `Router` در لایه ۳ کار می‌کند")).toBe("rtl")
    expect(detectMarkdownLineDir("| ستون اول | `IPv4` | توضیح فارسی |")).toBe("rtl")
    expect(detectMarkdownLineDir("$$ می‌آید، بدون $D$ دقیقاً متعلق به $W$ است.")).toBe("rtl")
  })

  it("detects LTR for English prose and pure markup/tag lines", () => {
    expect(detectMarkdownLineDir("## Chapter 3: Internetworking")).toBe("ltr")
    expect(detectMarkdownLineDir("- `Version`: 4-bit IP protocol version")).toBe("ltr")
    expect(detectMarkdownLineDir("<box color=\"blue\">")).toBe("ltr")
    expect(detectMarkdownLineDir("{progress=true editable=true}")).toBe("ltr")
    expect(detectMarkdownLineDir("---")).toBe("ltr")
  })

  it("uses fallback direction on lines with no strong letters", () => {
    expect(detectMarkdownLineDir("", "rtl")).toBe("rtl")
    expect(detectMarkdownLineDir("12345", "rtl")).toBe("rtl")
    expect(detectMarkdownLineDir("", "ltr")).toBe("ltr")
  })
})

describe("templateRegions", () => {
  it("finds {{ }} and {% %} with their bracket content, ignoring }} inside content and strings", () => {
    const text = 'a {{ x | f([سلام }} دنیا]) }} b {% if "]" %}'
    const [first, second] = templateRegions(text)
    expect(text.slice(first.from, first.to)).toBe("{{ x | f([سلام }} دنیا]) }}")
    expect(first.content.map(([a, b]) => text.slice(a, b))).toEqual(["سلام }} دنیا"])
    expect(text.slice(second.from, second.to)).toBe('{% if "]" %}')
    expect(second.content).toEqual([])
  })

  it("finds the code written inside a content block", () => {
    const text = "{% if (a) #[ سلام {{ x }} دنیا ] %}"
    const [region] = templateRegions(text)
    expect(region.inner.map((r) => text.slice(r.from, r.to))).toEqual(["{{ x }}"])
  })

  it("ignores an unclosed opener", () => {
    expect(templateRegions("{{ never closed [x]")).toEqual([])
  })
})
