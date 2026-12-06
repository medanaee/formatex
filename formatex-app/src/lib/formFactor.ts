/**
 * Screen classes the layout adapts to. They follow the Tailwind breakpoints (`sm` = 640, `lg` = 880, overridden in index.css) so a class like
 * `lg:flex` and `useFormFactor() === "desktop"` always agree.
 *
 * - phone:   < 640 px   single column, bottom navigation, sheets from the bottom
 * - tablet:  640-879   navigation rail, two panes where it fits
 * - desktop: >= 880    full sidebar, multi-pane
 */
export type FormFactor = "phone" | "tablet" | "desktop"

export const BREAKPOINTS = { tablet: 640, desktop: 880 } as const

export function formFactorFor(width: number): FormFactor {
  if (width >= BREAKPOINTS.desktop) return "desktop"
  if (width >= BREAKPOINTS.tablet) return "tablet"
  return "phone"
}
