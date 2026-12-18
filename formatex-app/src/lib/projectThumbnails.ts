import { compilerAvailable, projectPreview } from "@/lib/compiler"
import type { DocumentItem } from "@/lib/db/types"
import { projectMainFile } from "@/lib/projects"

const DB_NAME = "formatex-thumbnails"
const STORE_NAME = "thumbnails"
const THUMB_WIDTH = 420
const MAX_THUMB_HEIGHT = 720

interface StoredThumbnail {
  id: string
  key: string
  blob: Blob
}

/** In-memory Blob URL cache for instant synchronous lookup during the current session. */
const cache = new Map<string, string | null>()
/** Serial queue for actual Typst compilations (cache misses only). */
let chain: Promise<unknown> = Promise.resolve()

const keyOf = (doc: DocumentItem) => `${doc.id}:${doc.updatedAt}:${doc.mainFile}`

let dbPromise: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null)
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1)
        req.onupgradeneeded = () => {
          const db = req.result
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: "id" })
          }
        }
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => resolve(null)
      } catch {
        resolve(null)
      }
    })
  }
  return dbPromise
}

async function readStoredBlob(docId: string, expectedKey: string): Promise<Blob | null> {
  const db = await openDb()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly")
      const req = tx.objectStore(STORE_NAME).get(docId)
      req.onsuccess = () => {
        const record = req.result as Partial<StoredThumbnail> | undefined
        resolve(record && record.key === expectedKey && record.blob instanceof Blob ? record.blob : null)
      }
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function writeStoredBlob(docId: string, key: string, blob: Blob): Promise<void> {
  const db = await openDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite")
      tx.objectStore(STORE_NAME).put({ id: docId, key, blob } satisfies StoredThumbnail)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}

/**
 * Rasterizes a heavy vector Typst SVG once into a crisp 2x WebP (or PNG fallback) bitmap.
 * Displaying bitmaps instead of raw SVGs lets the GPU scale cards smoothly at 60+ fps
 * during sidebar collapse/expand and window resizes.
 */
async function rasterizeSvg(svg: string): Promise<Blob> {
  const svgBlob = new Blob([svg], { type: "image/svg+xml" })
  if (typeof document === "undefined" || typeof Image === "undefined") return svgBlob

  const svgUrl = URL.createObjectURL(svgBlob)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = reject
      el.src = svgUrl
    })

    const naturalW = img.naturalWidth || 595
    const naturalH = img.naturalHeight || 842
    const scale = THUMB_WIDTH / naturalW
    const width = THUMB_WIDTH
    const height = Math.min(MAX_THUMB_HEIGHT, Math.max(1, Math.round(naturalH * scale)))

    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext("2d")
    if (!ctx) return svgBlob

    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(img, 0, 0, width, Math.round(naturalH * scale))

    const bitmap = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob)
        else canvas.toBlob((png) => resolve(png), "image/png")
      }, "image/webp", 0.88)
    })
    return bitmap ?? svgBlob
  } catch {
    return svgBlob
  } finally {
    URL.revokeObjectURL(svgUrl)
  }
}

function storeInMemory(docId: string, key: string, url: string | null): void {
  for (const [other, old] of cache) {
    if (other.startsWith(`${docId}:`) && other !== key) {
      if (old) URL.revokeObjectURL(old)
      cache.delete(other)
    }
  }
  cache.set(key, url)
}

export const cachedThumbnail = (doc: DocumentItem): string | null | undefined => cache.get(keyOf(doc))

/**
 * Seeds both the in-memory and persistent IndexedDB thumbnail caches from an already-compiled
 * first page (e.g., right after the editor finishes compiling), rasterized to a fast WebP bitmap.
 */
export function seedThumbnail(doc: DocumentItem, svg: string): void {
  if (!svg) return
  const key = keyOf(doc)
  void rasterizeSvg(svg).then((blob) => {
    if (!cache.has(key)) {
      storeInMemory(doc.id, key, URL.createObjectURL(blob))
    }
    void writeStoredBlob(doc.id, key, blob)
  })
}

/**
 * The first page of a project as a lightweight rasterized bitmap URL (`null` when it cannot be typeset
 * or there is no compiler). Persistent IndexedDB cache hits resolve immediately in parallel; only
 * uncached or edited projects enter the sequential Typst compilation queue.
 */
export async function requestThumbnail(doc: DocumentItem): Promise<string | null> {
  const key = keyOf(doc)
  if (cache.has(key)) return cache.get(key) ?? null

  // Fast path: persistent disk cache (IndexedDB), runs immediately in parallel without waiting on `chain`
  const storedBlob = await readStoredBlob(doc.id, key)
  if (storedBlob) {
    if (cache.has(key)) return cache.get(key) ?? null
    const url = URL.createObjectURL(storedBlob)
    storeInMemory(doc.id, key, url)
    return url
  }

  if (!compilerAvailable()) return null

  const run = chain.then(async () => {
    if (cache.has(key)) return cache.get(key) ?? null
    let url: string | null = null
    try {
      const main = doc.kind === "typst" ? doc.mainFile : await projectMainFile(doc.id)
      const svg = main ? await projectPreview(doc.id, main, undefined, doc.kind) : null
      if (svg) {
        const blob = await rasterizeSvg(svg)
        url = URL.createObjectURL(blob)
        void writeStoredBlob(doc.id, key, blob)
      }
    } catch {
      url = null
    }
    storeInMemory(doc.id, key, url)
    return url
  })
  chain = run.catch(() => null)
  return run
}
