import { describe, expect, it } from "vitest"
import { complete, completeValue, maskCode, openTags, type CompletionEnv } from "./completion"
import { schema } from "./schema"

const env: CompletionEnv = { schema, language: "en", files: ["main.md", "images/ocean.svg", "images/a.png", "notes.txt"] }

/** Completes at the `|` in `text`. */
function at(text: string, override: Partial<CompletionEnv> = {}) {
  const pos = text.indexOf("|")
  const source = text.slice(0, pos) + text.slice(pos + 1)
  const result = complete(source, pos, { ...env, ...override })
  return result && { ...result, source, labels: result.options.map((o) => o.label) }
}

describe("tag names", () => {
  it("suggests the tags after a `<`", () => {
    const result = at("Hello <|")!
    expect(result.from).toBe(7)
    expect(result.labels).toEqual(expect.arrayContaining(["alert", "box", "img", "grid"]))
  })

  it("keeps the typed letters inside the replaced range", () => {
    const result = at("<ale|")!
    expect(result.source.slice(result.from, 4)).toBe("ale")
  })

  it("inserts the closing tag, and the required attributes", () => {
    const alert = at("<|")!.options.find((o) => o.label === "alert")!
    expect(alert.template).toBe("alert>${}</alert>")
    const img = at("<|")!.options.find((o) => o.label === "img")!
    expect(img.template).toBe('img src="${}">')
    const cite = at("<|")!.options.find((o) => o.label === "cite")!
    expect(cite.template).toContain('key="${}"')
  })

  it("does not repeat a `>` that is already there", () => {
    const alert = at("<al|>")!.options.find((o) => o.label === "alert")!
    expect(alert.template).toBe("alert")
  })

  it("describes the tag in the language of the interface", () => {
    expect(at("<|")!.options.find((o) => o.label === "alert")!.info).toBe("callout with icon")
    expect(at("<|", { language: "fa" })!.options.find((o) => o.label === "alert")!.info).toBe("هشدار با آیکون")
  })

  it("offers a scoped tag only inside its parent, and puts the parent's children first", () => {
    expect(at("<|")!.labels).not.toContain("item")
    expect(at("<grid cols=\"2\">\n<|")!.labels).toContain("item")
    // <grid> takes only <item>
    expect(at("<grid>\n<|")!.labels).toEqual(["item"])
    expect(at("<steps>\n<|")!.labels).toContain("step")
    expect(at("<steps>\n<|")!.labels).not.toContain("item")
  })

  it("offers only the child tags inside a tag that takes nothing else", () => {
    expect(at("<steps>\n<|")!.labels).toEqual(["step"])
    expect(at("<compare>\n<|")!.labels.sort()).toEqual(["cons", "pros"])
    expect(at("<chat>\n<|")!.labels.sort()).toEqual(["ai", "user"])
    expect(at("<grid>\n<|")!.labels).toEqual(["item"])
  })

  it("still offers everything inside a tag whose children are ordinary tags too", () => {
    const labels = at("<fig>\n<|")!.labels
    expect(labels).toEqual(expect.arrayContaining(["caption", "img", "alert", "box"]))
  })

  it("offers any tag inside a child of an exclusive tag, and a scoped tag nowhere else", () => {
    const inside = at("<steps>\n<step>\n<|")!.labels
    expect(inside).toEqual(expect.arrayContaining(["alert", "box", "img"]))
    expect(inside).not.toContain("step")
    expect(at("<box>\n<|")!.labels).not.toEqual(expect.arrayContaining(["step", "pros", "item"]))
  })

  it("stays silent after a closed tag and for a lone `<` in prose", () => {
    expect(at("<alert>x</alert> |")).toBeNull()
    expect(at("a < b|")).toBeNull()
  })
})

