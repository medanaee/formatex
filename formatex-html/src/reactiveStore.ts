import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import type { Settings } from "@formatex/core"
import { documentStorageScope } from "./taskState"

export interface StateRuleMeta {
  type?: string
  persist?: boolean
  min?: number
  max?: number
  options?: unknown[]
  elem?: StateRuleMeta
}

export interface DocumentStateMeta {
  initial?: Record<string, unknown>
  persist?: Record<string, boolean>
  rules?: Record<string, StateRuleMeta>
}

export interface SlotRenderValue {
  __fxSlot: true
  index: number
  args: unknown[]
}

export interface CodeRenderValue {
  __fxCode: true
  value: string
}

export interface ReactivePropSpec {
  /** Compiled plain JS body (TypeScript already stripped). */
  code: string
  isExpr: boolean
  holeIndex?: number
  raw?: string
}

export interface ReactiveBlockSpec {
  code: string
  isExpr: boolean
  block: boolean
  slotInline: boolean[]
}

const STATE_STORAGE_PREFIX = "fx-state:v1:"
export const FX_HANDLED_EVENT = "__fxClickHandled"

export function markClickHandled(event: unknown): void {
  if (!event || typeof event !== "object") return
  const ev = event as { nativeEvent?: Record<string, unknown>; [k: string]: unknown }
  if (ev.nativeEvent && typeof ev.nativeEvent === "object") {
    ev.nativeEvent[FX_HANDLED_EVENT] = true
  } else {
    ev[FX_HANDLED_EVENT] = true
  }
}

export function isClickHandled(event: unknown): boolean {
  if (!event || typeof event !== "object") return false
  const ev = event as { nativeEvent?: Record<string, unknown>; [k: string]: unknown }
  return Boolean(ev[FX_HANDLED_EVENT] || ev.nativeEvent?.[FX_HANDLED_EVENT])
}

// ---- Document Reactive Store (singleton per runtime / document) ----

let storeDocHash = ""
let initialState: Record<string, unknown> = {}
let varsSnapshot: Record<string, unknown> = {}
let persistFlags: Record<string, boolean> = {}
let ruleMeta: Record<string, StateRuleMeta> = {}
let currentState: Record<string, unknown> = {}
let storeInitialized = false

const keyListeners = new Map<string, Set<() => void>>()
const anyStateListeners = new Set<() => void>()

// ---- Unified Cross-Component Event Bus ----

const eventPayloads = new Map<string, unknown>()
const eventVersions = new Map<string, number>()
const eventListeners = new Map<string, Set<(payload: unknown, version: number) => void>>()

function storageKey(hash: string): string {
  return `${STATE_STORAGE_PREFIX}${hash || documentStorageScope()}`
}

function safeLocalStorage(): Storage | null {
  if (typeof window === "undefined") return null
  try {
    return window.localStorage ?? null
  } catch {
    return null
  }
}

