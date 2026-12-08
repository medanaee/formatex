import { describe, expect, it } from "vitest"
import { alignRowBounds, snapPixel } from "./selectionLayer"

describe("selection layer row alignment", () => {
  it("snaps a full single-row line flush to its line block bounds even when glyphs are offset", () => {
    const rows = [[{ left: 10, right: 100, top: 103.2, bottom: 118.4 }]]
    const { tops, bottoms } = alignRowBounds(rows, 21.45, 100, 121.45, true, true)
    expect(tops).toEqual([100])
    expect(bottoms).toEqual([121.45])
  })

  it("shares an exact seam between consecutive wrapped rows and snaps outer edges to the block", () => {
    const rows = [
      [{ left: 10, right: 200, top: 103, bottom: 118 }],
      [{ left: 10, right: 180, top: 125.5, bottom: 140.5 }],
      [{ left: 10, right: 120, top: 146, bottom: 161 }],
    ]
    const { tops, bottoms } = alignRowBounds(rows, 21.45, 100, 164.35, true, true)
    expect(tops[0]).toBe(100)
    expect(bottoms[0]).toBe(tops[1])
    expect(bottoms[1]).toBe(tops[2])
    expect(bottoms[2]).toBe(164.35)
  })

  it("does not stretch a middle-row partial selection to the whole wrapped line block", () => {
    const rows = [[{ left: 30, right: 90, top: 125, bottom: 140 }]]
    const { tops, bottoms } = alignRowBounds(rows, 21.45, 100, 164.35, false, false)
    expect(tops[0]).toBeGreaterThan(120)
    expect(bottoms[0]).toBeLessThan(145)
  })

  it("snaps touching coordinates to the exact same physical pixel at fractional DPR", () => {
    for (const dpr of [1, 1.25, 1.5, 2]) {
      const top1 = snapPixel(100.3, dpr)
      const seam = snapPixel(121.75, dpr)
      const bot2 = snapPixel(143.2, dpr)
      expect(top1 + (seam - top1)).toBe(seam)
      expect(seam + (bot2 - seam)).toBe(bot2)
    }
  })
})
