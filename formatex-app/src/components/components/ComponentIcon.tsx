import { Puzzle } from "lucide-react"
import { DynamicIcon, iconNames, type IconName } from "lucide-react/dynamic"
import { cn } from "@/lib/utils"

const LUCIDE_NAMES = new Set<string>(iconNames)

/**
 * Normalizes a manifest `icon` string (e.g. `"terminal"`, `"lucide:terminal"`, `"AlertTriangle"`)
 * into a valid Lucide kebab-case icon name, or returns `null` if it is not a Lucide icon.
 */
export function resolveLucideIconName(raw?: string | null): IconName | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  const stripped = trimmed.startsWith("lucide:") ? trimmed.slice("lucide:".length).trim() : trimmed
  // Reject file paths / URLs (anything with a dot or slash)
  if (!stripped || stripped.includes(".") || stripped.includes("/") || stripped.includes("\\")) return null
  const kebab = stripped
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .toLowerCase()
  return LUCIDE_NAMES.has(kebab) ? (kebab as IconName) : null
}

const BOX_SIZE = {
  sm: "size-7 rounded-md p-1.5",
  md: "size-8 rounded-md p-1.5",
  lg: "size-12 rounded-xl p-2.5",
} as const

const ICON_SIZE = {
  sm: "size-3.5",
  md: "size-4",
  lg: "size-5",
} as const

export interface ComponentIconProps {
  /** Raw `icon` field from manifest.toml (Lucide icon name or relative image filename). */
  icon?: string | null
  /** Base64 data URL for local image icons (from Tauri backend). */
  iconData?: string | null
  /** Remote or relative URL (from Marketplace index), or `"lucide:<name>"`. */
  iconUrl?: string | null
  size?: "sm" | "md" | "lg"
  className?: string
}

export function ComponentIcon({ icon, iconData, iconUrl, size = "sm", className }: ComponentIconProps) {
  const boxCls = cn("shrink-0 border border-border bg-muted/40", BOX_SIZE[size], className)
  const iconCls = ICON_SIZE[size]

  // 1. Embedded data URL from local disk (SVG/PNG/WebP/JPG)
  if (iconData) {
    const isSvg = iconData.startsWith("data:image/svg+xml")
    return <img src={iconData} alt="" className={cn(boxCls, "object-contain", isSvg && "dark:invert")} />
  }

  // 2. Remote/relative URL or lucide:<name> from Marketplace
  if (iconUrl) {
    const lucideFromUrl = resolveLucideIconName(iconUrl)
    if (lucideFromUrl) {
      return (
        <div className={cn("flex items-center justify-center text-muted-foreground", boxCls)}>
          <DynamicIcon name={lucideFromUrl} className={iconCls} fallback={() => <Puzzle className={iconCls} />} />
        </div>
      )
    }
    const isSvg = iconUrl.toLowerCase().endsWith(".svg")
    return <img src={iconUrl} alt="" className={cn(boxCls, "object-contain", isSvg && "dark:invert")} />
  }

  // 3. Lucide icon name from manifest.toml
  const lucideName = resolveLucideIconName(icon)
  if (lucideName) {
    return (
      <div className={cn("flex items-center justify-center text-muted-foreground", boxCls)}>
        <DynamicIcon name={lucideName} className={iconCls} fallback={() => <Puzzle className={iconCls} />} />
      </div>
    )
  }

  // 4. Default fallback
  return (
    <div className={cn("flex items-center justify-center text-muted-foreground", boxCls)}>
      <Puzzle className={iconCls} />
    </div>
  )
}
