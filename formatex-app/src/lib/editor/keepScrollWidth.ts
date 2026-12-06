import type { Extension } from "@codemirror/state"
import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view"

/**
 * With line wrapping off, the horizontal scroll range follows the widest line that is in the document the editor has drawn. Scrolling down
 * takes the widest line out of the DOM, the range shrinks for a moment and the browser pulls `scrollLeft` back with it: the view jumps
 * sideways in the middle of a plain vertical scroll (CodeMirror keeps a minimum width for this, but sets it after the lines are gone).
 *
 * This keeps the widest width seen as a minimum width of the content, taken before the lines of an update are replaced, and lets go of it
 * when the document, the width of the editor or the text size changes.
 */
export function keepScrollWidth(): Extension {
  return ViewPlugin.fromClass(
    class {
      widest = 0
      key = ""
      view: EditorView
      /** Where the view is scrolled to sideways, and when the person last asked for a move (a wheel turned sideways, a drag, a key, a cursor move). */
      left = 0
      asked = 0
      readonly onAsk = () => {
        this.asked = Date.now()
      }
      readonly onWheel = (event: WheelEvent) => {
        if (event.deltaX || event.shiftKey) this.asked = Date.now()
      }
      readonly onScroll = () => {
        const { scrollDOM } = this.view
        const now = scrollDOM.scrollLeft
        // A sideways move nobody asked for, in the middle of a vertical scroll: the range grew and the browser kept the other end of it. Put it back.
        if (!this.view.lineWrapping && Math.abs(now - this.left) > 1 && Date.now() - this.asked > 500) scrollDOM.scrollLeft = this.left
        else this.left = now
      }
      constructor(view: EditorView) {
        this.view = view
        this.left = view.scrollDOM.scrollLeft
        view.scrollDOM.addEventListener("scroll", this.onScroll, { passive: true })
        view.scrollDOM.addEventListener("wheel", this.onWheel, { passive: true })
        for (const name of ["pointerdown", "keydown", "touchstart"]) view.scrollDOM.addEventListener(name, this.onAsk, { passive: true, capture: true })
      }
      update(update: ViewUpdate) {
        const { view } = this
        // The cursor moving or the text changing may scroll the view on purpose
        if (update.selectionSet || update.docChanged) this.asked = Date.now()
        if (view.lineWrapping) {
          if (this.widest) this.release()
          return
        }
        const key = `${view.scrollDOM.clientWidth}|${view.defaultCharacterWidth.toFixed(2)}|${view.textDirection}`
        if (update.docChanged || key !== this.key || update.transactions.some((tr) => tr.reconfigured)) {
          this.key = key
          this.release()
          return
        }
        if (!update.viewportChanged) return
        // Read before the lines of this update replace the ones drawn now
        const width = view.contentDOM.offsetWidth
        if (width > this.widest) {
          this.widest = width
          view.contentDOM.style.minWidth = `${width}px`
        }
      }
      release() {
        this.widest = 0
        this.view.contentDOM.style.minWidth = ""
      }
      destroy() {
        const { scrollDOM } = this.view
        scrollDOM.removeEventListener("scroll", this.onScroll)
        scrollDOM.removeEventListener("wheel", this.onWheel)
        for (const name of ["pointerdown", "keydown", "touchstart"]) scrollDOM.removeEventListener(name, this.onAsk, { capture: true })
        this.view.contentDOM.style.minWidth = ""
      }
    },
  )
}
