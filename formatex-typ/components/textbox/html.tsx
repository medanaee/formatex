"use client"
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import {
  filterTextFieldInput,
  flowDir,
  hueOf,
  Icon,
  resolveDir,
  useBoundState,
  validateTextFieldValue,
} from "formatex"

export default function Component({ node, context }) {
  const p = context.props(node)
  const initial = p.default !== undefined && p.default !== null ? String(p.default) : ""
  const [val, setVal] = useBoundState<string>(p, initial, v => (v === undefined || v === null ? initial : String(v)))
  const [touched, setTouched] = useState(false)
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const areaId = useId()

  const type = String(p.type ?? "text").toLowerCase()
  const filter = p.filter !== false && p.filter !== "false"
  const allow = p.allow ? String(p.allow) : ""
  const pattern = p.pattern ? String(p.pattern) : (p.regex ? String(p.regex) : "")
  const flags = p.flags ? String(p.flags) : "u"
  const minLenRaw = p["min-length"] !== undefined && p["min-length"] !== "" ? Number(p["min-length"]) : undefined
  const maxLenRaw = p["max-length"] !== undefined && p["max-length"] !== "" ? Number(p["max-length"]) : undefined
  const minLength = minLenRaw !== undefined && Number.isFinite(minLenRaw) ? Math.max(0, Math.trunc(minLenRaw)) : undefined
  const maxLength = maxLenRaw !== undefined && Number.isFinite(maxLenRaw) ? Math.max(0, Math.trunc(maxLenRaw)) : undefined
  const required = p.required === true || p.required === "true"
  const trimOnBlur = p.trim === true || p.trim === "true"
  const disabled = p.disabled === true || p.disabled === "true"
  const readOnly = p.readonly === true || p.readonly === "true"
  const rows = Math.max(2, Math.min(24, Number(p.rows ?? 4) || 4))
  const autoGrow = p["auto-grow"] !== false && p["auto-grow"] !== "false"
  const showCount = p["show-count"] !== false && p["show-count"] !== "false"
  const label = p.label ? String(p.label) : ""
  const placeholder = p.placeholder ? String(p.placeholder) : ""
  const description = p.description ? String(p.description) : ""
  const customError = p.error ? String(p.error) : undefined

  const givenDir = flowDir(p.dir)
  const dir = givenDir && givenDir !== "auto" ? givenDir : resolveDir("auto", `${label} ${placeholder} ${description}`, context.language)
  const rtl = dir === "rtl"
  const paint = hueOf(p.color ?? "accent", "var(--accent)")
  const feel = String(context.document.settings.feel ?? "formal")

  const rules = { type, filter, allow, pattern, flags, minLength, maxLength, required, error: customError, rtl }
  const errMsg = (touched || val !== "") ? validateTextFieldValue(val, rules) : null
  const isInvalid = errMsg !== null
  const inputDir = ["int", "number", "latin"].includes(type) ? "ltr" : "auto"

  const syncHeight = () => {
    const el = areaRef.current
    if (!el || !autoGrow) return
    el.style.height = "auto"
    if (el.scrollHeight > 0) {
      el.style.height = `${el.scrollHeight}px`
    } else {
      el.style.removeProperty("height")
    }
  }

  useLayoutEffect(() => {
    syncHeight()
  }, [val, rows, autoGrow])

  useEffect(() => {
    const el = areaRef.current
    if (!el || !autoGrow || typeof ResizeObserver === "undefined") return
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
  }, [rows, autoGrow])

  const applyValue = (raw: string) => {
    const next = filterTextFieldInput(raw, rules)
    setVal(next)
  }

  return (
    <div
      dir={dir}
      className={`fx-textbox fx-textbox-feel-${feel}${isInvalid ? " is-invalid" : ""}${disabled ? " is-disabled" : ""} ${paint.className}`}
      style={paint.style}
    >
      {label && (
        <label className="fx-textbox-label" htmlFor={areaId}>
          <span>{label}</span>
          {required && <span className="fx-textbox-req" aria-hidden="true">*</span>}
        </label>
      )}
      <div className="fx-textbox-shell">
        <textarea
          ref={areaRef}
          id={areaId}
          rows={rows}
          dir={inputDir}
          className="fx-textbox-control"
          style={{ minHeight: `calc(${rows} * 1.6em + 1.4em)` }}
          value={val}
          placeholder={placeholder}
          disabled={disabled}
          readOnly={readOnly}
          required={required}
          maxLength={maxLength}
          aria-invalid={isInvalid}
          onChange={e => applyValue(e.target.value)}
          onBlur={() => {
            setTouched(true)
            if (trimOnBlur && !disabled && !readOnly) {
              const trimmed = val.trim()
              if (trimmed !== val) applyValue(trimmed)
            }
          }}
        />
      </div>
      {(errMsg || description || showCount || maxLength !== undefined) && (
        <div className="fx-textbox-foot">
          <span className={errMsg ? "fx-textbox-err" : "fx-textbox-desc"}>
            {errMsg ? (
              <>
                <Icon name="circle-exclamation" />
                <span>{errMsg}</span>
              </>
            ) : description}
          </span>
          {(showCount || maxLength !== undefined) && (
            <span className="fx-textbox-count" dir="ltr">
              {maxLength !== undefined ? `${val.length}/${maxLength}` : val.length}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
