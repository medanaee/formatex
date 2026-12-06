import type { Extension } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { useSettingsStore } from "@/stores/useSettingsStore"

export const EDITOR_ZOOM_MIN = 50
export const EDITOR_ZOOM_MAX = 300
const STEP = 10

export interface EditorZoomAnchor {
  pos: number
  offsetY: number
}

const pendingAnchors = new WeakMap<EditorView, EditorZoomAnchor>()

/** Captures the active cursor line (when visible), pointer location, or viewport center so zooming stays pinned in place. */
export function captureEditorZoomAnchor(view: EditorView, pointer?: { x: number; y: number }): EditorZoomAnchor | null {
  const scroller = view.scrollDOM
  if (!scroller || scroller.clientHeight <= 0) return null
  const scrollerRect = scroller.getBoundingClientRect()

  if (pointer) {
    const pos = view.posAtCoords(pointer)
    if (pos !== null) {
      const coords = view.coordsAtPos(pos)
      if (coords) return { pos, offsetY: coords.top - scrollerRect.top }
    }
  }

  const head = view.state.selection.main.head
  const headCoords = view.coordsAtPos(head)
  if (headCoords && headCoords.bottom >= scrollerRect.top - 4 && headCoords.top <= scrollerRect.bottom + 4) {
    return { pos: head, offsetY: headCoords.top - scrollerRect.top }
  }

  const midBlock = view.lineBlockAtHeight(scroller.scrollTop + scroller.clientHeight / 2)
  return { pos: midBlock.from, offsetY: midBlock.top - scroller.scrollTop }
}

export function setPendingEditorZoomAnchor(view: EditorView, anchor: EditorZoomAnchor | null): void {
  if (anchor) pendingAnchors.set(view, anchor)
  else pendingAnchors.delete(view)
}

export function consumePendingEditorZoomAnchor(view: EditorView): EditorZoomAnchor | null {
  const anchor = pendingAnchors.get(view) ?? null
  pendingAnchors.delete(view)
  return anchor
}

/** One step of the code editor's zoom (the View menu, Ctrl + plus / minus, Ctrl + wheel). */
export function stepEditorZoom(direction: 1 | -1): void {
  const { editorZoom, setEditorZoom } = useSettingsStore.getState()
  setEditorZoom(editorZoom + direction * STEP)
}

export const resetEditorZoom = (): void => useSettingsStore.getState().setEditorZoom(100)

/**
 * Ctrl (or Cmd) with plus, minus or 0 zooms the code, and so does Ctrl with the wheel. The keys are read by their place on the keyboard
 * (`event.code`), so they work with a Persian layout too.
 */
export function editorZoomShortcuts(): Extension {
  // A pinch with two fingers zooms like Ctrl + plus / minus; the page itself must not zoom, so the editor takes over that gesture
  let pinch: { distance: number; zoom: number } | null = null
  const spread = (touches: TouchList) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)
  const pinchHandlers = EditorView.domEventHandlers({
    touchstart(event) {
      pinch = event.touches.length === 2 ? { distance: spread(event.touches), zoom: useSettingsStore.getState().editorZoom } : null
      return false
    },
    touchmove(event, view) {
      if (!pinch || event.touches.length !== 2 || pinch.distance <= 0) return false
      event.preventDefault()
      const target = Math.round(pinch.zoom * (spread(event.touches) / pinch.distance))
      const { editorZoom, setEditorZoom } = useSettingsStore.getState()
      if (Math.min(Math.max(target, EDITOR_ZOOM_MIN), EDITOR_ZOOM_MAX) === editorZoom) return true
      const middle = { x: (event.touches[0].clientX + event.touches[1].clientX) / 2, y: (event.touches[0].clientY + event.touches[1].clientY) / 2 }
      setPendingEditorZoomAnchor(view, captureEditorZoomAnchor(view, middle))
      setEditorZoom(target)
      return true
    },
    touchend(event) {
      if (event.touches.length < 2) pinch = null
      return false
    },
    touchcancel() {
      pinch = null
      return false
    },
  })
  return [EditorView.theme({ ".cm-scroller": { touchAction: "pan-x pan-y" } }), pinchHandlers, EditorView.domEventHandlers({
    keydown(event, view) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return false
      if (event.code !== "Equal" && event.code !== "NumpadAdd" && event.code !== "Minus" && event.code !== "NumpadSubtract" && event.code !== "Digit0" && event.code !== "Numpad0") {
        return false
      }
      setPendingEditorZoomAnchor(view, captureEditorZoomAnchor(view))
      if (event.code === "Equal" || event.code === "NumpadAdd") stepEditorZoom(1)
      else if (event.code === "Minus" || event.code === "NumpadSubtract") stepEditorZoom(-1)
      else resetEditorZoom()
      event.preventDefault()
      return true
    },
    wheel(event, view) {
      if (!event.ctrlKey) return false
      event.preventDefault()
      setPendingEditorZoomAnchor(view, captureEditorZoomAnchor(view, { x: event.clientX, y: event.clientY }))
      stepEditorZoom(event.deltaY < 0 ? 1 : -1)
      return true
    },
  })]
}
