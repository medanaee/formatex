import React, { useEffect, useRef } from "react"
import type { Node, Settings } from "@formatex/core"

export interface IslandDocumentMeta {
  language: "fa" | "en"
  docHash?: string
  document: { version: 1; file: string; settings: Settings; tokens: Settings }
}

export interface IslandModuleEntry {
  code: string
}

export interface IslandPayload {
  kind: "builtin" | "component"
  name: string
  module?: string
  node: Node
  props: Record<string, Settings>
  slots: Record<string, string>
  assets: Record<string, string>
  backgrounds: Record<string, string>
  numbers: Record<string, number>
  inline?: boolean
}

export interface IslandsBundle {
  meta: IslandDocumentMeta
  islands: Record<string, IslandPayload>
}

const CLIENT_HINT_RE = /(?:^|\n)\s*["']use client["']|\buse(?:State|Reducer|Effect|LayoutEffect|Ref|Id|Callback|Memo|Context)\s*\(|\bon[A-Z][a-zA-Z0-9]*\s*=\s*\{/

export function isInteractiveSource(source: string): boolean {
  return CLIENT_HINT_RE.test(source)
}

let onSlotMount: ((el: HTMLElement) => void) | undefined

export function registerSlotMountHandler(handler: (el: HTMLElement) => void): void {
  onSlotMount = handler
}

/** Pre-rendered SSR slot container preserved unchanged across client island hydration. */
export function StaticSlot({ html, inline }: { html: string; inline?: boolean }) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    if (ref.current) onSlotMount?.(ref.current)
  }, [html])
  const Tag = inline ? "span" : "div"
  return <Tag ref={ref as React.RefObject<never>} className="fx-slot" style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: html }} />
}