describe("attributes", () => {
  it("suggests the attributes of the tag", () => {
    const result = at("<alert |")!
    expect(result.labels).toEqual(expect.arrayContaining(["type", "color", "icon", "radius"]))
    expect(result.options.find((o) => o.label === "type")!.template).toBe('type="${}"')
  })

  it("leaves out the attributes already written", () => {
    const result = at('<alert type="info" |')!
    expect(result.labels).not.toContain("type")
    expect(result.labels).toContain("color")
  })

  it("completes a partly typed name", () => {
    const result = at('<alert ty|')!
    expect(result.source.slice(result.from)).toBe("ty")
  })

  it("puts the required attributes first", () => {
    const result = at("<img |")!
    expect(result.options.find((o) => o.label === "src")!.boost).toBeGreaterThan(0)
  })

  it("works across lines", () => {
    expect(at('<alert\n  type="tip"\n  |')!.labels).not.toContain("type")
  })

  it("separates shared, html.*, and typ.* attributes into domain tabs for dual-backend tags and omits tabs for HTML-only tags", () => {
    const sharedRes = at("<alert |")!
    expect(sharedRes.domainTabs).toBe("shared")
    expect(sharedRes.labels).toContain("color")
    expect(sharedRes.labels.some((l) => l.startsWith("html.") || l.startsWith("typ."))).toBe(false)

    const htmlRes = complete("<alert ", 7, { ...env, attrDomain: "html" })!
    expect(htmlRes.domainTabs).toBe("html")
    expect(htmlRes.options.map((o) => o.label)).toContain("html.color")
    expect(htmlRes.options.every((o) => o.label.startsWith("html."))).toBe(true)

    const typRes = complete("<alert ", 7, { ...env, attrDomain: "typ" })!
    expect(typRes.domainTabs).toBe("typ")
    expect(typRes.options.map((o) => o.label)).toContain("typ.color")
    expect(typRes.options.every((o) => o.label.startsWith("typ."))).toBe(true)

    // Typing `html.` or `typ.` auto-switches to that tab
    expect(at("<alert html.|")!.domainTabs).toBe("html")
    expect(at("<alert typ.|")!.domainTabs).toBe("typ")

    const tabsRes = at("<tabs |")!
    expect(tabsRes.domainTabs).toBeUndefined()
    expect(tabsRes.labels).toEqual(expect.arrayContaining(["variant", "color", "active", "full"]))
    expect(tabsRes.labels.some((l) => l.startsWith("html.") || l.startsWith("typ."))).toBe(false)

    const noteRes = at("<note |")!
    expect(noteRes.domainTabs).toBeUndefined()
    expect(noteRes.labels).toEqual(expect.arrayContaining(["id", "title", "color", "rows"]))
    expect(noteRes.labels.some((l) => l.startsWith("html.") || l.startsWith("typ."))).toBe(false)

    const customSchema = {
      ...schema,
      tags: {
        ...schema.tags,
        slider: {
          kind: "block" as const,
          htmlOnly: true,
          description: { en: "slider" },
          attrs: {
            color: { type: "color" as const },
            min: { type: "number" as const },
          },
        },
      },
    }
    const sliderLabels = at("<slider |", { schema: customSchema })!.labels
    expect(sliderLabels).toEqual(["color", "min"])
  })
})

