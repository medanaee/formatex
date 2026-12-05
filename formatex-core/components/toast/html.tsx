"use client"
import { useEffect, useRef, useState } from "react"
import { hueOf, Icon, resolveDir, useEvent } from "formatex"

interface ToastItem {
  id: number
  title?: string
  message: string
  color?: string
  icon?: string
}

export default function Component({ node, context }) {
  const p = context.props(node)
  const listenName = p.listen ? String(p.listen) : "notify"
  const pos = p.position === "bottom" ? "bottom" : "top"
  const defaultColor = p.color ? String(p.color) : "teal"
  const defaultIcon = p.icon ? String(p.icon) : "bell"
  const duration = p.duration !== undefined ? Number(p.duration) : 3500
  const maxItems = Math.max(1, Math.min(8, Number(p.max ?? 3) || 3))

  const [items, setItems] = useState<ToastItem[]>([])
  const seqRef = useRef(0)
  const timersRef = useRef(new Map<number, number>())

  useEffect(() => {
    return () => {
      for (const timer of timersRef.current.values()) window.clearTimeout(timer)
      timersRef.current.clear()
    }
  }, [])

  const dismiss = (id: number) => {
    const timer = timersRef.current.get(id)
    if (timer !== undefined) {
      window.clearTimeout(timer)
      timersRef.current.delete(id)
    }
    setItems(prev => prev.filter(item => item.id !== id))
  }

  useEvent(listenName, payload => {
    const id = ++seqRef.current
    let next: ToastItem
    if (payload && typeof payload === "object" && !Array.isArray(payload)) {
      const obj = payload as Record<string, unknown>
      next = {
        id,
        title: obj.title ? String(obj.title) : undefined,
        message: String(obj.message ?? obj.text ?? obj.msg ?? ""),
        color: obj.color ? String(obj.color) : defaultColor,
        icon: obj.icon ? String(obj.icon) : defaultIcon,
      }
    } else {
      next = {
        id,
        message: payload === undefined || payload === null ? "رویداد اجرا شد" : String(payload),
        color: defaultColor,
        icon: defaultIcon,
      }
    }
    setItems(prev => [next, ...prev].slice(0, maxItems))
    if (duration > 0) {
      const t = window.setTimeout(() => dismiss(id), duration)
      timersRef.current.set(id, t)
    }
  })

  if (items.length === 0) return null

  return (
    <div className={`lc-toast-stack is-${pos}`} aria-live="polite">
      {items.map(item => {
        const dir = resolveDir("auto", `${item.title ?? ""} ${item.message}`, context.language)
        const paint = hueOf(item.color ?? defaultColor, "#0d9488")
        return (
          <div key={item.id} className={`lc-toast-card ${paint.className}`} dir={dir} style={paint.style}>
            <span className="lc-toast-icon">
              <Icon name={item.icon ?? defaultIcon} />
            </span>
            <div className="lc-toast-body">
              {item.title ? <div className="lc-toast-title">{item.title}</div> : null}
              <div className="lc-toast-msg">{item.message}</div>
            </div>
            <button type="button" className="lc-toast-close" onClick={() => dismiss(item.id)} aria-label="Close">
              <Icon name="xmark" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
