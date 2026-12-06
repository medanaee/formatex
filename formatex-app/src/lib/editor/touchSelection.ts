import { StateField } from "@codemirror/state"
import { EditorView } from "@codemirror/view"

/**
 * Touch editing leaves selection to the system: a long press selects a word with the native handles and toolbar, a tap places
 * the caret. This field only tells whether a range is selected, which is when the editor's own context menu may open
 * (a long press on the selected text); on an empty selection the long press belongs to the system.
 */
export const touchSelecting = StateField.define<boolean>({
  create: () => false,
  update: (_active, transaction) => !transaction.state.selection.main.empty,
})

export const touchSelection = [
  touchSelecting,
  // CodeMirror's own selection layer is not drawn: the system's highlight and handles are the selection
  EditorView.theme({
    ".cm-content": { userSelect: "text", WebkitUserSelect: "text" },
  }),
]