describe("values", () => {
  it("suggests the values of an enum and closes the quote", () => {
    const result = at('<alert type="|')!
    expect(result.labels).toEqual(["note", "info", "tip", "success", "warning", "danger", "important"])
    expect(result.options[0].template).toBe('note"')
  })

  it("does not add a quote that is already there", () => {
    expect(at('<alert type="|">')!.options[0].template).toBe("note")
  })

  it("suggests true and false for a boolean", () => {
    expect(at('<toc break="|')?.labels ?? at('<todo |')?.labels).toBeTruthy()
    const booleanTag = Object.entries(schema.tags).find(([, spec]) => Object.values(spec.attrs).some((a) => a.type === "bool"))!
    const [tag, spec] = booleanTag
    const attr = Object.entries(spec.attrs).find(([, a]) => a.type === "bool")![0]
    expect(at(`<${tag} ${attr}="|`)!.labels).toEqual(["true", "false"])
  })

  it("suggests the project's files for a path, images first for an image tag", () => {
    const result = at('<img src="|')!
    expect(result.labels).toEqual(expect.arrayContaining(["images/ocean.svg", "notes.txt"]))
    const boost = (label: string) => result.options.find((o) => o.label === label)!.boost
    expect(boost("images/a.png")).toBeGreaterThan(boost("notes.txt")!)
  })

  it("knows an unquoted value", () => {
    expect(at("<alert type=|")!.labels).toContain("warning")
  })

  it("suggests nothing for a free-text attribute", () => {
    expect(at('<alert icon="|')).toBeNull()
  })
})

describe("closing tags", () => {
  it("suggests the innermost open tag first", () => {
    const result = at("<box>\n<alert>\ntext\n</|")!
    expect(result.labels).toEqual(["alert", "box"])
  })

  it("skips tags that are already closed and void tags", () => {
    expect(at('<box><img src="a.png"><alert>x</alert>\n</|')!.labels).toEqual(["box"])
  })

  it("is silent when nothing is open", () => {
    expect(at("</|")).toBeNull()
  })
})

describe("option lines", () => {
  it("completes the options of a heading", () => {
    const result = at("## Summary {|")!
    expect(result.labels).toEqual(expect.arrayContaining(["numbering", "toc", "fill"]))
    expect(result.options.find((o) => o.label === "toc")!.template).toBe("toc=${}")
  })

  it("completes the options of a table from the `{...}` line above it", () => {
    const result = at("{|}\n| a | b |\n|---|---|\n")!
    expect(result.labels).toEqual(expect.arrayContaining(["width", "caption", "span"]))
  })

  it("completes the options of a list", () => {
    expect(at("{|\n- one\n- two")!.labels).toContain("numbers")
  })

  it("completes the values of an option", () => {
    const result = at("{width=|\n| a |\n")!
    expect(result.labels).toEqual(["auto", "full"])
  })

  it("leaves out the options already written", () => {
    expect(at("## T {fill=true |")!.labels).not.toContain("fill")
  })

  it("does not treat braces in prose or math as options", () => {
    expect(at("Some {|")).toBeNull()
    expect(at("$$ e^{|")).toBeNull()
  })
})

describe("code and front matter", () => {
  it("is silent in a fenced code block", () => {
    expect(at("```html\n<|")).toBeNull()
    expect(at("```\n<alert |")).toBeNull()
  })

  it("works again after the fence", () => {
    expect(at("```\ncode\n```\n<|")).not.toBeNull()
  })

  it("is silent in inline code", () => {
    expect(at("Use `<|")).toBeNull()
  })

  it("is silent in the front matter", () => {
    expect(at("---\ntitle: <|")).toBeNull()
    expect(at("---\ntitle: x\n---\n<|")).not.toBeNull()
  })
})

describe("helpers", () => {
  it("masks code but keeps offsets", () => {
    const text = "a `<x>` b\n```\n<y>\n```\n<z>"
    const masked = maskCode(text)
    expect(masked.length).toBe(text.length)
    expect(masked).not.toContain("<x>")
    expect(masked).not.toContain("<y>")
    expect(masked).toContain("<z>")
  })

  it("keeps the open tags in order", () => {
    expect(openTags("<box><alert>", 12, schema).map((t) => t.name)).toEqual(["box", "alert"])
    expect(openTags("<box><alert></alert>", 20, schema).map((t) => t.name)).toEqual(["box"])
  })
})

