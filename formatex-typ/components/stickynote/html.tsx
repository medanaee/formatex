"use client"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { flowDir, hueOf, Icon, readNoteState, resolveDir, subscribeNoteState, textOf, writeNoteState } from "formatex"

function hashKey(input: string): string {
  let h = 2166136261 >>> 0
  for (let i = 0; i < input.length; i++) {
    h = Math.imul(h ^ input.charCodeAt(i), 16777619) >>> 0
  }
  return h.toString(36)
}

export default function Component({ node, context }) {
  const p = context.props(node)
  const initialBody = textOf(node).trim()
  const title = p.title ? String(p.title) : ""
  const noteId = p.id ? String(p.id) : `fx-sn-${hashKey(`${title}|${initialBody.slice(0, 80)}`)}`
  const givenDir = flowDir(p.dir)
  const sample = title || initialBody || ""
  const dir = givenDir && givenDir !== "auto" ? givenDir : resolveDir("auto", sample, context.language)
  const rtl = dir === "rtl"
  const heading = title || (rtl ? "یادداشت لوکال" : "Sticky Note")
  const placeholder = p.placeholder ? String(p.placeholder) : (rtl ? "یادداشت لوکال خودت را اینجا بنویس... (خودکار با هش فایل ذخیره می‌شود)" : "Write your sticky note here... (auto-saved per file hash)")
  const minRows = Math.max(2, Math.min(20, Number(p.rows ?? 3) || 3))
  const paint = hueOf(p.color, "#0d9488")
  const feel = String(context.document.settings.feel ?? "formal")

  const [value, setValue] = useState(initialBody)
  const [hasOverride, setHasOverride] = useState(false)
  const [copied, setCopied] = useState(false)
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const copyTimer = useRef<number>(0)

  const syncFromStore = () => {
    const saved = readNoteState()
    if (noteId in saved) {
      setValue(saved[noteId])
      setHasOverride(true)
    } else {
      setValue(initialBody)
      setHasOverride(false)
    }
  }

  useLayoutEffect(() => {
    syncFromStore()
  }, [noteId, initialBody])

  useEffect(() => {
    const unsub = subscribeNoteState(syncFromStore)
    return () => {
      unsub()
      window.clearTimeout(copyTimer.current)
    }
  }, [noteId, initialBody])

  const syncHeight = () => {
    const el = areaRef.current
    if (!el) return
    el.style.height = "auto"
    if (el.scrollHeight > 0) {
      el.style.height = `${el.scrollHeight}px`
    } else {
      el.style.removeProperty("height")
    }
  }

  useLayoutEffect(() => {
    syncHeight()
  }, [value, minRows])

  useEffect(() => {
    const el = areaRef.current
    if (!el || typeof ResizeObserver === "undefined") return
    let raf = 0
    const ro = new ResizeObserver(entries => {
      if (entries[0]?.contentRect.width > 0) {
        cancelAnimationFrame(raf)
        raf = requestAnimationFrame(() => syncHeight())
      }
    })
    ro.observe(el)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [minRows])

  const persist = (next: string) => {
    setValue(next)
    const saved = readNoteState()
    if (next === initialBody) {
      delete saved[noteId]
      setHasOverride(false)
    } else {
      saved[noteId] = next
      setHasOverride(true)
    }
    writeNoteState(saved)
  }

  const copyText = async () => {
    if (!value) return
    try { await navigator.clipboard?.writeText(value) } catch {}
    setCopied(true)
    window.clearTimeout(copyTimer.current)
    copyTimer.current = window.setTimeout(() => setCopied(false), 1400)
  }

  return (
    <section
      id={p.id ? String(p.id) : undefined}
      dir={dir}
      data-stickynote-id={noteId}
      className={`lc-note lc-note-feel-${feel} ${paint.className}`}
      style={paint.style}
    >
      <header className="lc-note-head">
        <div className="lc-note-title-wrap">
          <span className="lc-note-icon"><Icon name="note-sticky" /></span>
          <span className="lc-note-title">{heading}</span>
          {hasOverride && (
            <span className="lc-note-saved">
              {rtl ? "ذخیره شد" : "Saved"}
            </span>
          )}
        </div>
        <div className="lc-note-actions">
          <button
            type="button"
            className={`lc-note-btn${copied ? " is-copied" : ""}`}
            onClick={copyText}
            disabled={!value}
            title={rtl ? "کپی متن یادداشت" : "Copy note"}
            aria-label={rtl ? "کپی متن یادداشت" : "Copy note"}
          >
            <Icon name={copied ? "check" : "copy"} />
          </button>
          {hasOverride && (
            <button
              type="button"
              className="lc-note-btn"
              onClick={() => persist(initialBody)}
              title={initialBody ? (rtl ? "بازگردانی به متن اولیه" : "Reset to default") : (rtl ? "پاک کردن یادداشت" : "Clear note")}
              aria-label={initialBody ? (rtl ? "بازگردانی به متن اولیه" : "Reset to default") : (rtl ? "پاک کردن یادداشت" : "Clear note")}
            >
              <Icon name="rotate-left" />
            </button>
          )}
        </div>
      </header>
      <textarea
        ref={areaRef}
        rows={minRows}
        dir="auto"
        className="lc-note-input"
        style={{ minHeight: `calc(${minRows} * 1.6em + 1.5em)` }}
        value={value}
        placeholder={placeholder}
        onChange={e => persist(e.target.value)}
      />
    </section>
  )
}
