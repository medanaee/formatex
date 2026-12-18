export * from "./model"
export * from "./settings"
export * from "./source"
export * from "./packages"

export interface TagRefSpec {
  fa: string
  en: string
  counter?: string
  numbering?: "auto" | "always" | "opt-in"
}

export interface TagSpec {
  kind: string
  attrs: import("./settings").Properties
  children?: string[]
  scoped?: boolean
  ref?: TagRefSpec
}

export const unfence = (text: string): string => text.trim().replace(/^(```|~~~)[^\n]*\n/, "").replace(/\n(```|~~~)\s*$/, "")
