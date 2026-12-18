import { snippet, type Completion, type CompletionContext, type CompletionResult, type CompletionSection } from "@codemirror/autocomplete"
import { renderToString } from "typlet"
import { ATTR_DOMAIN_TABS, complete, completeValue, type AttrDomainTab, type CompletionEnv, type Completions, type Suggestion, type SuggestionKind } from "./completion"
import { completeToml } from "./configCompletion"

const DOMAIN_TAB_LABELS: Record<AttrDomainTab, { en: string; fa: string }> = {
  shared: { en: "Global", fa: "مشترک" },
  html: { en: "HTML", fa: "HTML" },
  typ: { en: "Typst", fa: "Typst" },
}

export interface DomainTabHooks {
  onSelect: (tab: AttrDomainTab) => void
  onActive: (tab: AttrDomainTab | null) => void
}

function makeDomainSection(active: AttrDomainTab, language: string, onSelect?: (tab: AttrDomainTab) => void): CompletionSection {
  const isFa = language.startsWith("fa")
  return {
    name: `domain-${active}`,
    header: () => {
      const el = document.createElement("completion-section")
      el.className = "cm-completion-tabs"
      el.setAttribute("role", "tablist")
      el.dir = isFa ? "rtl" : "ltr"
      const group = document.createElement("div")
      group.className = "cm-completion-tab-group"
      for (const tab of ATTR_DOMAIN_TABS) {
        const btn = document.createElement("button")
        btn.type = "button"
        btn.className = `cm-completion-tab${tab === active ? " cm-completion-tab-active" : ""}`
        btn.textContent = isFa ? DOMAIN_TAB_LABELS[tab].fa : DOMAIN_TAB_LABELS[tab].en
        btn.setAttribute("role", "tab")
        btn.setAttribute("aria-selected", tab === active ? "true" : "false")
        btn.addEventListener("mousedown", (event) => {
          event.preventDefault()
          event.stopPropagation()
          if (tab !== active) onSelect?.(tab)
        })
        group.appendChild(btn)
      }
      el.appendChild(group)
      const hint = document.createElement("kbd")
      hint.className = "cm-completion-tab-hint"
      hint.textContent = "Tab"
      el.appendChild(hint)
      return el
    },
  }
}

const TYPE: Record<SuggestionKind, string> = {
  tag: "class",
  attribute: "property",
  value: "enum",
  close: "keyword",
  option: "property",
  variable: "variable",
  keyword: "keyword",
  symbol: "symbol",
}

const renderedSymbol = new Map<string, string>()

/** The typeset glyph of a Typst symbol, drawn in front of its name in the completion list. */
export function symbolPreview(name: string): HTMLElement | null {
  let html = renderedSymbol.get(name)
  if (html === undefined) {
    try {
      html = renderToString(name, { throwOnError: false, strict: "ignore" })
    } catch {
      html = ""
    }
    renderedSymbol.set(name, html)
  }
  if (!html) return null
  const el = document.createElement("span")
  el.className = "cm-symbol-preview"
  el.dir = "ltr"
  el.innerHTML = html
  return el
}

/**
 * CodeMirror's completion source over `complete()`. `getEnv` is read on every request, so the language of the descriptions and
 * the project's file list are always current without rebuilding the editor.
 */
export function completionSource(getEnv: () => CompletionEnv, kind: "markdown" | "toml" = "markdown", domainTabs?: DomainTabHooks) {
  const run: (text: string, pos: number, env: CompletionEnv) => Completions | null = kind === "toml" ? completeToml : complete
  const toOptions = (suggestions: Suggestion[], section?: CompletionSection): Completion[] =>
    suggestions.map((suggestion) => ({
      label: suggestion.label,
      type: TYPE[suggestion.kind],
      detail: suggestion.kind === "symbol" ? undefined : suggestion.detail,
      info: suggestion.info || undefined,
      boost: suggestion.boost,
      ...(section ? { section } : {}),
      apply: suggestion.template.includes("${") ? snippet(suggestion.template) : suggestion.template,
    }))
  return (context: CompletionContext): CompletionResult | null => {
    const text = context.state.doc.toString()
    const env = getEnv()
    // In the value of an attribute that is already written, a choice replaces the whole value. Opened without typing (the cursor moved
    // there), all the values are offered, whatever stands before the cursor; while typing they are filtered by it
    const value = kind === "markdown" ? completeValue(text, context.pos, env) : null
    if (value) {
      domainTabs?.onActive(null)
      return { from: value.from, to: value.to, options: toOptions(value.options), filter: !context.explicit }
    }
    const result = run(text, context.pos, env)
    if (!result) {
      domainTabs?.onActive(null)
      return null
    }
    const activeTab = result.domainTabs ?? null
    domainTabs?.onActive(activeTab)
    const section = activeTab ? makeDomainSection(activeTab, env.language, domainTabs?.onSelect) : undefined
    return {
      from: result.from,
      options: toOptions(result.options, section),
      validFor: activeTab ? /^[\w-]*$/ : /^[\w\-#./":]*$/,
    }
  }
}
