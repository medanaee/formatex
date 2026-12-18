import type { CheckOutput } from "@/lib/components/api"
import { isTauri } from "@/lib/platform"

export const DEFAULT_MARKETPLACE_URL = "https://formatex-marketplace.medanaee.workers.dev"
const STORAGE_KEY = "formatex:marketplace-url"

export interface MarketplacePackage {
  id?: string
  name: string
  version: string
  prefix?: string | null
  author: string
  description: { en: string; fa: string }
  tags: string[]
  categories: string[]
  verified: boolean
  interactive: boolean
  hasTyp: boolean
  hasHtml: boolean
  packageUrl: string
  readmeUrl: string | null
  iconUrl: string | null
}

export interface MarketplaceIndex {
  version: number
  generatedAt: string
  packages: MarketplacePackage[]
}

export function getMarketplaceUrl(): string {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)?.trim()
    if (stored) return stored.replace(/\/+$/, "")
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_MARKETPLACE_URL
}

export function setMarketplaceUrl(url: string): void {
  try {
    const clean = url.trim().replace(/\/+$/, "")
    if (!clean || clean === DEFAULT_MARKETPLACE_URL) localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, clean)
  } catch {
    // Ignore storage errors
  }
}

export function validatePrefixInput(prefix: string): string | null {
  const clean = prefix.trim()
  if (!clean) {
    return 'Empty prefix "" is reserved for Formatex built-in components; enter a prefix (e.g. "ui").'
  }
  if (!/^[a-z][a-z0-9-]{0,15}$/.test(clean)) {
    return 'Prefix must start with a lowercase letter and contain only lowercase letters, digits, or "-" (e.g. "ui").'
  }
  return null
}

async function invoke<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core")
  return invoke<T>(command, args)
}

export const marketplaceApi = {
  fetchIndex: async (registryUrl?: string): Promise<MarketplaceIndex> => {
    const url = (registryUrl ?? getMarketplaceUrl()).replace(/\/+$/, "")
    if (isTauri()) return invoke<MarketplaceIndex>("marketplace_index", { registryUrl: url })
    const res = await fetch(`${url}/index.json`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return (await res.json()) as MarketplaceIndex
  },

  fetchReadme: async (path: string, registryUrl?: string): Promise<string> => {
    const url = (registryUrl ?? getMarketplaceUrl()).replace(/\/+$/, "")
    if (isTauri()) return invoke<string>("marketplace_readme", { registryUrl: url, path })
    const res = await fetch(`${url}${path}`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return res.text()
  },

  installGlobal: async (name: string, prefix = "", registryUrl?: string): Promise<CheckOutput> => {
    const url = (registryUrl ?? getMarketplaceUrl()).replace(/\/+$/, "")
    return invoke<CheckOutput>("marketplace_install_global", {
      registryUrl: url,
      name,
      prefix: prefix.trim() || null,
    })
  },

  installProject: async (projectId: string, name: string, registryUrl?: string): Promise<string> => {
    const url = (registryUrl ?? getMarketplaceUrl()).replace(/\/+$/, "")
    return invoke<string>("marketplace_install_project", {
      registryUrl: url,
      projectId,
      name,
    })
  },
}
