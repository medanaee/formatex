import { cursorCharBackwardLogical, cursorCharForwardLogical, selectCharBackwardLogical, selectCharForwardLogical } from "@codemirror/commands"
import { EditorState } from "@codemirror/state"
import { Direction, EditorView, type Command, type KeyBinding } from "@codemirror/view"

/**
 * Left and right arrows move to the next or the previous character of the text, not to the letter that happens to stand beside the
 * cursor on screen: in a Persian line with English words, CodeMirror's visual movement jumps across a whole English run and walks it
 * backwards. The line's own direction decides which arrow goes forward: Left in a right-to-left line, Right in a left-to-right one.
 */
function lineIsRtl(view: EditorView): boolean {
  return view.textDirectionAt(view.state.selection.main.head) === Direction.RTL
}

const byLine =
  (rtl: Command, ltr: Command): Command =>
  (view) =>
    (lineIsRtl(view) ? rtl : ltr)(view)

export const logicalCursorKeymap: readonly KeyBinding[] = [
  { key: "ArrowLeft", run: byLine(cursorCharForwardLogical, cursorCharBackwardLogical), shift: byLine(selectCharForwardLogical, selectCharBackwardLogical), preventDefault: true },
  { key: "ArrowRight", run: byLine(cursorCharBackwardLogical, cursorCharForwardLogical), shift: byLine(selectCharBackwardLogical, selectCharForwardLogical), preventDefault: true },
]

/**
 * Several selections at once, like VS Code: Ctrl+D (CodeMirror's own key) adds the next match of the selection, and Alt+click (or
 * CodeMirror's Ctrl / Cmd + click) adds a cursor; what is typed or deleted then happens at every one of them. Escape goes back to one.
 */
export const multipleSelections = [
  EditorState.allowMultipleSelections.of(true),
  EditorView.clickAddsSelectionRange.of((event) => event.altKey || event.ctrlKey || event.metaKey),
]