function readPersistedMap(hash: string): Record<string, unknown> {
  if (typeof window === "undefined") return {}
  const win = window as unknown as { __fxPreviewToken?: string; __fxReactiveState?: Record<string, Record<string, unknown>> }
  const docId = hash || documentStorageScope()
  if (win.__fxPreviewToken) {
    const saved = win.__fxReactiveState?.[docId]
    return saved && typeof saved === "object" && !Array.isArray(saved) ? { ...saved } : {}
  }
  const ls = safeLocalStorage()
  if (!ls) return {}
  try {
    const raw = ls.getItem(storageKey(docId))
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function writePersistedMap(hash: string, state: Record<string, unknown>, persist: Record<string, boolean>): void {
  if (typeof window === "undefined") return
  const docId = hash || documentStorageScope()
  const toSave: Record<string, unknown> = {}
  let count = 0
  for (const [k, flag] of Object.entries(persist)) {
    if (flag && Object.hasOwn(state, k)) {
      toSave[k] = state[k]
      count++
    }
  }
  const win = window as unknown as { __fxPreviewToken?: string; __fxReactiveState?: Record<string, Record<string, unknown>> }
  if (win.__fxPreviewToken) {
    win.__fxReactiveState = { ...(win.__fxReactiveState ?? {}), [docId]: toSave }
    try {
      window.parent.postMessage({ fxToken: win.__fxPreviewToken, fxReactiveState: win.__fxReactiveState }, "*")
    } catch {}
    return
  }
  const ls = safeLocalStorage()
  if (!ls) return
  try {
    if (count === 0) {
      ls.removeItem(storageKey(docId))
    } else {
      ls.setItem(storageKey(docId), JSON.stringify(toSave))
    }
  } catch {
    // Storage full or unavailable in restricted context
  }
}

function coerceByRule(val: unknown, rule?: StateRuleMeta): unknown {
  if (!rule) return val
  if ((rule.type === "array" || rule.type === "arr" || rule.type === "list") && Array.isArray(val)) {
    return rule.elem ? val.map(item => coerceByRule(item, rule.elem)) : val
  }
  if (rule.type === "bool" && typeof val === "string") {
    if (val === "true") val = true
    else if (val === "false") val = false
  }
  if ((rule.type === "int" || rule.type === "number" || rule.type === "float") && typeof val === "string" && /^-?\d+(\.\d+)?$/.test(val.trim())) {
    val = Number(val)
  }
  if (typeof val === "number" && Number.isFinite(val)) {
    let numVal = val
    if (rule.type === "int") numVal = Math.round(numVal)
    if (typeof rule.min === "number") numVal = Math.max(rule.min, numVal)
    if (typeof rule.max === "number") numVal = Math.min(rule.max, numVal)
    val = numVal
  }
  if (Array.isArray(rule.options) && rule.options.length > 0) {
    const match = rule.options.find(opt => opt === val || String(opt) === String(val))
    if (match !== undefined) val = match
  }
  return val
}

function coerceValue(name: string, next: unknown): unknown {
  return coerceByRule(next, ruleMeta[name])
}

/** Initialize or refresh store for the current document without dropping live session/persisted values. */
export function initDocumentStore(opts: {
  docHash?: string
  state?: DocumentStateMeta
  vars?: Record<string, unknown>
  reset?: boolean
  deferPersist?: boolean
}): void {
  const nextHash = opts.docHash || documentStorageScope()
  const hashChanged = nextHash !== storeDocHash
  const st = opts.state ?? {}
  const nextInitial = { ...(st.initial ?? {}) }
  const nextPersist = { ...(st.persist ?? {}) }
  const nextRules = { ...(st.rules ?? {}) }
  const nextVars = { ...(opts.vars ?? {}) }
  const saved = opts.deferPersist ? {} : readPersistedMap(nextHash)

  ruleMeta = nextRules
  persistFlags = nextPersist
  varsSnapshot = nextVars

  const prevValues = hashChanged || opts.reset ? {} : currentState
  const merged: Record<string, unknown> = {}

  for (const [k, initVal] of Object.entries(nextInitial)) {
    if (!opts.deferPersist && nextPersist[k] && Object.hasOwn(saved, k)) {
      merged[k] = coerceValue(k, saved[k])
    } else if (!hashChanged && !opts.reset && Object.hasOwn(prevValues, k) && initialState[k] === initVal) {
      merged[k] = coerceValue(k, prevValues[k])
    } else {
      merged[k] = coerceValue(k, initVal)
    }
  }
  // Keep dynamically created runtime keys within the same document unless reset
  if (!hashChanged && !opts.reset) {
    for (const [k, v] of Object.entries(prevValues)) {
      if (!Object.hasOwn(merged, k)) merged[k] = v
    }
  }

  storeDocHash = nextHash
  initialState = nextInitial
  currentState = merged
  storeInitialized = true
}

/** Applies any persisted `localStorage` overrides after initial SSR hydration completes. */
export function applyPersistedState(): void {
  if (!storeInitialized) return
  const saved = readPersistedMap(storeDocHash)
  const changed: string[] = []
  for (const [k, flag] of Object.entries(persistFlags)) {
    if (!flag || !Object.hasOwn(saved, k)) continue
    const next = coerceValue(k, saved[k])
    if (!Object.is(currentState[k], next)) {
      currentState = { ...currentState, [k]: next }
      changed.push(k)
    }
  }
  if (changed.length === 0) return
  for (const k of changed) {
    const listeners = keyListeners.get(k)
    if (listeners) for (const fn of [...listeners]) fn()
  }
  for (const fn of [...anyStateListeners]) fn()
}

export function ensureStoreReady(): void {
  if (!storeInitialized) {
    initDocumentStore({ docHash: documentStorageScope() })
  }
}

export function getStateSnapshot(): Record<string, unknown> {
  ensureStoreReady()
  return currentState
}

export function getVarsSnapshot(): Record<string, unknown> {
  return varsSnapshot
}

export function getDocStateValue(name: string): unknown {
  ensureStoreReady()
  return Object.hasOwn(currentState, name) ? currentState[name] : undefined
}

export function setDocState(name: string, updaterOrValue: unknown): void {
  ensureStoreReady()
  const prev = currentState[name]
  const rawNext = typeof updaterOrValue === "function" ? (updaterOrValue as (p: unknown) => unknown)(prev) : updaterOrValue
  const next = coerceValue(name, rawNext)
  if (Object.is(prev, next) && Object.hasOwn(currentState, name)) return
  currentState = { ...currentState, [name]: next }
  if (persistFlags[name]) {
    writePersistedMap(storeDocHash, currentState, persistFlags)
  }
  const listeners = keyListeners.get(name)
  if (listeners) for (const fn of [...listeners]) fn()
  for (const fn of [...anyStateListeners]) fn()
}

export function subscribeDocStateKey(name: string, listener: () => void): () => void {
  let set = keyListeners.get(name)
  if (!set) {
    set = new Set()
    keyListeners.set(name, set)
  }
  set.add(listener)
  return () => {
    set!.delete(listener)
  }
}

export function subscribeAnyDocState(listener: () => void): () => void {
  anyStateListeners.add(listener)
  return () => {
    anyStateListeners.delete(listener)
  }
}

export function resetReactiveRuntimeForTests(): void {
  storeDocHash = ""
  initialState = {}
  varsSnapshot = {}
  persistFlags = {}
  ruleMeta = {}
  currentState = {}
  storeInitialized = false
  keyListeners.clear()
  anyStateListeners.clear()
  eventPayloads.clear()
  eventVersions.clear()
  eventListeners.clear()
}

// ---- Event Bus API ----

export function emitEvent(name: string, payload?: unknown): void {
  if (!name) return
  const nextVer = (eventVersions.get(name) ?? 0) + 1
  eventPayloads.set(name, payload)
  eventVersions.set(name, nextVer)
  const subs = eventListeners.get(name)
  if (subs) {
    for (const fn of [...subs]) fn(payload, nextVer)
  }
}

export function getEventVersion(name: string): number {
  return eventVersions.get(name) ?? 0
}

export function getEventPayload(name: string): unknown {
  return eventPayloads.get(name)
}

export function subscribeEvent(name: string, listener: (payload: unknown, version: number) => void): () => void {
  let subs = eventListeners.get(name)
  if (!subs) {
    subs = new Set()
    eventListeners.set(name, subs)
  }
  subs.add(listener)
  return () => {
    subs!.delete(listener)
  }
}

// ---- React Hooks for TSX Components ----

export function useDocState<T = unknown>(name: string, fallback?: T): [T, (next: T | ((prev: T) => T)) => void] {
  const val = useSyncExternalStore(
    cb => subscribeDocStateKey(name, cb),
    () => {
      const v = getDocStateValue(name)
      return v === undefined ? fallback : v
    },
    () => {
      const v = getDocStateValue(name)
      return v === undefined ? fallback : v
    },
  ) as T
  return [val, (next: T | ((prev: T) => T)) => setDocState(name, next)]
}

export function useDocStore(): { state: Record<string, unknown>; set: (name: string, value: unknown) => void } {
  const state = useSyncExternalStore(subscribeAnyDocState, getStateSnapshot, getStateSnapshot)
  return { state, set: setDocState }
}

export function useEvent(name: string | undefined, handler: (payload: unknown) => void): void {
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    if (!name) return
    return subscribeEvent(name, payload => ref.current(payload))
  }, [name])
}

