import { describe, expect, it } from "vitest"
import en from "@/i18n/locales/en.json"
import fa from "@/i18n/locales/fa.json"
import { keyLabels, SHORTCUTS } from "./shortcuts"

describe("keyboard shortcuts list", () => {
  it("has a label for every group and shortcut in both languages", () => {
    for (const locale of [en, fa]) {
      for (const group of SHORTCUTS) {
        expect(locale.help.groups[group.id], group.id).toBeTruthy()
        for (const item of group.items) expect(locale.help.keys[item.id], item.id).toBeTruthy()
      }
    }
  })

  it("names the keys of this system", () => {
    expect(keyLabels("Mod+Shift+K", false)).toEqual(["Ctrl", "Shift", "K"])
    expect(keyLabels("Mod+Shift+K", true)).toEqual(["⌘", "⇧", "K"])
    expect(keyLabels("Mod+-", false)).toEqual(["Ctrl", "-"])
  })
})