describe("switching a value that is already written", () => {
  const values = schema.tags.alert.attrs.type.values ?? []

  /** `completeValue` at the `|` in `text`. */
  function inside(text: string) {
    const pos = text.indexOf("|")
    const source = text.slice(0, pos) + text.slice(pos + 1)
    const result = completeValue(source, pos, env)
    return result && { ...result, source, labels: result.options.map((option) => option.label) }
  }

  it("offers every value of the attribute while the cursor is inside the one written, and replaces it whole", () => {
    for (const text of ['<alert type="wa|rning">x</alert>', '<alert type="|warning">x</alert>', '<alert type="warning|">x</alert>']) {
      const result = inside(text)!
      expect(result.labels).toEqual(expect.arrayContaining(values))
      expect(result.source.slice(result.from, result.to)).toBe("warning")
      // The quotes are already there: a choice is the bare value
      expect(result.options.every((option) => !option.template.includes('"'))).toBe(true)
    }
  })

  it("puts the value written now first", () => {
    const result = inside('<alert type="wa|rning">x</alert>')!
    const first = [...result.options].sort((a, b) => (b.boost ?? 0) - (a.boost ?? 0))[0]
    expect(first.label).toBe("warning")
  })

  it("is not for a value that is not closed, a tag it does not know, or the text outside a tag", () => {
    expect(inside('<alert type="wa|rning')).toBeNull()
    expect(inside('<nothing type="a|b">x</nothing>')).toBeNull()
    expect(inside('Text with "qu|ote" and <alert type="warning">x</alert>')).toBeNull()
    expect(inside('<alert type="warning">x|</alert>')).toBeNull()
  })

  it("does nothing inside code", () => {
    expect(inside('```\n<alert type="wa|rning">\n```')).toBeNull()
  })
})

describe("variables", () => {
  const doc = ["---", "vars:", "  year: 1405", "  audience: teacher", "var-types:", "  audience: [student, teacher, 'two words']", "---", ""].join("\n")

  it("names the variables after `{{`", () => {
    const result = at(`${doc}Term {{ ye|`)!
    expect(result.labels).toEqual(expect.arrayContaining(["year", "audience", "title", "PAGE"]))
    expect(result.source.slice(result.from, result.from + 2)).toBe("ye")
  })

  it("works in the value of an attribute and over several lines", () => {
    expect(at(`${doc}<alert title="{{ au|`)!.labels).toContain("audience")
    expect(at(`${doc}{{
  let x = 1
  if au|`)!.labels).toContain("audience")
  })

  it("offers the values a variable lists after `==`, quoted", () => {
    const result = at(`${doc}{{ audience == |`)!
    expect(result.labels).toEqual(["student", "teacher", "two words"])
    expect(result.options[0].template).toBe('"student"')
    const typing = at(`${doc}{{ audience != "te|`)!
    expect(typing.options[1].template).toBe('teacher"')
  })

  it("stays silent for a variable that lists no values, in code, after an escape and in the Markdown of a [ ]", () => {
    expect(at(`${doc}{{ year == |`)).toBeNull()
    expect(at(`${doc}\`{{ ye|\``)).toBeNull()
    expect(at(`${doc}\\{{ ye|`)).toBeNull()
    expect(at(`${doc}{{ if a [ <ale|`)!.labels).toContain("alert")
  })
})

describe("settings in expressions", () => {
  it("offers the settings as setting.name, and filters by the dot", () => {
    const labels = at("{{ setting.|")!.labels
    expect(labels).toEqual(expect.arrayContaining(["setting.theme", "setting.feel"]))
    expect(labels).not.toContain("setting.vars")
    expect(at("{{ s|")!.labels).toContain("setting.theme")
  })
})

