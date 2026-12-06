import { useEffect, useRef, useState } from "react"
import { Link } from "@tanstack/react-router"
import { ArrowLeft, Check, CircleAlert, EllipsisVertical, FileCode, FileDown, Files, Loader2, Pencil, RefreshCw, Settings2 } from "lucide-react"
import { useTranslation } from "react-i18next"
import { EditorMenus, PanelToggles } from "@/components/editor/EditorChrome"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { SegmentedControl } from "@/components/ui/segmented-control"
import type { DocumentItem } from "@/lib/db/types"
import { MainFileMenu } from "@/components/editor/MainFileMenu"
import { openProjectSettings } from "@/lib/editor/openSettings"
import { isDesktopApp, isTauri } from "@/lib/platform"
import { RemoteFilesMenu } from "./RemoteFilesMenu"
import { useEditorStore } from "@/stores/useEditorStore"
import { useLibraryStore } from "@/stores/useLibraryStore"

export type EditorTab = "edit" | "preview"

interface EditorToolbarProps {
  doc: DocumentItem
  /** Edit / Preview switch for screens too narrow to show both. */
  tab?: EditorTab
  onTabChange?: (tab: EditorTab) => void
  onToggleFiles: () => void
}

/** The project's title as plain text with an edit button; editing turns it into a field with an underline (the only underlined field of the app). */
function EditableTitle({ title, onRename }: { title: string; onRename: (title: string) => void }) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(title)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (editing) input.current?.select()
  }, [editing])

  const commit = () => {
    const next = draft.trim()
    if (next && next !== title) onRename(next)
    setEditing(false)
  }

  if (editing) {
    return (
      <input
        ref={input}
        dir="auto"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit()
          if (event.key === "Escape") setEditing(false)
        }}
        aria-label={t("library.titleLabel")}
        className="h-7 min-w-16 flex-1 border-0 border-b border-foreground bg-transparent px-1 text-sm font-semibold outline-none sm:w-56 sm:flex-none"
      />
    )
  }
  return (
    <div className="flex min-w-0 flex-1 items-center gap-0.5 sm:flex-none">
      <span
        dir="auto"
        className="min-w-0 max-w-56 truncate px-1 text-sm font-semibold"
        onClick={() => {
          setDraft(title)
          setEditing(true)
        }}
      >
        {title}
      </span>
      <Button
        variant="ghost"
        size="icon-xs"
        className="hidden text-muted-foreground sm:inline-flex"
        onClick={() => {
          setDraft(title)
          setEditing(true)
        }}
        title={t("common.rename")}
        aria-label={t("common.rename")}
      >
        <Pencil />
      </Button>
    </div>
  )
}

