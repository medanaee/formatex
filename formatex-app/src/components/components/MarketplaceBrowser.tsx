import { useEffect, useMemo, useState } from "react"
import { AlertTriangle, ArrowLeft, BadgeCheck, Check, Download, Loader2, Plus, RefreshCw, Search, Settings2 } from "lucide-react"
import { useTranslation } from "react-i18next"
import { ComponentIcon } from "@/components/components/ComponentIcon"
import { MarkdownView } from "@/components/components/MarkdownView"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useFormFactor } from "@/hooks/useFormFactor"
import {
  DEFAULT_MARKETPLACE_URL,
  getMarketplaceUrl,
  marketplaceApi,
  setMarketplaceUrl,
  type MarketplacePackage,
} from "@/lib/components/marketplaceApi"
import { cn } from "@/lib/utils"
import { useComponentsStore } from "@/stores/useComponentsStore"
import { useEditorStore } from "@/stores/useEditorStore"
import { useSchemaStore } from "@/stores/useSchemaStore"

export interface MarketplaceBrowserProps {
  mode: "global" | "project"
  projectId?: string | null
  onProjectInstalled?: (folderPath: string) => void
  initialSelected?: string
}

/** Returns true when `remote` is strictly newer than `local` (numeric semver segments). */
function isNewerVersion(remote: string, local?: string | null): boolean {
  if (!local) return false
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, "")
      .split("-")[0]
      .split(".")
      .map((n) => Number.parseInt(n, 10) || 0)
  const a = parse(remote)
  const b = parse(local)
  const len = Math.max(a.length, b.length)
  for (let i = 0; i < len; i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0)
    if (diff !== 0) return diff > 0
  }
  return false
}

