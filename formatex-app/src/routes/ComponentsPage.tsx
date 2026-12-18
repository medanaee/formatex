import { useEffect, useMemo, useState } from "react"
import { Link, useNavigate, useParams } from "@tanstack/react-router"
import { AlertTriangle, ArrowLeft, BookOpen, Check, CircleAlert, Code2, FileText, FolderOpen, Globe, Loader2, MoreHorizontal, Plus, RotateCcw, Scale, Search, Store, Tag, Trash2, User, Zap } from "lucide-react"
import { useTranslation } from "react-i18next"
import { ResponsiveDialog } from "@/components/common/ResponsiveDialog"
import { FileIcon } from "@/components/common/FileIcon"
import { ComponentIcon } from "@/components/components/ComponentIcon"
import { MarkdownView } from "@/components/components/MarkdownView"
import { CodeEditor, type RevealRequest } from "@/components/editor/CodeEditor"
import { DiagnosticList } from "@/components/editor/DiagnosticList"
import { PageHeader } from "@/components/layout/PageHeader"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { SegmentedControl } from "@/components/ui/segmented-control"
import { Switch } from "@/components/ui/switch"
import { useFormFactor } from "@/hooks/useFormFactor"
import { COMPONENT_FILES, componentsApi, type ComponentFile, type ComponentInfo } from "@/lib/components/api"
import { isTauri } from "@/lib/platform"
import { componentNameProblem, type ComponentKind } from "@/lib/components/template"
import type { Diagnostic } from "@/lib/compiler"
import { cn } from "@/lib/utils"
import { useComponentsStore } from "@/stores/useComponentsStore"

function Badge({ children, className }: { children: string; className?: string }) {
  return <span className={cn("shrink-0 rounded bg-muted px-1 text-[10px] leading-4 text-muted-foreground", className)}>{children}</span>
}

function OriginBadges({ info }: { info: ComponentInfo }) {
  const { t } = useTranslation()
  return (
    <>
      {info.origin === "user" && <Badge>{t("components.custom")}</Badge>}
      {info.origin === "store" && <Badge>{t("components.store")}</Badge>}
      {info.prefix && info.origin !== "builtin" && <Badge className="font-mono">{info.prefix}</Badge>}
      {info.modified && <Badge>{t("components.modified")}</Badge>}
      {info.problem && <AlertTriangle className="size-3.5 shrink-0 text-destructive" aria-label={info.problem} />}
    </>
  )
}

function ComponentGlyph({ info, size = "sm" }: { info: ComponentInfo; size?: "sm" | "lg" }) {
  return <ComponentIcon icon={info.icon} iconData={info.iconData} size={size} />
}

