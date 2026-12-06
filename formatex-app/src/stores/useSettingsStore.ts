import { create } from "zustand"
import { persist } from "zustand/middleware"
import type { SettingsSection } from "@/components/settings/sections"
import i18n, { applyLanguageSettings, DEFAULT_LANGUAGE, isSupportedLanguage, type AppLanguage } from "@/i18n"
import { SETTINGS_STORAGE_KEY } from "@/lib/persistedSettings"
import { createSafeJsonStorage } from "@/lib/safeStorage"
import type { CustomTheme } from "@/lib/editor/themes"
import { applyTheme, isThemePreference, watchSystemTheme, type ThemePreference } from "@/lib/theme"
import { applyWindowGlass, isWindowGlass, type WindowGlass } from "@/lib/windowGlass"

/** A percent (100 is the pane's width up to a readable limit), or the width / the whole page of the pane. */
export type PreviewZoom = number | "width" | "page"

export type SidebarTab = "files" | "outline" | "tags"

export type LibraryView = "grid" | "table" | "tree"
export const LIBRARY_VIEWS: readonly LibraryView[] = ["grid", "table", "tree"]

/** The three panels of the editor screen the title bar switches on and off. */
export interface EditorPanels {
  side: boolean
  editor: boolean
  preview: boolean
}

interface SettingsState {
  theme: ThemePreference
  /** Windows desktop backdrop effect behind the window (`none`, `mica`, `acrylic`). */
  windowGlass: WindowGlass
  setWindowGlass: (glass: WindowGlass) => void
  language: AppLanguage
  /** Sidebar of the tablet / desktop layouts (the phone layout uses the bottom bar instead). */
  sidebarOpen: boolean
  /** The editor shows the visual (live preview) view of Markdown instead of plain source. */
  visualEditor: boolean
  /** config.toml is shown as a settings screen instead of source. */
  configVisual: boolean
  /** The front matter's settings panel in the visual editor is open. */
  frontMatterOpen: boolean
  /** Base direction of the text editor: each line by its own letters, or everything right-to-left / left-to-right. */
  editorDirection: "auto" | "rtl" | "ltr"
  /** Long lines wrap in the text editor (on), or run on with a sideways scroll. */
  editorWrap: boolean
  /** The editor's side panel: the project's files, its headings, or the tag palette. */
  sidebarTab: SidebarTab
  /** Width of the editor's side panel in px, and the share of the editor row the preview takes in percent (desktop). */
  treeWidth: number
  previewPercent: number
  /** Which panels of the editor screen are shown (a wide window; a narrow one shows one at a time). */
  panels: EditorPanels
  setPanel: (panel: keyof EditorPanels, on: boolean) => void
  /** Zoom of the preview pages in percent; 100 fits the width of the pane. */
  previewZoom: PreviewZoom
  setPreviewZoom: (zoom: PreviewZoom) => void
  /** Zoom of the code editor in percent (View menu, Ctrl + plus / minus). */
  editorZoom: number
  setEditorZoom: (zoom: number) => void
  /** What the HTML export dialog chose (an experiment): the fonts inside the file, a copy button on code blocks. */
  /** The preview scrolls to the text being edited once it has been rebuilt. */
  previewFollow: boolean
  setPreviewFollow: (follow: boolean) => void
  /** How the library lists projects: cards, a table of the folder being shown, or the whole folder tree as an expandable table. */
  libraryView: LibraryView
  setLibraryView: (view: LibraryView) => void
  /** The document themes the user made: available in every project. */
  customThemes: Record<string, CustomTheme>
  setCustomThemes: (themes: Record<string, CustomTheme>) => void
  /** The section of the settings screen being shown. */
  settingsSection: SettingsSection
  setSettingsSection: (section: SettingsSection) => void
  setConfigVisual: (visual: boolean) => void
  setFrontMatterOpen: (open: boolean) => void
  setVisualEditor: (visual: boolean) => void
  setEditorDirection: (direction: "auto" | "rtl" | "ltr") => void
  setEditorWrap: (wrap: boolean) => void
  setSidebarTab: (tab: SidebarTab) => void
  setTreeWidth: (width: number) => void
  setPreviewPercent: (percent: number) => void
  setTheme: (theme: ThemePreference) => void
  setLanguage: (language: AppLanguage) => void
  /** Up to 15 recent Find queries, persisted across projects. */
  searchHistory: string[]
  addSearchHistory: (term: string) => void
  removeSearchHistory: (term: string) => void
  toggleSidebar: () => void
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      theme: "system",
      windowGlass: "none",
      setWindowGlass: (windowGlass) => {
        set({ windowGlass })
        applyWindowGlass(windowGlass, get().theme)
      },
      language: isSupportedLanguage(i18n.language) ? i18n.language : DEFAULT_LANGUAGE,
      sidebarOpen: true,
      visualEditor: false,
      editorDirection: "auto",
      editorWrap: true,
      sidebarTab: "files",
      treeWidth: 240,
      previewPercent: 45,
      panels: { side: true, editor: true, preview: true },
      // The last of the editor and the preview stays: an editor screen with neither would be empty
      setPanel: (panel, on) =>
        set((state) => {
          const next = { ...state.panels, [panel]: on }
          return next.editor || next.preview ? { panels: next } : state
        }),
      previewZoom: 100,
      setPreviewZoom: (zoom) => set({ previewZoom: typeof zoom === "number" ? Math.round(Math.min(Math.max(zoom, 30), 400)) : zoom }),
      editorZoom: 100,
      setEditorZoom: (zoom) => set({ editorZoom: Math.round(Math.min(Math.max(Number.isFinite(zoom) ? zoom : 100, 50), 300)) }),
      previewFollow: true,
      setPreviewFollow: (previewFollow) => set({ previewFollow }),
      libraryView: "grid",
      setLibraryView: (libraryView) => set({ libraryView }),
      customThemes: {},
      setCustomThemes: (customThemes) => set({ customThemes }),
      settingsSection: "appearance",
      setSettingsSection: (settingsSection) => set({ settingsSection }),
      configVisual: true,
      setConfigVisual: (configVisual) => set({ configVisual }),
      frontMatterOpen: false,
      setFrontMatterOpen: (frontMatterOpen) => set({ frontMatterOpen }),
      setVisualEditor: (visualEditor) => set({ visualEditor }),
      setEditorDirection: (editorDirection) => set({ editorDirection }),
      setEditorWrap: (editorWrap) => set({ editorWrap }),
      setSidebarTab: (sidebarTab) => set({ sidebarTab }),
      setTreeWidth: (width) => set({ treeWidth: Math.round(Math.min(Math.max(width, 160), 480)) }),
      setPreviewPercent: (percent) => set({ previewPercent: Math.round(Math.min(Math.max(percent, 20), 70)) }),

