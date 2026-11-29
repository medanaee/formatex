// @vitest-environment happy-dom
import { act } from "react"
import fs from "node:fs"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { componentCatalog, type DocumentIR } from "@formatex/core"
import { hydrateIslands, NOTE_STORAGE_PREFIX, renderHtml, unmountIslands } from "@formatex/html"
import { DEFAULT_HTML_OPTIONS } from "@/lib/projects/htmlConfig"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const at = { file: "main.md", line: 1, column: 1 }

function mountRenderedHtml(html: string) {
  const doc = new DOMParser().parseFromString(html, "text/html")
  document.body.innerHTML = doc.body.innerHTML
  act(() => {
    hydrateIslands(document)
  })
}

describe("Interactive React Islands in HTML output", () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.history.replaceState({}, "", "/docs/islands.html")
  })

  afterEach(() => {
    act(() => { unmountIslands() })
    document.body.innerHTML = ""
    window.localStorage.clear()
  })

  it("hydrates the HTML-only <tabs> component and switches panels on click and arrow keys", async () => {
    const tabsDir = path.resolve("../formatex-core/components/tabs")
    const files = Object.fromEntries(fs.readdirSync(tabsDir).map(file => [file, fs.readFileSync(path.join(tabsDir, file), "utf8")]))
    const catalog = componentCatalog({ tabs: files })
    expect(catalog.htmlOnly).toEqual(["tabs", "tab"])
    expect(catalog.interactive).toEqual(["tabs", "tab"])

    const input: DocumentIR = {
      version: 1,
      file: "main.md",
      tokens: {},
      settings: { dir: "ltr" },
      children: [
        {
          type: "component",
          name: "tabs",
          key: "tabs-1",
          at,
          props: { variant: "pill", active: 1 },
          children: [
            {
              type: "component",
              name: "tab",
              key: "tab-a",
              at,
              props: { title: "Overview" },
              children: [{ type: "paragraph", key: "pa", at, children: [{ type: "text", key: "ta", at, value: "First panel body" }] }],
            },
            {
              type: "component",
              name: "tab",
              key: "tab-b",
              at,
              props: { title: "Usage" },
              children: [{ type: "paragraph", key: "pb", at, children: [{ type: "text", key: "tb", at, value: "Second panel body" }] }],
            },
          ],
        },
      ],
    }

    const html = await renderHtml(input, { html: { ...DEFAULT_HTML_OPTIONS, toolbar: false, outline: false, progress: false }, ...catalog })
    expect(html).toContain('id="fx-islands-data"')
    expect(html).toContain('id="fx-island-modules"')
    mountRenderedHtml(html)

    const buttons = document.querySelectorAll<HTMLButtonElement>('[role="tab"]')
    const panels = document.querySelectorAll<HTMLElement>('[role="tabpanel"]')
    expect(buttons).toHaveLength(2)
    expect(buttons[0].getAttribute("aria-selected")).toBe("true")
    expect(panels[0].hidden).toBe(false)
    expect(panels[1].hidden).toBe(true)

    act(() => { buttons[1].click() })
    expect(buttons[0].getAttribute("aria-selected")).toBe("false")
    expect(buttons[1].getAttribute("aria-selected")).toBe("true")
    expect(panels[0].hidden).toBe(true)
    expect(panels[1].hidden).toBe(false)

    act(() => {
      buttons[1].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }))
    })
    expect(buttons[0].getAttribute("aria-selected")).toBe("true")
    expect(panels[0].hidden).toBe(false)
  })

  it("supports full-width tabs and card active-edge seam styling", async () => {
    const tabsDir = path.resolve("../formatex-core/components/tabs")
    const files = Object.fromEntries(fs.readdirSync(tabsDir).map(file => [file, fs.readFileSync(path.join(tabsDir, file), "utf8")]))
    const catalog = componentCatalog({ tabs: files })
    const input: DocumentIR = {
      version: 1,
      file: "main.md",
      tokens: {},
      settings: { dir: "ltr" },
      children: [
        {
          type: "component",
          name: "tabs",
          key: "tabs-full",
          at,
          props: { variant: "card", full: true, active: 1 },
          children: [
            { type: "component", name: "tab", key: "t1", at, props: { title: "A" }, children: [{ type: "paragraph", key: "p1", at, children: [{ type: "text", key: "tx1", at, value: "One" }] }] },
            { type: "component", name: "tab", key: "t2", at, props: { title: "B" }, children: [{ type: "paragraph", key: "p2", at, children: [{ type: "text", key: "tx2", at, value: "Two" }] }] },
          ],
        },
      ],
    }
    const html = await renderHtml(input, { html: { ...DEFAULT_HTML_OPTIONS, toolbar: false, outline: false, progress: false }, ...catalog })
    mountRenderedHtml(html)
    const section = document.querySelector<HTMLElement>("section.fx-tabs")!
    expect(section.classList.contains("fx-tabs-full")).toBe(true)
    expect(section.classList.contains("fx-tabs-card")).toBe(true)
    expect(section.dataset.activeEdge).toBe("start")
    const buttons = document.querySelectorAll<HTMLButtonElement>('[role="tab"]')
    act(() => { buttons[1].click() })
    expect(section.dataset.activeEdge).toBe("end")
  })

  it("hydrates arbitrary custom TSX components with useState and onClick", async () => {
    const source = `
      import { useState } from "react"
      export default function Counter({ node, context }) {
        const p = context.props(node)
        const [count, setCount] = useState(Number(p.start ?? 0))
        return (
          <div className="custom-counter">
            <span className="counter-value">{count}</span>
            <button type="button" className="counter-inc" onClick={() => setCount(c => c + 1)}>+</button>
            <div className="counter-body">{context.children(node)}</div>
          </div>
        )
      }
    `
    const input: DocumentIR = {
      version: 1,
      file: "main.md",
      tokens: {},
      settings: {},
      children: [
        {
          type: "component",
          name: "counter",
          key: "cnt-1",
          at,
          props: { start: 3 },
          children: [{ type: "paragraph", key: "pc", at, children: [{ type: "text", key: "tc", at, value: "Inner markdown" }] }],
        },
      ],
    }

    const html = await renderHtml(input, {
      html: { ...DEFAULT_HTML_OPTIONS, toolbar: false, outline: false, progress: false },
      components: { counter: source },
    })
    mountRenderedHtml(html)

    expect(document.querySelector(".counter-value")?.textContent).toBe("3")
    expect(document.querySelector(".counter-body")?.textContent).toContain("Inner markdown")

    const button = document.querySelector<HTMLButtonElement>(".counter-inc")!
    act(() => { button.click() })
    expect(document.querySelector(".counter-value")?.textContent).toBe("4")
  })

  it("persists built-in <note> edits in localStorage by unique docHash even across moved/copied paths", async () => {
    const noteDir = path.resolve("../formatex-core/components/note")
    const files = Object.fromEntries(fs.readdirSync(noteDir).map(file => [file, fs.readFileSync(path.join(noteDir, file), "utf8")]))
    const catalog = componentCatalog({ note: files })
    expect(catalog.htmlOnly).toEqual(["note"])
    expect(catalog.interactive).toEqual(["note"])

    const input: DocumentIR = {
      version: 1,
      file: "study-guide.md",
      tokens: {},
      settings: { dir: "ltr", title: "Physics 101" },
      children: [
        {
          type: "component",
          name: "note",
          key: "n-1",
          at,
          props: { id: "my-note", title: "My Note" },
          children: [{ type: "paragraph", key: "np", at, children: [{ type: "text", key: "nt", at, value: "Initial" }] }],
        },
      ],
    }

    window.history.replaceState({}, "", "/original/physics.html")
    const html = await renderHtml(input, { html: { ...DEFAULT_HTML_OPTIONS, toolbar: false, outline: false, progress: false }, ...catalog })
    const docHash = /<meta name="fx-doc-id" content="([^"]+)"/.exec(html)?.[1]
    expect(docHash).toBeTruthy()
    // Dynamic conditional icons (like rotate-left and check) must be advertised for Font Awesome subsetting
    const glyphs = /<meta name="fx-icon-glyphs" data-fa="([^"]+)"/.exec(html)?.[1] ?? ""
    expect(glyphs).toContain("\uf2ea")
    expect(glyphs).toContain("\uf00c")

    mountRenderedHtml(html)
    const textarea = document.querySelector<HTMLTextAreaElement>("textarea.fx-note-input")!
    expect(textarea.value).toBe("Initial")

    // Simulate user typing into the note
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")!.set!
      setter.call(textarea, "Updated study takeaway")
      textarea.dispatchEvent(new Event("input", { bubbles: true }))
    })
    expect(window.localStorage.getItem(`${NOTE_STORAGE_PREFIX}${docHash}`)).toContain("Updated study takeaway")

    // Simulate opening a copied/renamed copy of the same HTML file at a different path
    act(() => { unmountIslands() })
    window.history.replaceState({}, "", "/downloads/physics-copy.html")
    mountRenderedHtml(html)
    expect(document.querySelector<HTMLTextAreaElement>("textarea.fx-note-input")!.value).toBe("Updated study takeaway")
  })
})