function safeFence(content: string): string {
  const longest = Math.max(2, ...[...content.matchAll(/`{3,}/g)].map((m) => m[0].length))
  return "`".repeat(longest + 1)
}

function buildFallbackMarkdown(info: ComponentInfo, docsRaw: string | undefined, schemaRaw: string | undefined, isFa: boolean): string {
  const lang = isFa ? "fa" : "en"
  const other = isFa ? "en" : "fa"
  const parts: string[] = []

  try {
    if (docsRaw) {
      const docs = JSON.parse(docsRaw) as Record<string, any>
      const block = docs[lang] ?? docs[other]
      if (block?.about) parts.push(String(block.about).trim())
      if (block?.more) parts.push(`## ${isFa ? "نکات" : "Notes"}\n\n${String(block.more).trim()}`)
      const ex = typeof docs.example === "string" ? docs.example : docs.example?.[lang] ?? docs.example?.[other]
      if (ex && String(ex).trim()) {
        const clean = String(ex).trim()
        const fence = safeFence(clean)
        parts.push(`## ${isFa ? "نمونه استفاده" : "Example"}\n\n${fence}markdown\n${clean}\n${fence}`)
      }
    }
  } catch {
    // Ignore malformed docs.json
  }

  try {
    if (schemaRaw) {
      const schema = JSON.parse(schemaRaw) as Record<string, any>
      const tagBlocks: string[] = []
      for (const [tag, spec] of Object.entries(schema)) {
        const desc = typeof spec?.description === "string" ? spec.description : spec?.description?.[lang] ?? spec?.description?.[other] ?? ""
        const lines = [`### \`<${tag}>\``]
        if (desc) lines.push(String(desc))
        const attrs = spec?.attrs && typeof spec.attrs === "object" ? Object.entries(spec.attrs) : []
        if (attrs.length > 0) {
          for (const [attrName, attrSpec] of attrs as [string, any][]) {
            const typeStr = attrSpec?.type === "enum" && Array.isArray(attrSpec.values) ? attrSpec.values.join(" | ") : String(attrSpec?.type ?? "string")
            const defStr = attrSpec?.default !== undefined && attrSpec?.default !== "" ? ` (default: \`${attrSpec.default}\`)` : ""
            const docStr = typeof attrSpec?.doc === "string" ? attrSpec.doc : attrSpec?.doc?.[lang] ?? attrSpec?.doc?.[other] ?? ""
            lines.push(`- \`${attrName}\` — \`${typeStr}\`${defStr}${docStr ? `: ${docStr}` : ""}`)
          }
        }
        tagBlocks.push(lines.join("\n\n"))
      }
      if (tagBlocks.length > 0) {
        parts.push(`## ${isFa ? "تگ‌ها و ویژگی‌ها" : "Tags & Attributes"}\n\n${tagBlocks.join("\n\n")}`)
      }
    }
  } catch {
    // Ignore malformed schema.json
  }

  if (parts.length === 0) {
    return isFa
      ? `توضیحاتی برای کامپوننت \`${info.name}\` ثبت نشده است.`
      : `No documentation available for \`${info.name}\`.`
  }
  return parts.join("\n\n")
}

type OriginFilter = "all" | "builtin" | "store" | "user"

function ComponentList({ selected }: { selected?: string }) {
  const { t, i18n } = useTranslation()
  const isFa = i18n.language.startsWith("fa")
  const navigate = useNavigate()
  const components = useComponentsStore((state) => state.components)
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<OriginFilter>("all")

  const counts = useMemo(() => {
    const out = { all: components.length, builtin: 0, store: 0, user: 0 }
    for (const c of components) {
      if (c.origin === "builtin") out.builtin++
      else if (c.origin === "store") out.store++
      else out.user++
    }
    return out
  }, [components])

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return components.filter((c) => {
      if (filter !== "all" && c.origin !== filter) return false
      if (!needle) return true
      return c.name.includes(needle) || c.tags.some((tag) => tag.includes(needle))
    })
  }, [components, query, filter])

  const filters: { id: OriginFilter; label: string; count: number }[] = [
    { id: "all", label: isFa ? "همه" : "All", count: counts.all },
    { id: "builtin", label: isFa ? "هسته" : "Core", count: counts.builtin },
    { id: "store", label: isFa ? "مارکت" : "Store", count: counts.store },
    { id: "user", label: isFa ? "شخصی" : "Custom", count: counts.user },
  ]

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border px-3">
        <Search className="size-3.5 shrink-0 text-muted-foreground" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("components.search")}
          aria-label={t("components.search")}
          dir="auto"
          className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
        />
      </div>
      <div className="flex shrink-0 items-center gap-1 border-b border-border px-2 py-1.5 select-none" role="tablist" aria-label={isFa ? "فیلتر کامپوننت‌ها" : "Filter components"}>
        {filters.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={filter === item.id}
            onClick={() => setFilter(item.id)}
            className={cn(
              "inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-md border px-2 text-[11px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              filter === item.id
                ? "border-border bg-secondary text-foreground"
                : "border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground",
            )}
          >
            <span>{item.label}</span>
            <span className="font-mono text-[10px] opacity-60">{item.count}</span>
          </button>
        ))}
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto" role="list">
        {shown.length === 0 && <li className="p-4 text-center text-xs text-muted-foreground">{t("components.empty")}</li>}
        {shown.map((info) => (
          <li key={info.name} className={cn("flex items-center gap-2 border-b border-border/60 pe-2 ps-3", info.name === selected && "bg-accent text-accent-foreground")}>
            <button type="button" onClick={() => void navigate({ to: "/components/$name", params: { name: info.name } })} className={cn("flex min-w-0 flex-1 items-center gap-2.5 py-1.5 text-start outline-none focus-visible:underline", !info.enabled && "opacity-50")}>
              <ComponentGlyph info={info} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span dir="ltr" className="truncate font-mono text-[13px]">{info.name}</span>
                  {info.version && (
                    <span dir="ltr" className="shrink-0 font-mono text-[10px] text-muted-foreground/80">
                      v{info.version}
                    </span>
                  )}
                  {info.interactive && (
                    <span title="Interactive" className="shrink-0 text-amber-500">
                      <Zap className="size-3" />
                    </span>
                  )}
                  <OriginBadges info={info} />
                </span>
                <span dir="ltr" className="block truncate text-[11px] text-muted-foreground">
                  {info.tags.length ? info.tags.map((tag) => `<${tag}>`).join(" ") : "—"}
                </span>
              </span>
            </button>
            <Switch size="sm" checked={info.enabled} aria-label={t("components.enabled")} onCheckedChange={(enabled) => void useComponentsStore.getState().setEnabled(info.name, enabled)} />
          </li>
        ))}
      </ul>
    </div>
  )
}

function NewComponentDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const components = useComponentsStore((state) => state.components)
  const [name, setName] = useState("")
  const [kind, setKind] = useState<ComponentKind>("inline")

  const typed = name.trim()
  const problem = typed ? componentNameProblem(typed, new Set(components.map((c) => c.name))) : null

  const submit = async () => {
    if (!typed || problem) return
    await useComponentsStore.getState().create(typed, kind)
    onOpenChange(false)
    setName("")
    void navigate({ to: "/components/$name", params: { name: typed } })
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("components.new")}
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button size="lg" disabled={!typed || problem !== null} onClick={() => void submit()}>
            {t("common.create")}
          </Button>
        </>
      }
    >
      <div className="grid gap-2">
        <Input
          dir="ltr"
          autoFocus
          value={name}
          placeholder={t("components.namePlaceholder")}
          aria-label={t("components.name")}
          aria-invalid={problem !== null}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && void submit()}
          className="h-10 font-mono"
        />
        <p className={cn("h-4 text-xs", problem ? "text-destructive" : "text-transparent")} role={problem ? "alert" : undefined}>
          {problem ? t(`components.problem.${problem}`) : "."}
        </p>
        <SegmentedControl
          value={kind}
          onValueChange={setKind}
          label={t("components.kind")}
          options={[
            { value: "inline", label: t("components.inline") },
            { value: "block", label: t("components.block") },
          ]}
        />
      </div>
    </ResponsiveDialog>
  )
}

