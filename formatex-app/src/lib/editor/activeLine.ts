import { RangeSetBuilder } from "@codemirror/state"
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view"

/**
 * Highlights the line of the cursor, like CodeMirror's `highlightActiveLine`, but only while nothing is selected: a selected line
 * already has the selection's own highlight, and the two together hid where the selection ends.
 */
const activeLine = Decoration.line({ class: "cm-activeLine" })

function build(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>()
  let last = -1
  for (const range of view.state.selection.ranges) {
    if (!range.empty) continue
    const line = view.lineBlockAt(range.head)
    if (line.from > last) {
      builder.add(line.from, line.from, activeLine)
      last = line.from
    }
  }
  return builder.finish()
}

export const highlightActiveLineWhenCollapsed = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    constructor(view: EditorView) {
      this.decorations = build(view)
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet) this.decorations = build(update.view)
    }
  },
  { decorations: (plugin) => plugin.decorations }
)
