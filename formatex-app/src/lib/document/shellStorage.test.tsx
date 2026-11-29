// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { DocumentShell, FILE_STORAGE_PREFIX, GLOBAL_STORAGE_KEY, TASK_STORAGE_PREFIX, type ShellData } from "../../../../formatex-html/src/shell"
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
})