export function useEventValue<T = unknown>(
  name: string | undefined,
  reducerOrInitial?: T | ((payload: unknown, prev: T) => T),
  initial?: T,
): T {
  const hasReducer = typeof reducerOrInitial === "function"
  const initVal = (hasReducer ? initial : reducerOrInitial) as T
  const [val, setVal] = useState<T>(() => initVal)
  const reducerRef = useRef(reducerOrInitial)
  reducerRef.current = reducerOrInitial

  useEffect(() => {
    if (!name) return
    return subscribeEvent(name, payload => {
      setVal(prev => {
        if (typeof reducerRef.current === "function") {
          return (reducerRef.current as (p: unknown, old: T) => T)(payload, prev)
        }
        return payload as T
      })
    })
  }, [name])

  return val
}

/**
 * Two-way binding helper supporting:
 * 1) `bind="stateKey"` -> synced with document state
 * 2) Controlled `value` + `onChange`/`on-change`/`onchange`
 * 3) Uncontrolled internal state + optional `emit`
 */
export function useBoundState<T>(
  props: Settings,
  fallback: T,
  coerce?: (raw: unknown) => T,
): [T, (next: T | ((prev: T) => T)) => void] {
  const bindKey = typeof props.bind === "string" && props.bind.trim() ? props.bind.trim() : ""
  const emitName = typeof props.emit === "string" && props.emit.trim() ? props.emit.trim() : ""
  const rawProps = props as Record<string, unknown>
  const onChange = typeof rawProps.onChange === "function"
    ? (rawProps.onChange as (v: T) => void)
    : typeof rawProps["on-change"] === "function"
      ? (rawProps["on-change"] as (v: T) => void)
      : typeof rawProps.onchange === "function"
        ? (rawProps.onchange as (v: T) => void)
        : undefined
  const controlled = Object.hasOwn(props, "value") && props.value !== undefined
  const convert = (raw: unknown): T => (coerce ? coerce(raw) : (raw as T))

  const [boundRaw] = useDocState<unknown>(bindKey || "__unbound__", undefined)
  const [localVal, setLocalVal] = useState<T>(() => convert(controlled ? props.value : (props.defaultValue ?? props.default ?? fallback)))

  const value: T = bindKey
    ? convert(boundRaw === undefined ? (props.defaultValue ?? props.default ?? fallback) : boundRaw)
    : controlled
      ? convert(props.value)
      : localVal

  const setValue = (updater: T | ((prev: T) => T)) => {
    const next = typeof updater === "function" ? (updater as (p: T) => T)(value) : updater
    if (bindKey) {
      setDocState(bindKey, next)
    } else if (!controlled) {
      setLocalVal(next)
    }
    onChange?.(next)
    if (emitName) emitEvent(emitName, next)
  }

  return [value, setValue]
}

