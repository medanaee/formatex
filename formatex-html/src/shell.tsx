import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react"
import { createPortal } from "react-dom"
import { List, Flag, Pencil, Trash2, Search, ZoomIn, Minus, Plus, Palette, Shapes, X, ChevronDown, ChevronUp, Check, BookOpen, AlignLeft, Smile, RotateCcw, Save, Globe, MoreHorizontal } from "lucide-react"
import { IconButton, SearchInput, ToolButton, Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "./ui"
import { LAYERS, messages, viewerMessages } from "./ui/messages"
import { trackReading, type ReadingTracker } from "./reading"
import { DEFAULT_MAG, MAX_MAG, MIN_MAG, Magnifier } from "./magnifier"
import { documentStorageScope } from "./taskState"
import { FlagsDrawer, InlineFlagPanel, RealisticFlagIcon, captureSelectionFlagTarget, captureViewportFlagTarget, jumpToFlag, loadFlags, renderFlagMarkdown, resolveFlagBlock, saveFlags, syncFlagMarkers, type DocFlag, type FlagColor } from "./flags"

export interface ShellHeading { id: string; text: string; html?: string; depth: number }

interface OutlineNode {
  heading: ShellHeading
  children: OutlineNode[]
}

function buildOutlineTree(headings: ShellHeading[]): OutlineNode[] {
  const roots: OutlineNode[] = []
  const stack: OutlineNode[] = []
  for (const heading of headings) {
    const node: OutlineNode = { heading, children: [] }
    while (stack.length > 0 && stack[stack.length - 1].heading.depth >= heading.depth) {
      stack.pop()
    }
    if (stack.length === 0) roots.push(node)
    else stack[stack.length - 1].children.push(node)
    stack.push(node)
  }
  return roots
}

export interface ShellData {
  language: "fa" | "en"
  toolbar: boolean
  outline: boolean
  progress: boolean
  magnifier?: boolean
  zoom?: number
  theme?: string
  feel?: string
  width?: ReadingWidth
  themes?: Record<string, Record<string, string | boolean>>
  feels?: Record<string, { radius: number; latin: string | string[]; persian: string | string[]; code?: string | string[] }>
  headings: ShellHeading[]
}

export type ReadingWidth = "narrow" | "standard" | "wide"
export type LineHeightPreset = "compact" | "standard" | "relaxed" | "loose"
type ToolbarGroup = "search" | "magnifier" | "zoom" | "theme" | "feel" | "storage"
const DOC_WIDTHS: Record<ReadingWidth, string> = { narrow: "42rem", standard: "54rem", wide: "72rem" }
const LINE_HEIGHTS: Record<LineHeightPreset, number> = { compact: 1.18, standard: 1.33, relaxed: 1.51, loose: 1.7 }
const LINE_HEIGHT_ORDER: LineHeightPreset[] = ["compact", "standard", "relaxed", "loose"]
const OVERFLOW_PRIORITY: ToolbarGroup[] = ["storage", "feel", "theme", "zoom", "magnifier", "search"]
const FEEL_ORDER = ["formal", "standard", "friendly"]
export const FILE_STORAGE_PREFIX = "fx-viewer:v2:file:"
export const GLOBAL_STORAGE_KEY = "fx-viewer:v2:global"
export const SCROLL_STORAGE_PREFIX = "fx-scroll:v1:"
export { TASK_STORAGE_PREFIX } from "./taskState"

export function fileStorageKey(): string {
  try { return `${FILE_STORAGE_PREFIX}${window.location?.pathname || ""}` } catch { return FILE_STORAGE_PREFIX }
}

export function scrollStorageKey(): string {
  return `${SCROLL_STORAGE_PREFIX}${documentStorageScope()}`
}

interface SavedScrollPosition {
  y: number
  p: number
}

function readScrollPosition(key: string): SavedScrollPosition | null {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SavedScrollPosition>
    const y = Number(parsed?.y)
    const p = Number(parsed?.p)
    if (!Number.isFinite(y) || y < 0) return null
    return { y, p: Number.isFinite(p) ? Math.max(0, Math.min(1, p)) : 0 }
  } catch { return null }
}

function writeScrollPosition(key: string, pos: SavedScrollPosition) {
  try { window.localStorage.setItem(key, JSON.stringify(pos)) } catch {}
}

function readStorage(key: string): Record<string, string> | null {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? JSON.parse(raw) as Record<string, string> : null
  } catch { return null }
}

function writeStorage(key: string, state: Record<string, string>) {
  try { window.localStorage.setItem(key, JSON.stringify(state)) } catch {}
}

function clearStorage(key: string) {
  try { window.localStorage.removeItem(key) } catch {}
}

interface HtmlScrollAnchor {
  element: HTMLElement | null
  ratio: number
  anchorY: number
  progress: number
}

function findAnchorElement(root: HTMLElement, anchorY: number): HTMLElement | null {
  let current: HTMLElement = root
  while (true) {
    let best: HTMLElement | null = null
    let bestDist = Infinity
    for (let i = 0; i < current.children.length; i++) {
      const child = current.children[i]
      if (!(child instanceof HTMLElement)) continue
      const rect = child.getBoundingClientRect()
      if (rect.height <= 0 || rect.width <= 0) continue
      if (rect.top <= anchorY && rect.bottom >= anchorY) {
        best = child
        bestDist = 0
        break
      }
      const dist = rect.top > anchorY ? rect.top - anchorY : anchorY - rect.bottom
      if (dist < bestDist) {
        bestDist = dist
        best = child
      }
    }
    if (!best) break
    const display = window.getComputedStyle(best).display
    if (display.startsWith("inline")) break
    current = best
    if (bestDist > 0) break
  }
  return current === root ? null : current
}

function captureHtmlScrollAnchor(root: HTMLElement | null, inset: number, pivotY?: number): HtmlScrollAnchor | null {
  if (!root || window.scrollY <= 1) return null
  const anchorY = pivotY ?? (inset + Math.max(0, window.innerHeight - inset) / 2)
  const scrollable = document.documentElement.scrollHeight - window.innerHeight
  const progress = scrollable > 0 ? Math.max(0, Math.min(1, window.scrollY / scrollable)) : 0
  const element = findAnchorElement(root, anchorY)
  if (!element) return { element: null, ratio: 0, anchorY, progress }
  const rect = element.getBoundingClientRect()
  const ratio = rect.height > 0 ? (anchorY - rect.top) / rect.height : 0
  return { element, ratio, anchorY, progress }
}

