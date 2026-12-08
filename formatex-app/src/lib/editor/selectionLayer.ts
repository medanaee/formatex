import { Direction, EditorView, RectangleMarker, layer } from "@codemirror/view"
import type { SelectionRange } from "@codemirror/state"

/**
 * The selection background, replacing the layer of `drawSelection` (which stays for the cursor and hides the native selection).
 *
 * CodeMirror's own layer works out each piece of a selection from the coordinates of its ends, one per bidi run. On a line that mixes
 * directions (an English line ending in a Persian run, a tag with `{{ }}` isolates in a right-to-left paragraph) those ends sit on the
 * boundary between two runs, the pieces come out backwards and are drawn with no width. Here the browser says where the selected text is:
 * the client rectangles of a DOM range over it, joined per row.
 */

type Box = { left: number; right: number; top: number; bottom: number }

/** Joins boxes of one row that touch or overlap, so the translucent background does not double up or show seams. */
function joinRow(boxes: Box[]): Box[] {
  const sorted = [...boxes].sort((a, b) => a.left - b.left)
  const out: Box[] = []
  for (const box of sorted) {
    const last = out[out.length - 1]
    if (last && box.left <= last.right + 1.5) last.right = Math.max(last.right, box.right)
    else out.push({ ...box })
  }
  return out
}