function ComponentEditor({ name }: { name: string }) {
  const { t, i18n } = useTranslation()
  const isFa = i18n.language.startsWith("fa")
  const navigate = useNavigate()
  const wide = useFormFactor() !== "phone"
  const info = useComponentsStore((state) => state.components.find((c) => c.name === name))
  const [view, setView] = useState<"overview" | "code">("overview")
  const [file, setFile] = useState<ComponentFile>("typst.typ")
  const text = useComponentsStore((state) => state.texts[`${name}/${file}`])
  const docsText = useComponentsStore((state) => state.texts[`${name}/docs.json`])
  const schemaText = useComponentsStore((state) => state.texts[`${name}/schema.json`])
  const saveState = useComponentsStore((state) => state.saveState)
  const check = useComponentsStore((state) => state.check)
  const [reveal, setReveal] = useState<RevealRequest | null>(null)
  const [confirm, setConfirm] = useState<"delete" | "revert" | null>(null)
  const [readme, setReadme] = useState<string | null>(null)
  const [readmeLoaded, setReadmeLoaded] = useState(false)

  useEffect(() => {
    if (view === "code") {
      void useComponentsStore.getState().open(name, file)
    } else {
      void useComponentsStore.getState().open(name, "docs.json")
      void useComponentsStore.getState().open(name, "schema.json")
    }
  }, [name, file, view, info?.modified])

  useEffect(() => {
    let cancelled = false
    setReadmeLoaded(false)
    void componentsApi
      .readme(name)
      .then((md) => {
        if (!cancelled) {
          setReadme(md && md.trim() ? md : null)
          setReadmeLoaded(true)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setReadme(null)
          setReadmeLoaded(true)
        }
      })
    return () => {
      cancelled = true
    }
  }, [name, info?.readme, info?.modified])

  const go = (diagnostic: Diagnostic) => {
    const target = /^components\/(.+)\.typ$/.exec(diagnostic.path ?? "")?.[1]
    if (!target || !diagnostic.line) return
    setView("code")
    if (target !== name) void navigate({ to: "/components/$name", params: { name: target } })
    else setReveal({ path: `component:${name}`, line: diagnostic.line, column: diagnostic.column ?? 1, id: Date.now() })
  }

  const overviewMarkdown = useMemo(() => {
    if (!info) return ""
    if (readme) return readme
    return buildFallbackMarkdown(info, docsText, schemaText, isFa)
  }, [info, readme, docsText, schemaText, isFa])

  if (!info) return <div className="flex h-full items-center justify-center text-xs text-muted-foreground">{t("components.select")}</div>

  const custom = info.origin !== "builtin"
  const problems = check?.diagnostics ?? []

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-10 shrink-0 items-center gap-1.5 border-b border-border ps-1 pe-2 select-none">
        {!wide && (
          <Button variant="ghost" size="icon-lg" asChild>
            <Link to="/components" title={t("components.back")} aria-label={t("components.back")}>
              <ArrowLeft className="rtl:rotate-180" />
            </Link>
          </Button>
        )}
        <span dir="ltr" className={cn("truncate font-mono text-[13px] font-semibold", wide && "ps-2")}>{info.name}</span>
        <OriginBadges info={info} />
        <span className="flex-1" />
        <SegmentedControl
          compact
          value={view}
          onValueChange={setView}
          label={isFa ? "حالت نمایش" : "View mode"}
          options={[
            { value: "overview", label: isFa ? "مستندات" : "Overview", icon: <BookOpen /> },
            { value: "code", label: isFa ? "کد" : "Code", icon: <Code2 /> },
          ]}
        />
        {view === "code" && (
          <span className="flex size-6 shrink-0 items-center justify-center text-muted-foreground" role="status" title={saveState === "saved" ? t("editor.saved") : saveState === "saving" ? t("editor.saving") : t("editor.saveFailed")}>
            {saveState === "saving" ? <Loader2 className="size-3.5 animate-spin" /> : saveState === "error" ? <CircleAlert className="size-3.5 text-destructive" /> : <Check className="size-3.5" />}
          </span>
        )}
        <Switch size="sm" checked={info.enabled} aria-label={t("components.enabled")} onCheckedChange={(enabled) => void useComponentsStore.getState().setEnabled(name, enabled)} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-lg" aria-label={t("files.more")}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-52">
            {info.modified && (
              <DropdownMenuItem onSelect={() => setConfirm("revert")}>
                <RotateCcw /> {t("components.revert")}
              </DropdownMenuItem>
            )}
            {info.modified && custom && <DropdownMenuSeparator />}
            {custom && (
              <DropdownMenuItem variant="destructive" onSelect={() => setConfirm("delete")}>
                <Trash2 /> {t("components.delete")}
              </DropdownMenuItem>
            )}
            {!info.modified && !custom && (
              <DropdownMenuItem disabled>
                <RotateCcw /> {t("components.revert")}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      {info.problem && (
        <p dir="auto" className="flex items-start gap-2 border-b border-border bg-muted/40 px-3 py-1.5 text-xs">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-destructive" /> {info.problem}
        </p>
      )}

      {view === "overview" ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl px-6 py-6 sm:px-8">
            <div className="border-b border-border pb-5">
              <div className="flex flex-wrap items-start gap-4">
                <ComponentGlyph info={info} size="lg" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 dir="ltr" className="font-mono text-xl font-bold tracking-tight">
                      {info.name}
                    </h2>
                    {info.version && (
                      <span dir="ltr" className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
                        v{info.version}
                      </span>
                    )}
                    <OriginBadges info={info} />
                  </div>
                  {info.description && (
                    <p dir="auto" className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                      {info.description}
                    </p>
                  )}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {info.interactive ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                        <Zap className="size-3" />
                        <span>{isFa ? "تعاملی (Interactive)" : "Interactive"}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/50 px-2 py-0.5 text-[11px] text-muted-foreground">
                        <span>{isFa ? "ایستا (Static)" : "Static"}</span>
                      </span>
                    )}
                    {info.hasTyp && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/50 px-2 py-0.5 text-[11px] text-muted-foreground">
                        <FileText className="size-3" />
                        <span>PDF / Typst</span>
                      </span>
                    )}
                    {info.hasHtml && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/50 px-2 py-0.5 text-[11px] text-muted-foreground">
                        <Globe className="size-3" />
                        <span>HTML</span>
                      </span>
                    )}
                  </div>
                </div>
                <Button variant="outline" size="sm" onClick={() => setView("code")}>
                  <Code2 className="size-3.5" />
                  <span className="ms-1.5">{isFa ? "ویرایش کد" : "Edit Code"}</span>
                </Button>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-border/70 bg-muted/25 px-3.5 py-2.5 text-xs">
                {info.id && (
                  <div className="inline-flex items-center gap-1.5">
                    <span className="text-muted-foreground">ID:</span>
                    <code dir="ltr" className="rounded bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground ring-1 ring-border">
                      {info.id}
                    </code>
                  </div>
                )}
                {info.prefix && (
                  <div className="inline-flex items-center gap-1.5">
                    <span className="text-muted-foreground">{isFa ? "پیشوند:" : "Prefix:"}</span>
                    <code dir="ltr" className="rounded bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground ring-1 ring-border">
                      {info.prefix}
                    </code>
                  </div>
                )}
                {info.tags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-muted-foreground">{isFa ? "تگ‌ها:" : "Tags:"}</span>
                    {info.tags.map((tag) => (
                      <code key={tag} dir="ltr" className="rounded bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground ring-1 ring-border">
                        &lt;{tag}&gt;
                      </code>
                    ))}
                  </div>
                )}
                {info.author && (
                  <div className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <User className="size-3.5" />
                    <span dir="auto" className="text-foreground">{info.author}</span>
                  </div>
                )}
                {info.license && (
                  <div className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <Scale className="size-3.5" />
                    <span dir="ltr" className="font-mono text-[11px] text-foreground">{info.license}</span>
                  </div>
                )}
                {info.categories && info.categories.length > 0 && (
                  <div className="inline-flex flex-wrap items-center gap-1 text-muted-foreground">
                    <Tag className="size-3.5" />
                    {info.categories.map((cat) => (
                      <span key={cat} className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-foreground">
                        {cat}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-6">
              {!readmeLoaded ? (
                <div className="flex items-center gap-2 py-8 text-xs text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  <span>{isFa ? "در حال بارگذاری مستندات..." : "Loading documentation..."}</span>
                </div>
              ) : (
                <MarkdownView source={overviewMarkdown} />
              )}
            </div>
          </div>
        </div>
      ) : (
        <>
          <nav className="flex h-10 shrink-0 items-stretch overflow-x-auto border-b border-border [scrollbar-width:none]" aria-label={t("components.files")}>
            {COMPONENT_FILES.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={file === value}
                onClick={() => setFile(value)}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 rounded-none border-b-2 px-2.5 font-mono text-xs outline-none focus-visible:bg-accent",
                  file === value ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                <FileIcon path={value} kind="file" size={14} />
                <span dir="ltr">{value}</span>
              </button>
            ))}
          </nav>

          <div className="min-h-0 flex-1">
            {text !== undefined && (
              <CodeEditor path={`component:${name}/${file}`} kind={file === "typst.typ" ? "typst" : file.endsWith(".toml") ? "toml" : "code"} value={text} reveal={reveal} onChange={(next) => useComponentsStore.getState().edit(name, next, file)} />
            )}
          </div>
        </>
      )}

      {check && !check.ok && <p className="border-t border-border bg-muted/40 px-3 py-1 text-xs text-destructive">{t("components.libraryBroken")}</p>}
      {problems.length > 0 && <DiagnosticList diagnostics={problems} onGo={go} className="max-h-[35%] shrink-0 border-t border-border" />}

      <ResponsiveDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={confirm === "revert" ? t("components.revert") : t("components.delete")}
        description={confirm === "revert" ? t("components.revertConfirm") : t("components.deleteConfirm", { name })}
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setConfirm(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="destructive"
              size="lg"
              onClick={() => {
                const wasCustom = custom
                setConfirm(null)
                void useComponentsStore
                  .getState()
                  .remove(name)
                  .then(() => {
                    if (wasCustom) void navigate({ to: "/components" })
                  })
              }}
            >
              {confirm === "revert" ? t("components.revert") : t("common.delete")}
            </Button>
          </>
        }
      />
    </div>
  )
}

