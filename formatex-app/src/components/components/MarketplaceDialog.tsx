import { useTranslation } from "react-i18next"
import { ResponsiveDialog } from "@/components/common/ResponsiveDialog"
import { MarketplaceBrowser } from "@/components/components/MarketplaceBrowser"

interface MarketplaceDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: "global" | "project"
  projectId?: string | null
  onProjectInstalled?: (folderPath: string) => void
}

export function MarketplaceDialog({ open, onOpenChange, mode, projectId, onProjectInstalled }: MarketplaceDialogProps) {
  const { i18n } = useTranslation()
  const isFa = i18n.language.startsWith("fa")

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={mode === "project" ? (isFa ? "افزودن کامپوننت از مارکت‌پلیس به پروژه" : "Add component from Marketplace") : isFa ? "مارکت‌پلیس کامپوننت‌ها" : "Component Marketplace"}
      className="sm:max-w-5xl"
    >
      <div className="flex h-[72vh] min-h-96 overflow-hidden rounded-lg border border-border">
        <MarketplaceBrowser mode={mode} projectId={projectId} onProjectInstalled={onProjectInstalled} />
      </div>
    </ResponsiveDialog>
  )
}
