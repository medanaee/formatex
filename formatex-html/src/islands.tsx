import React, { type ReactNode } from "react"
import * as JsxRuntime from "react/jsx-runtime"
import { hydrateRoot, type Root } from "react-dom/client"
import type { Node } from "@formatex/core"
import type { RenderContext } from "./components"
import * as Kit from "./kit"
import * as DocumentUI from "./ui"
import { TaskListIsland } from "./taskList"
import {
  isInteractiveSource,
  registerSlotMountHandler,
  StaticSlot,
  type IslandDocumentMeta,
  type IslandModuleEntry,
  type IslandPayload,
  type IslandsBundle,
} from "./islandCore"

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
      if (name === "formatex") return { ...DocumentUI, ...Kit, renderBuiltin: () => null }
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
    render: (n) => <StaticSlot html={payload.slots?.[`r:${n.key}`] ?? ""} />,
    children: (n) => <StaticSlot html={payload.slots?.[`c:${n.key}`] ?? ""} />,
    assets: payload.assets ?? {},
    asset: (path) => payload.assets?.[path] ?? path,
    background: (path) => payload.backgrounds?.[path] ?? "none",
    graphic: (n, opts) => <StaticSlot html={payload.slots?.[`g:${n.key}${opts?.bodyOnly ? ":body" : ""}`] ?? ""} inline={opts?.inline} />,
    numbers,
    targets: new Map(),
    language: meta.language,
  }
}

const activeRoots = new Map<HTMLElement, Root>()

function readBundle(): { modules: Record<string, IslandModuleEntry>; bundle: IslandsBundle } | null {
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
export function hydrateIslands(scope?: ParentNode): void {
  if (typeof document === "undefined") return
  const resolved = readBundle()
  if (!resolved) return
  const rootScope = scope ?? document
  const hosts = Array.from(rootScope.querySelectorAll<HTMLElement>("[data-fx-island-id]"))
  for (const host of hosts) {
    if (activeRoots.has(host)) continue
    const id = host.dataset.fxIslandId
    if (!id) continue
    const payload = resolved.bundle.islands[id]
    if (!payload) continue
    let Component: IslandComponentFn | undefined
    if (payload.kind === "builtin") {
      Component = BUILTIN_ISLANDS[payload.name]
    } else if (payload.module) {
      const mod = resolved.modules[payload.module]
      if (mod?.code) Component = resolveModuleComponent(mod.code, payload.name)
    }
    if (!Component) continue
    const context = createClientContext(resolved.bundle.meta, payload)
    try {
      const root = hydrateRoot(host, <Component node={payload.node} context={context} />)
      activeRoots.set(host, root)
    } catch (error) {
      console.error("[formatex] island hydration failed", payload.name, error)
    }
  }
}

registerSlotMountHandler(hydrateIslands)

/** Tear down all hydrated island React roots before preview HTML replacement. */
export function unmountIslands(): void {
  for (const [, root] of activeRoots) {
    try { root.unmount() } catch {}
  }
  activeRoots.clear()
}
