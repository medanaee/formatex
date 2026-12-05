import React, { createContext, useContext, useEffect, useRef } from "react"
import type { Node, Settings } from "@formatex/core"
import type { DocumentStateMeta, ReactiveBlockSpec, ReactivePropSpec } from "./reactiveStore"

export interface IslandDocumentMeta {
  language: "fa" | "en"
  docHash?: string
  state?: DocumentStateMeta
  vars?: Record<string, unknown>
  document: { version: 1; file: string; settings: Settings; tokens: Settings }
}

export interface IslandModuleEntry {
  code: string
}

export interface IslandPayload {
  kind: "builtin" | "component" | "reactive"
  name: string
  module?: string
  node: Node
  props: Record<string, Settings>
  slots: Record<string, string>
  assets: Record<string, string>
  backgrounds: Record<string, string>
  numbers: Record<string, number>
  inline?: boolean
  rtProps?: Record<string, ReactivePropSpec>
  rtChildProps?: Record<string, Record<string, ReactivePropSpec>>
  rtSpec?: ReactiveBlockSpec
}

export interface IslandsBundle {
  meta: IslandDocumentMeta
  islands: Record<string, IslandPayload>
}

const CLIENT_HINT_RE = /(?:^|\n)\s*["']use client["']|\b(?:use(?:State|Reducer|Effect|LayoutEffect|Ref|Id|Callback|Memo|Context|SyncExternalStore|DocState|DocStore|BoundState|Event|EventValue)|emitEvent)\s*\(|\bon[A-Z][a-zA-Z0-9]*\s*=\s*\{/

export function isInteractiveSource(source: string): boolean {
  return CLIENT_HINT_RE.test(source)
}

export interface SlotScope {
  args?: unknown[]
  slots?: Record<string, string>
}

export const SlotScopeContext = createContext<SlotScope | null>(null)

let onSlotMount: ((el: HTMLElement, scope?: SlotScope | null) => void) | undefined
let onSlotUnmount: ((el: HTMLElement) => void) | undefined

export function registerSlotMountHandler(handler: (el: HTMLElement, scope?: SlotScope | null) => void): void {
  onSlotMount = handler
}

export function registerSlotUnmountHandler(handler: (el: HTMLElement) => void): void {
  onSlotUnmount = handler
}

/** Pre-rendered SSR slot container preserved unchanged across client island hydration. */
export function StaticSlot({ html, inline }: { html: string; inline?: boolean }) {
  const ref = useRef<HTMLElement>(null)
  const scope = useContext(SlotScopeContext)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    return () => { onSlotUnmount?.(el) }
  }, [html])
  useEffect(() => {
    const el = ref.current
    if (!el) return
    onSlotMount?.(el, scope)
  }, [html, scope?.args, scope?.slots])
  const Tag = inline ? "span" : "div"
  return <Tag ref={ref as React.RefObject<never>} className="fx-slot" style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: html }} />
}
