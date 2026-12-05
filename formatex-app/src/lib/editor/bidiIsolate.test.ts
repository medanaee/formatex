import { describe, expect, it } from "vitest"
import { detectMarkdownLineDir } from "./bidiIsolate"

describe("detectMarkdownLineDir", () => {
  it("detects RTL when Persian prose follows leading Markdown markers or inline code", () => {
    expect(detectMarkdownLineDir("## اسلاید ۱ تا ۴ - مفهوم بین‌شبکه‌سازی")).toBe("rtl")
    expect(detectMarkdownLineDir("- `Network 1 (Wireless)`: یک شبکه بی‌سیم شامل میزبان‌ها")).toBe("rtl")
    expect(detectMarkdownLineDir("1. `TTL` (۸ بیت): طول عمر بسته است")).toBe("rtl")
    expect(detectMarkdownLineDir("> **نکته:** `Router` در لایه ۳ کار می‌کند")).toBe("rtl")
    expect(detectMarkdownLineDir("| ستون اول | `IPv4` | توضیح فارسی |")).toBe("rtl")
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