export function fireClickAction(props: Settings, event?: unknown, payload?: unknown): void {
  markClickHandled(event)
  const raw = props as Record<string, unknown>
  const fn = typeof raw.onclick === "function"
    ? (raw.onclick as (p?: unknown) => void)
    : typeof raw.onClick === "function"
      ? (raw.onClick as (p?: unknown) => void)
      : typeof raw["on-click"] === "function"
        ? (raw["on-click"] as (p?: unknown) => void)
        : undefined
  const detail = payload !== undefined ? payload : raw.payload
  fn?.(detail)
  if (typeof raw.emit === "string" && raw.emit.trim()) {
    emitEvent(raw.emit.trim(), detail)
  }
}

// ---- Compiled `{% ... %}` Evaluator ----

const COMPILED_CACHE = new Map<string, (...args: unknown[]) => unknown>()

export function collectIdentifiers(code: string): string[] {
  const reserved = new Set([
    "if", "else", "for", "while", "do", "switch", "case", "default", "break", "continue", "return",
    "function", "const", "let", "var", "in", "of", "true", "false", "null", "undefined", "this", "new",
    "typeof", "void", "delete", "try", "catch", "finally", "throw", "state", "vars", "set", "emit", "on", "code",
    "__slot", "__emit", "Math", "Object", "Array", "JSON", "Number", "String", "Boolean", "console",
  ])
  const out = new Set<string>()
  for (const m of code.matchAll(/[\p{L}_$][\p{L}\p{N}_$]*/gu)) {
    if (!reserved.has(m[0])) out.add(m[0])
  }
  return Array.from(out)
}

export function buildReactiveFn(code: string, isExpr: boolean, stateKeys: string[], varKeys: string[]): (...args: unknown[]) => unknown {
  const key = `${isExpr ? "E" : "S"}:${stateKeys.join(",")}|${varKeys.join(",")}:${code}`
  const cached = COMPILED_CACHE.get(key)
  if (cached) return cached

  const scopeKeys = Array.from(new Set([...varKeys, ...stateKeys]))
  const decls = scopeKeys.map(k => `const ${k} = __scope[${JSON.stringify(k)}];`).join(" ")
  const body = isExpr
    ? `${decls}\nreturn (\n${code}\n);`
    : `${decls}\nconst __out = []; const __emit = (v) => { if (Array.isArray(v)) { for (const x of v) __emit(x); } else if (v !== null && v !== undefined && v !== false) { __out.push(v); } };\n${code}\nreturn __out;`
  const fn = new Function("__scope", "state", "vars", "set", "emit", "on", "code", "__slot", body) as (...args: unknown[]) => unknown
  COMPILED_CACHE.set(key, fn)
  return fn
}