/** One compact row: back, title, save state, the Edit / Preview switch (narrow screens), files, settings and export. */
export function EditorToolbar({ doc, tab, onTabChange, onToggleFiles }: EditorToolbarProps) {
  const { t } = useTranslation()
  const kind = useEditorStore((state) => state.kind)
  const saveState = useEditorStore((state) => state.saveState)
  const exportStatus = useEditorStore((state) => state.exportStatus)
  const exportMessage = useEditorStore((state) => state.exportMessage)
  const exportHtmlStatus = useEditorStore((state) => state.exportHtmlStatus)
  const exportHtmlMessage = useEditorStore((state) => state.exportHtmlMessage)
  const syncStatus = useEditorStore((state) => state.syncStatus)
  const syncMessage = useEditorStore((state) => state.syncMessage)
  const renameDocument = useLibraryStore((state) => state.renameDocument)

  // In the desktop app the title bar carries the menus and the panel switches
  const ownChrome = !isDesktopApp()
  const exportingPdf = exportStatus === "working"
  const exportingHtml = exportHtmlStatus === "working"
  const syncing = syncStatus === "working"
  const syncTitle = syncStatus === "error" ? `${t("editor.syncFailed")}: ${syncMessage}` : syncStatus === "done" ? t("editor.synced", { count: Number(syncMessage) }) : t("editor.sync")
  const exportTitle = exportStatus === "error" ? `${t("editor.exportFailed")}: ${exportMessage}` : exportStatus === "done" ? t("editor.exported") : exportingPdf ? t("editor.exporting") : t("editor.export")
  const exportHtmlTitle = exportHtmlStatus === "error" ? `${t("editor.exportFailed")}: ${exportHtmlMessage}` : exportHtmlStatus === "done" ? t("editor.exported") : exportingHtml ? t("editor.exporting") : t("editor.exportHtml")

  return (
    <header className="flex h-11 shrink-0 items-center gap-1 sm:h-10 border-b border-border bg-background px-1.5 select-none">
      <Button variant="ghost" size="icon-sm" className="max-sm:size-9" asChild>
        <Link to="/" title={t("common.back")} aria-label={t("common.back")}>
          <ArrowLeft className="rtl:rotate-180" />
        </Link>
      </Button>

      <EditableTitle title={doc.title} onRename={(title) => renameDocument(doc.id, title)} />

      <span className="flex size-6 shrink-0 items-center justify-center text-muted-foreground" title={saveState === "saved" ? t("editor.saved") : saveState === "saving" ? t("editor.saving") : t("editor.saveFailed")} role="status">
        {saveState === "saving" ? <Loader2 className="size-3.5 animate-spin" /> : saveState === "error" ? <CircleAlert className="size-3.5 text-destructive" /> : <Check className="size-3.5" />}
      </span>

      {ownChrome && tab === undefined && <EditorMenus />}

      <span className="hidden flex-1 sm:block" />

      {tab && onTabChange && (
        <SegmentedControl
          value={tab}
          onValueChange={onTabChange}
          label={t("editor.title")}
          compact
          options={[
            { value: "edit", label: t("editor.edit") },
            { value: "preview", label: t("editor.preview") },
          ]}
        />
      )}

      {ownChrome && tab === undefined && <PanelToggles />}
      {ownChrome && tab !== undefined && (
        <Button variant="ghost" size="icon-sm" className="max-sm:size-9" onClick={onToggleFiles} title={t("editor.files")} aria-label={t("editor.files")}>
          <Files />
        </Button>
      )}
      {kind === "typst" ? (
        // A plain Typst project has no config.toml: the button chooses the main file
        <MainFileMenu>
          <Button variant="ghost" size="icon-sm" className="max-sm:size-9" title={t("kind.mainFile")} aria-label={t("kind.mainFile")}>
            <Settings2 />
          </Button>
        </MainFileMenu>
      ) : (
        <Button variant="ghost" size="icon-sm" className="max-sm:hidden" onClick={() => void openProjectSettings()} title={t("editor.settings")} aria-label={t("editor.settings")}>
          <Settings2 />
        </Button>
      )}
      {isTauri() && (
        // Files from the internet are downloaded once and kept; this downloads them again
        <>
          <Button variant="ghost" size="icon-sm" className="max-sm:hidden" disabled={syncing} onClick={() => void useEditorStore.getState().syncRemote()} title={syncTitle} aria-label={t("editor.sync")}>
            {syncing ? <Loader2 className="animate-spin" /> : syncStatus === "error" ? <CircleAlert className="text-destructive" /> : <RefreshCw />}
          </Button>
          <span className="max-sm:hidden"><RemoteFilesMenu disabled={syncing} /></span>
        </>
      )}
      <Button variant="secondary" size="sm" disabled={exportingHtml} onClick={() => void useEditorStore.getState().exportHtml()} title={exportHtmlTitle} aria-label={t("editor.exportHtml")} className="relative overflow-hidden ms-0.5 max-sm:hidden sm:ms-1">
        {exportingHtml ? <Loader2 className="animate-spin" data-icon="inline-start" /> : exportHtmlStatus === "error" ? <CircleAlert className="text-destructive" data-icon="inline-start" /> : <FileCode data-icon="inline-start" />}
        <span className="hidden sm:inline">{t("editor.exportHtml")}</span>
        {exportingHtml && <span className="fx-export-bar" aria-hidden="true" />}
      </Button>
      <Button size="sm" disabled={exportingPdf} onClick={() => void useEditorStore.getState().exportPdf()} title={exportTitle} aria-label={t("editor.export")} className="relative overflow-hidden ms-0.5 max-sm:hidden sm:ms-1">
        {exportingPdf ? <Loader2 className="animate-spin" data-icon="inline-start" /> : exportStatus === "error" ? <CircleAlert data-icon="inline-start" /> : <FileDown data-icon="inline-start" />}
        <span className="hidden sm:inline">{t("editor.export")}</span>
        {exportingPdf && <span className="fx-export-bar" aria-hidden="true" />}
      </Button>
      {/* A phone has no room for five more buttons of a finger's size: the rest are in one menu */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" className="max-sm:size-9 sm:hidden" title={t("editor.more")} aria-label={t("editor.more")}>
            {exportingPdf || exportingHtml || syncing ? <Loader2 className="animate-spin" /> : <EllipsisVertical />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-44" onCloseAutoFocus={(event) => event.preventDefault()}>
          {kind !== "typst" && (
            <DropdownMenuItem className="gap-2 px-2 text-[13px]" onSelect={() => void openProjectSettings()}>
              <Settings2 /> {t("editor.settings")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem className="gap-2 px-2 text-[13px]" disabled={exportingHtml} onSelect={() => void useEditorStore.getState().exportHtml()}>
            <FileCode /> {t("editor.exportHtml")}
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2 px-2 text-[13px]" disabled={exportingPdf} onSelect={() => void useEditorStore.getState().exportPdf()}>
            <FileDown /> {t("editor.export")}
          </DropdownMenuItem>
          {isTauri() && (
            <DropdownMenuItem className="gap-2 px-2 text-[13px]" disabled={syncing} onSelect={() => void useEditorStore.getState().syncRemote()}>
              <RefreshCw /> {t("editor.sync")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  )
}
