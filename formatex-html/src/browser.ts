import { DocumentError, type Location, type DocumentIR } from "@formatex/core"
import { renderHtml, type RenderOptions } from "./render"
import { MissingAssetsError, type AssetRequest } from "./assets"
let worker: Worker | undefined
let workerBroken = false
let serial = 0
const pending = new Map<number, { resolve: (html: string) => void; reject: (error: Error) => void }>()

/** Worker transport contains no native or app-specific services. */
export function renderInWorker(document: DocumentIR, options: RenderOptions): Promise<string> {
  if (workerBroken || typeof Worker === "undefined") {
    return renderHtml(document, options)
  }
  try {
    worker ??= new Worker(new URL("./render.worker.ts", import.meta.url), { type: "module" })
  } catch {
    workerBroken = true
    return renderHtml(document, options)
  }
  worker.onmessage = (event: MessageEvent<{ id: number; html?: string; error?: string; requests?: AssetRequest[]; at?: Location }>) => {
    const request = pending.get(event.data.id)
    pending.delete(event.data.id)
    if (event.data.requests) request?.reject(new MissingAssetsError(event.data.requests))
    else if (event.data.error) request?.reject(event.data.at ? new DocumentError(event.data.error, event.data.at) : new Error(event.data.error))
    else request?.resolve(event.data.html ?? "")
  }
  const failWorker = (reason: string) => {
    workerBroken = true
    worker?.terminate()
    worker = undefined
    const entries = [...pending.values()]
    pending.clear()
    for (const request of entries) request.reject(new Error(reason))
  }
  worker.onerror = (event) => {
    event.preventDefault?.()
    failWorker(event.message || "HTML render worker failed to load")
  }
  worker.onmessageerror = () => failWorker("HTML render worker message error")
  const id = ++serial
  return new Promise<string>((resolve, reject) => {
    pending.set(id, { resolve, reject })
    worker!.postMessage({ id, document, options })
  }).catch((err) => {
    // If the worker itself failed to load (e.g. stale dev module), fall back to main-thread render so preview never hangs.
    if (workerBroken && !(err instanceof MissingAssetsError) && !(err instanceof DocumentError)) {
      return renderHtml(document, options)
    }
    throw err
  })
}
