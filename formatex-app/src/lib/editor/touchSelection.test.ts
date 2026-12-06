import { EditorState } from "@codemirror/state"
import { describe, expect, it } from "vitest"
import { touchSelection, touchSelecting } from "./touchSelection"

const state = () => EditorState.create({ doc: "سلام دنیا\nsecond line", extensions: touchSelection })

describe("touch selection state", () => {
  it("is off while the selection is empty", () => {
    expect(state().field(touchSelecting)).toBe(false)
  })

  it("is on while a range is selected and off once it collapses", () => {
    const selected = state().update({ selection: { anchor: 0, head: 4 } }).state
    expect(selected.field(touchSelecting)).toBe(true)
    expect(selected.update({ selection: { anchor: 6 } }).state.field(touchSelecting)).toBe(false)
  })
})
