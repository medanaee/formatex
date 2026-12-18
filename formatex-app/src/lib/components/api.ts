import type { Diagnostic } from "@/lib/compiler"
import { isTauri } from "@/lib/platform"
import type { Schema } from "@/lib/editor/schema"
import * as web from "./webComponents"

export type ComponentOrigin = "builtin" | "user" | "store"
export const COMPONENT_FILES = ["typst.typ", "html.tsx", "html.css", "schema.json", "docs.json", "manifest.toml"] as const
export type ComponentFile = typeof COMPONENT_FILES[number]

export interface ComponentInfo {
  /** Unique package identifier declared in manifest.toml (required, e.g. "formatex-alert"). */
  id?: string
  name: string
  /** Required package version from manifest.toml (e.g. "1.0.0"). */
  version?: string
  origin: ComponentOrigin
  /** A built-in that the user replaced with their own version. */
  modified: boolean
  enabled: boolean
  /** The tags the component declares. */
  tags: string[]
  /** Whether the HTML implementation hydrates as an interactive island. */
  interactive?: boolean
  /** Whether the package provides a Typst/PDF implementation. */
  hasTyp?: boolean
  /** Whether the package provides an HTML/TSX implementation. */
  hasHtml?: boolean
  /** Optional author from manifest.toml. */
  author?: string | null
  /** Optional short description from manifest.toml. */
  description?: string | null
  /** Optional license from manifest.toml. */
  license?: string | null
  /** Optional category labels from manifest.toml. */
  categories?: string[]
  /** Optional tag prefix assigned to this package (e.g. "ui-"). "f-" is reserved for built-ins. */
  prefix?: string | null
  /** Optional README file path declared in manifest.toml (e.g. "README.md"). */
  readme?: string | null
  /** Optional icon file path declared in manifest.toml (e.g. "icon.svg"). */
  icon?: string | null
  /** Data URL for the component's icon when present. */
  iconData?: string | null
  /** Why the component is left out of the registry, when it is. */
  problem: string | null
}

export interface ComponentSource {
  /** The text in use (the user's version when there is one). */
  source: string
  /** The built-in version, when the component is a built-in. */
  builtin: string | null
}

/** What a change did to the library as a whole: does everything still load? */
export interface CheckOutput {
  ok: boolean
  diagnostics: Diagnostic[]
}

async function invoke<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core")
  return invoke<T>(command, args)
}

/**
 * The component library. In the app the Rust side owns it: it keeps the files, generates the registry the engine imports, and
 * checks that everything loads. A browser keeps the components in localStorage, without a compiler to check them.
 */
export const componentsApi = {
  list: (): Promise<ComponentInfo[]> => (isTauri() ? invoke("components_list") : web.list()),
  source: (name: string, file: ComponentFile = "typst.typ"): Promise<ComponentSource> => (isTauri() ? invoke("component_source", { name, file }) : web.source(name, file)),
  readme: (name: string): Promise<string | null> => (isTauri() ? invoke("component_readme", { name }) : Promise.resolve(null)),
  /** Saves (or creates) a component. `origin` is "user", or "store" for one that was downloaded. */
  save: (name: string, source: string, origin: ComponentOrigin = "user", file: ComponentFile = "typst.typ"): Promise<CheckOutput> =>
    isTauri() ? invoke("component_save", { name, source, origin, file }) : web.save(name, source, file),
  /** Deletes a user's component, or the user's version of a built-in (the built-in comes back). */
  remove: (name: string): Promise<CheckOutput> => (isTauri() ? invoke("component_delete", { name }) : web.remove(name)),
  setEnabled: (name: string, enabled: boolean): Promise<CheckOutput> =>
    isTauri() ? invoke("component_set_enabled", { name, enabled }) : web.setEnabled(name, enabled),
  setPrefix: (name: string, prefix: string): Promise<CheckOutput> =>
    isTauri() ? invoke("component_set_prefix", { name, prefix }) : Promise.resolve({ ok: true, diagnostics: [] }),
  dir: (): Promise<string | null> => (isTauri() ? invoke("components_dir") : Promise.resolve(null)),
  openDir: (): Promise<void> => (isTauri() ? invoke("components_open_dir") : Promise.resolve()),
  /** The schema of every enabled tag, the user's included (the app only). */
  schema: (): Promise<Schema> => invoke("engine_schema"),
  /** The schema as one project sees it: the same, plus the tags of the component files the project lists in `components`. `null` when it cannot be read right now. */
  projectSchema: (projectId: string, main: string, overrides: Record<string, string>): Promise<Schema | null> => invoke("project_schema", { projectId, main, overrides }),
}
