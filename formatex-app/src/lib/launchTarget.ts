import { isTauri } from "@/lib/platform"
import { CONFIG_FILE, DEFAULT_CONFIG, DEFAULT_MAIN_FILE, openProjectFs } from "@/lib/projects"
import { folderName, initFolderProject, scanFolder } from "@/lib/projects/storageMode"
import { useLibraryStore } from "@/stores/useLibraryStore"
import type { AnyRouter } from "@tanstack/react-router"

type LaunchTarget =
  | { kind: "file"; path: string; name: string; content: string }
  | { kind: "folder"; path: string }

function normalizePath(path: string): string {
  return path.replace(/[\\/]+$/, "").replace(/\\/g, "/").toLowerCase()
}

function waitForLibraryLoaded(): Promise<void> {
  if (useLibraryStore.getState().loaded) return Promise.resolve()
  return new Promise((resolve) => {
    const unsub = useLibraryStore.subscribe((state) => {
      if (state.loaded) {
        unsub()
        resolve()
      }
    })
  })
}

async function openTarget(router: AnyRouter, target: LaunchTarget): Promise<void> {
  await waitForLibraryLoaded()
  const store = useLibraryStore.getState()

  if (target.kind === "file") {
    const doc = store.createDocument(target.name || "Untitled", null, null, "formatex")
    try {
      const fs = await openProjectFs(doc.id)
      await fs.createDir("images")
      await fs.writeText(CONFIG_FILE, DEFAULT_CONFIG)
      await fs.writeText(DEFAULT_MAIN_FILE, target.content)
    } catch (error) {
      console.error("[formatex] failed to import launched file", error)
    }
    void router.navigate({ to: "/editor/$documentId", params: { documentId: doc.id } })
    return
  }

  if (target.kind === "folder") {
    const wanted = normalizePath(target.path)
    const existing = store.documents.find((doc) => doc.location && normalizePath(doc.location) === wanted)
    if (existing) {
      void router.navigate({ to: "/editor/$documentId", params: { documentId: existing.id } })
      return
    }
    let mainCandidate: string | null = null
    let isProject = false
    try {
      const scan = await scanFolder(target.path)
      isProject = scan.isProject
      mainCandidate = scan.markdown[0] ?? null
    } catch (error) {
      console.error("[formatex] failed to scan launched folder", error)
    }
    const doc = store.createDocument(folderName(target.path), null, target.path, "formatex")
    try {
      const main = await initFolderProject(doc.id, isProject ? null : mainCandidate)
      if (main && main !== doc.mainFile) store.setMainFile(doc.id, main)
    } catch (error) {
      console.error("[formatex] failed to initialize launched folder project", error)
    }
    void router.navigate({ to: "/editor/$documentId", params: { documentId: doc.id } })
  }
}

/**
 * Handles a file (`.md`) or folder passed to Formatex on launch OR via single-instance handoff
 * when another "Open with Formatex" invocation happens while Formatex is already running.
 */
export async function handleLaunchTarget(router: AnyRouter): Promise<void> {
  if (!isTauri()) return
  const { invoke } = await import("@tauri-apps/api/core")
  const { listen } = await import("@tauri-apps/api/event")

  // Listen for future "Open with Formatex" handoffs from single-instance
  void listen<LaunchTarget>("open-launch-target", (event) => {
    if (event.payload) void openTarget(router, event.payload)
  })

  // Handle cold-start launch argument
  const target = await invoke<LaunchTarget | null>("take_launch_target").catch(() => null)
  if (target) await openTarget(router, target)
}
