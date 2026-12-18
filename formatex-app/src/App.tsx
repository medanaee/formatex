import { useEffect } from "react"
import { RouterProvider } from "@tanstack/react-router"
import { TextFieldMenu } from "@/components/common/TextFieldMenu"
import { TooltipProvider } from "@/components/ui/tooltip"
import { installAndroidBackButton } from "@/lib/androidBack"
import { setCompilerThemes } from "@/lib/compiler"
import { handleLaunchTarget } from "@/lib/launchTarget"
import { isTauri } from "@/lib/platform"
import { useComponentsStore } from "@/stores/useComponentsStore"
import { useEditorStore } from "@/stores/useEditorStore"
import { useSettingsStore } from "@/stores/useSettingsStore"
import { useSchemaStore } from "@/stores/useSchemaStore"
import { router } from "./router"

export default function App() {
  useEffect(() => {
    void installAndroidBackButton(router.history)
    void handleLaunchTarget(router)
    // In the app: the user's themes go to the compiler (it adds them to the engine's), then the real schema is read, which has the
    // user's components and themes in it
    const handOver = () => void setCompilerThemes(useSettingsStore.getState().customThemes).then(() => useSchemaStore.getState().refresh())
    handOver()
    let stopComponents: (() => void) | undefined
    if (isTauri()) {
      void import("@tauri-apps/api/event").then(({ listen }) =>
        listen<{ paths: string[] }>("components-changed", (event) => {
          void useComponentsStore.getState().reloadFromDisk(event.payload.paths).then(() => {
            const editor = useEditorStore.getState()
            if (editor.projectId) editor.compile()
          })
        }),
      ).then((unlisten) => {
        stopComponents = unlisten
      })
    }
    const unsubSettings = useSettingsStore.subscribe((state, previous) => {
      if (state.customThemes !== previous.customThemes) handOver()
    })
    return () => {
      unsubSettings()
      stopComponents?.()
    }
  }, [])

  return (
    <TooltipProvider>
      <RouterProvider router={router} />
      <TextFieldMenu />
    </TooltipProvider>
  )
}
