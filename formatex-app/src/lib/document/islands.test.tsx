// @vitest-environment happy-dom
import { act } from "react"
import fs from "node:fs"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { componentCatalog, type DocumentIR } from "@formatex/core"
import { hydrateIslands, NOTE_STORAGE_PREFIX, renderHtml, resetReactiveRuntimeForTests, unmountIslands } from "@formatex/html"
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
    resetReactiveRuntimeForTests()
    window.localStorage.clear()
    window.history.replaceState({}, "", "/docs/islands.html")
  })

  afterEach(async () => {
    await act(async () => {
      unmountIslands()
      await Promise.resolve()
    })
    resetReactiveRuntimeForTests()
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

  it("supports reactive state, per-variable persist flags, events, generic component wrappers, and loops", async () => {
    const localRoot = "C:/Users/medanaee/Documents/formatex-local-components-test/my-components"
    const loadPkg = (dir: string) => {
      const files = Object.fromEntries(fs.readdirSync(dir).map(file => [file, fs.readFileSync(path.join(dir, file), "utf8")]))
      if (files["manifest.toml"] && !/^\s*id\s*=/m.test(files["manifest.toml"])) {
        files["manifest.toml"] = `id = "test-${path.basename(dir)}"\n${files["manifest.toml"]}`
      }
      if (files["manifest.toml"] && !/^\s*prefix\s*=/m.test(files["manifest.toml"])) {
        files["manifest.toml"] = `prefix = ""\n${files["manifest.toml"]}`
      }
      return files
    }
    const catalog = componentCatalog({
      alert: loadPkg(path.resolve("../formatex-core/components/alert")),
      btn: loadPkg(path.join(localRoot, "btn")),
      segmented: loadPkg(path.join(localRoot, "segmented")),
      slider: loadPkg(path.join(localRoot, "slider")),
      toggle: loadPkg(path.join(localRoot, "toggle")),
      toast: loadPkg(path.join(localRoot, "toast")),
    })

    const input: DocumentIR = {
      version: 1,
      file: "reactive-test.md",
      tokens: {
        state: {
          initial: { count: 2, view: "Table", showDetails: true },
          persist: { count: true, view: false, showDetails: false },
          rules: {
            count: { type: "int", min: 0, max: 5, persist: true },
            view: { options: ["Table", "Chart", "Card"], persist: false },
            showDetails: { type: "bool", persist: false },
          },
        },
        vars: {},
      },
      settings: { dir: "ltr", title: "Reactive Test" },
      children: [
        { type: "component", name: "toast", key: "toast-1", at, props: { listen: "notify", duration: 0 }, children: [] },
        { type: "component", name: "slider", key: "slider-1", at, props: { bind: "count", min: 0, max: 5, label: "Count" }, children: [] },
        { type: "component", name: "segmented", key: "seg-1", at, props: { bind: "view", options: "Table, Chart, Card" }, children: [] },
        { type: "component", name: "toggle", key: "tog-1", at, props: { variant: "checkbox", bind: "showDetails", label: "Show Details" }, children: [] },
        {
          type: "component",
          name: "btn",
          key: "btn-inc",
          at,
          props: {
            label: "Increment",
            onclick: "{% () => { set('count', count + 1); emit('color-picked', 'rose'); emit('notify', 'Updated!'); } %}",
          },
          children: [],
        },
        {
          type: "component",
          name: "alert",
          key: "alert-1",
          at,
          props: {
            icon: "{% view === 'Chart' ? 'chart-bar' : 'table' %}",
            color: "{% on('color-picked', (payload, prev) => payload === 'rose' ? 'red' : payload) ?? 'blue' %}",
          },
          children: [{ type: "paragraph", key: "bp1", at, children: [{ type: "text", key: "bt1", at, value: "Inside alert" }] }],
        },
        {
          type: "reactive",
          key: "rt-1",
          at,
          props: { _block: true },
          value: JSON.stringify({
            code: "if (!showDetails) { __emit(__slot(0, [])); } else { for (let i = 1; i <= count; i++) { __emit(__slot(1, [(i)])); } }",
            block: true,
            slots: [{ inline: true }, { inline: true }],
          }),
          children: [
            { type: "group", key: "sg-0", at, children: [{ type: "text", key: "st-0", at, value: "Hidden details" }] },
            {
              type: "group",
              key: "sg-1",
              at,
              children: [
                { type: "text", key: "st-1", at, value: "Row " },
                { type: "slotHole", key: "sh-0", at, value: "0" },
                { type: "text", key: "st-2", at, value: ";" },
              ],
            },
          ],
        },
      ],
    }

    const html = await renderHtml(input, { html: { ...DEFAULT_HTML_OPTIONS, toolbar: false, outline: false, progress: false }, ...catalog })
    const docHash = /<meta name="fx-doc-id" content="([^"]+)"/.exec(html)?.[1]
    expect(docHash).toBeTruthy()
    expect(html).toContain("Row 1;")
    expect(html).toContain("Row 2;")

    mountRenderedHtml(html)

    // Initial state: blue alert (default fallback for on('color-picked')), Table icon, 2 rows
    const alertEl = () => document.querySelector<HTMLElement>(".fx-alert")!
    const alertIcon = () => document.querySelector(".fx-alert .fx-alert-icon")?.innerHTML ?? ""
    const alertPaint = () => alertEl().style.getPropertyValue("--fx-paint")
    expect(alertEl().className).not.toContain("fx-tint-muted")
    expect(alertPaint()).toBe("#3b82f6")
    const initialIconHtml = alertIcon()

    // Click Increment -> count=3 (persisted), alert color becomes red (via 'rose' -> 'red'), toast displays 'Updated!'
    const incBtn = Array.from(document.querySelectorAll<HTMLButtonElement>("button.lc-btn")).find(b => b.textContent?.includes("Increment"))!
    act(() => { incBtn.click() })

    expect(document.body.textContent).toContain("Row 3;")
    expect(document.querySelector(".lc-toast-msg")?.textContent).toBe("Updated!")
    expect(alertPaint()).toBe("#ef4444")

    // Click segmented option 'Chart' (non-persisted) -> dynamic icon updates cleanly
    const chartTab = Array.from(document.querySelectorAll<HTMLButtonElement>(".lc-seg-btn")).find(b => b.textContent?.includes("Chart"))!
    act(() => { chartTab.click() })
    expect(alertIcon()).not.toBe(initialIconHtml)

    // Click toggle to hide details
    const toggleEl = document.querySelector<HTMLElement>(".lc-toggle")!
    act(() => { toggleEl.click() })
    expect(document.body.textContent).toContain("Hidden details")
    expect(document.body.textContent).not.toContain("Row 1;")

    // Only count (persist: true) is saved in localStorage; view & showDetails (persist: false) are NOT persisted
    const savedRaw = window.localStorage.getItem(`fx-state:v1:${docHash}`) ?? ""
    const saved = JSON.parse(savedRaw) as Record<string, unknown>
    expect(saved.count).toBe(3)
    expect(saved.view).toBeUndefined()
    expect(saved.showDetails).toBeUndefined()

    // Simulate full browser reload of a copied HTML file: count restores 3 (persisted), while view resets to Table and showDetails resets to true
    act(() => { unmountIslands() })
    resetReactiveRuntimeForTests()
    window.history.replaceState({}, "", "/copied/reactive-copy.html")
    mountRenderedHtml(html)
    expect(alertIcon()).toBe(initialIconHtml)
    expect(document.body.textContent).toContain("Row 3;")
  })

  it("renders inline bold around {% %} without splitting <p> and works safely in opaque preview iframe without localStorage", async () => {
    const localRoot = "C:/Users/medanaee/Documents/formatex-local-components-test/my-components"
    const loadPkg = (dir: string) => {
      const files = Object.fromEntries(fs.readdirSync(dir).map(file => [file, fs.readFileSync(path.join(dir, file), "utf8")]))
      if (files["manifest.toml"] && !/^\s*id\s*=/m.test(files["manifest.toml"])) {
        files["manifest.toml"] = `id = "test-${path.basename(dir)}"\n${files["manifest.toml"]}`
      }
      if (files["manifest.toml"] && !/^\s*prefix\s*=/m.test(files["manifest.toml"])) {
        files["manifest.toml"] = `prefix = ""\n${files["manifest.toml"]}`
      }
      return files
    }
    const catalog = componentCatalog({
      alert: loadPkg(path.resolve("../formatex-core/components/alert")),
      btn: loadPkg(path.join(localRoot, "btn")),
    })
    const input: DocumentIR = {
      version: 1,
      file: "inline-bold.md",
      tokens: {
        state: {
          initial: { view: "کارت", count: 4, activeColor: "blue" },
          persist: { view: false, count: true, activeColor: false },
          rules: { view: { type: "enum", options: ["جدول", "کارت"] }, count: { type: "int", min: 0, max: 10, persist: true } },
        },
        vars: {},
      },
      settings: { dir: "rtl" },
      children: [
        {
          type: "component",
          name: "btn",
          key: "btn-color",
          at,
          props: { label: "بنفش", onclick: "{% () => emit('color-picked', 'purple') %}" },
          children: [],
        },
        {
          type: "component",
          name: "alert",
          key: "alert-inline",
          at,
          props: { color: "{% on('color-picked', (p) => p) ?? activeColor %}" },
          children: [
            {
              type: "paragraph",
              key: "p-inline",
              at,
              children: [
                {
                  type: "strong",
                  key: "strong-inline",
                  at,
                  children: [
                    { type: "text", key: "t-a", at, value: "نمای فعلی: " },
                    {
                      type: "reactive",
                      key: "rt-view",
                      at,
                      props: { _block: false },
                      value: JSON.stringify({ code: "view", block: false, slots: [] }),
                      children: [],
                    },
                    { type: "text", key: "t-b", at, value: " | رنگ: " },
                    {
                      type: "reactive",
                      key: "rt-color",
                      at,
                      props: { _block: false },
                      value: JSON.stringify({ code: "on('color-picked', (p) => p) ?? activeColor", block: false, slots: [] }),
                      children: [],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    }

    const html = await renderHtml(input, { html: { ...DEFAULT_HTML_OPTIONS, toolbar: false, outline: false, progress: false }, ...catalog })
    // Inline reactive SSR markup must never wrap inside <div> inside <p>/<strong>
    expect(html).not.toMatch(/<strong[^>]*>[\s\S]*?<div/)

    // Simulate sandbox="allow-scripts" iframe where reading window.localStorage throws SecurityError
    const origLs = Object.getOwnPropertyDescriptor(window, "localStorage")
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() { throw new DOMException("Access is denied", "SecurityError") },
    })
    ;(window as unknown as Record<string, unknown>).__fxPreviewToken = "preview-tok-1"

    try {
      mountRenderedHtml(html)
      const strongText = () => document.querySelector(".fx-alert strong")?.textContent ?? ""
      expect(strongText()).toBe("نمای فعلی: کارت | رنگ: blue")

      const purpleBtn = Array.from(document.querySelectorAll<HTMLButtonElement>("button.lc-btn")).find(b => b.textContent?.includes("بنفش"))!
      act(() => { purpleBtn.click() })
      // Must replace cleanly with "purple" without duplicating "blue"
      expect(strongText()).toBe("نمای فعلی: کارت | رنگ: purple")
    } finally {
      delete (window as unknown as Record<string, unknown>).__fxPreviewToken
      delete (window as unknown as Record<string, unknown>).__fxReactiveState
      if (origLs) Object.defineProperty(window, "localStorage", origLs)
    }
  })

  it("isolates nested ReactiveSlot holes/components across state re-renders and renders code() inline code", async () => {
    const localRoot = "C:/Users/medanaee/Documents/formatex-local-components-test/my-components"
    const loadPkg = (dir: string) => {
      const files = Object.fromEntries(fs.readdirSync(dir).map(file => [file, fs.readFileSync(path.join(dir, file), "utf8")]))
      if (files["manifest.toml"] && !/^\s*id\s*=/m.test(files["manifest.toml"])) {
        files["manifest.toml"] = `id = "test-${path.basename(dir)}"\n${files["manifest.toml"]}`
      }
      if (files["manifest.toml"] && !/^\s*prefix\s*=/m.test(files["manifest.toml"])) {
        files["manifest.toml"] = `prefix = ""\n${files["manifest.toml"]}`
      }
      return files
    }
    const catalog = componentCatalog({
      btn: loadPkg(path.join(localRoot, "btn")),
    })
    const input: DocumentIR = {
      version: 1,
      file: "nested-slots.md",
      tokens: {
        state: {
          initial: { count: 2, activeColor: "blue", view: "کارت", tags: ["واکنش‌گرا", "لوکال"] },
          persist: { count: false, activeColor: false, view: false, tags: false },
          rules: { count: { type: "int", min: 0, max: 10 } },
        },
        vars: {},
      },
      settings: { dir: "rtl" },
      children: [
        {
          type: "component",
          name: "btn",
          key: "btn-color-red",
          at,
          props: { label: "قرمز", onclick: "{% () => { set('activeColor', 'red'); set('count', 3); } %}" },
          children: [],
        },
        {
          type: "reactive",
          key: "outer-loop",
          at,
          props: { _block: true },
          value: JSON.stringify({
            code: "if (count === 0) { __emit(__slot(0, [])); } else { __emit(__slot(1, [(view), (count), (() => { const __out = []; const __emit = (v) => { if (Array.isArray(v)) { for (const x of v) __emit(x); } else if (v !== null && v !== undefined && v !== false) { __out.push(v); } }; for (let i = 1; i <= count; i++) { __emit(__slot(2, [(i), ('اعلان ردیف ' + i), (() => emit('notify', 'row ' + i))])); } return __out; })()])); }",
            block: true,
            slots: [
              { markdown: "خالی", inline: true, holes: [] },
              { markdown: "نما: <!--fx-hole:0--> (<!--fx-hole:1-->)\n\n<!--fx-hole:2-->", inline: false, holes: [] },
              { markdown: "- ردیف <!--fx-hole:0-->", inline: false, holes: [] },
            ],
          }),
          children: [
            { type: "group", key: "g0", at, children: [{ type: "text", key: "g0t", at, value: "خالی" }] },
            {
              type: "group",
              key: "g1",
              at,
              children: [
                {
                  type: "paragraph",
                  key: "g1p",
                  at,
                  children: [
                    { type: "text", key: "g1t0", at, value: "نما: " },
                    { type: "slotHole", key: "g1h0", at, value: "0" },
                    { type: "text", key: "g1t1", at, value: " (" },
                    { type: "slotHole", key: "g1h1", at, value: "1" },
                    { type: "text", key: "g1t2", at, value: ")" },
                  ],
                },
                { type: "slotHole", key: "g1h2", at, value: "2" },
              ],
            },
            {
              type: "group",
              key: "g2",
              at,
              children: [
                {
                  type: "list",
                  key: "g2l",
                  at,
                  ordered: false,
                  children: [
                    {
                      type: "listItem",
                      key: "g2li",
                      at,
                      children: [
                        { type: "text", key: "g2lt", at, value: "ردیف " },
                        { type: "slotHole", key: "g2h0", at, value: "0" },
                        { type: "text", key: "g2sp", at, value: " " },
                        {
                          type: "component",
                          name: "btn",
                          key: "nested-row-btn",
                          at,
                          props: { label: "__fx_hole:1", onclick: "__fx_hole:2" },
                          children: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          type: "reactive",
          key: "tags-loop",
          at,
          props: { _block: true },
          value: JSON.stringify({
            code: "tags.map((tag, idx) => __slot(0, [(idx + 1), (code(tag))]))",
            block: true,
            slots: [{ markdown: "1. برچسب <!--fx-hole:0-->: <!--fx-hole:1-->", inline: false, holes: [] }],
          }),
          children: [
            {
              type: "group",
              key: "tg0",
              at,
              children: [
                {
                  type: "list",
                  key: "tgl",
                  at,
                  ordered: true,
                  children: [
                    {
                      type: "listItem",
                      key: "tgli",
                      at,
                      children: [
                        { type: "text", key: "tgt", at, value: "برچسب " },
                        { type: "slotHole", key: "tgh0", at, value: "0" },
                        { type: "text", key: "tgc", at, value: ": " },
                        { type: "slotHole", key: "tgh1", at, value: "1" },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    }

    const html = await renderHtml(input, { html: { ...DEFAULT_HTML_OPTIONS, toolbar: false, outline: false, progress: false }, ...catalog })
    mountRenderedHtml(html)

    const rowButtons = () => Array.from(document.querySelectorAll<HTMLButtonElement>("button.lc-btn")).map(b => b.textContent?.trim())
    expect(rowButtons()).toEqual(["قرمز", "اعلان ردیف 1", "اعلان ردیف 2"])
    expect(Array.from(document.querySelectorAll("code.fx-inline-code")).map(c => c.textContent)).toEqual(["واکنش‌گرا", "لوکال"])

    const redBtn = Array.from(document.querySelectorAll<HTMLButtonElement>("button.lc-btn")).find(b => b.textContent?.includes("قرمز"))!
    act(() => { redBtn.click() })

    expect(document.body.textContent).not.toContain("[object Object]")
    expect(rowButtons()).toEqual(["قرمز", "اعلان ردیف 1", "اعلان ردیف 2", "اعلان ردیف 3"])
    expect(Array.from(document.querySelectorAll("code.fx-inline-code")).map(c => c.textContent)).toEqual(["واکنش‌گرا", "لوکال"])
  })

  it("evaluates reactive {% %} props on scoped child components such as <accitem> inside <accordion>", async () => {
    const localRoot = "C:/Users/medanaee/Documents/formatex-local-components-test/my-components"
    const loadPkg = (dir: string) => {
      const files = Object.fromEntries(fs.readdirSync(dir).map(file => [file, fs.readFileSync(path.join(dir, file), "utf8")]))
      if (files["manifest.toml"] && !/^\s*id\s*=/m.test(files["manifest.toml"])) {
        files["manifest.toml"] = `id = "test-${path.basename(dir)}"\n${files["manifest.toml"]}`
      }
      if (files["manifest.toml"] && !/^\s*prefix\s*=/m.test(files["manifest.toml"])) {
        files["manifest.toml"] = `prefix = ""\n${files["manifest.toml"]}`
      }
      return files
    }
    const catalog = componentCatalog({
      accordion: loadPkg(path.join(localRoot, "accordion")),
      btn: loadPkg(path.join(localRoot, "btn")),
    })
    const input: DocumentIR = {
      version: 1,
      file: "accordion-child-props.md",
      tokens: {
        state: {
          initial: { count: 3, activeColor: "blue" },
          persist: { count: false, activeColor: false },
          rules: { count: { type: "int", min: 0, max: 10 } },
        },
        vars: {},
      },
      settings: { dir: "rtl" },
      children: [
        {
          type: "component",
          name: "btn",
          key: "inc-btn",
          at,
          props: { label: "افزایش", onclick: "{% () => set('count', count + 1) %}" },
          children: [],
        },
        {
          type: "component",
          name: "accordion",
          key: "acc-root",
          at,
          props: { variant: "bordered", color: "{% activeColor %}" },
          children: [
            {
              type: "component",
              name: "accitem",
              key: "acc-1",
              at,
              props: { title: "پنل ۱", open: "true", icon: "sparkles", badge: "count = {% count %}" },
              children: [{ type: "paragraph", key: "p1", at, children: [{ type: "text", key: "t1", at, value: "محتوا" }] }],
            },
          ],
        },
      ],
    }

    const html = await renderHtml(input, { html: { ...DEFAULT_HTML_OPTIONS, toolbar: false, outline: false, progress: false }, ...catalog })
    const ssrDoc = new DOMParser().parseFromString(html, "text/html")
    expect(ssrDoc.querySelector(".lc-acc-badge")?.textContent).toBe("count = 3")

    mountRenderedHtml(html)
    expect(document.querySelector(".lc-acc-badge")?.textContent).toBe("count = 3")

    const incBtn = Array.from(document.querySelectorAll<HTMLButtonElement>("button.lc-btn")).find(b => b.textContent?.includes("افزایش"))!
    act(() => { incBtn.click() })
    expect(document.querySelector(".lc-acc-badge")?.textContent).toBe("count = 4")
  })

  it("pre-captures conditional <flashcard> children for client flips and keeps hidden <note> height non-collapsed", async () => {
    const coreRoot = path.resolve("../formatex-core/components")
    const loadCore = (name: string) => Object.fromEntries(fs.readdirSync(path.join(coreRoot, name)).map(file => [file, fs.readFileSync(path.join(coreRoot, name, file), "utf8")]))
    const catalog = componentCatalog({
      flashcard: loadCore("flashcard"),
      note: loadCore("note"),
      tabs: loadCore("tabs"),
    })
    const input: DocumentIR = {
      version: 1,
      file: "flashcard-and-note.md",
      tokens: { state: { initial: {}, persist: {}, rules: {} }, vars: {} },
      settings: { dir: "rtl" },
      children: [
        {
          type: "component",
          name: "flashcard",
          key: "fc-1",
          at,
          props: { front: "پرسش تستی", tag: "معماری" },
          children: [{ type: "paragraph", key: "fc-p", at, children: [{ type: "text", key: "fc-t", at, value: "پاسخ کامل پشت کارت" }] }],
        },
        {
          type: "component",
          name: "tabs",
          key: "t-root",
          at,
          props: {},
          children: [
            { type: "component", name: "tab", key: "t-1", at, props: { title: "اول" }, children: [{ type: "paragraph", key: "tp1", at, children: [{ type: "text", key: "tt1", at, value: "متن اول" }] }] },
            {
              type: "component",
              name: "tab",
              key: "t-2",
              at,
              props: { title: "یادداشت" },
              children: [{ type: "component", name: "note", key: "note-hidden", at, props: { id: "hidden-tab-note", rows: "4" }, children: [] }],
            },
          ],
        },
      ],
    }

    const html = await renderHtml(input, { html: { ...DEFAULT_HTML_OPTIONS, toolbar: false, outline: false, progress: false }, ...catalog })
    mountRenderedHtml(html)

    const fcBtn = document.querySelector<HTMLButtonElement>("button.lc-fc-surface")!
    expect(document.querySelector(".lc-fc-back-wrap")).toBeNull()
    act(() => { fcBtn.click() })
    expect(document.querySelector(".lc-fc-back-wrap")?.textContent).toContain("پاسخ کامل پشت کارت")

    const noteArea = document.querySelector<HTMLTextAreaElement>("textarea.fx-note-input")!
    expect(noteArea.style.height).not.toBe("0px")
    expect(noteArea.style.minHeight).toContain("calc(4 * 1.6em")
  })

  it("renders <inputbox> and <textbox> with bind, type/regex filtering, numeric bounds and validation", async () => {
    const coreRoot = path.resolve("../formatex-core/components")
    const loadCore = (name: string) => Object.fromEntries(fs.readdirSync(path.join(coreRoot, name)).map(file => [file, fs.readFileSync(path.join(coreRoot, name, file), "utf8")]))
    const catalog = componentCatalog({
      inputbox: loadCore("inputbox"),
      textbox: loadCore("textbox"),
    })
    const input: DocumentIR = {
      version: 1,
      file: "fields-demo.md",
      tokens: {
        state: {
          initial: { grade: "", pinCode: "", bio: "" },
          persist: { grade: false, pinCode: false, bio: false },
          rules: {
            grade: { type: "string" },
            pinCode: { type: "string" },
            bio: { type: "string" },
          },
        },
        vars: {},
      },
      settings: { dir: "rtl" },
      children: [
        {
          type: "component",
          name: "inputbox",
          key: "in-grade",
          at,
          props: { bind: "grade", label: "نمره", type: "number", min: "0", max: "20" },
          children: [],
        },
        {
          type: "component",
          name: "inputbox",
          key: "in-code",
          at,
          props: { bind: "pinCode", label: "کد", allow: "[A-Z0-9-]", pattern: "^[A-Z]{2}-\\d{2}$" },
          children: [],
        },
        {
          type: "component",
          name: "textbox",
          key: "tb-bio",
          at,
          props: { bind: "bio", label: "توضیح فارسی", type: "persian", "min-length": "5", "max-length": "50" },
          children: [],
        },
        {
          type: "paragraph",
          key: "p-out",
          at,
          children: [{
            type: "reactive",
            key: "r-out",
            at,
            value: JSON.stringify({ code: "`grade=${grade}|pin=${pinCode}|bio=${bio}`", block: false, slots: [] }),
          }],
        },
      ],
    }

    const html = await renderHtml(input, { html: { ...DEFAULT_HTML_OPTIONS, toolbar: false, outline: false, progress: false }, ...catalog })
    mountRenderedHtml(html)

    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>("input.fx-inputbox-control"))
    const gradeInput = inputs[0]
    const codeInput = inputs[1]
    const bioArea = document.querySelector<HTMLTextAreaElement>("textarea.fx-textbox-control")!

    const setNativeInput = (el: HTMLInputElement | HTMLTextAreaElement, next: string) => {
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, next)
      el.dispatchEvent(new Event("input", { bubbles: true }))
    }

    act(() => { setNativeInput(gradeInput, "25abc") })
    expect(gradeInput.value).toBe("25")
    expect(document.body.textContent).toContain("grade=25")
    expect(document.querySelector(".fx-field-err")?.textContent).toContain("۲۰")

    act(() => { setNativeInput(codeInput, "abCD-12!") })
    expect(codeInput.value).toBe("CD-12")
    expect(document.body.textContent).toContain("pin=CD-12")

    act(() => { setNativeInput(bioArea, "سلام دنیا ۱۲۳abc") })
    expect(bioArea.value).toBe("سلام دنیا ۱۲۳")
    expect(document.body.textContent).toContain("bio=سلام دنیا ۱۲۳")
  })

  it("hydrates and remounts <inputbox> nested inside <grid><item> within a conditional reactive block", async () => {
    const readPkg = (dir: string) =>
      Object.fromEntries(fs.readdirSync(dir).map(f => [f, fs.readFileSync(path.join(dir, f), "utf8")]))
    const catalog = componentCatalog({
      grid: readPkg(path.resolve("../formatex-core/components/grid")),
      inputbox: readPkg(path.resolve("../formatex-core/components/inputbox")),
      btn: readPkg(path.resolve("../formatex-core/components/btn")),
    })

    const input: DocumentIR = {
      version: 1,
      file: "main.md",
      tokens: {
        state: {
          initial: { enabled: true, mtu: "532" },
          persist: { enabled: false, mtu: false },
          rules: { enabled: { type: "bool" }, mtu: { type: "string" } },
        },
        vars: {},
      },
      settings: { dir: "rtl" },
      children: [
        {
          type: "component",
          name: "btn",
          key: "toggle-enabled",
          at,
          props: { label: "تغییر وضعیت", onclick: "{% () => set('enabled', !enabled) %}" },
          children: [],
        },
        {
          type: "reactive",
          key: "outer-cond",
          at,
          props: { _block: true },
          value: JSON.stringify({
            code: "if (enabled) { __emit(__slot(0, [(mtu)])); }",
            block: true,
            slots: [
              { markdown: "slot0", inline: false, holes: [] },
            ],
          }),
          children: [
            {
              type: "group",
              key: "g0",
              at,
              children: [
                {
                  type: "component",
                  name: "grid",
                  key: "lab-grid",
                  at,
                  props: { cols: "2" },
                  children: [
                    {
                      type: "component",
                      name: "item",
                      key: "lab-item",
                      at,
                      props: {},
                      children: [
                        {
                          type: "component",
                          name: "inputbox",
                          key: "mtu-in",
                          at,
                          props: { bind: "mtu", type: "int", label: "MTU" },
                          children: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  type: "component",
                  name: "btn",
                  key: "preset-mtu",
                  at,
                  props: { label: "تنظیم ۱500", onclick: "{% () => set('mtu', '1500') %}" },
                  children: [],
                },
                {
                  type: "paragraph",
                  key: "out-p",
                  at,
                  children: [{ type: "slotHole", key: "out-h", at, value: "0" }],
                },
              ],
            },
          ],
        },
      ],
    }

    const html = await renderHtml(input, { html: { ...DEFAULT_HTML_OPTIONS, toolbar: false, outline: false, progress: false }, ...catalog })
    mountRenderedHtml(html)

    const setNativeInput = (el: HTMLInputElement, next: string) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, next)
      el.dispatchEvent(new Event("input", { bubbles: true }))
    }

    const input1 = document.querySelector<HTMLInputElement>("input.fx-inputbox-control")!
    expect(input1.value).toBe("532")
    act(() => { setNativeInput(input1, "1200") })
    expect(document.body.textContent).toContain("1200")

    // External state mutation updates the nested <inputbox> value too
    const presetBtn = Array.from(document.querySelectorAll("button")).find(b => b.textContent?.includes("۱500"))!
    act(() => { presetBtn.click() })
    expect(input1.value).toBe("1500")

    // Toggle conditional reactive block off and back on, then verify remounted nested <inputbox> remains reactive
    const toggleBtn = Array.from(document.querySelectorAll("button")).find(b => b.textContent?.includes("تغییر وضعیت"))!
    await act(async () => {
      toggleBtn.click()
      await Promise.resolve()
    })
    expect(document.querySelector("input.fx-inputbox-control")).toBeNull()

    await act(async () => {
      toggleBtn.click()
      await Promise.resolve()
    })
    const input2 = document.querySelector<HTMLInputElement>("input.fx-inputbox-control")!
    expect(input2.value).toBe("1500")
    act(() => { setNativeInput(input2, "900") })
    expect(input2.value).toBe("900")
    expect(document.body.textContent).toContain("900")
  })

  it("propagates slotArgs into nested StaticSlot components/holes without leaking outer slotArgs across inner slot holes, parses JSON <segmented>, and accepts Persian diacritics", async () => {
    const readPkg = (dir: string) =>
      Object.fromEntries(fs.readdirSync(dir).map(f => [f, fs.readFileSync(path.join(dir, f), "utf8")]))
    const catalog = componentCatalog({
      grid: readPkg(path.resolve("../formatex-core/components/grid")),
      tabs: readPkg(path.resolve("../formatex-core/components/tabs")),
      stat: readPkg(path.resolve("../formatex-core/components/stat")),
      pill: readPkg(path.resolve("../formatex-core/components/pill")),
      segmented: readPkg(path.resolve("../formatex-core/components/segmented")),
      textbox: readPkg(path.resolve("../formatex-core/components/textbox")),
    })

    const input: DocumentIR = {
      version: 1,
      file: "main.md",
      tokens: {
        state: {
          initial: { tab: "همه", bio: "لطفاً نمونهٔ متن را بخوانید." },
          persist: { tab: false, bio: false },
          rules: { tab: { type: "string" }, bio: { type: "string" } },
        },
        vars: {},
      },
      settings: { dir: "rtl" },
      children: [
        {
          type: "component",
          name: "segmented",
          key: "seg-1",
          at,
          props: { bind: "tab", options: '["همه","جزئیات"]' },
          children: [],
        },
        {
          type: "reactive",
          key: "outer-tab-if",
          at,
          props: { _block: true },
          value: JSON.stringify({
            code: "if (tab === 'همه') { __emit(__slot(0, [(bio), (() => { const len = String(bio).length; return [__slot(1, [(len)])]; })()])); }",
            block: true,
            slots: [
              { markdown: "slot0", inline: false, holes: [] },
              { markdown: "slot1", inline: false, holes: [] },
            ],
          }),
          children: [
            {
              type: "group",
              key: "g0",
              at,
              children: [
                {
                  type: "component",
                  name: "tabs",
                  key: "tabs-outer",
                  at,
                  props: {},
                  children: [
                    {
                      type: "component",
                      name: "tab",
                      key: "tab-1",
                      at,
                      props: { title: "اصلی" },
                      children: [
                        {
                          type: "component",
                          name: "textbox",
                          key: "tb-persian",
                          at,
                          props: { bind: "bio", type: "persian" },
                          children: [],
                        },
                        { type: "slotHole", key: "inner-hole", at, value: "1" },
                      ],
                    },
                    {
                      type: "component",
                      name: "tab",
                      key: "tab-2",
                      at,
                      props: { title: "آینه" },
                      children: [
                        {
                          type: "component",
                          name: "pill",
                          key: "pill-mirror",
                          at,
                          props: { color: "teal" },
                          children: [{ type: "slotHole", key: "pill-hole", at, value: "0" }],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              type: "group",
              key: "g1",
              at,
              children: [
                {
                  type: "component",
                  name: "stat",
                  key: "stat-len",
                  at,
                  props: { value: "__fx_hole:0", label: "طول متن" },
                  children: [],
                },
              ],
            },
          ],
        },
      ],
    }

    const html = await renderHtml(input, { html: { ...DEFAULT_HTML_OPTIONS, toolbar: false, outline: false, progress: false }, ...catalog })
    mountRenderedHtml(html)

    // <segmented> parses JSON array options cleanly without stray quotes or brackets
    const segButtons = Array.from(document.querySelectorAll<HTMLButtonElement>(".lc-seg-btn"))
    expect(segButtons.map(b => b.textContent)).toEqual(["همه", "جزئیات"])

    // Persian combining marks (لطفاً / نمونهٔ) validate without error
    const ta = document.querySelector<HTMLTextAreaElement>("textarea.fx-textbox-control")!
    expect(ta.getAttribute("aria-invalid")).toBe("false")
    expect(document.querySelector(".lc-stat-value")?.textContent).toBe(String("لطفاً نمونهٔ متن را بخوانید.".length))
    expect(document.querySelector(".lc-pill")?.textContent).toContain("لطفاً نمونهٔ متن را بخوانید.")

    // Typing updates inner <stat> cleanly and never leaks outer slotArgs[0] (the string) onto <stat>
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(ta, "سلام دنیا")
      ta.dispatchEvent(new Event("input", { bubbles: true }))
      await Promise.resolve()
    })
    expect(document.querySelector(".lc-stat-value")?.textContent).toBe("9")
    expect(document.querySelector(".lc-pill")?.textContent).toContain("سلام دنیا")
  })

  it("forces inline <span> reactive islands inside <p> and inline <pill> even when parser marks inner reactive block=true", async () => {
    const readPkg = (dir: string) =>
      Object.fromEntries(fs.readdirSync(dir).map(f => [f, fs.readFileSync(path.join(dir, f), "utf8")]))
    const catalog = componentCatalog({
      pill: readPkg(path.resolve("../formatex-core/components/pill")),
    })
    const input: DocumentIR = {
      version: 1,
      file: "main.md",
      tokens: {
        state: {
          initial: { approved: false, hexColor: "#0ea5e9" },
          persist: { approved: false, hexColor: false },
          rules: { approved: { type: "bool" }, hexColor: { type: "string" } },
        },
        vars: {},
      },
      settings: { dir: "rtl" },
      children: [
        {
          type: "paragraph",
          key: "p-pill",
          at,
          children: [
            { type: "text", key: "t1", at, value: "وضعیت ترکیبی درون جمله: " },
            {
              type: "component",
              name: "pill",
              key: "pill-status",
              at,
              props: {
                color: "{% approved ? 'green' : 'amber' %}",
                icon: "{% approved ? 'check' : 'clock' %}",
              },
              children: [
                {
                  type: "reactive",
                  key: "rx-pill-body",
                  at,
                  props: { _block: true },
                  // Parser marks a lone reactive body inside <pill>...</pill> as block: true
                  value: JSON.stringify({ code: "approved ? 'نهایی' : 'پیش‌نویس'", block: true, slots: [] }),
                  children: [],
                },
              ],
            },
            { type: "text", key: "t2", at, value: " و رنگ هگز: " },
            {
              type: "component",
              name: "pill",
              key: "pill-hex",
              at,
              props: { color: "{% hexColor %}", icon: "brush" },
              children: [
                {
                  type: "reactive",
                  key: "rx-hex-body",
                  at,
                  props: { _block: true },
                  value: JSON.stringify({ code: "hexColor", block: true, slots: [] }),
                  children: [],
                },
              ],
            },
          ],
        },
      ],
    }

    const html = await renderHtml(input, { html: { ...DEFAULT_HTML_OPTIONS, toolbar: false, outline: false, progress: false }, ...catalog })
    expect(html).not.toMatch(/<div[^>]*data-fx-island="__reactive"/)
    mountRenderedHtml(html)

    const paragraphs = Array.from(document.querySelectorAll("p"))
    expect(paragraphs).toHaveLength(1)
    const pText = paragraphs[0].textContent ?? ""
    expect(pText.match(/پیش‌نویس/g)?.length).toBe(1)
    expect(pText.match(/#0ea5e9/g)?.length).toBe(1)
    const pills = Array.from(document.querySelectorAll(".lc-pill"))
    expect(pills).toHaveLength(2)
    expect(pills[0].textContent).toContain("پیش‌نویس")
    expect(pills[1].textContent).toContain("#0ea5e9")
  })

  it("compiles and hydrates inline <react> TSX components with useState, custom props, style={{}}, useDocState, and shorthand JSX", async () => {
    const readPkg = (dir: string) =>
      Object.fromEntries(fs.readdirSync(dir).map(f => [f, fs.readFileSync(path.join(dir, f), "utf8")]))
    const catalog = componentCatalog({
      react: readPkg(path.resolve("../formatex-core/components/react")),
    })
    const input: DocumentIR = {
      version: 1,
      file: "react-tag.md",
      tokens: {
        state: {
          initial: { shared: 10 },
          persist: { shared: false },
          rules: { shared: { type: "int" } },
        },
        vars: {},
      },
      settings: { dir: "ltr" },
      children: [
        {
          type: "component",
          name: "react",
          key: "rx-counter",
          at,
          props: { start: "5", label: "Score" },
          value: `
import { useState } from "react"
import { useDocState } from "formatex"

export default function Counter({ start = 0, label = "Count" }: { start?: string | number; label?: string }) {
  const [n, setN] = useState(Number(start))
  const [shared, setShared] = useDocState<number>("shared", 0)
  return (
    <div style={{ display: "flex", gap: 8 }}>
      <button type="button" className="test-inc" onClick={() => { setN(v => v + 1); setShared(shared + 1) }}>
        {label}: {n} (shared={shared})
      </button>
    </div>
  )
}
`,
          children: [],
        },
        {
          type: "component",
          name: "react",
          key: "rx-short",
          at,
          props: { who: "Formatex" },
          value: `<span className="test-short">Hello {props.who}</span>`,
          children: [],
        },
      ],
    }

    const html = await renderHtml(input, { html: { ...DEFAULT_HTML_OPTIONS, toolbar: false, outline: false, progress: false }, ...catalog })
    mountRenderedHtml(html)

    const btn = document.querySelector<HTMLButtonElement>(".test-inc")!
    expect(btn).toBeTruthy()
    expect(btn.textContent).toContain("Score: 5 (shared=10)")
    expect(document.querySelector(".test-short")?.textContent).toBe("Hello Formatex")

    await act(async () => {
      btn.click()
      await Promise.resolve()
    })
    expect(btn.textContent).toContain("Score: 6 (shared=11)")
  })
})
