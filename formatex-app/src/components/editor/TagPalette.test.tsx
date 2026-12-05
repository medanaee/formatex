// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { describe, expect, it, vi } from "vitest"
import i18n from "@/i18n"
import { TagPalette } from "./TagPalette"

describe("TagPalette", () => {
  it("visually distinguishes interactive tags and supports filtering to interactive only", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    await i18n.changeLanguage("en")
    const host = document.createElement("div")
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => { root.render(<TagPalette />) })

      const findTile = (name: string) =>
        Array.from(host.querySelectorAll<HTMLButtonElement>("ul button"))
          .find(btn => btn.querySelector("span[dir='ltr']")?.textContent === name)

      const btnTile = findTile("btn")
      const inputTile = findTile("inputbox")
      const textTile = findTile("textbox")
      const boxTile = findTile("box")
      const pillTile = findTile("pill")

      expect(btnTile?.querySelector('[aria-label="Interactive (HTML)"]')).not.toBeNull()
      expect(inputTile?.querySelector('[aria-label="Interactive (HTML)"]')).not.toBeNull()
      expect(textTile?.querySelector('[aria-label="Interactive (HTML)"]')).not.toBeNull()
      expect(boxTile?.querySelector('[aria-label="Interactive (HTML)"]')).toBeNull()
      expect(pillTile?.querySelector('[aria-label="Interactive (HTML)"]')).toBeNull()

      const filterBtn = Array.from(host.querySelectorAll<HTMLButtonElement>("button"))
        .find(b => b.textContent?.trim() === "Interactive")!
      await act(async () => { filterBtn.click() })

      expect(findTile("btn")).toBeDefined()
      expect(findTile("inputbox")).toBeDefined()
      expect(findTile("box")).toBeUndefined()
      expect(findTile("pill")).toBeUndefined()

      const allBtn = Array.from(host.querySelectorAll<HTMLButtonElement>("button"))
        .find(b => b.textContent?.trim() === "All")!
      await act(async () => { allBtn.click() })
      expect(findTile("box")).toBeDefined()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
      vi.unstubAllGlobals()
    }
  })
})
