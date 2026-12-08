// @vitest-environment happy-dom
import { searchKeymap } from "@codemirror/search"
import { EditorSelection, EditorState } from "@codemirror/state"
import { EditorView, keymap, runScopeHandlers } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"
import { bidiIsolate, build, PHRASE_MAX } from "./bidiIsolate"
import { logicalCursorKeymap, multipleSelections } from "./logicalCursor"

const views: EditorView[] = []
afterEach(() => views.splice(0).forEach((view) => view.destroy()))

function editor(doc: string, anchor: number, head = anchor) {
  const view = new EditorView({
    state: EditorState.create({
      doc,
      selection: EditorSelection.single(anchor, head),
      // happy-dom does not turn a line's `dir` attribute into its direction, as a browser does
      extensions: [EditorView.perLineTextDirection.of(true), EditorView.theme({ ".cm-line[dir=rtl]": { direction: "rtl" } }), bidiIsolate, keymap.of(logicalCursorKeymap), keymap.of(searchKeymap), multipleSelections],
    }),
    parent: document.body,
  })
  views.push(view)
  return view
}

function press(view: EditorView, key: string, mods: { shift?: boolean; ctrl?: boolean } = {}) {
  const event = new KeyboardEvent("keydown", { key, shiftKey: mods.shift, ctrlKey: mods.ctrl })
  return runScopeHandlers(view, event, "editor")
}
const head = (view: EditorView) => view.state.selection.main.head

describe("arrows in the order of the text", () => {
  it("Left goes forward in a Persian line, through an English word one letter at a time", () => {
    // "در Virtual" : the cursor before the V
    const view = editor("در Virtual", 3)
    press(view, "ArrowLeft")
    expect(head(view)).toBe(4)
    press(view, "ArrowRight")
    expect(head(view)).toBe(3)
  })

  it("Right goes forward in an English line", () => {
    const view = editor("plain text", 2)
    press(view, "ArrowRight")
    expect(head(view)).toBe(3)
  })

  it("Shift extends the selection the same way", () => {
    const view = editor("در Virtual", 3)
    press(view, "ArrowLeft", { shift: true })
    press(view, "ArrowLeft", { shift: true })
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe("Vi")
  })
})

describe("several selections", () => {
  it("Ctrl+D adds the next match of the selection", () => {
    const view = editor("one two one two one", 0, 3)
    press(view, "d", { ctrl: true })
    expect(view.state.selection.ranges.map((range) => view.state.sliceDoc(range.from, range.to))).toEqual(["one", "one"])
    press(view, "d", { ctrl: true })
    expect(view.state.selection.ranges).toHaveLength(3)
  })

  it("typing goes to every cursor", () => {
    const view = editor("ab\nab", 0)
    view.dispatch({ selection: EditorSelection.create([EditorSelection.cursor(0), EditorSelection.cursor(3)]) })
    view.dispatch(view.state.replaceSelection("x"))
    expect(view.state.doc.toString()).toBe("xab\nxab")
  })
})

describe("English phrases in a Persian line", () => {
  /** The text under each decoration of `className`, for a line that holds `fits` characters (happy-dom measures no widths). */
  const marked = (view: EditorView, className: string, fits = 80) => {
    const found: string[] = []
    build(view, fits).between(0, view.state.doc.length, (from, to, decoration) => {
      if ((decoration.spec.class as string | undefined)?.split(" ").includes(className)) found.push(view.state.sliceDoc(from, to))
    })
    return found
  }
  const phrases = (view: EditorView, fits?: number) => marked(view, "cm-ltr-phrase", fits)

  it("keeps a short phrase whole, with the brackets around it left outside", () => {
    const view = editor("صف مستقل (Virtual Output Queuing) می‌گویند", 0)
    // The brackets stay on its line, outside the isolated run
    expect(phrases(view)).toEqual(["(Virtual Output Queuing)"])
    expect(marked(view, "cm-ltr-run")).toEqual(["Virtual Output Queuing"])
  })

  it("lets a phrase break when it is wider than the line", () => {
    const view = editor("صف مستقل (Virtual Output Queuing) می‌گویند", 0)
    expect(phrases(view, 20)).toEqual([])
    expect(marked(view, "cm-ltr-run", 20)).toEqual(["Virtual Output Queuing"])
  })

  it("leaves English lines and long phrases alone", () => {
    const long = "word ".repeat(PHRASE_MAX / 4).trim()
    const view = editor(`English line with words\nفارسی ${long} فارسی`, 0)
    expect(phrases(view)).toEqual([])
  })

  it("isolates closed formulas around an empty $$ without flipping the trailing Persian prose", () => {
    const line = "*  همچنین به دلیل وجود $(\\varnothing + R\\varnothing)^*$ می تواند هر تعداد $B$ بیاید و سپس یک $R\\varnothing$ بیاید و در نهایت بینهایت بار $$ می‌آید، دنباله نامتناهی بدون $D$ دقیقاً متعلق به $R\\varnothing = W$ است."
    const view = editor(line, 0)
    expect(marked(view, "cm-ltr-run")).toEqual([
      "$(\\varnothing + R\\varnothing)^*$",
      "$B$",
      "$R\\varnothing$",
      "$D$",
      "$R\\varnothing = W$",
    ])
  })
})
