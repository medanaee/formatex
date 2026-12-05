import React, { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import * as JsxRuntime from "react/jsx-runtime"
import { createRoot, hydrateRoot, type Root } from "react-dom/client"
import type { Node, Settings } from "@formatex/core"
import { renderBuiltin, type RenderContext } from "./components"
import * as Kit from "./kit"
import * as DocumentUI from "./ui"
import { TaskListIsland } from "./taskList"
import {
  isInteractiveSource,
  registerSlotMountHandler,
  registerSlotUnmountHandler,
  SlotScopeContext,
  StaticSlot,
  type IslandDocumentMeta,
  type IslandModuleEntry,
  type IslandPayload,
  type IslandsBundle,
  type SlotScope,
} from "./islandCore"
import {
  applyPersistedState,
  emitEvent,
  getDocStateValue,
  getEventVersion,
  initDocumentStore,
  isClickHandled,
  isCodeValue,
  isSlotValue,
  markClickHandled,
  runCompiledReactive,
  subscribeDocStateKey,
  subscribeEvent,
  type OnEventCacheEntry,
  type ReactiveBlockSpec,
  type ReactivePropSpec,
} from "./reactiveStore"

export { isInteractiveSource, StaticSlot, type IslandDocumentMeta, type IslandModuleEntry, type IslandPayload, type IslandsBundle }

export type IslandComponentFn = (props: { node: Node; context: RenderContext }) => ReactNode

export const BUILTIN_ISLANDS: Record<string, IslandComponentFn> = {
  __tasklist: TaskListIsland,
}

const compiledClientModules = new Map<string, IslandComponentFn | Record<string, IslandComponentFn>>()

export function resolveModuleComponent(code: string, tagName?: string): IslandComponentFn {
  let entry = compiledClientModules.get(code)
  if (!entry) {
    const exports: Record<string, unknown> = {}
    const require = (name: string) => {
      if (name === "react") return React
      if (name === "react/jsx-runtime") return JsxRuntime
      if (name === "formatex") return { ...DocumentUI, ...Kit, renderBuiltin }
      if (name === "formatex/ui") return DocumentUI
      throw new Error(`Unsupported component import: ${name}`)
    }
    new Function("require", "exports", "module", code)(require, exports, { exports })
    const def = exports.default
    if (typeof def !== "function" && (!def || typeof def !== "object")) {
      throw new Error("A component must export a default function or a tag-to-component map")
    }
    entry = def as IslandComponentFn | Record<string, IslandComponentFn>
    if (compiledClientModules.size >= 64) compiledClientModules.delete(compiledClientModules.keys().next().value!)
    compiledClientModules.set(code, entry)
  }
  if (typeof entry === "function") return entry
  const handler = tagName ? entry[tagName] : undefined
  if (typeof handler !== "function") throw new Error(`Component does not export a handler for <${tagName ?? ""}>`)
  return handler
}

export function createClientContext(meta: IslandDocumentMeta, payload: IslandPayload): RenderContext {
  const numbers = new Map<string, number>(Object.entries(payload.numbers ?? {}))
  return {
    document: { ...meta.document, children: [] },
    props: (n) => payload.props?.[n.key] ?? n.props ?? {},
    render: (n) => <StaticSlot html={payload.slots?.[`r:${n.key}`] ?? ""} inline={payload.inline} />,
    children: (n) => <StaticSlot html={payload.slots?.[`c:${n.key}`] ?? ""} inline={payload.inline} />,
    assets: payload.assets ?? {},
    asset: (path) => payload.assets?.[path] ?? path,
    background: (path) => payload.backgrounds?.[path] ?? "none",
    graphic: (n, opts) => <StaticSlot html={payload.slots?.[`g:${n.key}${opts?.bodyOnly ? ":body" : ""}`] ?? ""} inline={opts?.inline} />,
    numbers,
    targets: new Map(),
    language: meta.language,
  }
}

interface BundleData {
  modules: Record<string, IslandModuleEntry>
  bundle: IslandsBundle
}

const activeRoots = new Map<HTMLElement, Root>()
const slotSubRoots = new WeakMap<Element, Map<HTMLElement, Root>>()

function unmountScopedRoots(scope: Element): void {
  const map = slotSubRoots.get(scope)
  if (!map) return
  const roots = Array.from(map.values())
  map.clear()
  queueMicrotask(() => {
    for (const root of roots) {
      try { root.unmount() } catch {}
    }
  })
}

function getScopedRoot(scope: Element, el: HTMLElement): Root {
  let map = slotSubRoots.get(scope)
  if (!map) {
    map = new Map()
    slotSubRoots.set(scope, map)
  }
  let root = map.get(el)
  if (!root) {
    root = createRoot(el)
    map.set(el, root)
  }
  return root
}

function formatScalar(value: unknown): string {
  if (value === null || value === undefined || value === false) return ""
  return String(value)
}

/** Subscribes a React component selectively to the store keys and events read during its last render. */
function useSelectiveReactive(keys: Set<string>, events: Set<string>): void {
  const [, setTick] = useState(0)
  const keysList = Array.from(keys).sort()
  const eventsList = Array.from(events).sort()
  const sig = `${keysList.join("|")}::${eventsList.join("|")}`
  const renderedState = keysList.map(k => getDocStateValue(k))
  const renderedEventVers = eventsList.map(ev => getEventVersion(ev))

  useEffect(() => {
    const bump = () => setTick(t => t + 1)
    const unsubs: (() => void)[] = []
    for (const k of keysList) unsubs.push(subscribeDocStateKey(k, bump))
    for (const ev of eventsList) unsubs.push(subscribeEvent(ev, bump))

    // Catch updates emitted between render and effect mount (e.g. applyPersistedState)
    let stale = false
    for (let i = 0; i < keysList.length; i++) {
      if (!Object.is(getDocStateValue(keysList[i]), renderedState[i])) { stale = true; break }
    }
    if (!stale) {
      for (let i = 0; i < eventsList.length; i++) {
        if (getEventVersion(eventsList[i]) !== renderedEventVers[i]) { stale = true; break }
      }
    }
    if (stale) bump()

    return () => {
      for (const off of unsubs) off()
    }
  }, [sig])
}

function resolvePayloadComponent(resolved: BundleData, payload: IslandPayload): IslandComponentFn | undefined {
  if (payload.kind === "builtin" && BUILTIN_ISLANDS[payload.name]) return BUILTIN_ISLANDS[payload.name]
  if (payload.module) {
    const mod = resolved.modules[payload.module]
    if (mod?.code) return resolveModuleComponent(mod.code, payload.name)
  }
  if (payload.kind === "builtin") {
    return ({ node, context }) => renderBuiltin(node, context)
  }
  return undefined
}

function ReactiveComponentShell({
  payload,
  component: Comp,
  resolved,
  slotArgs,
  slotSlots,
  hostEl,
}: {
  payload: IslandPayload
  component: IslandComponentFn
  resolved: BundleData
  slotArgs?: unknown[]
  slotSlots?: Record<string, string>
  hostEl?: HTMLElement
}) {
  const onCacheRef = useRef(new Map<string, OnEventCacheEntry>())
  const readKeys = new Set<string>()
  const listenedEvents = new Set<string>()
  const baseProps = payload.props?.[payload.node.key] ?? payload.node.props ?? {}
  const evaluatedByKey: Record<string, Settings> = {}

  const evalSpecMap = (base: Settings, specs: Record<string, ReactivePropSpec>): Settings => {
    const out: Settings = { ...base }
    for (const [propKey, spec] of Object.entries(specs)) {
      if (spec.holeIndex !== undefined) {
        out[propKey] = (slotArgs?.[spec.holeIndex] ?? "") as never
        continue
      }
      try {
        const res = runCompiledReactive(spec, onCacheRef.current)
        for (const k of res.readKeys) readKeys.add(k)
        for (const ev of res.listenedEvents) listenedEvents.add(ev)
        out[propKey] = res.value as never
      } catch (error) {
        console.error("[formatex] reactive prop error", payload.name, propKey, error)
      }
    }
    return out
  }

  if (payload.rtProps) {
    evaluatedByKey[payload.node.key] = evalSpecMap(baseProps, payload.rtProps)
  }
  if (payload.rtChildProps) {
    for (const [childKey, childSpecs] of Object.entries(payload.rtChildProps)) {
      evaluatedByKey[childKey] = evalSpecMap(payload.props?.[childKey] ?? {}, childSpecs)
    }
  }

  useSelectiveReactive(readKeys, listenedEvents)

  const baseCtx = createClientContext(resolved.bundle.meta, payload)
  const liveProps = evaluatedByKey[payload.node.key] ?? baseProps
  const context: RenderContext = Object.keys(evaluatedByKey).length > 0
    ? {
        ...baseCtx,
        props: (n) => evaluatedByKey[n.key] ?? baseCtx.props(n),
      }
    : baseCtx

  const rawLive = liveProps as Record<string, unknown>
  const clickFn = typeof rawLive.onclick === "function"
    ? (rawLive.onclick as (p?: unknown) => void)
    : typeof rawLive.onClick === "function"
      ? (rawLive.onClick as (p?: unknown) => void)
      : typeof rawLive["on-click"] === "function"
        ? (rawLive["on-click"] as (p?: unknown) => void)
        : undefined
  const emitAttr = typeof rawLive.emit === "string" && rawLive.emit.trim() ? rawLive.emit.trim() : ""

  const actionRef = useRef({ clickFn, emitAttr, payload: rawLive.payload })
  actionRef.current = { clickFn, emitAttr, payload: rawLive.payload }

  useEffect(() => {
    if (!hostEl) return
    const onHostClick = (e: Event) => {
      const { clickFn: fn, emitAttr: em, payload: detail } = actionRef.current
      if (!fn && !em) return
      if (isClickHandled(e)) return
      markClickHandled(e)
      fn?.(detail)
      if (em) emitEvent(em, detail)
    }
    hostEl.addEventListener("click", onHostClick)
    return () => hostEl.removeEventListener("click", onHostClick)
  }, [hostEl])

  const slotScopeValue = useMemo<SlotScope | null>(
    () => (slotArgs ? { args: slotArgs, slots: slotSlots } : null),
    [slotArgs, slotSlots],
  )
  const nodeWithLiveProps = evaluatedByKey[payload.node.key] ? { ...payload.node, props: liveProps } : payload.node
  return (
    <SlotScopeContext.Provider value={slotScopeValue}>
      <Comp node={nodeWithLiveProps} context={context} />
    </SlotScopeContext.Provider>
  )
}

function isDirectSlotDescendant(container: Element, el: HTMLElement): boolean {
  let cur = el.parentElement
  while (cur && cur !== container) {
    if (cur.hasAttribute("data-fx-slot-hole") || cur.hasAttribute("data-fx-island-id")) return false
    cur = cur.parentElement
  }
  return cur === container
}

function renderSlotHoles(container: Element, args: unknown[], slots: Record<string, string>, resolved: BundleData): void {
  const holeEls = Array.from(container.querySelectorAll<HTMLElement>("[data-fx-slot-hole]"))
    .filter(el => isDirectSlotDescendant(container, el))
  for (const el of holeEls) {
    const idx = Number(el.dataset.fxSlotHole ?? "-1")
    const val = idx >= 0 ? args[idx] : undefined
    if (isSlotValue(val) || Array.isArray(val) || isCodeValue(val)) {
      const root = getScopedRoot(container, el)
      root.render(<ReactiveSlotOutput value={val} slots={slots} resolved={resolved} />)
    } else {
      const existing = slotSubRoots.get(container)?.get(el)
      if (existing) {
        try { existing.unmount() } catch {}
        slotSubRoots.get(container)?.delete(el)
      }
      el.textContent = formatScalar(val)
    }
  }
}

function ReactiveSlot({
  html,
  args,
  slots,
  inline,
  resolved,
}: {
  html: string
  args: unknown[]
  slots: Record<string, string>
  inline?: boolean
  resolved: BundleData
}) {
  const ref = useRef<HTMLElement>(null)
  const markup = useMemo(() => ({ __html: html }), [html])

  useEffect(() => {
    const container = ref.current
    if (!container) return

    renderSlotHoles(container, args, slots, resolved)

    const nestedHosts = Array.from(container.querySelectorAll<HTMLElement>("[data-fx-island-id]"))
      .filter(host => isDirectSlotDescendant(container, host))
    for (const host of nestedHosts) {
      const id = host.dataset.fxIslandId
      if (!id) continue
      const childPayload = resolved.bundle.islands[id]
      if (!childPayload) continue
      const root = getScopedRoot(container, host)
      if (childPayload.kind === "reactive") {
        root.render(<ReactiveBlockIsland payload={childPayload} resolved={resolved} />)
        continue
      }
      const ChildComp = resolvePayloadComponent(resolved, childPayload)
      if (!ChildComp) continue
      root.render(<ReactiveComponentShell payload={childPayload} component={ChildComp} resolved={resolved} slotArgs={args} slotSlots={slots} hostEl={host} />)
    }
  }, [html, args, slots, resolved])

  useEffect(() => {
    const container = ref.current
    return () => {
      if (container) unmountScopedRoots(container)
    }
  }, [html])

  const Tag = inline ? "span" : "div"
  return <Tag ref={ref as React.RefObject<never>} style={{ display: "contents" }} dangerouslySetInnerHTML={markup} />
}

function ReactiveSlotOutput({
  value,
  slots,
  inline,
  resolved,
}: {
  value: unknown
  slots: Record<string, string>
  inline?: boolean
  resolved: BundleData
}): ReactNode {
  if (value === null || value === undefined || value === false) return null
  if (Array.isArray(value)) {
    return (
      <>
        {value.map((item, idx) => (
          <React.Fragment key={idx}>
            <ReactiveSlotOutput value={item} slots={slots} inline={inline} resolved={resolved} />
          </React.Fragment>
        ))}
      </>
    )
  }
  if (isCodeValue(value)) {
    return <code className="fx-inline-code" dir="ltr">{value.value}</code>
  }
  if (isSlotValue(value)) {
    const html = slots[`s:${value.index}`] ?? ""
    return <ReactiveSlot key={`${value.index}:${html}`} html={html} args={value.args} slots={slots} inline={inline} resolved={resolved} />
  }
  return formatScalar(value)
}

function ReactiveBlockIsland({
  payload,
  resolved,
}: {
  payload: IslandPayload
  resolved: BundleData
}) {
  const onCacheRef = useRef(new Map<string, OnEventCacheEntry>())
  const spec = payload.rtSpec as ReactiveBlockSpec | undefined
  if (!spec) return null

  let evalValue: unknown = null
  const readKeys = new Set<string>()
  const listenedEvents = new Set<string>()

  try {
    const res = runCompiledReactive(spec, onCacheRef.current)
    evalValue = res.value
    for (const k of res.readKeys) readKeys.add(k)
    for (const ev of res.listenedEvents) listenedEvents.add(ev)
  } catch (error) {
    console.error("[formatex] reactive expression error", error)
  }

  useSelectiveReactive(readKeys, listenedEvents)

  return <ReactiveSlotOutput value={evalValue} slots={payload.slots ?? {}} inline={payload.inline} resolved={resolved} />
}

function readBundle(): BundleData | null {
  if (typeof document === "undefined") return null
  const dataEl = document.getElementById("fx-islands-data")
  if (!dataEl?.textContent) return null
  let bundle: IslandsBundle
  try { bundle = JSON.parse(dataEl.textContent) as IslandsBundle } catch { return null }
  if (!bundle?.islands) return null
  let modules: Record<string, IslandModuleEntry> = {}
  const modEl = document.getElementById("fx-island-modules")
  if (modEl?.textContent) {
    try { modules = JSON.parse(modEl.textContent) as Record<string, IslandModuleEntry> } catch {}
  }
  return { modules, bundle }
}

/** Hydrate any unmounted `.fx-island` hosts under `scope` using the embedded SSR metadata. */
export function hydrateIslands(scope?: ParentNode, inheritedSlot?: SlotScope | null): void {
  if (typeof document === "undefined") return
  const resolved = readBundle()
  if (!resolved) return
  const isTopLevel = !scope || scope === document
  let hasSavedState = false
  if (isTopLevel) {
    initDocumentStore({
      docHash: resolved.bundle.meta.docHash,
      state: resolved.bundle.meta.state,
      vars: resolved.bundle.meta.vars,
      deferPersist: true,
    })
    if (typeof window !== "undefined") {
      const win = window as unknown as { __fxPreviewToken?: string; __fxReactiveState?: Record<string, Record<string, unknown>> }
      const hash = resolved.bundle.meta.docHash || Kit.documentStorageScope()
      if (win.__fxPreviewToken) {
        hasSavedState = Boolean(win.__fxReactiveState?.[hash] && Object.keys(win.__fxReactiveState[hash]).length > 0)
      } else {
        try {
          hasSavedState = Boolean(window.localStorage?.getItem(`fx-state:v1:${hash}`))
        } catch {}
      }
    }
  }
  const rootScope = scope ?? document
  if (!isTopLevel && inheritedSlot?.args && rootScope instanceof Element) {
    renderSlotHoles(rootScope, inheritedSlot.args, inheritedSlot.slots ?? {}, resolved)
  }
  const hosts = Array.from(rootScope.querySelectorAll<HTMLElement>("[data-fx-island-id]"))
  for (const host of hosts) {
    if (!isTopLevel && rootScope instanceof Element) {
      // Do not cross nested slot holes or inner islands; their enclosing ReactiveSlot / StaticSlot owns them.
      if (!isDirectSlotDescendant(rootScope, host)) continue
    } else {
      const ancestorIsland = host.parentElement?.closest<HTMLElement>("[data-fx-island-id]")
      if (ancestorIsland) continue
    }
    const id = host.dataset.fxIslandId
    if (!id) continue
    const payload = resolved.bundle.islands[id]
    if (!payload) continue

    const element = payload.kind === "reactive"
      ? <ReactiveBlockIsland payload={payload} resolved={resolved} />
      : (() => {
          const Comp = resolvePayloadComponent(resolved, payload)
          return Comp
            ? <ReactiveComponentShell payload={payload} component={Comp} resolved={resolved} slotArgs={inheritedSlot?.args} slotSlots={inheritedSlot?.slots} hostEl={host} />
            : null
        })()
    if (!element) continue

    const existingRoot = activeRoots.get(host)
    if (existingRoot) {
      // Propagate updated slot args/slots when an enclosing ReactiveSlot re-renders this StaticSlot subtree.
      if (payload.kind !== "reactive" && inheritedSlot) {
        try { existingRoot.render(element) } catch {}
      }
      continue
    }

    try {
      const useCreateRoot = !isTopLevel || payload.kind === "reactive" || payload.name === "react" || hasSavedState
      const root = useCreateRoot ? createRoot(host) : hydrateRoot(host, element)
      if (useCreateRoot) root.render(element)
      activeRoots.set(host, root)
    } catch (error) {
      console.error("[formatex] island hydration failed", payload.name, error)
    }
  }
  if (isTopLevel) {
    applyPersistedState()
  }
}

function unmountDescendantRoots(scope: HTMLElement): void {
  unmountScopedRoots(scope)
  const victims: Array<[HTMLElement, Root]> = []
  for (const [host, root] of activeRoots) {
    if (scope.contains(host)) victims.push([host, root])
  }
  if (victims.length === 0) return
  queueMicrotask(() => {
    for (const [host, root] of victims) {
      if (host.isConnected) continue
      if (activeRoots.get(host) === root) activeRoots.delete(host)
      try { root.unmount() } catch {}
    }
  })
}

registerSlotMountHandler(hydrateIslands)
registerSlotUnmountHandler(unmountDescendantRoots)

/** Tear down all hydrated island React roots before preview HTML replacement. */
export function unmountIslands(): void {
  for (const [, root] of activeRoots) {
    try { root.unmount() } catch {}
  }
  activeRoots.clear()
}
