// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DocumentShell, FILE_STORAGE_PREFIX, GLOBAL_STORAGE_KEY, SCROLL_STORAGE_PREFIX, TASK_STORAGE_PREFIX, type ShellData } from "../../../../formatex-html/src/shell"
import { renderHtml } from "@formatex/html"
import { hydrateIslands, unmountIslands } from "../../../../formatex-html/src/islands"
import { documentStorageScope, NOTE_STORAGE_PREFIX } from "../../../../formatex-html/src/taskState"
import { DEFAULT_HTML_OPTIONS } from "@/lib/projects/htmlConfig"
import type { DocumentIR } from "@formatex/core"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const baseData = (overrides: Partial<ShellData> = {}): ShellData => ({
  language: "en",
  toolbar: true,
  outline: true,
  progress: true,
  zoom: 100,
  theme: "paper",
  feel: "formal",
  width: "standard",
  themes: {
    paper: { bg: "#ffffff", fg: "#111111", rule: "#dddddd", accent: "#2255cc", dark: false },
    dracula: { bg: "#282a36", fg: "#f8f8f2", rule: "#44475a", accent: "#bd93f9", dark: true },
    ocean: { bg: "#f0f7ff", fg: "#0b2545", rule: "#b8d4f0", accent: "#0077b6", dark: false },
  },
  feels: {
    formal: { radius: 0, latin: "Inter", persian: "Vazirmatn" },
    friendly: { radius: 14, latin: "Lexend", persian: "Pelak" },
  },
  headings: [],
  ...overrides,
})

function setPath(pathname: string) {
  window.history.replaceState({}, "", pathname)
}

function mount(data: ShellData, content = "<p>Hello</p>") {
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => { root.render(<DocumentShell data={data} content={content} />) })
  return {
    container,
    unmount: () => { act(() => { root.unmount() }); container.remove() },
  }
}

