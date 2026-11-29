export const TASK_STORAGE_PREFIX = "fx-tasks:v1:"
export const TASK_STATE_EVENT = "fx-task-state"
export const NOTE_STORAGE_PREFIX = "fx-notes:v1:"
export const NOTE_STATE_EVENT = "fx-note-state"

/** Stable per-document key: uses embedded opaque doc hash (survives file copies/moves) before URL path. */
export function documentStorageScope(): string {
  if (typeof document !== "undefined") {
    const meta = document.querySelector('meta[name="fx-doc-id"]')?.getAttribute("content")?.trim()
    if (meta) return meta
    const islandsEl = document.getElementById("fx-islands-data")
    if (islandsEl?.textContent) {
      try {
        const parsed = JSON.parse(islandsEl.textContent) as { meta?: { docHash?: string } }
        if (parsed?.meta?.docHash) return parsed.meta.docHash
      } catch {}
    }
  }
  try { return window.location?.pathname || "" } catch { return "" }
}

export function taskStorageKey(): string {
  return `${TASK_STORAGE_PREFIX}${documentStorageScope()}`
}

export function noteStorageKey(): string {
  return `${NOTE_STORAGE_PREFIX}${documentStorageScope()}`
}

export function readTaskState(): Record<string, boolean> {
  if (typeof window === "undefined") return {}
  const win = window as unknown as { __fxPreviewToken?: string; __fxTaskState?: Record<string, boolean> }
  if (win.__fxPreviewToken) {
    const saved = win.__fxTaskState
    return saved && typeof saved === "object" && !Array.isArray(saved) ? { ...saved } : {}
  }
  try {
    const raw = window.localStorage.getItem(taskStorageKey())
    const parsed = raw ? JSON.parse(raw) as unknown : null
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, boolean> : {}
  } catch { return {} }
}

export function writeTaskState(state: Record<string, boolean>): void {
  if (typeof window === "undefined") return
  const win = window as unknown as { __fxPreviewToken?: string; __fxTaskState?: Record<string, boolean> }
  if (win.__fxPreviewToken) {
    win.__fxTaskState = { ...state }
    window.parent.postMessage({ fxToken: win.__fxPreviewToken, fxTaskState: state }, "*")
  } else {
    try {
      if (Object.keys(state).length === 0) window.localStorage.removeItem(taskStorageKey())
      else window.localStorage.setItem(taskStorageKey(), JSON.stringify(state))
    } catch {}
  }
  window.dispatchEvent(new CustomEvent(TASK_STATE_EVENT))
}

export function subscribeTaskState(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {}
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key === taskStorageKey()) listener()
  }
  window.addEventListener(TASK_STATE_EVENT, listener)
  window.addEventListener("storage", onStorage)
  return () => {
    window.removeEventListener(TASK_STATE_EVENT, listener)
    window.removeEventListener("storage", onStorage)
  }
}

export function readNoteState(): Record<string, string> {
  if (typeof window === "undefined") return {}
  const win = window as unknown as { __fxPreviewToken?: string; __fxNoteState?: Record<string, string> }
  if (win.__fxPreviewToken) {
    const saved = win.__fxNoteState
    if (saved && typeof saved === "object" && !Array.isArray(saved)) return { ...saved }
  }
  try {
    const raw = window.localStorage.getItem(noteStorageKey())
    const parsed = raw ? JSON.parse(raw) as unknown : null
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string") out[k] = v
    }
    return out
  } catch { return {} }
}

export function writeNoteState(state: Record<string, string>): void {
  if (typeof window === "undefined") return
  const win = window as unknown as { __fxPreviewToken?: string; __fxNoteState?: Record<string, string> }
  if (win.__fxPreviewToken) {
    win.__fxNoteState = { ...state }
    window.parent.postMessage({ fxToken: win.__fxPreviewToken, fxNoteState: state }, "*")
  }
  try {
    if (Object.keys(state).length === 0) window.localStorage.removeItem(noteStorageKey())
    else window.localStorage.setItem(noteStorageKey(), JSON.stringify(state))
  } catch {}
  window.dispatchEvent(new CustomEvent(NOTE_STATE_EVENT))
}

export function subscribeNoteState(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {}
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key === noteStorageKey()) listener()
  }
  window.addEventListener(NOTE_STATE_EVENT, listener)
  window.addEventListener("storage", onStorage)
  return () => {
    window.removeEventListener(NOTE_STATE_EVENT, listener)
    window.removeEventListener("storage", onStorage)
  }
}
