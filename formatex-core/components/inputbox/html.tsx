"use client"
import { useId, useState } from "react"
import {
  filterTextFieldInput,
  flowDir,
  hasIcon,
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
  const [revealSecret, setRevealSecret] = useState(false)
  const inputId = useId()

  const type = String(p.type ?? "text").toLowerCase()
  const filter = p.filter !== false && p.filter !== "false"
  const allow = p.allow ? String(p.allow) : ""
  const pattern = p.pattern ? String(p.pattern) : (p.regex ? String(p.regex) : "")
  const flags = p.flags ? String(p.flags) : "u"
  const minRaw = p.min !== undefined && p.min !== "" ? Number(p.min) : undefined
  const maxRaw = p.max !== undefined && p.max !== "" ? Number(p.max) : undefined
  const min = minRaw !== undefined && Number.isFinite(minRaw) ? minRaw : undefined
  const max = maxRaw !== undefined && Number.isFinite(maxRaw) ? maxRaw : undefined
  const minLenRaw = p["min-length"] !== undefined && p["min-length"] !== "" ? Number(p["min-length"]) : undefined
  const maxLenRaw = p["max-length"] !== undefined && p["max-length"] !== "" ? Number(p["max-length"]) : undefined
  const minLength = minLenRaw !== undefined && Number.isFinite(minLenRaw) ? Math.max(0, Math.trunc(minLenRaw)) : undefined
  const maxLength = maxLenRaw !== undefined && Number.isFinite(maxLenRaw) ? Math.max(0, Math.trunc(maxLenRaw)) : undefined
  const required = p.required === true || p.required === "true"
  const trimOnBlur = p.trim === true || p.trim === "true"
  const disabled = p.disabled === true || p.disabled === "true"
  const readOnly = p.readonly === true || p.readonly === "true"
  const clearable = p.clearable !== false && p.clearable !== "false"
  const size = ["sm", "md", "lg"].includes(String(p.size ?? "")) ? String(p.size) : "md"
  const label = p.label ? String(p.label) : ""
  const placeholder = p.placeholder ? String(p.placeholder) : ""
  const description = p.description ? String(p.description) : ""
  const prefix = p.prefix ? String(p.prefix) : ""
  const suffix = p.suffix ? String(p.suffix) : ""
  const icon = hasIcon(p.icon) ? String(p.icon) : ""
  const customError = p.error ? String(p.error) : undefined

  const givenDir = flowDir(p.dir)
  const dir = givenDir && givenDir !== "auto" ? givenDir : resolveDir("auto", `${label} ${placeholder} ${description}`, context.language)
  const rtl = dir === "rtl"
  const paint = hueOf(p.color ?? "accent", "var(--accent)")
  const feel = String(context.document.settings.feel ?? "formal")

  const rules = { type, filter, allow, pattern, flags, min, max, minLength, maxLength, required, error: customError, rtl }
  const errMsg = (touched || val !== "") ? validateTextFieldValue(val, rules) : null
  const isInvalid = errMsg !== null

  const htmlInputType = type === "password"
    ? (revealSecret ? "text" : "password")
    : type === "email"
      ? "email"
      : type === "url"
        ? "url"
        : type === "tel"
          ? "tel"
          : "text"
  const inputMode = type === "int" ? "numeric" : type === "number" ? "decimal" : type === "tel" ? "tel" : type === "email" ? "email" : type === "url" ? "url" : undefined
  const inputDir = ["int", "number", "email", "url", "tel", "latin", "password"].includes(type) ? "ltr" : "auto"

  const applyValue = (raw: string) => {
    const next = filterTextFieldInput(raw, rules)
    setVal(next)
  }

  return (
    <div
      dir={dir}
      className={`fx-field fx-inputbox fx-field-${size} fx-field-feel-${feel}${isInvalid ? " is-invalid" : ""}${disabled ? " is-disabled" : ""} ${paint.className}`}
      style={paint.style}
    >
      {label && (
        <label className="fx-field-label" htmlFor={inputId}>
          <span>{label}</span>
          {required && <span className="fx-field-req" aria-hidden="true">*</span>}
        </label>
      )}
      <div className="fx-inputbox-shell">
        {icon && <span className="fx-field-adorn fx-field-icon"><Icon name={icon} /></span>}
        {prefix && <span className="fx-field-chip is-prefix" dir="auto">{prefix}</span>}
        <input
          id={inputId}
          type={htmlInputType}
          inputMode={inputMode}
          dir={inputDir}
          className="fx-inputbox-control"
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
        {type === "password" && (
          <button
            type="button"
            className="fx-field-action"
            onClick={() => setRevealSecret(v => !v)}
            disabled={disabled}
            aria-label={rtl ? (revealSecret ? "مخفی کردن" : "نمایش") : (revealSecret ? "Hide" : "Show")}
          >
            <Icon name={revealSecret ? "eye-slash" : "eye"} />
          </button>
        )}
        {clearable && val !== "" && !disabled && !readOnly && (
          <button
            type="button"
            className="fx-field-action"
            onClick={() => { setTouched(true); setVal("") }}
            aria-label={rtl ? "پاک کردن" : "Clear"}
          >
            <Icon name="xmark" />
          </button>
        )}
        {suffix && <span className="fx-field-chip is-suffix" dir="auto">{suffix}</span>}
      </div>
      {(errMsg || description || maxLength !== undefined) && (
        <div className="fx-field-foot">
          <span className={errMsg ? "fx-field-err" : "fx-field-desc"}>
            {errMsg ? (
              <>
                <Icon name="circle-exclamation" />
                <span>{errMsg}</span>
              </>
            ) : description}
          </span>
          {maxLength !== undefined && (
            <span className="fx-field-count" dir="ltr">{val.length}/{maxLength}</span>
          )}
        </div>
      )}
    </div>
  )
}