      setTheme: (theme) => {
        set({ theme })
        applyTheme(theme)
        watchSystemTheme(theme)
        applyWindowGlass(get().windowGlass, theme)
      },

      setLanguage: (language) => {
        set({ language })
        applyLanguageSettings(language)
        void i18n.changeLanguage(language)
      },

      searchHistory: [],
      addSearchHistory: (term) =>
        set((state) => {
          if (!term || !term.trim()) return state
          const next = [term, ...state.searchHistory.filter((item) => item !== term)].slice(0, 15)
          return { searchHistory: next }
        }),
      removeSearchHistory: (term) =>
        set((state) => ({ searchHistory: state.searchHistory.filter((item) => item !== term) })),

      toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
    }),
    {
      name: SETTINGS_STORAGE_KEY,
      storage: createSafeJsonStorage(),
      onRehydrateStorage: () => (state) => {
        if (!state) return
        // A stored value from an older / newer version may not be valid any more
        if (typeof state.previewZoom !== "number" && state.previewZoom !== "width" && state.previewZoom !== "page") state.previewZoom = 100
        if (typeof state.editorZoom !== "number" || !(state.editorZoom >= 50 && state.editorZoom <= 300)) state.editorZoom = 100
        if (typeof state.editorWrap !== "boolean") state.editorWrap = true
        if (!LIBRARY_VIEWS.includes(state.libraryView)) state.libraryView = "grid"
        if (!isThemePreference(state.theme)) state.theme = "system"
        if (!isWindowGlass(state.windowGlass)) state.windowGlass = "none"
        if (!isSupportedLanguage(state.language)) state.language = DEFAULT_LANGUAGE
        if (!Array.isArray(state.searchHistory)) state.searchHistory = []
        else state.searchHistory = state.searchHistory.filter((item): item is string => typeof item === "string" && item.trim() !== "").slice(0, 15)
        applyTheme(state.theme)
        watchSystemTheme(state.theme)
        applyWindowGlass(state.windowGlass, state.theme)
        applyLanguageSettings(state.language)
        void i18n.changeLanguage(state.language)
      },
    }
  )
)
