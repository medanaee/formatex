/**
 * Every keyboard shortcut of the app, for the Help > Keyboard shortcuts dialog. A key is written with `Mod` (Ctrl, or Cmd on a Mac),
 * `Alt` (Option), `Shift` and the key itself; `mac` gives another combination where the Mac differs. Keep this list in step with
 * the key bindings: the editor's (`CodeEditor.tsx`, `src/lib/editor/`), CodeMirror's own defaults, the file tree's and the preview's.
 */
import type en from "@/i18n/locales/en.json"

export interface Shortcut {
  /** The label's key under `help.keys`. */
  id: keyof typeof en.help.keys
  /** One or more combinations, each a `+`-joined list: `Mod+Shift+K`. */
  keys: string[]
  mac?: string[]
}

export interface ShortcutGroup {
  /** The title's key under `help.groups`. */
  id: keyof typeof en.help.groups
  items: Shortcut[]
}

export const SHORTCUTS: readonly ShortcutGroup[] = [
  {
    id: "format",
    items: [
      { id: "bold", keys: ["Mod+B"] },
      { id: "italic", keys: ["Mod+I"] },
      { id: "parens", keys: ["Alt+9"] },
      { id: "brackets", keys: ["Alt+["] },
      { id: "braces", keys: ["Alt+]"] },
      { id: "surround", keys: ["(", "[", "{", '"', "'", "`", "$"] },
      { id: "tag", keys: ["<"] },
    ],
  },
  {
    id: "edit",
    items: [
      { id: "undo", keys: ["Mod+Z"] },
      { id: "redo", keys: ["Mod+Y", "Mod+Shift+Z"] },
      { id: "indent", keys: ["Tab", "Mod+]"] },
      { id: "outdent", keys: ["Shift+Tab", "Mod+["] },
      { id: "moveLine", keys: ["Alt+↑", "Alt+↓"] },
      { id: "copyLine", keys: ["Shift+Alt+↑", "Shift+Alt+↓"] },
      { id: "deleteLine", keys: ["Mod+Shift+K"] },
      { id: "lineBelow", keys: ["Mod+Enter"] },
      { id: "comment", keys: ["Mod+/"] },
      { id: "complete", keys: ["Ctrl+Space"] },
    ],
  },
  {
    id: "select",
    items: [
      { id: "arrows", keys: ["←", "→"] },
      { id: "nextMatch", keys: ["Mod+D"] },
      { id: "allMatches", keys: ["Mod+Shift+L"] },
      { id: "addCursor", keys: ["Alt+Click"] },
      { id: "oneCursor", keys: ["Esc"] },
      { id: "selectLine", keys: ["Alt+L"], mac: ["Ctrl+L"] },
      { id: "selectAll", keys: ["Mod+A"] },
    ],
  },
  {
    id: "search",
    items: [
      { id: "find", keys: ["Mod+F"] },
      { id: "findNext", keys: ["F3", "Mod+G"] },
      { id: "findPrevious", keys: ["Shift+F3", "Mod+Shift+G"] },
      { id: "goToLine", keys: ["Mod+Alt+G"] },
    ],
  },
  {
    id: "fold",
    items: [
      { id: "fold", keys: ["Ctrl+Shift+["], mac: ["Mod+Alt+["] },
      { id: "unfold", keys: ["Ctrl+Shift+]"], mac: ["Mod+Alt+]"] },
      { id: "foldAll", keys: ["Ctrl+Alt+["] },
      { id: "unfoldAll", keys: ["Ctrl+Alt+]"] },
    ],
  },
  {
    id: "view",
    items: [
      { id: "codeZoomIn", keys: ["Mod+=", "Mod+Wheel"] },
      { id: "codeZoomOut", keys: ["Mod+-"] },
      { id: "codeZoomReset", keys: ["Mod+0"] },
      { id: "previewZoom", keys: ["Ctrl+Wheel"] },
    ],
  },
  {
    id: "files",
    items: [
      { id: "fileCopy", keys: ["Mod+C", "Mod+X", "Mod+V"] },
      { id: "fileRename", keys: ["F2"] },
      { id: "fileDelete", keys: ["Delete"] },
      { id: "fileSelectAll", keys: ["Mod+A"] },
    ],
  },
]

const MAC_NAMES: Record<string, string> = { Mod: "⌘", Alt: "⌥", Shift: "⇧", Ctrl: "⌃", Enter: "↩", Delete: "⌫" }
const NAMES: Record<string, string> = { Mod: "Ctrl" }

/** The keys of one combination as they are labelled on this system's keyboard: `Mod+Shift+K` is Ctrl, Shift, K, or ⌘ ⇧ K. */
export function keyLabels(combination: string, mac: boolean): string[] {
  // `+` alone is never a key here, so it always joins
  return combination.split("+").map((part) => (mac ? MAC_NAMES[part] : NAMES[part]) ?? part)
}

/** The combinations of a shortcut on this system. */
export const combinations = (shortcut: Shortcut, mac: boolean): string[] => (mac && shortcut.mac ? shortcut.mac : shortcut.keys)
