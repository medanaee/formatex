import React, { useEffect, useLayoutEffect, useState } from "react"
import type { Node } from "@formatex/core"
import type { RenderContext } from "./components"
import { digits } from "./kit"
import { readTaskState, subscribeTaskState, writeTaskState } from "./taskState"

export interface TaskListItemData {
  kind: "task" | "bullet"
  key: string
  taskId?: string
  defaultChecked?: boolean
  ariaLabel?: string
  marker?: string
  slotKey?: string
  subLists: TaskSubListData[]
}

export interface TaskSubListData {
  key: string
  ordered: boolean
  start: number
  dir?: "rtl" | "ltr" | "auto"
  guideClass: string
  strike: boolean
  editable: boolean
  isTaskList: boolean
  indent?: string
  taskColor?: string
  rawSlotKey?: string
  items?: TaskListItemData[]
}

export interface TaskListIslandData {
  id?: string
  dir?: "rtl" | "ltr" | "auto"
  rtl: boolean
  showProgress: boolean
  taskColor?: string
  captionHtml?: string
  captionPosition?: "above" | "below"
  list: TaskSubListData
}

function countTaskValues(list: TaskSubListData, saved: Record<string, boolean>): { done: number; total: number } {
  let done = 0
  let total = 0
  for (const item of list.items ?? []) {
    if (item.kind === "task" && item.taskId) {
      total += 1
      const checked = item.taskId in saved ? !!saved[item.taskId] : !!item.defaultChecked
      if (checked) done += 1
    }
    for (const sub of item.subLists) {
      const subCounts = countTaskValues(sub, saved)
      done += subCounts.done
      total += subCounts.total
    }
  }
  return { done, total }
}

/** Built-in interactive React island backing Markdown task lists (`[ ]` / `[x]`). */
export function TaskListIsland({ node, context }: { node: Node; context: RenderContext }) {
  const data = (node.props?._taskIsland ?? context.props(node)._taskIsland) as unknown as TaskListIslandData | undefined
  const [saved, setSaved] = useState<Record<string, boolean>>({})

  useLayoutEffect(() => {
    setSaved(readTaskState())
  }, [data])

  useEffect(() => {
    return subscribeTaskState(() => setSaved(readTaskState()))
  }, [])

  if (!data) return null

  const toggle = (taskId: string, defaultChecked: boolean) => {
    const latest = readTaskState()
    const current = taskId in latest ? !!latest[taskId] : defaultChecked
    const next = !current
    const updated = { ...latest }
    if (next === defaultChecked) delete updated[taskId]
    else updated[taskId] = next
    writeTaskState(updated)
    setSaved(updated)
  }

  const slotNode = (key: string): Node => ({ key, type: "group", at: node.at })

  const renderSubList = (sub: TaskSubListData, attachId?: string): React.ReactNode => {
    if (sub.rawSlotKey) {
      return <React.Fragment key={sub.key}>{context.render(slotNode(sub.rawSlotKey))}</React.Fragment>
    }
    const Tag = sub.ordered ? "ol" : "ul"
    const style = (sub.indent || sub.taskColor)
      ? { ...(sub.indent ? { paddingInlineStart: sub.indent } : {}), ...(sub.taskColor ? { ["--fx-task-color" as string]: sub.taskColor } : {}) }
      : undefined
    return (
      <Tag
        key={sub.key}
        id={attachId}
        start={sub.ordered && sub.start !== 1 ? sub.start : undefined}
        className={`fx-list${sub.ordered ? " fx-list-ordered" : ""}${sub.isTaskList ? " fx-task-list" : ""}${sub.guideClass}`}
        data-task-strike={sub.isTaskList ? (sub.strike ? "1" : "0") : undefined}
        data-task-editable={sub.isTaskList ? (sub.editable ? "1" : "0") : undefined}
        dir={sub.dir}
        style={style}
      >
        {(sub.items ?? []).map(item => {
          if (item.kind === "task" && item.taskId) {
            const defaultChecked = !!item.defaultChecked
            const checked = item.taskId in saved ? !!saved[item.taskId] : defaultChecked
            return (
              <li
                key={item.key}
                className="fx-task"
                data-checked={checked ? "true" : "false"}
                data-default-checked={defaultChecked ? "true" : "false"}
                data-task-id={item.taskId}
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  disabled={!sub.editable}
                  className="fx-checkbox"
                  aria-label={item.ariaLabel}
                  onClick={() => toggle(item.taskId!, defaultChecked)}
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true" className="fx-check-svg">
                    <path d="M3.2 8.4 6.4 11.6 12.8 4.4" />
                  </svg>
                </button>
                <div className="fx-item">
                  {item.slotKey && <div className="fx-task-label">{context.children(slotNode(item.slotKey))}</div>}
                  {item.subLists.map(nested => renderSubList(nested))}
                </div>
              </li>
            )
          }
          return (
            <li key={item.key}>
              <span className="fx-marker" aria-hidden="true">{item.marker ?? "•"}</span>
              <div className="fx-item">
                {item.slotKey && context.children(slotNode(item.slotKey))}
                {item.subLists.map(nested => renderSubList(nested))}
              </div>
            </li>
          )
        })}
      </Tag>
    )
  }

  const hasCaption = !!data.captionHtml
  const listEl = renderSubList(data.list, !hasCaption && !data.showProgress ? data.id : undefined)
  const body = data.showProgress ? (() => {
    const counts = countTaskValues(data.list, saved)
    const pct = counts.total > 0 ? Math.round((counts.done / counts.total) * 100) : 0
    return (
      <div
        id={!hasCaption ? data.id : undefined}
        className="fx-task-wrap"
        dir={data.dir}
        data-lang={data.rtl ? "fa" : "en"}
        style={data.taskColor ? { ["--fx-task-color" as string]: data.taskColor } : undefined}
      >
        <div className="fx-task-progress" role="progressbar" aria-valuemin={0} aria-valuemax={counts.total} aria-valuenow={counts.done}>
          <div className="fx-task-progress-track">
            <div className="fx-task-progress-fill" style={{ width: `${pct}%` }} />
          </div>
          <span className="fx-task-progress-text">
            {data.rtl ? `${digits(counts.done, true)} از ${digits(counts.total, true)} (${digits(pct, true)}٪)` : `${counts.done} of ${counts.total} (${pct}%)`}
          </span>
        </div>
        {listEl}
      </div>
    )
  })() : listEl

  if (!hasCaption) return <>{body}</>
  return (
    <figure id={data.id} className="fx-list-figure" dir={data.dir}>
      {data.captionPosition === "above" && <figcaption className="fx-list-caption" dangerouslySetInnerHTML={{ __html: data.captionHtml! }} />}
      {body}
      {data.captionPosition !== "above" && <figcaption className="fx-list-caption" dangerouslySetInnerHTML={{ __html: data.captionHtml! }} />}
    </figure>
  )
}
