import { useRef, useState, type ReactNode } from "react"
import { startCompletion } from "@codemirror/autocomplete"
import { redo, selectAll, undo } from "@codemirror/commands"
import { Bold, Clipboard, Code, Copy, Italic, Link2, LocateFixed, Redo2, Scissors, TextSelect, Undo2, Tags } from "lucide-react"
import { useTranslation } from "react-i18next"
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuShortcut, ContextMenuTrigger } from "@/components/ui/context-menu"
import { copySelection, cutSelection, pasteClipboard } from "@/lib/editor/clipboard"
import { insertLink, insertText, toggleWrap } from "@/lib/editor/format"
import { previewPlaceForLine } from "@/lib/editor/previewPlace"
import { typstPlaceForOffset } from "@/lib/editor/typstIde"
import { desktopOs, hasFinePointer } from "@/lib/platform"
import { useEditorStore } from "@/stores/useEditorStore"
import { useEditorViewStore } from "@/stores/useEditorViewStore"
import { usePreviewScrollStore } from "@/stores/usePreviewScrollStore"
import { useHtmlSourceStore } from "@/stores/useHtmlSourceStore"
import { useSettingsStore } from "@/stores/useSettingsStore"
import { useWorkspaceStore } from "@/stores/useWorkspaceStore"

/** The right-click menu of the text editor: history, clipboard, selection, and for Markdown the formatting tools. */
export function EditorContextMenu({ markdown, children }: { markdown: boolean; children: ReactNode }) {
  const { t } = useTranslation()
  const view = useEditorViewStore((state) => state.view)
  const canUndo = useEditorViewStore((state) => state.canUndo)
  const canRedo = useEditorViewStore((state) => state.canRedo)
  const mod = desktopOs() === "macos" ? "⌘" : "Ctrl+"
  // Where the finger or the mouse last went down: "Go to preview" works from there
  const point = useRef<{ x: number; y: number } | null>(null)
  const touch = !hasFinePointer()
  const afterClose = useRef<(() => void) | null>(null)
  // On a touch screen a long press on empty text belongs to the system (it selects a word); the menu opens on selected text
  const [onSelection, setOnSelection] = useState(false)

  const pagesExist = useEditorStore((state) => state.pages.length > 0)
  const htmlAvailable = useHtmlSourceStore(state => state.available)
  const hasPages = pagesExist || htmlAvailable
  const plainTypst = useEditorStore((state) => state.kind) === "typst"

  /** Shows the place of the last press in the typeset pages: the preview scrolls to it and marks it (on a narrow screen it comes up). */
  const goToPreview = async () => {
    const { activePath, texts, kind } = useEditorStore.getState()
    const source = activePath ? texts[activePath] : undefined
    if (!view || !activePath || source === undefined) return
    const position = (point.current && view.posAtCoords(point.current)) ?? view.state.selection.main.head
    const line = view.state.doc.lineAt(position)
    if (useWorkspaceStore.getState().previewMode === "html" && kind !== "typst") {
      if (!useSettingsStore.getState().panels.preview) useSettingsStore.getState().setPanel("preview", true)
      useWorkspaceStore.getState().set({ tab: "preview" })
      useHtmlSourceStore.getState().show(activePath, position, true)
      return
    }
    // Plain Typst: Typst itself says where the text was typeset; Formatex: the engine's markers
    const place = kind === "typst" ? await typstPlaceForOffset(activePath, position) : previewPlaceForLine(activePath, source, line.number, position - line.from)
    if (!place) return
    // A hidden preview comes up first: its panel on a wide window, its tab on a narrow one
    if (!useSettingsStore.getState().panels.preview) useSettingsStore.getState().setPanel("preview", true)
    useWorkspaceStore.getState().set({ tab: "preview" })
    usePreviewScrollStore.getState().show(place, true)
  }

  const keepFocus = {
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault()
      const action = afterClose.current
      afterClose.current = null
      if (action) requestAnimationFrame(action)
    },
  }

  const run = (command: (target: NonNullable<typeof view>) => unknown) => () => {
    if (!view) return
    afterClose.current = () => {
      command(view)
      view.focus()
    }
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild disabled={touch && !onSelection}>
        <div
          className="h-full"
          onPointerDownCapture={(event) => {
            point.current = { x: event.clientX, y: event.clientY }
            if (!touch || !view) return
            const { from, to, empty } = view.state.selection.main
            const at = view.posAtCoords(point.current)
            setOnSelection(!empty && at !== null && at >= from && at <= to)
          }}
        >
          {children}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent {...keepFocus}>
        <ContextMenuItem disabled={!canUndo} onSelect={run(undo)}>
          <Undo2 /> {t("format.undo")} <ContextMenuShortcut>{mod}Z</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem disabled={!canRedo} onSelect={run(redo)}>
          <Redo2 /> {t("format.redo")} <ContextMenuShortcut>{mod}Y</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={run(cutSelection)}>
          <Scissors /> {t("menu.cut")} <ContextMenuShortcut>{mod}X</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem onSelect={run(copySelection)}>
          <Copy /> {t("menu.copy")} <ContextMenuShortcut>{mod}C</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem onSelect={run(pasteClipboard)}>
          <Clipboard /> {t("menu.paste")} <ContextMenuShortcut>{mod}V</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem onSelect={run(selectAll)}>
          <TextSelect /> {t("menu.selectAll")} <ContextMenuShortcut>{mod}A</ContextMenuShortcut>
        </ContextMenuItem>
        {plainTypst && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem disabled={!hasPages} onSelect={() => void goToPreview()}>
              <LocateFixed /> {t("menu.goToPreview")}
            </ContextMenuItem>
          </>
        )}
        {markdown && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem onSelect={run((v) => toggleWrap(v, "**"))}>
              <Bold /> {t("format.bold")} <ContextMenuShortcut>{mod}B</ContextMenuShortcut>
            </ContextMenuItem>
            <ContextMenuItem onSelect={run((v) => toggleWrap(v, "*"))}>
              <Italic /> {t("format.italic")} <ContextMenuShortcut>{mod}I</ContextMenuShortcut>
            </ContextMenuItem>
            <ContextMenuItem onSelect={run((v) => toggleWrap(v, "`"))}>
              <Code /> {t("format.code")}
            </ContextMenuItem>
            <ContextMenuItem onSelect={run((v) => insertLink(v))}>
              <Link2 /> {t("format.link")}
            </ContextMenuItem>
            <ContextMenuItem
              onSelect={run((v) => {
                insertText(v, "<")
                startCompletion(v)
              })}
            >
              <Tags /> {t("format.tag")}
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem disabled={!hasPages} onSelect={() => void goToPreview()}>
              <LocateFixed /> {t("menu.goToPreview")}
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  )
}
