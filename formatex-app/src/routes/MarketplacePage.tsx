import { Link, useParams } from "@tanstack/react-router"
import { ArrowLeft } from "lucide-react"
import { useTranslation } from "react-i18next"
import { MarketplaceBrowser } from "@/components/components/MarketplaceBrowser"
import { PageHeader } from "@/components/layout/PageHeader"
import { Button } from "@/components/ui/button"

export function MarketplacePage() {
  const { i18n } = useTranslation()
  const isFa = i18n.language.startsWith("fa")
  const { name } = useParams({ strict: false }) as { name?: string }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <PageHeader
        title={isFa ? "مارکت‌پلیس کامپوننت‌ها" : "Component Marketplace"}
        actions={
          <Button variant="outline" size="lg" asChild>
            <Link to="/components">
              <ArrowLeft data-icon="inline-start" />
              <span>{isFa ? "کامپوننت‌ها" : "Components"}</span>
            </Link>
          </Button>
        }
      />
      <MarketplaceBrowser mode="global" initialSelected={name} />
    </div>
  )
}
