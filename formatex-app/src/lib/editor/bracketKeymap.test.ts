// @vitest-environment happy-dom
import { defaultKeymap } from "@codemirror/commands"
import { foldKeymap } from "@codemirror/language"
import { EditorSelection, EditorState } from "@codemirror/state"
import { EditorView, keymap, runScopeHandlers } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"
import { bracketKeymap } from "./format"

const views: EditorView[] = []
afterEach(() => views.splice(0).forEach((view) => view.destroy()))

/** A real view with the bracket keys next to CodeMirror's own keys, as in the editor. */
function editor(doc: string, from: number, to: number) {
  const view = new EditorView({
    state: EditorState.create({
      doc,
      selection: EditorSelection.single(from, to),
      extensions: [keymap.of(bracketKeymap), keymap.of([...foldKeymap, ...defaultKeymap])],
    }),
    parent: document.body,
  })
  // happy-dom fires `selectionchange` synchronously on focus, in the middle of the command's update
  view.focus = () => {}
  views.push(view)
  return view
}

/** Sends a key with modifiers; `code` and `keyCode` are its place on the keyboard, which another layout falls back to. */
function press(view: EditorView, key: string, code: string, keyCode: number, mods: { alt?: boolean; ctrl?: boolean; shift?: boolean }) {
  const event = new KeyboardEvent("keydown", { key, code, altKey: mods.alt, ctrlKey: mods.ctrl, shiftKey: mods.shift })
  Object.defineProperty(event, "keyCode", { value: keyCode })
  return runScopeHandlers(view, event, "editor")
}
const alt = { alt: true }

const selected = (view: EditorView) => view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)

describe("bracket shortcuts", () => {
  it("Alt+9 puts the selection in parentheses and takes them off again", () => {
    const view = editor("a word here", 2, 6)
    expect(press(view, "9", "Digit9", 57, alt)).toBe(true)
    expect(view.state.doc.toString()).toBe("a (word) here")
    expect(selected(view)).toBe("word")
    press(view, "9", "Digit9", 57, alt)
    expect(view.state.doc.toString()).toBe("a word here")
  })

  it("takes the brackets off when they are inside the selection", () => {
    const view = editor("a (word) here", 2, 8)
    press(view, "9", "Digit9", 57, alt)
    expect(view.state.doc.toString()).toBe("a word here")
  })

  it("Alt+[ toggles square brackets and Alt+] curly ones", () => {
    const view = editor("x = value", 4, 9)
    press(view, "[", "BracketLeft", 219, alt)
    expect(view.state.doc.toString()).toBe("x = [value]")
    press(view, "[", "BracketLeft", 219, alt)
    press(view, "]", "BracketRight", 221, alt)
    expect(view.state.doc.toString()).toBe("x = {value}")
    press(view, "]", "BracketRight", 221, alt)
    expect(view.state.doc.toString()).toBe("x = value")
  })

  it("works on a Persian layout, through the place of the key", () => {
    const view = editor("یک کلمه", 3, 7)
    press(view, "ج", "BracketLeft", 219, alt)
    expect(view.state.doc.toString()).toBe("یک [کلمه]")
    press(view, "چ", "BracketRight", 221, alt)
    // The selection stayed inside the square brackets, so the curly ones go inside them
    expect(view.state.doc.toString()).toBe("یک [{کلمه}]")
  })

  it("leaves Ctrl+[ (outdent) and Ctrl+Shift+[ (fold) as they were", () => {
    const view = editor("  indented", 2, 10)
    press(view, "[", "BracketLeft", 219, { ctrl: true })
    expect(view.state.doc.toString()).toBe("indented")
    const folding = editor("a word", 2, 6)
    press(folding, "{", "BracketLeft", 219, { ctrl: true, shift: true })
    expect(folding.state.doc.toString()).toBe("a word")
  })
})
