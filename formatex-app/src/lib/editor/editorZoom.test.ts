// @vitest-environment happy-dom
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { describe, expect, it } from "vitest"
import { captureEditorZoomAnchor, consumePendingEditorZoomAnchor, editorZoomShortcuts, setPendingEditorZoomAnchor } from "./editorZoom"
import { useSettingsStore } from "@/stores/useSettingsStore"

describe("editorZoom in-place anchoring", () => {
  it("captures cursor/viewport anchor on Ctrl+= and consumes it cleanly once", () => {
    useSettingsStore.getState().setEditorZoom(100)
    const host = document.createElement("div")
    document.body.append(host)
    const doc = Array.from({ length: 40 }, (_, i) => `Line ${i + 1}`).join("\n")
    const view = new EditorView({
      parent: host,
      state: EditorState.create({ doc, selection: { anchor: 30 }, extensions: [editorZoomShortcuts()] }),
    })
    try {
      setPendingEditorZoomAnchor(view, { pos: 30, offsetY: 120 })
      expect(consumePendingEditorZoomAnchor(view)).toEqual({ pos: 30, offsetY: 120 })
      expect(consumePendingEditorZoomAnchor(view)).toBeNull()

      Object.defineProperty(view.scrollDOM, "clientHeight", { value: 400, configurable: true })
      const ev = new KeyboardEvent("keydown", { code: "Equal", ctrlKey: true, cancelable: true })
      view.contentDOM.dispatchEvent(ev)
      expect(useSettingsStore.getState().editorZoom).toBe(110)
      const captured = consumePendingEditorZoomAnchor(view)
      expect(captured).not.toBeNull()
      expect(typeof captured!.pos).toBe("number")
      expect(captureEditorZoomAnchor(view)).not.toBeNull()
    } finally {
      view.destroy()
      host.remove()
      useSettingsStore.getState().setEditorZoom(100)
    }
  })
})