/** The rows (by height) of the client rectangles of the text from `from` to `to`, each as joined boxes. */
function rowsOf(view: EditorView, from: number, to: number): Box[][] {
  const a = view.domAtPos(from)
  const b = view.domAtPos(to)
  const range = document.createRange()
  try {
    range.setStart(a.node, a.offset)
    range.setEnd(b.node, b.offset)
  } catch {
    return []
  }
  const rows: Box[][] = []
  for (const r of Array.from(range.getClientRects())) {
    if (r.width < 0.5 || r.height < 1) continue
    const box = { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
    const row = rows.find((existing) => Math.abs(existing[0].top - box.top) < 3 && Math.abs(existing[0].bottom - box.bottom) < 4)
    if (row) row.push(box)
    else rows.push([box])
  }
  return rows.sort((x, y) => x[0].top - y[0].top).map(joinRow)
}

/** Snaps a coordinate to the nearest physical device pixel so touching rectangles meet with no hairline gap or overlap. */
export function snapPixel(value: number, dpr = typeof window !== "undefined" && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1): number {
  const scale = dpr > 0 ? dpr : 1
  return Math.round(value * scale) / scale
}

/**
 * Aligns the vertical bounds of selected visual rows on a line so consecutive rows and adjacent lines share exact seams:
 * - Outer rows snap to the line's `[blockTop, blockBottom]` when the selection reaches that edge of the line.
 * - Adjacent wrapped rows of the same line share the midpoint between their initial edges.
 */
export function alignRowBounds(
  rows: Box[][],
  lineHeight: number,
  blockTop: number,
  blockBottom: number,
  atLineStart: boolean,
  atLineEnd: boolean,
): { tops: number[]; bottoms: number[] } {
  const heights = rows.map((row) => {
    const rowTop = Math.min(...row.map((box) => box.top))
    const rowBottom = Math.max(...row.map((box) => box.bottom))
    const glyph = rowBottom - rowTop
    return Math.max(Number.isFinite(lineHeight) ? lineHeight : glyph * 1.4, glyph)
  })
  const tops = rows.map((row, i) => {
    const mid = (Math.min(...row.map((box) => box.top)) + Math.max(...row.map((box) => box.bottom))) / 2
    return mid - heights[i] / 2
  })
  const bottoms = rows.map((row, i) => {
    const mid = (Math.min(...row.map((box) => box.top)) + Math.max(...row.map((box) => box.bottom))) / 2
    return mid + heights[i] / 2
  })
  if (rows.length > 0) {
    if (atLineStart || Math.abs(tops[0] - blockTop) < heights[0] * 0.6) tops[0] = blockTop
    const last = rows.length - 1
    if (atLineEnd || Math.abs(blockBottom - bottoms[last]) < heights[last] * 0.6) bottoms[last] = blockBottom
    for (let i = 0; i < last; i++) {
      const seam = (bottoms[i] + tops[i + 1]) / 2
      bottoms[i] = seam
      tops[i + 1] = seam
    }
  }
  return { tops, bottoms }
}

function rectangles(view: EditorView, range: SelectionRange): RectangleMarker[] {
  if (range.to <= view.viewport.from || range.from >= view.viewport.to) return []
  const from = Math.max(range.from, view.viewport.from)
  const to = Math.min(range.to, view.viewport.to)
  const content = view.contentDOM
  const contentRect = content.getBoundingClientRect()
  const scroll = view.scrollDOM.getBoundingClientRect()
  const editorLtr = view.textDirection === Direction.LTR
  const base = {
    left: (editorLtr ? scroll.left : scroll.right - view.scrollDOM.clientWidth * view.scaleX) - view.scrollDOM.scrollLeft * view.scaleX,
    top: scroll.top - view.scrollDOM.scrollTop * view.scaleY,
  }
  const lineElt = content.querySelector(".cm-line")
  const lineStyle = lineElt && window.getComputedStyle(lineElt)
  const leftSide = contentRect.left + (lineStyle ? parseInt(lineStyle.paddingLeft) + Math.min(0, parseInt(lineStyle.textIndent)) : 0)
  const rightSide = contentRect.right - (lineStyle ? parseInt(lineStyle.paddingRight) : 0)

  const dpr = typeof window !== "undefined" && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1
  const out: RectangleMarker[] = []
  const piece = (box: Box) => {
    const left = snapPixel(box.left - base.left, dpr)
    const right = snapPixel(box.right - base.left, dpr)
    const top = snapPixel(box.top - base.top, dpr)
    const bottom = snapPixel(box.bottom - base.top, dpr)
    out.push(new RectangleMarker("cm-selectionBackground", left, top, Math.max(0, right - left), Math.max(0, bottom - top)))
  }

  for (const visible of view.visibleRanges) {
    const start = Math.max(visible.from, from)
    const end = Math.min(visible.to, to)
    if (start > end) continue
    for (let pos = start; pos <= end; ) {
      const line = view.state.doc.lineAt(pos)
      const a = Math.max(line.from, start)
      const b = Math.min(line.to, end)
      pos = line.to + 1
      // Does the selection go on past the end of this line (its break is selected too)?
      const goesOn = range.to > line.to && end > line.to
      const ltrLine = view.textDirectionAt(line.from) === Direction.LTR
      const block = view.lineBlockAt(line.from)
      const blockTop = view.documentTop + block.top
      const blockBottom = view.documentTop + block.bottom
      const rows = a < b ? rowsOf(view, a, b) : []
      if (!rows.length) {
        // An empty line (or one with nothing of it selected): the break alone
        if (goesOn) {
          const edge = view.coordsAtPos(line.to, -1)
          const x = edge ? edge.left : ltrLine ? leftSide : rightSide
          piece(ltrLine ? { left: x, right: rightSide, top: blockTop, bottom: blockBottom } : { left: leftSide, right: x, top: blockTop, bottom: blockBottom })
        }
        continue
      }
      // Each row fills its share of the line box, snapped to exact seams with adjacent rows and lines.
      const element = (view.domAtPos(line.from).node as Node)
      const lineEl = (element instanceof Element ? element : element.parentElement)?.closest(".cm-line")
      const lh = lineEl ? parseFloat(window.getComputedStyle(lineEl).lineHeight) : NaN
      const { tops, bottoms } = alignRowBounds(rows, lh, blockTop, blockBottom, a === line.from, b === line.to)
      rows.forEach((row, i) => {
        const boxes = row.map((box) => ({ ...box, top: tops[i], bottom: bottoms[i] }))
        // The break after the line fills to the edge where the line ends: the last row of the line
        if (goesOn && i === rows.length - 1) {
          if (ltrLine) boxes[boxes.length - 1].right = Math.max(boxes[boxes.length - 1].right, rightSide)
          else boxes[0].left = Math.min(boxes[0].left, leftSide)
        }
        for (const box of boxes) piece(box)
      })
    }
  }
  return out
}

export function selectionBackground() {
  return [
    layer({
      above: false,
      class: "cm-fx-selectionLayer",
      markers: (view) => view.state.selection.ranges.flatMap((range) => (range.empty ? [] : rectangles(view, range))),
      update: (update) => update.docChanged || update.selectionSet || update.viewportChanged || update.geometryChanged,
    }),
    EditorView.theme({
      ".cm-scroller > .cm-selectionLayer": { display: "none" },
    }),
  ]
}
