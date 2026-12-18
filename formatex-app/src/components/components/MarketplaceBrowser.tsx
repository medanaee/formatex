import { useEffect, useMemo, useState } from "react"
import { AlertTriangle, ArrowLeft, BadgeCheck, Check, Download, Loader2, RefreshCw, Search, Settings2, Sparkles, Tag } from "lucide-react"
import { useTranslation } from "react-i18next"
import { MarkdownView } from "@/components/components/MarkdownView"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useFormFactor } from "@/hooks/useFormFactor"
import {
  DEFAULT_MARKETPLACE_URL,
  getMarketplaceUrl,
  marketplaceApi,
  setMarketplaceUrl,
  validatePrefixInput,
  type MarketplacePackage,
} from "@/lib/components/marketplaceApi"
import { cn } from "@/lib/utils"
import { useComponentsStore } from "@/stores/useComponentsStore"
import { useSchemaStore } from "@/stores/useSchemaStore"

export interface MarketplaceBrowserProps {
  mode: "global" | "project"
  projectId?: string | null
  onProjectInstalled?: (folderPath: string) => void
  initialSelected?: string
}

export function MarketplaceBrowser({ mode, projectId, onProjectInstalled, initialSelected }: MarketplaceBrowserProps) {
  const { i18n } = useTranslation()
  const isFa = i18n.language.startsWith("fa")
  const wide = useFormFactor() !== "phone"
  const installed = useComponentsStore((state) => state.components)

  const [registryUrl, setRegistryUrl] = useState(getMarketplaceUrl)
  const [showUrlEdit, setShowUrlEdit] = useState(false)
  const [packages, setPackages] = useState<MarketplacePackage[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [selectedName, setSelectedName] = useState<string | null>(initialSelected ?? null)
  const [installing, setInstalling] = useState<string | null>(null)
  const [installedNow, setInstalledNow] = useState<Set<string>>(new Set())
  const [prefixes, setPrefixes] = useState<Record<string, string>>({})
  const [showPrefixInput, setShowPrefixInput] = useState(false)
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

  const existingTags = useMemo(() => {
    const map = new Map<string, string>()
    for (const c of installed) {
      if (!c.enabled) continue
      for (const tag of c.tags) map.set(tag, c.name)
    }
    return map
  }, [installed])

  const installedNames = useMemo(() => new Set(installed.map((c) => c.name)), [installed])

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
    setShowPrefixInput(false)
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
    const pfx = (prefixes[pkg.name] ?? "").trim()
    if (mode === "global") {
      const pfxErr = validatePrefixInput(pfx)
      if (pfxErr) {
        setError(pfxErr)
        return
      }
    }
    setInstalling(pkg.name)
    setError(null)
    try {
      if (mode === "global") {
        await marketplaceApi.installGlobal(pkg.name, pfx, registryUrl)
        await useComponentsStore.getState().refresh()
        await useSchemaStore.getState().refresh()
      } else if (projectId) {
        const folder = await marketplaceApi.installProject(projectId, pkg.name, registryUrl)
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

  const activePfx = selectedPkg ? (prefixes[selectedPkg.name] ?? "").trim() : ""
  const activePfxErr = mode === "global" && selectedPkg ? validatePrefixInput(activePfx) : null
  const activeConflicts = useMemo(() => {
    if (!selectedPkg || mode !== "global") return []
    return selectedPkg.tags.filter((tag) => {
      const effective = activePfx ? `${activePfx}${tag}` : tag
      const owner = existingTags.get(effective)
      return owner && owner !== selectedPkg.name
    })
  }, [selectedPkg, mode, activePfx, existingTags])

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
              const isInstalled = (mode === "global" && installedNames.has(pkg.name)) || installedNow.has(pkg.name)
              return (
                <li key={pkg.name} className={cn("border-b border-border/60 transition-colors", isSelected && "bg-accent text-accent-foreground")}>
                  <button
                    type="button"
                    onClick={() => setSelectedName(pkg.name)}
                    className="flex w-full items-start gap-2.5 px-3 py-2.5 text-start outline-none"
                  >
                    {pkg.iconUrl ? (
                      <img
                        src={`${registryUrl}${pkg.iconUrl}`}
                        alt=""
                        className="mt-0.5 size-8 shrink-0 rounded-md border border-border bg-muted/40 p-1.5 dark:invert"
                      />
                    ) : (
                      <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40 text-muted-foreground">
                        <Sparkles className="size-4" />
                      </div>
                    )}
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
                        {isInstalled && (
                          <span className="ms-auto shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                            {isFa ? "نصب‌شده" : "Installed"}
                          </span>
                        )}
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
                  {selectedPkg.iconUrl ? (
                    <img
                      src={`${registryUrl}${selectedPkg.iconUrl}`}
                      alt=""
                      className="size-14 shrink-0 rounded-xl border border-border bg-muted/40 p-2.5 dark:invert"
                    />
                  ) : (
                    <div className="flex size-14 shrink-0 items-center justify-center rounded-xl border border-border bg-muted/40 text-muted-foreground">
                      <Sparkles className="size-6" />
                    </div>
                  )}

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
                      <span>·</span>
                      {selectedPkg.hasTyp && <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">PDF</span>}
                      {selectedPkg.hasHtml && <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">HTML</span>}
                      <span>·</span>
                      {selectedPkg.tags.map((tag) => (
                        <code key={tag} dir="ltr" className="rounded bg-muted/80 px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                          &lt;{activePfx ? `${activePfx}${tag}` : tag}&gt;
                        </code>
                      ))}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <Button
                      size="lg"
                      variant={installedNow.has(selectedPkg.name) ? "outline" : "default"}
                      disabled={installing === selectedPkg.name || Boolean(activePfxErr)}
                      onClick={() => void handleInstall(selectedPkg)}
                    >
                      {installing === selectedPkg.name ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : installedNow.has(selectedPkg.name) ? (
                        <Check className="size-4" />
                      ) : (
                        <Download className="size-4" />
                      )}
                      <span className="ms-1.5">
                        {installedNow.has(selectedPkg.name)
                          ? isFa
                            ? "نصب شد"
                            : "Installed"
                          : mode === "global" && installedNames.has(selectedPkg.name)
                            ? isFa
                              ? "آپدیت"
                              : "Update"
                            : isFa
                              ? "نصب کامپوننت"
                              : "Install"}
                      </span>
                    </Button>
                    {mode === "global" && (
                      <button
                        type="button"
                        onClick={() => setShowPrefixInput((v) => !v)}
                        className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                      >
                        <Tag className="size-3" />
                        <span>{activePfx ? `prefix: ${activePfx}` : isFa ? "تنظیم پیشوند (اختیاری)" : "Custom prefix (optional)"}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Collision warning / optional prefix box */}
                {mode === "global" && (activeConflicts.length > 0 || showPrefixInput || activePfx.length > 0) && (
                  <div className="mt-4 space-y-2 rounded-lg border border-border bg-muted/30 p-3">
                    {activeConflicts.length > 0 && (
                      <div className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400">
                        <AlertTriangle className="size-4 shrink-0" />
                        <span>
                          {isFa
                            ? `تگ‌های (${activeConflicts.join(", ")}) قبلاً وجود دارند. یک پیشوند وارد کنید (مثل ui-) تا هم‌زمان نصب شوند:`
                            : `Tag collision (${activeConflicts.join(", ")}). Enter a prefix (e.g. "ui-") to install side-by-side:`}
                        </span>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        dir="ltr"
                        value={prefixes[selectedPkg.name] ?? ""}
                        onChange={(e) => setPrefixes((prev) => ({ ...prev, [selectedPkg.name]: e.target.value }))}
                        placeholder='prefix (e.g. "ui-") — "f-" reserved'
                        className="h-8 max-w-64 font-mono text-xs"
                      />
                      {activePfxErr && <span className="text-xs text-destructive">{activePfxErr}</span>}
                    </div>
                  </div>
                )}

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
