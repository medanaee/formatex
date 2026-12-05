"use client"
import { useEffect, useState } from "react"
import { digits, formatNumber, hueOf, Icon, resolveDir, textOf } from "formatex"

const ABJAD = ["الف", "ب", "ج", "د", "هـ", "و", "ز", "ح"]

export default function Component({ node, context }) {
  if (node.name === "qopt" || node.name === "question" || node.name === "explanation") {
    return <div>{context.children(node)}</div>
  }
  const p = context.props(node)
  const children = node.children ?? []
  const questionNode = children.find(ch => ch.name === "question")
  const expNode = children.find(ch => ch.name === "explanation")
  const opts = children.filter(ch => ch.name === "qopt")
  const fallbackQuestionText = String(p.question ?? "")
  const fallbackExplanation = p.explanation ? String(p.explanation) : ""
  const pointsNum = p.points !== undefined && p.points !== "" ? Number(p.points) : NaN
  const points = Number.isFinite(pointsNum) ? formatNumber(pointsNum, false) : ""
  const useLetters = p.markers !== "numbers"
  const persistKey = p.persist ? `fx-lc-quiz:${String(p.persist)}` : ""
  const sampleText = questionNode ? textOf(questionNode) : (fallbackQuestionText || textOf(node))
  const dir = resolveDir(p.dir, sampleText, context.language)
  const rtl = dir === "rtl"
  const paint = hueOf(p.color, "#4f46e5")
  const feel = String(context.document.settings.feel ?? "formal")

  const [selected, setSelected] = useState<number | null>(null)
  const [checked, setChecked] = useState(false)

  useEffect(() => {
    if (!persistKey) return
    try {
      const raw = window.localStorage.getItem(persistKey)
      if (!raw) return
      const parsed = JSON.parse(raw) as { selected?: unknown; checked?: unknown }
      if (typeof parsed.selected === "number" && parsed.selected >= 0 && parsed.selected < opts.length) {
        setSelected(parsed.selected)
        setChecked(!!parsed.checked)
      }
    } catch {}
  }, [persistKey, opts.length])

  const saveState = (nextSelected: number | null, nextChecked: boolean) => {
    setSelected(nextSelected)
    setChecked(nextChecked)
    if (!persistKey) return
    try {
      if (nextSelected === null && !nextChecked) window.localStorage.removeItem(persistKey)
      else window.localStorage.setItem(persistKey, JSON.stringify({ selected: nextSelected, checked: nextChecked }))
    } catch {}
  }

  const rightIndex = opts.findIndex(o => {
    const op = context.props(o)
    return op.correct === true || op.correct === "true"
  })
  const isCorrect = checked && selected !== null && selected === rightIndex
  const hasExplanation = !!(expNode || fallbackExplanation)

  return (
    <section dir={dir} className={`lc-quiz lc-feel-${feel} ${paint.className}`} style={paint.style}>
      <header className="lc-quiz-header">
        <div className="lc-quiz-q-wrap">
          <span className="lc-quiz-q-icon"><Icon name="circle-question" /></span>
          <div className="lc-quiz-q">
            {questionNode ? context.children(questionNode) : fallbackQuestionText}
          </div>
        </div>
        {points && (
          <span className="lc-quiz-points">
            {rtl ? `${formatNumber(pointsNum, true)} نمره` : `${points} pts`}
          </span>
        )}
      </header>
      <div className="lc-quiz-opts" role="radiogroup">
        {opts.map((opt, idx) => {
          const isPicked = selected === idx
          const isRight = idx === rightIndex
          let stateClass = ""
          if (checked) {
            if (isRight) stateClass = " is-right"
            else if (isPicked) stateClass = " is-wrong"
            else stateClass = " is-dim"
          } else if (isPicked) {
            stateClass = " is-selected"
          }
          const marker = useLetters
            ? (rtl ? (ABJAD[idx] ?? digits(idx + 1, true)) : String.fromCharCode(65 + (idx % 26)))
            : digits(idx + 1, rtl)
          return (
            <button
              key={opt.key}
              type="button"
              role="radio"
              aria-checked={isPicked}
              className={`lc-quiz-opt${stateClass}`}
              onClick={() => { if (!checked) saveState(idx, false) }}
            >
              <span className="lc-quiz-badge">{marker}</span>
              <span className="lc-quiz-text">{context.children(opt)}</span>
              {checked && isRight && <span className="lc-quiz-mark ok"><Icon name="circle-check" /></span>}
              {checked && isPicked && !isRight && <span className="lc-quiz-mark bad"><Icon name="circle-xmark" /></span>}
            </button>
          )
        })}
      </div>
      <footer className="lc-quiz-footer">
        {!checked ? (
          <button
            type="button"
            className="lc-quiz-btn primary"
            disabled={selected === null}
            onClick={() => saveState(selected, true)}
          >
            {rtl ? "بررسی پاسخ" : "Check answer"}
          </button>
        ) : (
          <button
            type="button"
            className="lc-quiz-btn ghost"
            onClick={() => saveState(null, false)}
          >
            <Icon name="rotate-left" />
            <span>{rtl ? "تلاش مجدد" : "Try again"}</span>
          </button>
        )}
        {checked && (
          <div className={`lc-quiz-status ${isCorrect ? "ok" : "bad"}`}>
            <Icon name={isCorrect ? "circle-check" : "circle-info"} />
            <span>
              {isCorrect
                ? (rtl ? "آفرین! پاسخ درست است." : "Correct answer!")
                : (rtl ? "پاسخ صحیح مشخص شد." : "The correct option is highlighted.")}
            </span>
          </div>
        )}
      </footer>
      {checked && hasExplanation && (
        <div className="lc-quiz-exp">
          <span className="lc-quiz-exp-icon"><Icon name="lightbulb" /></span>
          <div className="lc-quiz-exp-body">
            {expNode ? context.children(expNode) : fallbackExplanation}
          </div>
        </div>
      )}
    </section>
  )
}
