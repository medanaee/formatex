import { useTranslation } from "react-i18next"
import { AppLogo } from "@/components/common/AppLogo"
import { ResponsiveDialog } from "@/components/common/ResponsiveDialog"
import { desktopOs, platformKind } from "@/lib/platform"
import { combinations, keyLabels, SHORTCUTS, type ShortcutGroup } from "@/lib/shortcuts"

export type HelpDialog = "shortcuts" | "about" | null

/** The groups in two columns of about the same height: each goes to the shorter one, in order. */
function balance(groups: readonly ShortcutGroup[]): ShortcutGroup[][] {
  const columns: ShortcutGroup[][] = [[], []]
  const rows = [0, 0]
  for (const group of groups) {
    const shorter = rows[0] <= rows[1] ? 0 : 1
    columns[shorter].push(group)
    rows[shorter] += group.items.length + 2
  }
  return columns
}

/** Help > Keyboard shortcuts and Help > About: the open one, or none. */
export function HelpDialogs({ open, onClose }: { open: HelpDialog; onClose: () => void }) {
  const { t } = useTranslation()
  const mac = desktopOs() === "macos"
  const onOpenChange = (next: boolean) => !next && onClose()

  return (
    <>
      <ResponsiveDialog open={open === "shortcuts"} onOpenChange={onOpenChange} title={t("help.shortcuts")} size="xl">
        <div className="-mx-1 grid max-h-[70vh] items-start gap-x-6 overflow-y-auto px-1 pb-2 sm:grid-cols-2">
          {balance(SHORTCUTS).map((column, index) => (
          <div key={index}>
          {column.map((group) => (
            <section key={group.id} className="mb-4">
              <h3 className="mb-1 text-xs font-medium text-muted-foreground">{t(`help.groups.${group.id}`)}</h3>
              <ul className="divide-y divide-border">
                {group.items.map((item) => (
                  <li key={item.id} className="flex min-h-8 items-center justify-between gap-3 py-1 text-xs">
                    <span>{t(`help.keys.${item.id}`)}</span>
                    {/* Keys always read left to right, as they are printed on the keyboard */}
                    <span dir="ltr" className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                      {combinations(item, mac).map((combination, at) => (
                        <span key={combination} className="flex items-center gap-0.5">
                          {/* Another combination for the same thing */}
                          {at > 0 && <span className="px-0.5 text-muted-foreground">/</span>}
                          {keyLabels(combination, mac).map((key, index) => (
                            <kbd key={index} className="min-w-5 rounded border border-border bg-muted px-1 text-center font-mono text-[11px] leading-5 text-foreground">
                              {key === "Click" ? t("help.mouse.click") : key === "Wheel" ? t("help.mouse.wheel") : key}
                            </kbd>
                          ))}
                        </span>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          </div>
          ))}
        </div>
      </ResponsiveDialog>

      <ResponsiveDialog open={open === "about"} onOpenChange={onOpenChange} title={t("help.about")}>
        <div className="flex flex-col items-center gap-2 pb-4 text-center">
          <AppLogo size={72} />
          <div className="text-base font-semibold">{t("common.appName")}</div>
          <div className="text-xs text-muted-foreground">{t("help.tagline")}</div>
          <div className="text-xs text-muted-foreground tabular-nums" dir="ltr">
            {t("settings.version")} {__APP_VERSION__} · {platformKind()}
          </div>
        </div>
      </ResponsiveDialog>
    </>
  )
}
