import { describe, expect, it } from "vitest"
import { mathAt, mathRegions, typstNameAt } from "./mathRegions"
import { mathMarks } from "./mathSyntax"

describe("math regions", () => {
  it("reads display and tight inline typst math, and leaves ordinary percents", () => {
    const text = "See %x^2+y^2% and 50% of 20% but not % x %.\n%%\nsum_(i=1)^n i\n%%"
    const regions = mathRegions(text)
    expect(regions.map((region) => text.slice(region.innerFrom, region.innerTo))).toEqual(["x^2+y^2", "\nsum_(i=1)^n i\n"])
    expect(regions.every((region) => region.kind === "typst")).toBe(true)
    expect(regions.map((region) => region.display)).toEqual([false, true])
  })

  it("keeps LaTeX and does not look inside code", () => {
    const text = "$$ a^2 $$\n`%not%`\n```\n%% raw %%\n```\n$a$"
    const regions = mathRegions(text)
    expect(regions.map((region) => [region.kind, text.slice(region.innerFrom, region.innerTo)])).toEqual([
      ["latex", " a^2 "],
      ["latex", "a"],
    ])
  })

  it("allows spaces inside an inline Typst equation when the formula touches both signs", () => {
    const text = "من %x - bar.v.triple% و خانم"
    const regions = mathRegions(text)
    expect(regions.map((region) => text.slice(region.from, region.to))).toEqual(["%x - bar.v.triple%"])
    expect(regions[0].kind).toBe("typst")
    expect(regions[0].closed).toBe(true)
  })

  it("keeps spaces inside a LaTeX equation and still finds the next one", () => {
    const text = "متن $k := 1$ و $P_0$ و $\\text{CS}$"
    const regions = mathRegions(text)
    expect(regions.map((region) => text.slice(region.innerFrom, region.innerTo))).toEqual(["k := 1", "P_0", "\\text{CS}"])
    expect(regions.every((region) => region.kind === "latex" && region.closed)).toBe(true)
  })

  it("follows an unclosed display equation to the cursor", () => {
    const text = "%% bar.v.t"
    expect(mathAt(text, text.length)?.kind).toBe("typst")
    expect(typstNameAt(text, text.length)?.name).toBe("bar.v.t")
  })

  it("does not let an empty $$ in prose swallow the rest of the line or document", () => {
    const line = "*  همچنین به دلیل وجود $(\\varnothing + R\\varnothing)^*$ می تواند هر تعداد $B$ بیاید و سپس یک $R\\varnothing$ بیاید و در نهایت بینهایت بار $$ می‌آید، دنباله نامتناهی بدون $D$ دقیقاً متعلق به $R\\varnothing = W$ است."
    const regions = mathRegions(line)
    expect(regions.map((region) => line.slice(region.innerFrom, region.innerTo))).toEqual([
      "(\\varnothing + R\\varnothing)^*",
      "B",
      "R\\varnothing",
      "D",
      "R\\varnothing = W",
    ])
    expect(regions.every((region) => region.closed)).toBe(true)

    const twoEmpty = "متن $$ اول و $D$ و $$ دوم\nخط بعد $E$"
    expect(mathRegions(twoEmpty).map((region) => twoEmpty.slice(region.innerFrom, region.innerTo))).toEqual(["D", "E"])

    const lineStartEmpty = "$$ می‌آید، بدون $D$ و $W$"
    expect(mathRegions(lineStartEmpty).map((region) => lineStartEmpty.slice(region.innerFrom, region.innerTo))).toEqual(["D", "W"])

    const emptyQuad = "متن $$$$ و $x$"
    expect(mathRegions(emptyQuad).map((region) => emptyQuad.slice(region.innerFrom, region.innerTo))).toEqual(["x"])
  })
})

describe("math syntax colors", () => {
  it("colors a typst equation by symbol, call, number and operator", () => {
    const text = "%% bar.v.triple + frac(1, 2) %%"
    const cls = (name: string) => mathMarks(text).find((mark) => text.slice(mark.from, mark.to) === name)?.cls
    expect(cls("%%")).toBe("cm-math-delim")
    expect(cls("bar.v.triple")).toBe("cm-math-sym")
    expect(cls("+")).toBe("cm-math-op")
    expect(cls("frac")).toBe("cm-math-fn")
    expect(cls("1")).toBe("cm-math-num")
  })

  it("colors a latex command", () => {
    const text = "$$\\frac{1}{2}$$"
    const cls = (name: string) => mathMarks(text).find((mark) => text.slice(mark.from, mark.to) === name)?.cls
    expect(cls("\\frac")).toBe("cm-math-cmd")
    expect(cls("1")).toBe("cm-math-num")
  })

  it("does not color a percent in prose", () => {
    expect(mathMarks("50% of it")).toEqual([])
  })

  it("ignores {% ... %} reactive expressions and unit=\"%\" while keeping real math inside #[ ]", () => {
    const text = [
      '<stat value="{% pct + \'%\' %}" label="A" />',
      '<slider unit="%" bind="tax" />',
      '{% if (show) #[',
      '  Formula $x^2$ stays math.',
      '] %}',
    ].join("\n")
    const regions = mathRegions(text)
    expect(regions).toHaveLength(1)
    expect(regions[0].kind).toBe("latex")
    expect(text.slice(regions[0].innerFrom, regions[0].innerTo)).toBe("x^2")
  })
})
