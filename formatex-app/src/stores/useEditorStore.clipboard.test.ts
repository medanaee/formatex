// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest"
import { WebProjectFs } from "@/lib/projects/webProjectFs"
import { useEditorStore } from "./useEditorStore"

const bytes = (text: string) => new TextEncoder().encode(text)

async function project(id: string, files: Record<string, string>, dirs: string[] = []) {
  const fs = new WebProjectFs(id)
  await fs.writeText("main.md", "# main")
  await fs.writeText("config.toml", 'source = "main.md"\n')
  for (const dir of dirs) await fs.createDir(dir)
  for (const [path, text] of Object.entries(files)) await fs.writeBytes(path, bytes(text))
  return fs
}

describe("copy, cut and paste between projects", () => {
  beforeEach(() => localStorage.clear())

  it("a copy made in one project pastes into another, folders with what is inside, and stays on the clipboard", async () => {
    await project("a", { "notes/one.txt": "one", "notes/deep/two.txt": "two", "pic.bin": "bin" }, ["notes", "notes/deep"])
    const b = await project("b", {})
    await useEditorStore.getState().open("a")
    useEditorStore.getState().setClipboard(["notes", "pic.bin"], "copy")
    await useEditorStore.getState().open("b")
    expect(useEditorStore.getState().clipboard?.paths).toEqual(["notes", "pic.bin"])
    const added = await useEditorStore.getState().paste("")
    expect(added.sort()).toEqual(["notes", "pic.bin"])
    expect(await b.readText("notes/one.txt")).toBe("one")
    expect(await b.readText("notes/deep/two.txt")).toBe("two")
    expect(new TextDecoder().decode(await b.readBytes("pic.bin"))).toBe("bin")
    // The source is untouched, and a second paste makes copies with new names
    expect(await new WebProjectFs("a").exists("notes/one.txt")).toBe(true)
    const again = await useEditorStore.getState().paste("")
    expect(again.every((path) => path !== "notes" && path !== "pic.bin")).toBe(true)
    expect(useEditorStore.getState().clipboard).not.toBeNull()
  })

  it("a cut leaves its place only once the files are in the other project", async () => {
    const a = await project("a", { "notes/one.txt": "one", "keep.txt": "k" }, ["notes"])
    const b = await project("b", {})
    await useEditorStore.getState().open("a")
    useEditorStore.getState().setClipboard(["notes"], "cut")
    await useEditorStore.getState().open("b")
    expect(await useEditorStore.getState().paste("")).toEqual(["notes"])
    expect(await b.readText("notes/one.txt")).toBe("one")
    expect(await a.exists("notes")).toBe(false)
    expect(await a.exists("keep.txt")).toBe(true)
    expect(useEditorStore.getState().clipboard).toBeNull()
  })

  it("pastes into a folder of the open project, and into its own project as before", async () => {
    await project("a", { "x.txt": "x" })
    const b = await project("b", {}, ["sub"])
    await useEditorStore.getState().open("a")
    useEditorStore.getState().setClipboard(["x.txt"], "copy")
    await useEditorStore.getState().open("b")
    expect(await useEditorStore.getState().paste("sub")).toEqual(["sub/x.txt"])
    expect(await b.readText("sub/x.txt")).toBe("x")
    useEditorStore.getState().setClipboard(["sub/x.txt"], "copy")
    expect(await useEditorStore.getState().paste("")).toEqual(["x.txt"])
  })
})