/**
 * The component library: the engine's built-in components and the user's own. Each is one Typst file with the code of its tags
 * and their schema; edit it, add one, disable one. A saved component is checked at once, its tags join autocomplete, and the
 * registry the engine imports is regenerated by the app, so nobody runs a script.
 */
export function ComponentsPage() {
  const { t, i18n } = useTranslation()
  const isFa = i18n.language.startsWith("fa")
  const { name } = useParams({ strict: false }) as { name?: string }
  const wide = useFormFactor() !== "phone"
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    void useComponentsStore.getState().refresh()
  }, [])

  const openComponentsFolder = async () => {
    await componentsApi.openDir()
  }

  const showList = wide || !name
  const showEditor = wide || !!name

  return (
    <>
      {showList && (
        <PageHeader
          title={t("components.title")}
          actions={
            <div className="flex items-center gap-1.5">
              {isTauri() && (
                <Button variant="outline" size="lg" onClick={() => void openComponentsFolder()} title={isFa ? "باز کردن پوشه کامپوننت‌ها" : "Open components folder"} className="max-sm:size-10 max-sm:px-0">
                  <FolderOpen data-icon="inline-start" />
                  <span className="hidden md:inline">{isFa ? "پوشه" : "Folder"}</span>
                </Button>
              )}
              <Button variant="outline" size="lg" asChild className="max-sm:size-10 max-sm:px-0">
                <Link to="/marketplace">
                  <Store data-icon="inline-start" />
                  <span className="hidden sm:inline">{isFa ? "مارکت‌پلیس" : "Marketplace"}</span>
                </Link>
              </Button>
              <Button size="lg" onClick={() => setCreating(true)} className="max-sm:size-10 max-sm:px-0 max-sm:has-data-[icon=inline-start]:px-0">
                <Plus data-icon="inline-start" />
                <span className="hidden sm:inline">{t("components.new")}</span>
                <span className="sr-only sm:hidden">{t("components.new")}</span>
              </Button>
            </div>
          }
        />
      )}
      <div className="flex min-h-0 flex-1">
        {showList && (
          <aside className={cn("min-h-0 border-e border-border", wide ? "w-72 shrink-0" : "flex-1")}>
            <ComponentList selected={name} />
          </aside>
        )}
        {showEditor && <section className="min-w-0 flex-1">{name ? <ComponentEditor key={name} name={name} /> : <div className="flex h-full items-center justify-center text-xs text-muted-foreground">{t("components.select")}</div>}</section>}
      </div>
      <NewComponentDialog open={creating} onOpenChange={setCreating} />
    </>
  )
}