/** React owns document chrome and layout; document nodes remain separately patchable. */
export function DocumentShell({ data, content }: { data: ShellData; content: string }) {
  const words = messages[data.language]
  const labels = viewerMessages[data.language]
  const direction = data.language === "fa" ? "rtl" : "ltr"
  const defaultZoom = data.zoom ?? 100
  const defaultTheme = data.theme ?? "paper"
  const defaultFeel = data.feel ?? "formal"
  const defaultWidth: ReadingWidth = data.width === "narrow" || data.width === "wide" ? data.width : "standard"
  const defaultLineHeight: LineHeightPreset = "standard"
  const [outline, setOutline] = useState(false), [search, setSearch] = useState(false)
  const [flagsOpen, setFlagsOpen] = useState(false)
  const [flags, setFlags] = useState<DocFlag[]>([])
  const [activeFlagId, setActiveFlagId] = useState<string | null>(null)
  const [flagSlotEl, setFlagSlotEl] = useState<HTMLDivElement | null>(null)
  const [selPill, setSelPill] = useState<{ x: number; y: number } | null>(null)
  const [hoverFlag, setHoverFlag] = useState<{ id: string; x: number; y: number; above: boolean } | null>(null)
  const flagHoverTimer = useRef(0)
  const flagScope = documentStorageScope()
  const [outlineWidth, setOutlineWidth] = useState<number | null>(null)
  const [resizingOutline, setResizingOutline] = useState(false)
  const outlineRef = useRef<HTMLElement>(null)
  const toolbarRef = useRef<HTMLElement>(null)
  // Always start at SSR width (1024) so initial hydrateRoot matches SSR markup on mobile viewports without replacing main.fx-doc.
  const [toolbarWidth, setToolbarWidth] = useState<number>(1024)
  const [loupe, setLoupe] = useState(false)
  const [loupeMag, setLoupeMag] = useState(DEFAULT_MAG)
  const [collapsedOutline, setCollapsedOutline] = useState<Set<string>>(() => new Set())
  const outlineTree = useMemo(() => buildOutlineTree(data.headings), [data.headings])
  const stepLoupeMag = (delta: number) => setLoupeMag(m => Math.max(MIN_MAG, Math.min(MAX_MAG, Math.round((m + delta) * 10) / 10)))
  const toggleOutlineNode = (id: string) => setCollapsedOutline(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  const startOutlineResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    const aside = outlineRef.current
    const startWidth = outlineWidth ?? (aside ? Math.round(aside.getBoundingClientRect().width) : 280)
    const startX = event.clientX
    const dirSign = direction === "rtl" ? -1 : 1
    setResizingOutline(true)
    const prevUserSelect = document.body.style.userSelect
    const prevCursor = document.body.style.cursor
    document.body.style.userSelect = "none"
    document.body.style.cursor = "col-resize"
    const onMove = (e: PointerEvent) => {
      const maxW = Math.max(220, Math.min(520, Math.round(window.innerWidth * 0.85)))
      const next = Math.max(200, Math.min(maxW, Math.round(startWidth + (e.clientX - startX) * dirSign)))
      setOutlineWidth(next)
    }
    const onEnd = () => {
      setResizingOutline(false)
      document.body.style.userSelect = prevUserSelect
      document.body.style.cursor = prevCursor
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onEnd)
      window.removeEventListener("pointercancel", onEnd)
    }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onEnd)
    window.addEventListener("pointercancel", onEnd)
  }
  const [query, setQuery] = useState(""), [zoom, setZoom] = useState(defaultZoom)
  const [theme, setTheme] = useState(defaultTheme), [feel, setFeel] = useState(defaultFeel)
  const [width, setWidth] = useState<ReadingWidth>(defaultWidth)
  const [lineHeight, setLineHeight] = useState<LineHeightPreset>(defaultLineHeight)
  const [menu, setMenu] = useState<"theme" | "feel" | "more" | null>(null)
  const [progress, setProgress] = useState(0)
  const [activeHeading, setActiveHeading] = useState(data.headings[0]?.id ?? "")
  const [lightbox, setLightbox] = useState<{ kind: "img"; src: string; alt: string } | { kind: "svg"; html: string; label: string } | null>(null)
  const [lightboxZoom, setLightboxZoom] = useState(100)
  const input = useRef<HTMLInputElement>(null)
  const docRef = useRef<HTMLElement>(null)
  const scrollAnchor = useRef<HtmlScrollAnchor | null>(null)
  const prevLayout = useRef({ zoom, width, feel, lineHeight })
  const reading = useRef<ReadingTracker | null>(null)
  const toolbarInset = data.toolbar ? 44 : 0
  const captureAnchor = (pivotY?: number) => {
    scrollAnchor.current = captureHtmlScrollAnchor(docRef.current, toolbarInset, pivotY)
  }
  const pinnedNote = useRef(false)
  const mounted = useRef(false)
  const savedTimer = useRef(0)
  const [hasGlobal, setHasGlobal] = useState(false)
  const [globalSaved, setGlobalSaved] = useState(false)
  const [footnote, setFootnote] = useState<{ id: string; html: string; dir: "rtl" | "ltr"; box: { top: number; left: number; width: number; height: number } } | null>(null)
  const [tooltip, setTooltip] = useState<{ text: string; x: number; y: number; above: boolean; align: "start" | "center" | "end" } | null>(null)
  const zoomDirty = zoom !== defaultZoom
  const themeDirty = theme !== defaultTheme
  const feelDirty = feel !== defaultFeel
  const widthDirty = width !== defaultWidth
  const lineHeightDirty = lineHeight !== defaultLineHeight
  const appearanceDirty = feelDirty || widthDirty || lineHeightDirty
  const anyDirty = zoomDirty || themeDirty || appearanceDirty
  const applySaved = (saved: Record<string, string> | null | undefined) => {
    if (!saved) return
    if (saved.theme && data.themes?.[saved.theme]) setTheme(saved.theme)
    if (saved.feel && data.feels?.[saved.feel]) setFeel(saved.feel)
    if (saved.zoom && Number.isFinite(Number(saved.zoom))) setZoom(Math.max(40, Math.min(300, Number(saved.zoom))))
    if (saved.outline === "true" || saved.outline === "false") setOutline(saved.outline === "true")
    if (saved.width === "narrow" || saved.width === "standard" || saved.width === "wide") setWidth(saved.width)
    if (saved.lineHeight && saved.lineHeight in LINE_HEIGHTS) setLineHeight(saved.lineHeight as LineHeightPreset)
  }
  const saveGlobal = () => {
    if (!data.toolbar || (window as unknown as { __fxPreviewToken?: string }).__fxPreviewToken) return
    writeStorage(GLOBAL_STORAGE_KEY, { theme, feel, zoom: String(zoom), outline: String(outline), width, lineHeight })
    setHasGlobal(true)
    setGlobalSaved(true)
    window.clearTimeout(savedTimer.current)
    savedTimer.current = window.setTimeout(() => setGlobalSaved(false), 1400)
  }
  const applyGlobal = () => {
    if (!data.toolbar || (window as unknown as { __fxPreviewToken?: string }).__fxPreviewToken) return
    const saved = readStorage(GLOBAL_STORAGE_KEY)
    if (!saved) { setHasGlobal(false); return }
    captureAnchor()
    applySaved(saved)
    setMenu(null)
  }
  const resetAll = () => {
    captureAnchor()
    setZoom(defaultZoom)
    setTheme(defaultTheme)
    setFeel(defaultFeel)
    setWidth(defaultWidth)
    setLineHeight(defaultLineHeight)
    setOutline(false)
    setMenu(null)
    if (data.toolbar && !(window as unknown as { __fxPreviewToken?: string }).__fxPreviewToken) clearStorage(fileStorageKey())
  }
  useEffect(() => {
    if (!data.toolbar) return
    const measure = () => {
      const w = toolbarRef.current?.clientWidth
      setToolbarWidth(w && w > 0 ? w : (typeof window !== "undefined" ? window.innerWidth : 1024))
    }
    measure()
    const observer = typeof ResizeObserver !== "undefined" && toolbarRef.current ? new ResizeObserver(measure) : null
    if (observer && toolbarRef.current) observer.observe(toolbarRef.current)
    window.addEventListener("resize", measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener("resize", measure)
    }
  }, [data.toolbar])
  const overflowGroups = useMemo(() => {
    const compact = toolbarWidth < 640
    const btnW = compact ? 31 : 35
    const divW = compact ? 5 : 11
    const baseW = (data.outline ? btnW : 0) + (compact ? 48 : 88) + 22
    const groupWidths: Record<ToolbarGroup, number> = {
      search: btnW,
      magnifier: data.magnifier !== false ? (btnW + (loupe ? divW + btnW * 2 + (compact ? 42 : 48) : 0)) : 0,
      zoom: divW + btnW * 2 + (compact ? 42 : 52),
      theme: divW + btnW,
      feel: btnW,
      storage: divW + btnW * 3,
    }
    let total = baseW + Object.values(groupWidths).reduce((sum, v) => sum + v, 0)
    const hidden = new Set<ToolbarGroup>()
    if (total <= toolbarWidth) return hidden
    total += btnW + 4 // space for the "..." overflow button
    for (const group of OVERFLOW_PRIORITY) {
      if (total <= toolbarWidth) break
      if (groupWidths[group] <= 0) continue
      hidden.add(group)
      total -= groupWidths[group]
    }
    return hidden
  }, [toolbarWidth, data.outline, data.magnifier, loupe])
  const overflowDirty =
    (overflowGroups.has("zoom") && zoomDirty) ||
    (overflowGroups.has("theme") && themeDirty) ||
    (overflowGroups.has("feel") && appearanceDirty)
  useLayoutEffect(() => {
    const root = document.documentElement, palette = data.themes?.[theme], typography = data.feels?.[feel]
    if (palette) { for (const [key, value] of Object.entries(palette)) if (typeof value === "string") root.style.setProperty(`--${key}`, value); root.classList.toggle("dark", !!palette.dark) }
    if (typography) {
      root.style.setProperty("--radius", `${typography.radius}px`)
      root.style.setProperty("--font-body", [typography.latin, typography.persian].flat().map(font => JSON.stringify(font)).join(",") + ",serif")
      if (typography.code) {
        const codeList = Array.from(new Set([typography.code, "Vazir Code"].flat().filter(Boolean)))
        root.style.setProperty("--font-code", codeList.map(font => JSON.stringify(font)).join(",") + ",monospace")
      }
    }
    root.style.setProperty("--fx-doc-width", DOC_WIDTHS[width])
    root.style.setProperty("--fx-line-height", String(LINE_HEIGHTS[lineHeight]))
    root.dataset.width = width
    root.dataset.feel = feel
    const layoutChanged = prevLayout.current.zoom !== zoom || prevLayout.current.width !== width || prevLayout.current.feel !== feel || prevLayout.current.lineHeight !== lineHeight
    prevLayout.current = { zoom, width, feel, lineHeight }
    const anchor = scrollAnchor.current
    if (layoutChanged && anchor) {
      scrollAnchor.current = null
      if (anchor.element?.isConnected) {
        const rect = anchor.element.getBoundingClientRect()
        if (rect.height > 0) {
          const delta = rect.top + anchor.ratio * rect.height - anchor.anchorY
          if (Math.abs(delta) > 0.5) window.scrollTo({ top: Math.max(0, window.scrollY + delta), behavior: "instant" })
        }
      } else {
        const scrollable = document.documentElement.scrollHeight - window.innerHeight
        if (scrollable > 0) window.scrollTo({ top: Math.max(0, anchor.progress * scrollable), behavior: "instant" })
      }
    }
  }, [theme, feel, zoom, width, lineHeight, data])
  useEffect(() => {
    const snapshot = { theme, feel, zoom: String(zoom), outline: String(outline), width, lineHeight }
    const token = (window as unknown as { __fxPreviewToken?: string }).__fxPreviewToken
    if (token) {
      for (const [key, value] of Object.entries(snapshot)) parent.postMessage({ fxToken: token, fxViewerState: { key, value } }, "*")
    } else if (data.toolbar && mounted.current) {
      if (theme === defaultTheme && feel === defaultFeel && zoom === defaultZoom && width === defaultWidth && lineHeight === defaultLineHeight && !outline) clearStorage(fileStorageKey())
      else writeStorage(fileStorageKey(), snapshot)
    }
  }, [theme, feel, zoom, outline, width, lineHeight, defaultTheme, defaultFeel, defaultZoom, defaultWidth, defaultLineHeight, data])
  useEffect(() => {
    const token = (window as unknown as { __fxPreviewToken?: string }).__fxPreviewToken
    if (token) {
      applySaved((window as unknown as { __fxViewerState?: Record<string, string> }).__fxViewerState)
      mounted.current = true
      return
    }
    if (!data.toolbar) {
      mounted.current = true
      return
    }
    applySaved(readStorage(fileStorageKey()))
    setHasGlobal(readStorage(GLOBAL_STORAGE_KEY) !== null)
    mounted.current = true
    const onStorage = (event: StorageEvent) => {
      if (event.key === GLOBAL_STORAGE_KEY || event.key === null) setHasGlobal(readStorage(GLOBAL_STORAGE_KEY) !== null)
    }
    window.addEventListener("storage", onStorage)
    return () => { window.removeEventListener("storage", onStorage); window.clearTimeout(savedTimer.current) }
  }, [data])
  // Persist and restore per-file reading scroll position in standalone HTML exports.
  useEffect(() => {
    if ((window as unknown as { __fxPreviewToken?: string }).__fxPreviewToken) return
    const key = scrollStorageKey()
    let saveTimer = 0
    let userScrolled = false
    let restoring = false
    let cancelled = false

    const persistScroll = () => {
      const y = Math.round(window.scrollY)
      if (y <= 2) {
        clearStorage(key)
        return
      }
      const scrollable = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
      const p = scrollable > 0 ? Math.max(0, Math.min(1, y / scrollable)) : 0
      writeScrollPosition(key, { y, p: Number(p.toFixed(5)) })
    }

    const saved = readScrollPosition(key)
    const restore = () => {
      if (cancelled || userScrolled || !saved) return
      if (window.location?.hash) return
      const scrollable = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
      const target = scrollable > 0 && saved.p > 0 ? Math.round(saved.p * scrollable) : saved.y
      if (target <= 2) return
      restoring = true
      window.scrollTo({ top: Math.max(0, target), behavior: "instant" })
      window.setTimeout(() => { restoring = false }, 0)
    }

    if (saved && !window.location?.hash && window.scrollY <= 2) {
      restore()
      const rafId = window.requestAnimationFrame(restore)
      document.fonts?.ready?.then(() => { if (!cancelled && !userScrolled) restore() }).catch(() => {})
      window.setTimeout(() => window.cancelAnimationFrame(rafId), 1000)
    }

    const onScroll = () => {
      if (restoring) return
      userScrolled = true
      window.clearTimeout(saveTimer)
      saveTimer = window.setTimeout(persistScroll, 180)
    }
    const onHide = () => {
      window.clearTimeout(saveTimer)
      persistScroll()
    }
    const onVisibility = () => {
      if (document.visibilityState === "hidden") onHide()
    }

    window.addEventListener("scroll", onScroll, { passive: true })
    window.addEventListener("pagehide", onHide)
    window.addEventListener("beforeunload", onHide)
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      cancelled = true
      window.clearTimeout(saveTimer)
      window.removeEventListener("scroll", onScroll)
      window.removeEventListener("pagehide", onHide)
      window.removeEventListener("beforeunload", onHide)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [data])
  useEffect(() => {
    const tracker = trackReading(data.headings, data.toolbar ? 44 : 0, state => { setProgress(state.progress); setActiveHeading(state.heading) })
    reading.current = tracker
    return () => { tracker.destroy(); if (reading.current === tracker) reading.current = null }
  },[data.headings, data.toolbar, zoom, feel, width])
  useEffect(() => { if (search) input.current?.focus() }, [search])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") { e.preventDefault(); setSearch(true) }
      if (e.key === "Escape") { setLightbox(null); setSearch(false); setOutline(false); setMenu(null); setLoupe(false) }
    }
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey || !(window as unknown as { __fxPreviewToken?: string }).__fxPreviewToken) return
      e.preventDefault()
      scrollAnchor.current = captureHtmlScrollAnchor(docRef.current, toolbarInset, e.clientY)
      setZoom(z => e.deltaY < 0 ? Math.min(200, z + 10) : Math.max(60, z - 10))
    }
    const onScroll = () => { scrollAnchor.current = null }
    addEventListener("keydown", key)
    addEventListener("wheel", wheel, { passive: false })
    addEventListener("scroll", onScroll, { passive: true })
    return () => { removeEventListener("keydown", key); removeEventListener("wheel", wheel); removeEventListener("scroll", onScroll) }
  }, [toolbarInset])
  const find = (backwards = false) => {
    const browser = window as Window & { find?: (text: string, caseSensitive: boolean, backwards: boolean, wrap: boolean) => boolean }
    if (query) { reading.current?.resume(); browser.find?.(query, false, backwards, true) }
  }
  useEffect(() => {
    const copy = (event: MouseEvent) => {
      const button = (event.target as Element)?.closest?.(".fx-copy")
      const block = button?.closest(".fx-code")
      const lineNodes = block?.querySelectorAll(".fx-code-line")
      const text = lineNodes?.length
        ? Array.from(lineNodes, el => el.textContent ?? "").join("\n")
        : block?.querySelector("code")?.textContent
      if (text !== undefined && text !== null && button instanceof HTMLElement) {
        void navigator.clipboard.writeText(text)
        button.dataset.copied = "1"
        window.setTimeout(() => { if (button.dataset.copied === "1") delete button.dataset.copied }, 1400)
      }
    }
    document.addEventListener("click", copy); return () => document.removeEventListener("click", copy)
  }, [])
  useEffect(() => {
    document.documentElement.dataset.fxShell = "1"
    let timer = 0
    const footnoteOf = (target: EventTarget | null) => (target instanceof Element ? target.closest(".fx-fn") : null)
    const place = (id: string) => {
      const mark = document.getElementById(id)?.querySelector(".fx-fn-mark")
      if (!mark) return null
      const rect = mark.getBoundingClientRect()
      return { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
    }
    const show = (fn: Element) => {
      const pop = fn.querySelector(".fx-fn-pop")
      const box = fn.id ? place(fn.id) : null
      if (!pop || !box || !fn.id) return
      window.clearTimeout(timer)
      document.querySelectorAll(".fx-fn-mark[aria-expanded='true']").forEach(mark => mark.setAttribute("aria-expanded", "false"))
      fn.querySelector(".fx-fn-mark")?.setAttribute("aria-expanded", "true")
      const dir: "rtl" | "ltr" = pop.getAttribute("dir") === "rtl" ? "rtl" : "ltr"
      const next = { id: fn.id, html: pop.innerHTML, dir, box }
      setFootnote(current => current?.id === next.id ? current : next)
    }
    const hide = () => {
      pinnedNote.current = false
      document.querySelectorAll(".fx-fn-mark[aria-expanded='true']").forEach(mark => mark.setAttribute("aria-expanded", "false"))
      setFootnote(null)
    }
    const over = (event: PointerEvent) => {
      const fn = footnoteOf(event.target)
      if (fn) { show(fn); return }
      if (event.target instanceof Element && event.target.closest(".fx-popover")) window.clearTimeout(timer)
    }
    const out = (event: PointerEvent) => {
      if (pinnedNote.current) return
      const fn = footnoteOf(event.target)
      const next = event.relatedTarget
      if (fn && next instanceof Element && (fn.contains(next) || next.closest(".fx-popover"))) return
      if (fn || (event.target instanceof Element && event.target.closest(".fx-popover"))) timer = window.setTimeout(hide, 140)
    }
    const click = (event: MouseEvent) => {
      const fn = footnoteOf(event.target)
      if (!fn) return
      pinnedNote.current = true
      show(fn)
    }
    const reposition = () => setFootnote(current => current && place(current.id) ? { ...current, box: place(current.id)! } : current)
    document.addEventListener("pointerover", over)
    document.addEventListener("pointerout", out)
    document.addEventListener("click", click)
    window.addEventListener("scroll", reposition, true)
    window.addEventListener("resize", reposition)
    return () => {
      delete document.documentElement.dataset.fxShell
      window.clearTimeout(timer)
      document.removeEventListener("pointerover", over)
      document.removeEventListener("pointerout", out)
      document.removeEventListener("click", click)
      window.removeEventListener("scroll", reposition, true)
      window.removeEventListener("resize", reposition)
    }
  }, [])
  useEffect(() => {
    const onDocClick = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Element) || !target.closest(".fx-doc") || target.closest("a, button")) return
      const img = target.closest("img")
      if (img instanceof HTMLImageElement && img.src) {
        setLightbox({ kind: "img", src: img.currentSrc || img.src, alt: img.alt || "" })
        setLightboxZoom(100)
        return
      }
      const graphic = target.closest(".fx-graphic")
      const svg = graphic?.querySelector("svg:not(.fx-icon-svg)")
      if (graphic && svg) {
        const label = graphic.closest("figure")?.querySelector("figcaption")?.textContent?.trim() ?? ""
        setLightbox({ kind: "svg", html: svg.outerHTML, label })
        setLightboxZoom(100)
      }
    }
    document.addEventListener("click", onDocClick)
    return () => document.removeEventListener("click", onDocClick)
  }, [])
  useEffect(() => {
    let timer = 0
    let activeEl: Element | null = null
    const hide = () => {
      window.clearTimeout(timer)
      activeEl = null
      setTooltip(null)
    }
    const showFor = (el: Element) => {
      const text = el.getAttribute("data-fx-tip")?.trim()
      if (!text || el.getAttribute("aria-expanded") === "true") { hide(); return }
      const rect = el.getBoundingClientRect()
      if (rect.width === 0 && rect.height === 0) return
      const above = rect.bottom + 38 > window.innerHeight
      const center = rect.left + rect.width / 2
      const align: "start" | "center" | "end" = center < 96 ? "start" : center > window.innerWidth - 96 ? "end" : "center"
      const x = align === "start" ? Math.max(8, rect.left) : align === "end" ? Math.min(window.innerWidth - 8, rect.right) : center
      const y = above ? rect.top - 7 : rect.bottom + 7
      setTooltip({ text, x, y, above, align })
    }
    const onOver = (event: PointerEvent) => {
      if (event.pointerType === "touch") return
      const el = event.target instanceof Element ? event.target.closest("[data-fx-tip]") : null
      if (!el || el === activeEl) return
      window.clearTimeout(timer)
      activeEl = el
      timer = window.setTimeout(() => { if (activeEl === el && el.isConnected) showFor(el) }, 300)
    }
    const onOut = (event: PointerEvent) => {
      if (!activeEl) return
      const next = event.relatedTarget instanceof Element ? event.relatedTarget.closest("[data-fx-tip]") : null
      if (next === activeEl) return
      hide()
    }
    document.addEventListener("pointerover", onOver)
    document.addEventListener("pointerout", onOut)
    document.addEventListener("pointerdown", hide, true)
    window.addEventListener("scroll", hide, true)
    window.addEventListener("keydown", hide)
    window.addEventListener("blur", hide)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener("pointerover", onOver)
      document.removeEventListener("pointerout", onOut)
      document.removeEventListener("pointerdown", hide, true)
      window.removeEventListener("scroll", hide, true)
      window.removeEventListener("keydown", hide)
      window.removeEventListener("blur", hide)
    }
  }, [])
  useEffect(() => {
    setFlags(loadFlags(flagScope))
  }, [flagScope])

  useEffect(() => {
    syncFlagMarkers(docRef.current, flags)
  }, [flags, content])

  const activeFlag = useMemo(() => flags.find((f) => f.id === activeFlagId) ?? null, [flags, activeFlagId])
  const hoveredFlag = useMemo(() => flags.find((f) => f.id === hoverFlag?.id) ?? null, [flags, hoverFlag?.id])

  // Inject a full-width portal slot right underneath the flagged block so the inline panel splits the document cleanly.
  useLayoutEffect(() => {
    const doc = docRef.current
    if (!doc || !activeFlag) {
      setFlagSlotEl(null)
      return
    }
    const block = resolveFlagBlock(activeFlag, doc)
    if (!block || !block.parentNode) {
      setFlagSlotEl(null)
      return
    }
    const slot = document.createElement("div")
    slot.className = "fx-flag-slot"
    block.parentNode.insertBefore(slot, block.nextSibling)
    setFlagSlotEl(slot)
    return () => {
      slot.remove()
      setFlagSlotEl(null)
    }
  }, [activeFlag?.id, activeFlag?.blockIndex, activeFlag?.elementId, content])

  const createFlagFromCurrent = () => {
    const selTarget = captureSelectionFlagTarget(docRef.current, data.headings)
    const target = selTarget ?? captureViewportFlagTarget(docRef.current, toolbarInset, data.headings)
    const nextFlag: DocFlag = {
      id: `f_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      ...target,
      title: "",
      note: "",
      color: "blue",
      createdAt: Date.now(),
    }
    setFlags((prev) => {
      const next = [...prev, nextFlag]
      saveFlags(flagScope, next)
      return next
    })
    setSelPill(null)
    setHoverFlag(null)
    try { window.getSelection()?.removeAllRanges() } catch {}
    setActiveFlagId(nextFlag.id)
  }

  const updateFlag = (id: string, patch: { title: string; note: string; color: FlagColor }) => {
    setFlags((prev) => {
      const next = prev.map((f) => (f.id === id ? { ...f, ...patch } : f))
      saveFlags(flagScope, next)
      return next
    })
  }

  const deleteFlag = (id: string) => {
    setFlags((prev) => {
      const next = prev.filter((f) => f.id !== id)
      saveFlags(flagScope, next)
      return next
    })
    if (activeFlagId === id) setActiveFlagId(null)
    if (hoverFlag?.id === id) setHoverFlag(null)
  }

  const handleJumpFlag = (flag: DocFlag) => {
    reading.current?.resume()
    setActiveFlagId(flag.id)
    jumpToFlag(flag, docRef.current, toolbarInset)
    if (matchMedia("(max-width: 767px)").matches) setFlagsOpen(false)
  }

  // Selection floating "Flag" pill + Alt+F keyboard shortcut + click/hover on realistic flag pins.
  useEffect(() => {
    if (!data.toolbar) return
    const updateSelPill = () => {
      const doc = docRef.current
      const sel = window.getSelection()
      if (!doc || !sel || sel.isCollapsed || sel.rangeCount === 0) { setSelPill(null); return }
      const range = sel.getRangeAt(0)
      if (!doc.contains(range.commonAncestorContainer)) { setSelPill(null); return }
      const startEl = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement
      if (startEl?.closest(".fx-flag-slot")) { setSelPill(null); return }
      if (!sel.toString().trim()) { setSelPill(null); return }
      const rect = range.getBoundingClientRect()
      if (rect.width === 0 && rect.height === 0) { setSelPill(null); return }
      const x = Math.max(70, Math.min(window.innerWidth - 70, rect.left + rect.width / 2))
      const y = Math.max(toolbarInset + 8, rect.top - 8)
      setSelPill({ x, y })
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.code === "KeyF") {
        const target = event.target as HTMLElement | null
        if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return
        event.preventDefault()
        createFlagFromCurrent()
      } else if (event.key === "Escape") {
        setSelPill(null)
        setHoverFlag(null)
      }
    }
    const onDocClick = (event: MouseEvent) => {
      const target = event.target as Element | null
      const pin = target?.closest?.(".fx-flag-pin")
      if (pin instanceof HTMLElement && pin.dataset.flagId) {
        event.preventDefault()
        event.stopPropagation()
        const id = pin.dataset.flagId
        setHoverFlag(null)
        setActiveFlagId((cur) => (cur === id ? null : id))
        return
      }
      // Clicking anywhere outside the inline flag panel (or flags UI) closes the open inline panel.
      if (!target?.closest?.(".fx-flag-slot, .fx-sel-flag-pill, .fx-flags, .fx-flag-hover")) {
        setActiveFlagId((cur) => (cur !== null ? null : cur))
      }
    }
    const onOver = (event: PointerEvent) => {
      if (event.pointerType === "touch") return
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest(".fx-flag-hover")) {
        window.clearTimeout(flagHoverTimer.current)
        return
      }
      const pin = target?.closest(".fx-flag-pin")
      if (pin instanceof HTMLElement && pin.dataset.flagId) {
        window.clearTimeout(flagHoverTimer.current)
        const rect = pin.getBoundingClientRect()
        const above = rect.top > 180
        const x = Math.max(150, Math.min(window.innerWidth - 150, rect.left + rect.width / 2))
        const y = above ? rect.top - 8 : rect.bottom + 8
        setHoverFlag({ id: pin.dataset.flagId, x, y, above })
      }
    }
    const onOut = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null
      if (!target?.closest(".fx-flag-pin, .fx-flag-hover")) return
      const next = event.relatedTarget instanceof Element ? event.relatedTarget : null
      if (next?.closest(".fx-flag-pin, .fx-flag-hover")) return
      window.clearTimeout(flagHoverTimer.current)
      flagHoverTimer.current = window.setTimeout(() => setHoverFlag(null), 160)
    }
    const hideSel = () => setSelPill(null)
    document.addEventListener("selectionchange", updateSelPill)
    document.addEventListener("pointerup", updateSelPill)
    document.addEventListener("keydown", onKeyDown)
    document.addEventListener("click", onDocClick)
    document.addEventListener("pointerover", onOver)
    document.addEventListener("pointerout", onOut)
    window.addEventListener("scroll", hideSel, true)
    return () => {
      window.clearTimeout(flagHoverTimer.current)
      document.removeEventListener("selectionchange", updateSelPill)
      document.removeEventListener("pointerup", updateSelPill)
      document.removeEventListener("keydown", onKeyDown)
      document.removeEventListener("click", onDocClick)
      document.removeEventListener("pointerover", onOver)
      document.removeEventListener("pointerout", onOut)
      window.removeEventListener("scroll", hideSel, true)
    }
  }, [data.toolbar, data.headings, toolbarInset, flagScope])

  return <>
    {data.toolbar && <nav ref={toolbarRef} dir={direction} aria-label={words.toolbar} className={`fx-toolbar fx-chrome ${LAYERS.CHROME} select-none`}>
      {data.outline && <IconButton label={words.contents} aria-expanded={outline} onClick={() => { setOutline(!outline); if (!outline) setFlagsOpen(false) }}><List /></IconButton>}
      <IconButton label={words.flags} aria-expanded={flagsOpen} onClick={() => { setFlagsOpen(!flagsOpen); if (!flagsOpen) setOutline(false) }}>
        <Flag />
        {flags.length > 0 && <span className="fx-flag-badge" aria-hidden="true">{flags.length}</span>}
      </IconButton>
      <span className="fx-reading-status" role="progressbar" aria-label={labels.readingProgress} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}><bdi>{new Intl.NumberFormat(data.language, { style: "percent", maximumFractionDigits: 0 }).format(progress / 100)}</bdi><span>{labels.read}</span></span>
      <span className="fx-toolbar-spacer"/>
      {!overflowGroups.has("search") && <IconButton label={words.search} aria-expanded={search} onClick={() => setSearch(!search)}><Search /></IconButton>}
      {data.magnifier !== false && !overflowGroups.has("magnifier") && <>
        <IconButton label={words.magnifier} aria-pressed={loupe} onClick={() => setLoupe(v => !v)}><ZoomIn /></IconButton>
        {loupe && <>
          <span className="fx-toolbar-divider" role="separator"/>
          <IconButton label={data.language === "fa" ? "کاهش بزرگ‌نمایی ذره‌بین" : "Magnifier zoom out"} onClick={() => stepLoupeMag(-0.3)}><Minus /></IconButton>
          <ToolButton className="fx-loupe-mag-val" title={words.resetZoom} onClick={() => setLoupeMag(DEFAULT_MAG)}><bdi>{loupeMag.toFixed(1)}×</bdi></ToolButton>
          <IconButton label={data.language === "fa" ? "افزایش بزرگ‌نمایی ذره‌بین" : "Magnifier zoom in"} onClick={() => stepLoupeMag(0.3)}><Plus /></IconButton>
        </>}
      </>}
      {!overflowGroups.has("zoom") && <>
        <span className="fx-toolbar-divider" role="separator"/>
        <IconButton label={words.smaller} onClick={() => { captureAnchor(); setZoom(z => Math.max(60, z - 10)) }}><Minus /></IconButton>
        <ToolButton className="fx-zoom-value" title={words.resetZoom} onClick={() => { captureAnchor(); setZoom(defaultZoom) }}><bdi>{zoom}%</bdi>{zoomDirty && <span className="fx-dirty-dot" aria-hidden="true" />}</ToolButton>
        <IconButton label={words.larger} onClick={() => { captureAnchor(); setZoom(z => Math.min(200, z + 10)) }}><Plus /></IconButton>
      </>}
      {(!overflowGroups.has("theme") || !overflowGroups.has("feel")) && <span className="fx-toolbar-divider" role="separator"/>}
      {!overflowGroups.has("theme") && <Popover open={menu === "theme"} onOpenChange={open=>setMenu(open?"theme":null)}>
        <PopoverTrigger asChild><IconButton label={words.theme}><Palette />{themeDirty && <span className="fx-dirty-dot" aria-hidden="true" />}</IconButton></PopoverTrigger>
        <PopoverContent align="end" dir={direction} aria-label={words.theme} className="fx-theme-menu">
          <header className="fx-menu-heading"><Palette/><strong>{words.theme}</strong><span>{labels.themeHint}{themeDirty && <span className="fx-menu-dot" aria-hidden="true" />}</span></header>
          <div className="fx-theme-grid">{Object.entries(data.themes ?? {}).map(([name,palette])=><ToolButton key={name} className="fx-theme-option" size="auto" aria-pressed={theme===name} onClick={()=>{setTheme(name);setMenu(null)}}>
            <span className="fx-theme-swatch" style={{background:String(palette.bg??"var(--bg)"),color:String(palette.fg??"var(--fg)"),borderColor:String(palette.rule??"var(--rule)")}}><span style={{background:String(palette.accent??"var(--accent)")}}/><i/><i/>{theme===name&&<Check/>}</span>
            <span>{labels.themes[name as keyof typeof labels.themes]??name}</span>
          </ToolButton>)}</div>
        </PopoverContent>
      </Popover>}
      {!overflowGroups.has("feel") && <Popover open={menu === "feel"} onOpenChange={open=>setMenu(open?"feel":null)}>
        <PopoverTrigger asChild><IconButton label={words.feel}><Shapes />{appearanceDirty && <span className="fx-dirty-dot" aria-hidden="true" />}</IconButton></PopoverTrigger>
        <PopoverContent align="end" dir={direction} aria-label={words.feel} className="fx-feel-menu">
          <header className="fx-menu-heading"><Shapes/><strong>{words.feel}</strong><span>{labels.feelHint}{feelDirty && <span className="fx-menu-dot" aria-hidden="true" />}</span></header>
          {[...FEEL_ORDER.filter(name => name in (data.feels ?? {})), ...Object.keys(data.feels ?? {}).filter(name => !FEEL_ORDER.includes(name))].map(name=>{const Icon=name==="formal"?BookOpen:name==="friendly"?Smile:AlignLeft;return <ToolButton key={name} className="fx-feel-option" aria-pressed={feel===name} onClick={()=>{captureAnchor();setFeel(name);setMenu(null)}}><Icon/><span className="fx-feel-label">{words.feels[name as keyof typeof words.feels]??name}</span><span className="fx-feel-check">{feel===name&&<Check/>}</span></ToolButton>})}
          <div className="fx-menu-divider" role="separator"/>
          <span className="fx-width-label">{labels.widthHint}{widthDirty && <span className="fx-menu-dot" aria-hidden="true" />}</span>
          <div className="fx-width-row">{(["narrow","standard","wide"] as const).map(option=><ToolButton key={option} className="fx-width-option" size="auto" aria-pressed={width===option} onClick={()=>{captureAnchor();setWidth(option)}}>{labels.widths[option]}</ToolButton>)}</div>
          <div className="fx-menu-divider" role="separator"/>
          <span className="fx-width-label">{labels.lineHeightHint}{lineHeightDirty && <span className="fx-menu-dot" aria-hidden="true" />}</span>
          <div className="fx-line-height-row">{LINE_HEIGHT_ORDER.map(option=><ToolButton key={option} className="fx-width-option" size="auto" aria-pressed={lineHeight===option} onClick={()=>{captureAnchor();setLineHeight(option)}}>{labels.lineHeights[option]}</ToolButton>)}</div>
        </PopoverContent>
      </Popover>}
      {!overflowGroups.has("storage") && <>
        <span className="fx-toolbar-divider" role="separator"/>
        <IconButton label={labels.saveGlobal} onClick={saveGlobal}>{globalSaved ? <Check /> : <Save />}</IconButton>
        <IconButton label={labels.applyGlobal} disabled={!hasGlobal} onClick={applyGlobal}><Globe /></IconButton>
        <IconButton label={labels.resetAll} disabled={!anyDirty} onClick={resetAll}><RotateCcw /></IconButton>
      </>}
      {overflowGroups.size > 0 && <Popover open={menu === "more"} onOpenChange={open => setMenu(open ? "more" : null)}>
        <PopoverTrigger asChild><IconButton label={words.more}><MoreHorizontal />{overflowDirty && <span className="fx-dirty-dot" aria-hidden="true" />}</IconButton></PopoverTrigger>
        <PopoverContent align="end" dir={direction} aria-label={words.more} className="fx-more-menu">
          {overflowGroups.has("search") && <button type="button" className="fx-more-action" aria-pressed={search} onClick={() => { setSearch(!search); setMenu(null) }}><Search /><span>{words.search}</span></button>}
          {overflowGroups.has("magnifier") && data.magnifier !== false && <>
            <button type="button" className="fx-more-action" aria-pressed={loupe} onClick={() => setLoupe(v => !v)}><ZoomIn /><span>{words.magnifier}</span></button>
            {loupe && <div className="fx-more-row">
              <span className="fx-more-row-label">{words.magnifier}</span>
              <IconButton label={data.language === "fa" ? "کاهش بزرگ‌نمایی ذره‌بین" : "Magnifier zoom out"} onClick={() => stepLoupeMag(-0.3)}><Minus /></IconButton>
              <ToolButton className="fx-loupe-mag-val" title={words.resetZoom} onClick={() => setLoupeMag(DEFAULT_MAG)}><bdi>{loupeMag.toFixed(1)}×</bdi></ToolButton>
              <IconButton label={data.language === "fa" ? "افزایش بزرگ‌نمایی ذره‌بین" : "Magnifier zoom in"} onClick={() => stepLoupeMag(0.3)}><Plus /></IconButton>
            </div>}
          </>}
          {overflowGroups.has("zoom") && <div className="fx-more-row">
            <span className="fx-more-row-label">{words.resetZoom}</span>
            <IconButton label={words.smaller} onClick={() => { captureAnchor(); setZoom(z => Math.max(60, z - 10)) }}><Minus /></IconButton>
            <ToolButton className="fx-zoom-value" title={words.resetZoom} onClick={() => { captureAnchor(); setZoom(defaultZoom) }}><bdi>{zoom}%</bdi></ToolButton>
            <IconButton label={words.larger} onClick={() => { captureAnchor(); setZoom(z => Math.min(200, z + 10)) }}><Plus /></IconButton>
          </div>}
          {overflowGroups.has("theme") && <>
            <div className="fx-menu-divider" role="separator"/>
            <span className="fx-width-label">{words.theme}{themeDirty && <span className="fx-menu-dot" aria-hidden="true" />}</span>
            <div className="fx-theme-grid">{Object.entries(data.themes ?? {}).map(([name,palette])=><ToolButton key={name} className="fx-theme-option" size="auto" aria-pressed={theme===name} onClick={()=>{setTheme(name);setMenu(null)}}>
              <span className="fx-theme-swatch" style={{background:String(palette.bg??"var(--bg)"),color:String(palette.fg??"var(--fg)"),borderColor:String(palette.rule??"var(--rule)")}}><span style={{background:String(palette.accent??"var(--accent)")}}/><i/><i/>{theme===name&&<Check/>}</span>
              <span>{labels.themes[name as keyof typeof labels.themes]??name}</span>
            </ToolButton>)}</div>
          </>}
          {overflowGroups.has("feel") && <>
            <div className="fx-menu-divider" role="separator"/>
            <span className="fx-width-label">{words.feel}{feelDirty && <span className="fx-menu-dot" aria-hidden="true" />}</span>
            {[...FEEL_ORDER.filter(name => name in (data.feels ?? {})), ...Object.keys(data.feels ?? {}).filter(name => !FEEL_ORDER.includes(name))].map(name=>{const Icon=name==="formal"?BookOpen:name==="friendly"?Smile:AlignLeft;return <ToolButton key={name} className="fx-feel-option" aria-pressed={feel===name} onClick={()=>{captureAnchor();setFeel(name);setMenu(null)}}><Icon/><span className="fx-feel-label">{words.feels[name as keyof typeof words.feels]??name}</span><span className="fx-feel-check">{feel===name&&<Check/>}</span></ToolButton>})}
            <span className="fx-width-label">{labels.widthHint}{widthDirty && <span className="fx-menu-dot" aria-hidden="true" />}</span>
            <div className="fx-width-row">{(["narrow","standard","wide"] as const).map(option=><ToolButton key={option} className="fx-width-option" size="auto" aria-pressed={width===option} onClick={()=>{captureAnchor();setWidth(option)}}>{labels.widths[option]}</ToolButton>)}</div>
            <span className="fx-width-label">{labels.lineHeightHint}{lineHeightDirty && <span className="fx-menu-dot" aria-hidden="true" />}</span>
            <div className="fx-line-height-row">{LINE_HEIGHT_ORDER.map(option=><ToolButton key={option} className="fx-width-option" size="auto" aria-pressed={lineHeight===option} onClick={()=>{captureAnchor();setLineHeight(option)}}>{labels.lineHeights[option]}</ToolButton>)}</div>
          </>}
          {overflowGroups.has("storage") && <>
            <div className="fx-menu-divider" role="separator"/>
            <button type="button" className="fx-more-action" onClick={saveGlobal}>{globalSaved ? <Check /> : <Save />}<span>{labels.saveGlobal}</span></button>
            <button type="button" className="fx-more-action" disabled={!hasGlobal} onClick={applyGlobal}><Globe /><span>{labels.applyGlobal}</span></button>
            <button type="button" className="fx-more-action" disabled={!anyDirty} onClick={resetAll}><RotateCcw /><span>{labels.resetAll}</span></button>
          </>}
        </PopoverContent>
      </Popover>}
    </nav>}
    <form hidden={!search} role="search" dir={direction} className={`fx-search fx-chrome ${LAYERS.FLOATING}`} onSubmit={e => { e.preventDefault(); find() }}>
      <Search aria-hidden="true"/>
      <SearchInput ref={input} aria-label={words.search} placeholder={words.search} value={query} onChange={e => setQuery(e.target.value)} />
      <IconButton label={words.previous} onClick={() => find(true)}><ChevronUp /></IconButton>
      <IconButton label={words.next} onClick={() => find()}><ChevronDown /></IconButton>
      <IconButton label={words.close} onClick={() => setSearch(false)}><X /></IconButton>
    </form>
    {data.progress && <div className={`fx-reading-progress ${LAYERS.FLOATING}`} style={{ width: `${progress}%` }} />}
    <main ref={docRef} className="fx-doc" style={{ fontSize: `${zoom}%` }} dangerouslySetInnerHTML={{ __html: content }} />
    {data.outline && <aside ref={outlineRef} hidden={!outline} className={`fx-outline fx-chrome ${LAYERS.DRAWERS}${resizingOutline ? " is-resizing" : ""}`} style={outlineWidth ? { width: `${outlineWidth}px` } : undefined} dir={direction}><header className="fx-outline-heading"><List/><strong>{words.contents}</strong><span>{data.headings.length}</span><IconButton label={words.close} onClick={()=>setOutline(false)}><X/></IconButton></header><nav aria-label={words.contents}><ul className="fx-outline-tree">{(() => {
      const renderNode = (node: OutlineNode) => {
        const h = node.heading
        const hasChildren = node.children.length > 0
        const isCollapsed = hasChildren && collapsedOutline.has(h.id)
        const depthClass = `fx-outline-d${Math.min(6, Math.max(1, h.depth))}`
        return (
          <li key={h.id} className={`fx-outline-item ${depthClass}${isCollapsed ? " is-collapsed" : ""}`}>
            <div className="fx-outline-row">
              {hasChildren ? (
                <button
                  type="button"
                  className="fx-outline-toggle"
                  aria-expanded={!isCollapsed}
                  aria-label={isCollapsed ? (data.language === "fa" ? "باز کردن زیربخش‌ها" : "Expand section") : (data.language === "fa" ? "بستن زیربخش‌ها" : "Collapse section")}
                  onClick={() => toggleOutlineNode(h.id)}
                >
                  <ChevronDown />
                </button>
              ) : (
                <span className="fx-outline-leaf-spacer" aria-hidden="true" />
              )}
              <a
                href={`#${h.id}`}
                aria-current={activeHeading === h.id ? "location" : undefined}
                onClick={event => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                  reading.current?.select(h.id)
                  setActiveHeading(h.id)
                  if (matchMedia("(max-width: 767px)").matches) setOutline(false)
                }}
              >
                {h.html ? <span className="fx-outline-label" dangerouslySetInnerHTML={{ __html: h.html }} /> : h.text}
              </a>
            </div>
            {hasChildren && !isCollapsed && (
              <ul className="fx-outline-children">
                {node.children.map(renderNode)}
              </ul>
            )}
          </li>
        )
      }
      return outlineTree.map(renderNode)
    })()}</ul></nav><div className="fx-outline-resizer" role="separator" aria-orientation="vertical" aria-label={data.language === "fa" ? "تغییر عرض فهرست مطالب" : "Resize outline"} onPointerDown={startOutlineResize} onDoubleClick={() => setOutlineWidth(null)} /></aside>}
    {data.toolbar && (
      <FlagsDrawer
        open={flagsOpen}
        direction={direction}
        language={data.language}
        flags={flags}
        activeFlagId={activeFlagId}
        onClose={() => setFlagsOpen(false)}
        onAddAtCurrent={createFlagFromCurrent}
        onDelete={deleteFlag}
        onJump={handleJumpFlag}
      />
    )}
    {data.toolbar && flagSlotEl && activeFlag && createPortal(
      <InlineFlagPanel
        flag={activeFlag}
        direction={direction}
        language={data.language}
        onUpdate={updateFlag}
        onDelete={deleteFlag}
        onClose={() => setActiveFlagId(null)}
      />,
      flagSlotEl,
    )}
    {data.toolbar && selPill && (
      <button
        type="button"
        dir={direction}
        className={`fx-sel-flag-pill fx-chrome ${LAYERS.FLOATING}`}
        style={{ left: `${selPill.x}px`, top: `${selPill.y}px` }}
        onMouseDown={(e) => { e.preventDefault(); createFlagFromCurrent() }}
      >
        <RealisticFlagIcon color="blue" size={14} />
        <span>{data.language === "fa" ? "پرچم" : "Flag"}</span>
        <kbd>Alt+F</kbd>
      </button>
    )}
    {data.toolbar && hoverFlag && hoveredFlag && activeFlagId !== hoveredFlag.id && (
      <div
        role="tooltip"
        dir={direction}
        className={`fx-flag-hover fx-chrome ${LAYERS.FLOATING}${hoverFlag.above ? " is-above" : ""} is-${hoveredFlag.color}`}
        style={{ left: `${hoverFlag.x}px`, top: `${hoverFlag.y}px` }}
        onPointerEnter={() => window.clearTimeout(flagHoverTimer.current)}
        onPointerLeave={() => { flagHoverTimer.current = window.setTimeout(() => setHoverFlag(null), 160) }}
      >
        <div className="fx-flag-hover-head">
          <RealisticFlagIcon color={hoveredFlag.color} size={15} />
          <strong dir="auto">{hoveredFlag.title || hoveredFlag.heading || hoveredFlag.excerpt || (data.language === "fa" ? "پرچم" : "Flag")}</strong>
          <button
            type="button"
            className="fx-flag-icon-btn"
            title={data.language === "fa" ? "ویرایش" : "Edit"}
            aria-label={data.language === "fa" ? "ویرایش" : "Edit"}
            onClick={() => { setHoverFlag(null); setActiveFlagId(hoveredFlag.id) }}
          >
            <Pencil />
          </button>
          <button
            type="button"
            className="fx-flag-icon-btn is-danger"
            title={data.language === "fa" ? "حذف" : "Delete"}
            aria-label={data.language === "fa" ? "حذف" : "Delete"}
            onClick={() => deleteFlag(hoveredFlag.id)}
          >
            <Trash2 />
          </button>
        </div>
        {hoveredFlag.note ? (
          <div className="fx-flag-md" dangerouslySetInnerHTML={{ __html: renderFlagMarkdown(hoveredFlag.note) }} />
        ) : (
          <p className="fx-flag-hover-empty">{data.language === "fa" ? "بدون یادداشت — برای ویرایش کلیک کنید." : "No note yet — click Edit to add one."}</p>
        )}
      </div>
    )}
    {footnote && <Popover open onOpenChange={open => { if (!open) { pinnedNote.current = false; setFootnote(null) } }} modal={false}>
      <PopoverAnchor asChild><span aria-hidden="true" style={{ position: "fixed", top: footnote.box.top, left: footnote.box.left, width: footnote.box.width, height: footnote.box.height, pointerEvents: "none" }} /></PopoverAnchor>
      <PopoverContent side="top" align="center" dir={footnote.dir} className="fx-fn-popover" onOpenAutoFocus={event => event.preventDefault()} onCloseAutoFocus={event => event.preventDefault()} onInteractOutside={event => { if (event.target instanceof Element && event.target.closest(".fx-fn")) event.preventDefault() }} dangerouslySetInnerHTML={{ __html: footnote.html }} />
    </Popover>}
    {data.toolbar && data.magnifier !== false && loupe && <Magnifier content={content} zoom={zoom} theme={theme} feel={feel} width={width} language={data.language} mag={loupeMag} onMagChange={setLoupeMag} onClose={() => setLoupe(false)} />}
    {tooltip && <div role="tooltip" dir={direction} className={`fx-tooltip fx-chrome is-${tooltip.align}${tooltip.above ? " is-above" : ""}`} style={{ left: `${tooltip.x}px`, top: `${tooltip.y}px` }}>{tooltip.text}</div>}
    {lightbox && <div role="dialog" aria-modal="true" aria-label={labels.enlarge} dir={direction} className="fx-lightbox fx-chrome" onClick={e => { if (e.target === e.currentTarget) setLightbox(null) }}>
      <div className="fx-lightbox-bar">
        <span className="fx-lightbox-title">{lightbox.kind === "img" ? lightbox.alt : lightbox.label}</span>
        <IconButton label={words.smaller} onClick={() => setLightboxZoom(z => Math.max(50, z - 25))}><Minus /></IconButton>
        <ToolButton className="fx-lightbox-zoom" size="auto" title={words.resetZoom} onClick={() => setLightboxZoom(100)}><bdi>{lightboxZoom}%</bdi></ToolButton>
        <IconButton label={words.larger} onClick={() => setLightboxZoom(z => Math.min(300, z + 25))}><Plus /></IconButton>
        <IconButton label={words.close} onClick={() => setLightbox(null)}><X /></IconButton>
      </div>
      <div className="fx-lightbox-stage" onClick={e => { if (e.target === e.currentTarget) setLightbox(null) }}>
        <div className="fx-lightbox-content">
          {lightbox.kind === "img"
            ? <img src={lightbox.src} alt={lightbox.alt} style={lightboxZoom === 100 ? { maxWidth: "90vw", maxHeight: "82vh" } : { width: `${lightboxZoom * 0.85}vw` }} />
            : <div className="fx-lightbox-card" style={{ width: lightboxZoom === 100 ? "min(90vw, 1080px)" : `${lightboxZoom * 0.85}vw` }} dangerouslySetInnerHTML={{ __html: lightbox.html }} />}
        </div>
      </div>
    </div>}
  </>
}