describe("DocumentShell per-file & global localStorage config", () => {
  beforeEach(() => {
    window.localStorage.clear()
    document.documentElement.removeAttribute("style")
    document.documentElement.removeAttribute("data-width")
    document.documentElement.removeAttribute("data-feel")
    document.documentElement.classList.remove("dark")
    setPath("/docs/file-a.html")
  })

  afterEach(() => {
    act(() => { unmountIslands() })
    document.body.innerHTML = ""
    window.localStorage.clear()
  })

  it("auto-saves per-file overrides separately by path and auto-applies them on load", () => {
    setPath("/docs/file-a.html")
    const viewA = mount(baseData())
    const larger = viewA.container.querySelector<HTMLButtonElement>('button[aria-label="Larger text"]')!
    act(() => { larger.click() })

    expect(window.localStorage.getItem(`${FILE_STORAGE_PREFIX}/docs/file-a.html`)).toContain('"zoom":"110"')
    expect(window.localStorage.getItem(`${FILE_STORAGE_PREFIX}/docs/file-b.html`)).toBeNull()
    viewA.unmount()

    // Opening file-b does NOT inherit file-a's override
    setPath("/docs/file-b.html")
    const viewB = mount(baseData())
    expect(viewB.container.querySelector<HTMLElement>("main.fx-doc")?.style.fontSize).toBe("100%")
    viewB.unmount()

    // Re-opening file-a immediately applies its own saved override
    setPath("/docs/file-a.html")
    const viewA2 = mount(baseData())
    expect(viewA2.container.querySelector<HTMLElement>("main.fx-doc")?.style.fontSize).toBe("110%")
    viewA2.unmount()
  })

  it("saves global config on button click, does not auto-apply it, and applies it only when Apply Global is clicked", () => {
    setPath("/docs/file-a.html")
    const viewA = mount(baseData())

    const applyBtnA = viewA.container.querySelector<HTMLButtonElement>('button[aria-label="Apply global settings"]')!
    expect(applyBtnA.disabled).toBe(true)

    const larger = viewA.container.querySelector<HTMLButtonElement>('button[aria-label="Larger text"]')!
    act(() => { larger.click(); larger.click() }) // 120%

    const saveGlobalBtn = viewA.container.querySelector<HTMLButtonElement>('button[aria-label="Save as global settings"]')!
    act(() => { saveGlobalBtn.click() })

    expect(window.localStorage.getItem(GLOBAL_STORAGE_KEY)).toContain('"zoom":"120"')
    expect(applyBtnA.disabled).toBe(false)
    viewA.unmount()

    // Opening file-b does NOT auto-apply global config
    setPath("/docs/file-b.html")
    const viewB = mount(baseData())
    expect(viewB.container.querySelector<HTMLElement>("main.fx-doc")?.style.fontSize).toBe("100%")

    // Clicking Apply Global applies global config and auto-saves it as file-b's per-file override
    const applyBtnB = viewB.container.querySelector<HTMLButtonElement>('button[aria-label="Apply global settings"]')!
    expect(applyBtnB.disabled).toBe(false)
    act(() => { applyBtnB.click() })

    expect(viewB.container.querySelector<HTMLElement>("main.fx-doc")?.style.fontSize).toBe("120%")
    expect(window.localStorage.getItem(`${FILE_STORAGE_PREFIX}/docs/file-b.html`)).toContain('"zoom":"120"')

    // Clicking Reset restores file-b's HTML defaults and clears file-b's override without wiping global config
    const resetBtnB = viewB.container.querySelector<HTMLButtonElement>('button[aria-label="Reset viewer settings"]')!
    act(() => { resetBtnB.click() })

    expect(viewB.container.querySelector<HTMLElement>("main.fx-doc")?.style.fontSize).toBe("100%")
    expect(window.localStorage.getItem(`${FILE_STORAGE_PREFIX}/docs/file-b.html`)).toBeNull()
    expect(window.localStorage.getItem(GLOBAL_STORAGE_KEY)).toContain('"zoom":"120"')
    viewB.unmount()
  })

  it("completely bypasses localStorage when toolbar is disabled", () => {
    setPath("/docs/no-toolbar.html")
    window.localStorage.setItem(`${FILE_STORAGE_PREFIX}/docs/no-toolbar.html`, JSON.stringify({ theme: "dracula", feel: "friendly", zoom: "150", outline: "false", width: "wide" }))
    window.localStorage.setItem(GLOBAL_STORAGE_KEY, JSON.stringify({ theme: "ocean", feel: "friendly", zoom: "140", outline: "false", width: "narrow" }))

    const view = mount(baseData({ toolbar: false, zoom: 100, theme: "paper", feel: "formal", width: "standard" }))
    expect(view.container.querySelector("nav.fx-toolbar")).toBeNull()
    expect(view.container.querySelector<HTMLElement>("main.fx-doc")?.style.fontSize).toBe("100%")
    expect(document.documentElement.dataset.width).toBe("standard")
    expect(document.documentElement.dataset.feel).toBe("formal")
    // Existing storage entries were neither read nor wiped
    expect(window.localStorage.getItem(`${FILE_STORAGE_PREFIX}/docs/no-toolbar.html`)).toContain('"zoom":"150"')
    expect(window.localStorage.getItem(GLOBAL_STORAGE_KEY)).toContain('"zoom":"140"')
    view.unmount()
  })

  it("toggles editable task checkboxes via React Island, updates progress live, persists in localStorage, and preserves state across HTML edits", async () => {
    setPath("/docs/tasks.html")
    const at = { file: "tasks.md", line: 1, column: 1 }
    const makeDoc = (prefix = false): DocumentIR => ({
      version: 1,
      file: "tasks.md",
      tokens: {},
      settings: { dir: "ltr" },
      children: [
        ...(prefix ? [{ type: "paragraph" as const, key: "intro-shifted", at, children: [{ type: "text" as const, key: "intro-t", at, value: "Inserted intro" }] }] : []),
        {
          type: "list",
          key: prefix ? "list-shifted" : "list-orig",
          at,
          ordered: false,
          props: { progress: true },
          children: [
            {
              type: "listItem",
              key: prefix ? "li-1-shifted" : "li-1-orig",
              at,
              checked: false,
              children: [{ type: "paragraph", key: prefix ? "p1-s" : "p1", at, children: [{ type: "text", key: prefix ? "t1-s" : "t1", at, value: "First" }] }],
            },
            {
              type: "listItem",
              key: prefix ? "li-2-shifted" : "li-2-orig",
              at,
              checked: false,
              children: [{ type: "paragraph", key: prefix ? "p2-s" : "p2", at, children: [{ type: "text", key: prefix ? "t2-s" : "t2", at, value: "Locked" }] }],
            },
          ],
        },
      ],
    })

    const renderAndMount = async (doc: DocumentIR) => {
      const html = await renderHtml(doc, { html: { ...DEFAULT_HTML_OPTIONS, toolbar: false, outline: false, progress: false } })
      const parsed = new DOMParser().parseFromString(html, "text/html")
      document.body.innerHTML = parsed.body.innerHTML
      act(() => { hydrateIslands(document) })
    }

    await renderAndMount(makeDoc(false))
    const firstBtn = document.querySelectorAll<HTMLButtonElement>("button.fx-checkbox")[0]!
    act(() => { firstBtn.click() })

    const firstId = document.querySelector<HTMLLIElement>("li.fx-task")!.dataset.taskId!
    expect(document.querySelector('li.fx-task')?.getAttribute("data-checked")).toBe("true")
    expect(firstBtn.getAttribute("aria-checked")).toBe("true")
    expect(document.querySelector(".fx-task-progress-text")?.textContent).toBe("1 of 2 (50%)")
    const docKey = documentStorageScope()
    expect(docKey.startsWith("fx-doc-")).toBe(true)
    expect(window.localStorage.getItem(`${TASK_STORAGE_PREFIX}${docKey}`)).toContain(`"${firstId}":true`)

    // Simulating copying the exported HTML file to a completely different URL path still preserves saved tasks via docHash
    setPath("/copied/backup-location/tasks-copy.html")
    act(() => { unmountIslands() })
    await renderAndMount(makeDoc(true))

    const remountedItems = document.querySelectorAll<HTMLLIElement>("li.fx-task")
    expect(remountedItems[0].dataset.taskId).toBe(firstId)
    expect(remountedItems[0].getAttribute("data-checked")).toBe("true")
    expect(remountedItems[1].getAttribute("data-checked")).toBe("false")
    expect(document.querySelector(".fx-task-progress-text")?.textContent).toBe("1 of 2 (50%)")
    expect(NOTE_STORAGE_PREFIX).toBe("fx-notes:v1:")
  })

  it("saves and restores per-file reading scroll position independently in localStorage", () => {
    const scrollToSpy = vi.spyOn(window, "scrollTo").mockImplementation(() => {})
    const origScrollHeight = Object.getOwnPropertyDescriptor(document.documentElement, "scrollHeight")
    Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: 2000 })
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 1000 })
    Object.defineProperty(window, "scrollY", { configurable: true, writable: true, value: 0 })

    try {
      setPath("/docs/book-a.html")
      const hostA = document.createElement("div")
      document.body.appendChild(hostA)
      const rootA = createRoot(hostA)
      act(() => { rootA.render(<DocumentShell data={baseData()} content="<p>Book A</p>" />) })

      // Simulate scrolling Book A and leaving the page
      ;(window as unknown as { scrollY: number }).scrollY = 420
      act(() => {
        window.dispatchEvent(new Event("scroll"))
        window.dispatchEvent(new Event("pagehide"))
      })
      const savedA = JSON.parse(window.localStorage.getItem(`${SCROLL_STORAGE_PREFIX}/docs/book-a.html`) ?? "null")
      expect(savedA).toEqual({ y: 420, p: 0.42 })
      act(() => { rootA.unmount() })

      // Opening a different file (/docs/book-b.html) must NOT inherit Book A's scroll position
      ;(window as unknown as { scrollY: number }).scrollY = 0
      scrollToSpy.mockClear()
      setPath("/docs/book-b.html")
      const hostB = document.createElement("div")
      document.body.appendChild(hostB)
      const rootB = createRoot(hostB)
      act(() => { rootB.render(<DocumentShell data={baseData()} content="<p>Book B</p>" />) })
      expect(scrollToSpy).not.toHaveBeenCalled()
      act(() => { rootB.unmount() })

      // Re-opening Book A restores its saved reading position
      ;(window as unknown as { scrollY: number }).scrollY = 0
      scrollToSpy.mockClear()
      setPath("/docs/book-a.html")
      const hostA2 = document.createElement("div")
      document.body.appendChild(hostA2)
      const rootA2 = createRoot(hostA2)
      act(() => { rootA2.render(<DocumentShell data={baseData()} content="<p>Book A</p>" />) })
      expect(scrollToSpy).toHaveBeenCalledWith({ top: 420, behavior: "instant" })
      act(() => { rootA2.unmount() })
    } finally {
      scrollToSpy.mockRestore()
      if (origScrollHeight) Object.defineProperty(document.documentElement, "scrollHeight", origScrollHeight)
    }
  })

  it("supports touch dragging, zoom controls, and close button on mobile Magnifier", () => {
    setPath("/docs/mobile-loupe.html")
    const host = document.createElement("div")
    document.body.appendChild(host)
    const root = createRoot(host)
    act(() => { root.render(<DocumentShell data={baseData({ magnifier: true })} content="<p>Hello magnifier</p>" />) })

    const toggleBtn = document.querySelector<HTMLButtonElement>('button[aria-label="Magnifier"]')!
    expect(toggleBtn).toBeTruthy()
    act(() => { toggleBtn.click() })

    const loupe = document.querySelector<HTMLDivElement>(".fx-loupe")!
    expect(loupe).toBeTruthy()

    // Switch into touch mode via touch pointerdown on the ring and drag smoothly
    const ring = loupe.querySelector<HTMLDivElement>(".fx-loupe-ring")!
    const makeTouch = (type: string, x: number, y: number, id = 1) =>
      new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: "touch", clientX: x, clientY: y })

    act(() => { ring.dispatchEvent(makeTouch("pointerdown", 180, 220)) })
    expect(loupe.classList.contains("is-touch")).toBe(true)
    expect(loupe.classList.contains("is-dragging")).toBe(true)

    act(() => { ring.dispatchEvent(makeTouch("pointermove", 240, 300)) })
    act(() => { ring.dispatchEvent(makeTouch("pointerup", 240, 300)) })
    expect(loupe.classList.contains("is-dragging")).toBe(false)

    // Touch zoom controls (+ / -) and close button work cleanly
    const valEl = loupe.querySelector<HTMLElement>(".fx-loupe-ctrl-val")!
    expect(valEl.textContent).toBe("2.0×")
    act(() => { loupe.querySelector<HTMLButtonElement>('button[aria-label="Zoom in"]')!.click() })
    expect(valEl.textContent).toBe("2.3×")
    act(() => { loupe.querySelector<HTMLButtonElement>('button[aria-label="Zoom out"]')!.click() })
    expect(valEl.textContent).toBe("2.0×")

    act(() => { loupe.querySelector<HTMLButtonElement>('button[aria-label="Close magnifier"]')!.click() })
    expect(document.querySelector(".fx-loupe")).toBeNull()

    act(() => { root.unmount() })
  })

  it("shows magnifier zoom controls in the top toolbar when active and renders a collapsible hierarchical outline", () => {
    setPath("/docs/outline-and-loupe.html")
    const host = document.createElement("div")
    document.body.appendChild(host)
    const root = createRoot(host)
    act(() => {
      root.render(
        <DocumentShell
          data={baseData({
            magnifier: true,
            outline: true,
            headings: [
              { id: "h-1", text: "Chapter 1", depth: 1 },
              { id: "h-1-1", text: "Section 1.1", depth: 2 },
              { id: "h-1-1-1", text: "Detail 1.1.1", depth: 3 },
              { id: "h-2", text: "Chapter 2", depth: 1 },
            ],
          })}
          content="<h1 id='h-1'>Chapter 1</h1><h2 id='h-1-1'>Section 1.1</h2><h3 id='h-1-1-1'>Detail 1.1.1</h3><h1 id='h-2'>Chapter 2</h1>"
        />,
      )
    })

    // Toolbar magnifier zoom controls appear only when magnifier is active (borderless, inline in toolbar)
    expect(document.querySelector(".fx-loupe-mag-val")).toBeNull()
    const loupeToggle = document.querySelector<HTMLButtonElement>('button[aria-label="Magnifier"]')!
    act(() => { loupeToggle.click() })
    const magVal = document.querySelector<HTMLElement>(".fx-loupe-mag-val")!
    expect(magVal).toBeTruthy()
    expect(magVal.textContent).toBe("2.0×")

    act(() => { document.querySelector<HTMLButtonElement>('button[aria-label="Magnifier zoom in"]')!.click() })
    expect(document.querySelector<HTMLElement>(".fx-loupe-mag-val")?.textContent).toBe("2.3×")
    act(() => { document.querySelector<HTMLButtonElement>('button[aria-label="Magnifier zoom out"]')!.click() })
    expect(document.querySelector<HTMLElement>(".fx-loupe-mag-val")?.textContent).toBe("2.0×")

    // Turn off magnifier -> toolbar zoom controls hide
    act(() => { loupeToggle.click() })
    expect(document.querySelector(".fx-loupe-mag-val")).toBeNull()

    // Default HTML line-height is 1.56 (10% higher than 1.42) and changeable from Appearance menu
    expect(document.documentElement.style.getPropertyValue("--fx-line-height")).toBe("1.56")
    act(() => { document.querySelector<HTMLButtonElement>('button[aria-label="Appearance"]')!.click() })
    const relaxedBtn = Array.from(document.querySelectorAll<HTMLButtonElement>(".fx-line-height-row button")).find(b => b.textContent === "Relaxed")!
    expect(relaxedBtn).toBeTruthy()
    act(() => { relaxedBtn.click() })
    expect(document.documentElement.style.getPropertyValue("--fx-line-height")).toBe("1.78")
    act(() => { document.querySelector<HTMLButtonElement>('button[aria-label="Appearance"]')!.click() })

    // Progressive toolbar overflow into "..." menu as viewport narrows
    const origInnerWidth = window.innerWidth
    try {
      expect(document.querySelector('button[aria-label="More tools"]')).toBeNull()
      Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 })
      act(() => { window.dispatchEvent(new Event("resize")) })
      expect(document.querySelector('button[aria-label="More tools"]')).toBeTruthy()
      expect(document.querySelector('button[aria-label="Save as global settings"]')).toBeNull()
      expect(document.querySelector('button[aria-label="Smaller text"]')).toBeTruthy()

      Object.defineProperty(window, "innerWidth", { configurable: true, value: 230 })
      act(() => { window.dispatchEvent(new Event("resize")) })
      expect(document.querySelector('button[aria-label="Smaller text"]')).toBeNull()
      act(() => { document.querySelector<HTMLButtonElement>('button[aria-label="More tools"]')!.click() })
      expect(document.querySelector(".fx-more-menu")).toBeTruthy()
      expect(document.querySelector('.fx-more-menu button[aria-label="Smaller text"]')).toBeTruthy()
    } finally {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: origInnerWidth })
      act(() => { window.dispatchEvent(new Event("resize")) })
    }

    // Open outline and verify hierarchical tree + collapse/expand
    const contentsBtn = document.querySelector<HTMLButtonElement>('button[aria-label="Contents"]')!
    act(() => { contentsBtn.click() })
    const outlineAside = document.querySelector<HTMLElement>(".fx-outline")!
    expect(outlineAside.hidden).toBe(false)
    expect(outlineAside.querySelector(".fx-outline-d1")).toBeTruthy()
    expect(outlineAside.querySelector(".fx-outline-d2")).toBeTruthy()
    expect(outlineAside.querySelector(".fx-outline-d3")).toBeTruthy()
    expect(outlineAside.querySelectorAll(".fx-outline-children").length).toBe(2)
    expect(outlineAside.textContent).toContain("Detail 1.1.1")

    // Collapse Chapter 1 -> hides Section 1.1 and Detail 1.1.1, keeps Chapter 2
    const chapter1Toggle = outlineAside.querySelector<HTMLButtonElement>(".fx-outline-d1 > .fx-outline-row > .fx-outline-toggle")!
    act(() => { chapter1Toggle.click() })
    expect(outlineAside.textContent).not.toContain("Section 1.1")
    expect(outlineAside.textContent).not.toContain("Detail 1.1.1")
    expect(outlineAside.textContent).toContain("Chapter 2")

    // Re-expand Chapter 1 -> children return
    act(() => { chapter1Toggle.click() })
    expect(outlineAside.textContent).toContain("Section 1.1")
    expect(outlineAside.textContent).toContain("Detail 1.1.1")

    // Drag-resize outline via edge handle (LTR: dragging right widens it; double-click resets)
    const resizer = outlineAside.querySelector<HTMLDivElement>(".fx-outline-resizer")!
    expect(resizer).toBeTruthy()
    vi.spyOn(outlineAside, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 44, top: 44, left: 0, bottom: 700, right: 280, width: 280, height: 656, toJSON: () => ({}),
    })
    act(() => {
      resizer.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: 280 }))
      window.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: 360 }))
      window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, clientX: 360 }))
    })
    expect(outlineAside.style.width).toBe("360px")
    act(() => { resizer.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })) })
    expect(outlineAside.style.width).toBe("")

    act(() => { root.unmount() })
  })
})