export function MarketplaceBrowser({ mode, projectId, onProjectInstalled, initialSelected }: MarketplaceBrowserProps) {
  const { i18n } = useTranslation()
  const isFa = i18n.language.startsWith("fa")
  const wide = useFormFactor() !== "phone"
  const installed = useComponentsStore((state) => state.components)
  const projectFiles = useEditorStore((state) => state.files)

  const [registryUrl, setRegistryUrl] = useState(getMarketplaceUrl)
  const [showUrlEdit, setShowUrlEdit] = useState(false)
  const [packages, setPackages] = useState<MarketplacePackage[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [selectedName, setSelectedName] = useState<string | null>(initialSelected ?? null)
  const [installing, setInstalling] = useState<string | null>(null)
  const [installedNow, setInstalledNow] = useState<Set<string>>(new Set())
  const [projectVersions, setProjectVersions] = useState<Record<string, string>>({})
  const [readmes, setReadmes] = useState<Record<string, string>>({})
  const [loadingReadme, setLoadingReadme] = useState(false)

  const loadIndex = async (url = registryUrl) => {
    setLoading(true)
    setError(null)
    try {
      const idx = await marketplaceApi.fetchIndex(url)
      const list = idx.packages ?? []
      setPackages(list)
      setSelectedName((prev) => (prev && list.some((p) => p.name === prev) ? prev : wide ? (list[0]?.name ?? null) : null))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setPackages([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadIndex()
  }, [])

  const installedMap = useMemo(() => new Map(installed.map((c) => [c.name, c])), [installed])
  const projectManifestPaths = useMemo(() => {
    const out: { name: string; path: string }[] = []
    if (mode !== "project") return out
    for (const entry of projectFiles) {
      if (entry.kind === "file" && entry.path.endsWith("/manifest.toml")) {
        const folder = entry.path.slice(0, -"/manifest.toml".length)
        const base = folder.split("/").pop()
        if (base) out.push({ name: base, path: entry.path })
      }
    }
    return out
  }, [mode, projectFiles])

  const projectAddedNames = useMemo(() => new Set(projectManifestPaths.map((m) => m.name)), [projectManifestPaths])

  useEffect(() => {
    if (mode !== "project" || projectManifestPaths.length === 0) return
    let cancelled = false
    void Promise.all(
      projectManifestPaths.map(async ({ name, path }) => {
        try {
          const text = await useEditorStore.getState().load(path)
          const match = /^\s*version\s*=\s*"([^"]+)"/m.exec(text)
          return [name, match?.[1] ?? "0.0.0"] as const
        } catch {
          return [name, "0.0.0"] as const
        }
      }),
    ).then((entries) => {
      if (!cancelled) setProjectVersions(Object.fromEntries(entries))
    })
    return () => {
      cancelled = true
    }
  }, [mode, projectManifestPaths])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return packages
    return packages.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.author.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q)) ||
        p.description.en.toLowerCase().includes(q) ||
        p.description.fa.toLowerCase().includes(q),
    )
  }, [packages, query])

  const selectedPkg = useMemo(() => packages.find((p) => p.name === selectedName) ?? null, [packages, selectedName])

  useEffect(() => {
    if (!selectedPkg?.readmeUrl || readmes[selectedPkg.name] !== undefined) return
    let cancelled = false
    setLoadingReadme(true)
    void marketplaceApi
      .fetchReadme(selectedPkg.readmeUrl, registryUrl)
      .then((md) => {
        if (!cancelled) setReadmes((prev) => ({ ...prev, [selectedPkg.name]: md }))
      })
      .catch(() => {
        if (!cancelled) setReadmes((prev) => ({ ...prev, [selectedPkg.name]: "" }))
      })
      .finally(() => {
        if (!cancelled) setLoadingReadme(false)
      })
    return () => {
      cancelled = true
    }
  }, [selectedPkg?.name, selectedPkg?.readmeUrl, registryUrl])

  const handleInstall = async (pkg: MarketplacePackage) => {
    setInstalling(pkg.name)
    setError(null)
    try {
      if (mode === "global") {
        await marketplaceApi.installGlobal(pkg.name, "", registryUrl)
        await useComponentsStore.getState().refresh()
        await useSchemaStore.getState().refresh()
      } else if (projectId) {
        const folder = await marketplaceApi.installProject(projectId, pkg.name, registryUrl)
        setProjectVersions((prev) => ({ ...prev, [pkg.name]: pkg.version }))
        onProjectInstalled?.(folder)
      }
      setInstalledNow((prev) => new Set(prev).add(pkg.name))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setInstalling(null)
    }
  }

  const saveUrl = () => {
    setMarketplaceUrl(registryUrl)
    setShowUrlEdit(false)
    setReadmes({})
    void loadIndex(registryUrl)
  }

  const showList = wide || !selectedPkg
  const showDetail = wide || !!selectedPkg

  const selectedInstalled = mode === "global" && selectedPkg ? installedMap.get(selectedPkg.name) : undefined
  const selectedLocalVersion =
    mode === "global" ? selectedInstalled?.version : selectedPkg ? projectVersions[selectedPkg.name] : undefined
  const selectedHasUpdate = Boolean(selectedPkg && selectedLocalVersion && isNewerVersion(selectedPkg.version, selectedLocalVersion))
  const selectedUpToDate =
    mode === "global"
      ? Boolean(selectedPkg && (selectedInstalled || installedNow.has(selectedPkg.name)) && !selectedHasUpdate)
      : Boolean(selectedPkg && (projectAddedNames.has(selectedPkg.name) || installedNow.has(selectedPkg.name)) && !selectedHasUpdate)

  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden">
      {showList && (
        <aside className={cn("flex min-h-0 flex-col border-e border-border", wide ? "w-80 shrink-0" : "flex-1")}>
          <div className="flex h-10 shrink-0 items-center gap-1.5 border-b border-border px-2.5">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isFa ? "جستجوی کامپوننت یا تگ..." : "Search components or tags..."}
              dir="auto"
              className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
            />
            <Button variant="ghost" size="icon-xs" onClick={() => void loadIndex()} disabled={loading} title={isFa ? "بارگذاری مجدد" : "Refresh"}>
              <RefreshCw className={loading ? "size-3.5 animate-spin" : "size-3.5"} />
            </Button>
            <Button variant="ghost" size="icon-xs" onClick={() => setShowUrlEdit((v) => !v)} title={isFa ? "آدرس سرور مارکت‌پلیس" : "Marketplace URL"}>
              <Settings2 className="size-3.5" />
            </Button>
          </div>

          {showUrlEdit && (
            <div className="flex items-center gap-1.5 border-b border-border bg-muted/40 p-2">
              <Input
                dir="ltr"
                value={registryUrl}
                onChange={(e) => setRegistryUrl(e.target.value)}
                placeholder={DEFAULT_MARKETPLACE_URL}
                className="h-7 font-mono text-[11px]"
              />
              <Button size="sm" className="h-7 px-2.5 text-xs" onClick={saveUrl}>
                {isFa ? "ذخیره" : "Save"}
              </Button>
            </div>
          )}

          <ul className="min-h-0 flex-1 overflow-y-auto" role="list">
            {loading && packages.length === 0 && (
              <li className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                <span>{isFa ? "در حال دریافت..." : "Loading..."}</span>
              </li>
            )}
            {!loading && filtered.length === 0 && (
              <li className="p-6 text-center text-xs text-muted-foreground">
                {error ? error : isFa ? "کامپوننتی پیدا نشد." : "No matching components."}
              </li>
            )}
            {filtered.map((pkg) => {
              const isSelected = pkg.name === selectedPkg?.name
              const inst = mode === "global" ? installedMap.get(pkg.name) : undefined
              const localVersion = mode === "global" ? inst?.version : projectVersions[pkg.name]
              const hasUpdate = Boolean(localVersion && isNewerVersion(pkg.version, localVersion))
              const isInstalled =
                mode === "project"
                  ? projectAddedNames.has(pkg.name) || installedNow.has(pkg.name)
                  : Boolean(inst) || installedNow.has(pkg.name)
              return (
                <li key={pkg.name} className={cn("border-b border-border/60 transition-colors", isSelected && "bg-accent text-accent-foreground")}>
                  <button
                    type="button"
                    onClick={() => setSelectedName(pkg.name)}
                    className="flex w-full items-start gap-2.5 px-3 py-2.5 text-start outline-none"
                  >
                    <ComponentIcon
                      iconUrl={pkg.iconUrl ? (pkg.iconUrl.startsWith("lucide:") || !pkg.iconUrl.includes("/") ? pkg.iconUrl : `${registryUrl}${pkg.iconUrl}`) : null}
                      size="md"
                      className="mt-0.5"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span dir="ltr" className="truncate font-mono text-[13px] font-semibold">
                          {pkg.name}
                        </span>
                        {pkg.verified && <BadgeCheck className="size-3.5 shrink-0 text-primary" />}
                        <span dir="ltr" className="ms-auto shrink-0 font-mono text-[10px] text-muted-foreground">
                          v{pkg.version}
                        </span>
                      </div>
                      <p dir="auto" className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-muted-foreground">
                        {isFa ? pkg.description.fa || pkg.description.en : pkg.description.en || pkg.description.fa}
                      </p>
                      <div className="mt-1 flex items-center gap-1.5">
                        <span dir="ltr" className="truncate font-mono text-[10px] text-muted-foreground/80">
                          {pkg.tags.map((t) => `<${t}>`).join(" ")}
                        </span>
                        {hasUpdate ? (
                          <span className="ms-auto shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                            {isFa ? "آپدیت" : "Update"}
                          </span>
                        ) : isInstalled ? (
                          <span className="ms-auto shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                            {mode === "project" ? (isFa ? "اضافه شد" : "Added") : isFa ? "نصب‌شده" : "Installed"}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </button>
                </li>
              )
            })}
          </ul>
        </aside>
      )}

      {showDetail && (
        <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background">
          {!selectedPkg ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-xs text-muted-foreground">
              {error ? (
                <>
                  <AlertTriangle className="size-5 text-destructive" />
                  <p className="max-w-md text-destructive">{error}</p>
                </>
              ) : (
                <p>{isFa ? "یک کامپوننت را از لیست انتخاب کنید." : "Select a component from the list to inspect its documentation and install it."}</p>
              )}
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="mx-auto max-w-3xl px-6 py-6 sm:px-8">
                {!wide && (
                  <Button variant="ghost" size="sm" onClick={() => setSelectedName(null)} className="mb-3 -ms-2">
                    <ArrowLeft className="size-4" />
                    <span className="ms-1">{isFa ? "بازگشت به لیست" : "Back to list"}</span>
                  </Button>
                )}

                {error && (
                  <div className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                {/* Package Hero Header */}
                <div className="flex flex-wrap items-start gap-4 border-b border-border pb-5">
                  <ComponentIcon
                    iconUrl={selectedPkg.iconUrl ? (selectedPkg.iconUrl.startsWith("lucide:") || !selectedPkg.iconUrl.includes("/") ? selectedPkg.iconUrl : `${registryUrl}${selectedPkg.iconUrl}`) : null}
                    size="lg"
                    className="size-14"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 dir="ltr" className="font-mono text-xl font-bold tracking-tight">
                        {selectedPkg.name}
                      </h2>
                      <span dir="ltr" className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
                        v{selectedPkg.version}
                      </span>
                      {selectedPkg.verified && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                          <BadgeCheck className="size-3.5" />
                          {isFa ? "تأییدشده" : "Verified"}
                        </span>
                      )}
                      {selectedPkg.interactive && (
                        <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                          Interactive
                        </span>
                      )}
                    </div>
                    <p dir="auto" className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                      {isFa ? selectedPkg.description.fa || selectedPkg.description.en : selectedPkg.description.en || selectedPkg.description.fa}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <span>{selectedPkg.author}</span>
                      {selectedPkg.id && (
                        <>
                          <span>·</span>
                          <code dir="ltr" className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">{selectedPkg.id}</code>
                        </>
                      )}
                      {selectedPkg.prefix && (
                        <>
                          <span>·</span>
                          <code dir="ltr" className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">prefix: {selectedPkg.prefix}</code>
                        </>
                      )}
                      <span>·</span>
                      {selectedPkg.hasTyp && <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">PDF</span>}
                      {selectedPkg.hasHtml && <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">HTML</span>}
                      <span>·</span>
                      {selectedPkg.tags.map((tag) => (
                        <code key={tag} dir="ltr" className="rounded bg-muted/80 px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                          &lt;{tag}&gt;
                        </code>
                      ))}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <Button
                      size="lg"
                      variant={selectedUpToDate ? "outline" : "default"}
                      disabled={installing === selectedPkg.name || selectedUpToDate}
                      onClick={() => void handleInstall(selectedPkg)}
                    >
                      {installing === selectedPkg.name ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : selectedUpToDate ? (
                        <Check className="size-4" />
                      ) : mode === "project" ? (
                        <Plus className="size-4" />
                      ) : (
                        <Download className="size-4" />
                      )}
                      <span className="ms-1.5">
                        {selectedUpToDate
                          ? mode === "project"
                            ? isFa
                              ? "اضافه شد"
                              : "Added"
                            : isFa
                              ? "نصب‌شده"
                              : "Installed"
                          : selectedHasUpdate
                            ? isFa
                              ? `آپدیت به v${selectedPkg.version}`
                              : `Update to v${selectedPkg.version}`
                            : mode === "project"
                              ? isFa
                                ? "افزودن"
                                : "Add"
                              : isFa
                                ? "نصب کامپوننت"
                                : "Install"}
                      </span>
                    </Button>
                  </div>
                </div>

                {/* Rendered README Markdown */}
                <div className="mt-6">
                  {loadingReadme && readmes[selectedPkg.name] === undefined ? (
                    <div className="flex items-center gap-2 py-8 text-xs text-muted-foreground">
                      <Loader2 className="size-4 animate-spin" />
                      <span>{isFa ? "در حال بارگذاری مستندات..." : "Loading documentation..."}</span>
                    </div>
                  ) : readmes[selectedPkg.name] ? (
                    <MarkdownView source={readmes[selectedPkg.name]} />
                  ) : (
                    <p dir="auto" className="text-sm leading-relaxed text-muted-foreground">
                      {isFa ? selectedPkg.description.fa || selectedPkg.description.en : selectedPkg.description.en || selectedPkg.description.fa}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