describe("Tailwind classes in a tailwind attribute", () => {
  it("offers the classes the tag takes, for the word being typed", () => {
    const span = at('<span tailwind="px-2 bo|')!
    expect(span.labels).toEqual(expect.arrayContaining(["border", "border-2", "bg-red-500", "text-lg", "rounded-lg", "p-4"]))
    // A span takes no layout classes; a div takes all of them
    expect(span.labels).not.toContain("flex")
    expect(span.labels).not.toContain("w-1/2")
    const div = at('<div tailwind="fl|')!
    expect(div.labels).toEqual(expect.arrayContaining(["flex", "flex-col", "justify-between", "w-1/2", "mx-auto"]))
  })

  it("starts the replaced part at the word, and after a variant", () => {
    const plain = at('<span tailwind="px-2 bo|')!
    expect(plain.source.slice(plain.from)).toBe("bo")
    const variant = at('<span tailwind="dark:bg|')!
    expect(variant.source.slice(variant.from)).toBe("bg")
    expect(plain.labels).toContain("dark:")
    expect(variant.labels).not.toContain("dark:")
  })

  it("works in the braces of a span too", () => {
    const braces = at('A [text]{tailwind="ro|')!
    expect(braces.labels).toEqual(expect.arrayContaining(["rounded", "rounded-lg"]))
    expect(braces.labels).not.toContain("flex")
  })
})

describe("the counter tag", () => {
  it("is a void tag with its attributes from the schema", () => {
    const tag = at("<|")!.options.find((o) => o.label === "counter")!
    expect(tag.template).toContain('of="')
    expect(tag.template).not.toContain("</counter>")
    expect(at("<counter |")!.labels).toEqual(expect.arrayContaining(["of", "label", "format", "step", "set", "level", "hide"]))
  })

  it("suggests the number kinds for format", () => {
    expect(at('<counter of="ex" format="|')!.labels).toEqual(expect.arrayContaining(["rome", "abjad", "alefba"]))
  })
})

describe("typst math symbols", () => {
  it("suggests dotted symbol names inside %%", () => {
    const result = at("%% bar.v.t|")!
    const triple = result.options.find((option) => option.label === "bar.v.triple")!
    expect(triple.detail).toBe("⦀")
    expect(triple.kind).toBe("symbol")
    expect(result.source.slice(result.from)).toBe("bar.v.t")
  })

  it("suggests the same names in a tight inline equation and on the next line of a display equation", () => {
    expect(at("see %bar.v.tri|")!.labels).toContain("bar.v.triple")
    expect(at("%%\nbar.v.tri|\n%%")!.labels).toContain("bar.v.triple")
  })

  it("suggests inside an inline equation that has spaces", () => {
    const result = at("من %x - bar.v.|%")!
    expect(result.labels).toContain("bar.v.triple")
    expect(result.options.find((option) => option.label === "bar.v.triple")!.detail).toBe("⦀")
  })

  it("suggests math calls", () => {
    const frac = at("%% fra|")!.options.find((option) => option.label === "frac")!
    expect(frac.template).toBe("frac(${})")
  })

  it("stays quiet for percents that are not an equation, and inside LaTeX or code", () => {
    expect(at("50%|")).toBeNull()
    expect(at("width % x|")).toBeNull()
    expect(at("$$ bar.v.t|")).toBeNull()
    expect(at("```\n%% bar.v.t|\n```")).toBeNull()
    expect(at("`%bar.v.t|`")).toBeNull()
  })

  it("completes equation options after %%", () => {
    expect(at("%% x %% {|")!.labels.length).toBeGreaterThan(0)
    expect(at("%% x %%\n{|")!.labels.length).toBeGreaterThan(0)
  })
})

describe("stray characters in a tag", () => {
  it("does not loop on a lone quote, `>` or `=` where an attribute name should start", () => {
    // `<fig id="a" "> </fig>` (the name of an attribute deleted, its closing quote left) froze the editor
    for (const text of ['<fig id="aaa" "> </fig>', '<fig "', "<fig '", '<fig id="a" >', '<fig = x', '<fig id="a" "">']) {
      for (let pos = 0; pos <= text.length; pos++) {
        complete(text, pos, env)
        completeValue(text, pos, env)
      }
    }
  })
})