export interface OnEventCacheEntry {
  seq: number
  value: unknown
}

export interface ReactiveEvalResult {
  value: unknown
  readKeys: Set<string>
  listenedEvents: Set<string>
}

export function runCompiledReactive(
  spec: { code: string; isExpr: boolean },
  onCache: Map<string, OnEventCacheEntry>,
  baseState?: Record<string, unknown>,
  baseVars?: Record<string, unknown>,
  collectReads = true,
): ReactiveEvalResult {
  const st = baseState ?? getStateSnapshot()
  const vs = baseVars ?? getVarsSnapshot()
  const stateKeys = Object.keys(st)
  const varKeys = Object.keys(vs)
  const readKeys = new Set<string>()
  const listenedEvents = new Set<string>()

  const mentioned = collectIdentifiers(spec.code)
  for (const ident of mentioned) {
    if (Object.hasOwn(st, ident)) readKeys.add(ident)
  }

  const combined: Record<string, unknown> = { ...vs, ...st }
  const stateProxy = collectReads && typeof Proxy !== "undefined"
    ? new Proxy(st, {
        get(target, prop) {
          if (typeof prop === "string") readKeys.add(prop)
          return target[prop as string]
        },
      })
    : st

  const scopeProxy = collectReads && typeof Proxy !== "undefined"
    ? new Proxy(combined, {
        get(target, prop) {
          if (typeof prop === "string" && Object.hasOwn(st, prop)) readKeys.add(prop)
          return target[prop as string]
        },
      })
    : combined

  const codeHelper = (val: unknown): CodeRenderValue => ({
    __fxCode: true,
    value: val === null || val === undefined ? "" : String(val),
  })

  const slotHelper = (index: number, args: unknown[] = []): SlotRenderValue => ({ __fxSlot: true, index, args })

  const onHelper = (eventName: string, reducer?: (payload: unknown, prev: unknown) => unknown, initial?: unknown): unknown => {
    if (!eventName) return initial
    listenedEvents.add(eventName)
    const ver = getEventVersion(eventName)
    const entry = onCache.get(eventName)
    if (ver === 0) {
      if (!entry) onCache.set(eventName, { seq: 0, value: initial })
      return entry ? entry.value : initial
    }
    if (!entry || ver > entry.seq) {
      const payload = getEventPayload(eventName)
      const prev = entry ? entry.value : initial
      const next = typeof reducer === "function" ? reducer(payload, prev) : payload
      onCache.set(eventName, { seq: ver, value: next })
      return next
    }
    return entry.value
  }

  const fn = buildReactiveFn(spec.code, spec.isExpr, stateKeys, varKeys)
  const value = fn(scopeProxy, stateProxy, vs, setDocState, emitEvent, onHelper, codeHelper, slotHelper)
  return { value, readKeys, listenedEvents }
}

export function isSlotValue(v: unknown): v is SlotRenderValue {
  return Boolean(v && typeof v === "object" && (v as SlotRenderValue).__fxSlot === true)
}

export function isCodeValue(v: unknown): v is CodeRenderValue {
  return Boolean(v && typeof v === "object" && (v as CodeRenderValue).__fxCode === true)
}

export function isReactivePropName(name: string): boolean {
  return name === "bind" || name === "emit" || name === "listen"
    || (name.startsWith("on") && name.length > 2 && (name[2] === "-" || (name[2] >= "A" && name[2] <= "Z") || ["onclick", "onchange", "oninput", "onsubmit"].includes(name)))
}

export function isReactiveStringValue(v: unknown): boolean {
  return typeof v === "string" && ((v.includes("{%") && v.includes("%}")) || v.startsWith("__fx_hole:"))
}

export function hasReactiveProps(props: Settings | undefined): boolean {
  if (!props) return false
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith("_")) continue
    if (isReactivePropName(k) || isReactiveStringValue(v)) return true
  }
  return false
}
