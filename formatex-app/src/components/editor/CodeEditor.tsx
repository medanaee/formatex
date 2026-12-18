import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react"
import { autocompletion, completionKeymap, completionStatus, startCompletion } from "@codemirror/autocomplete"
import { defaultKeymap, history, historyKeymap, indentWithTab, redoDepth, undoDepth } from "@codemirror/commands"
import { markdown, markdownLanguage } from "@codemirror/lang-markdown"
import { StreamLanguage } from "@codemirror/language"
import { toml } from "@codemirror/legacy-modes/mode/toml"
import { highlightSelectionMatches, search, searchKeymap } from "@codemirror/search"
import { createEditorSearchPanel } from "./searchPanel"
import { Annotation, Compartment, EditorState, Prec, Transaction, type Extension } from "@codemirror/state"
import { drawSelection, EditorView, keymap, lineNumbers, placeholder as placeholderExtension, scrollPastEnd } from "@codemirror/view"
import { useTranslation } from "react-i18next"
import { overrideGutter, overrideInfo, overrideLabel, setFrontMatter, type OverrideRequest } from "@/lib/editor/overrideGutter"
import type { FrontMatterEntry } from "@/lib/editor/overrides"
import { bracketKeymap, toggleWrap } from "@/lib/editor/format"
import { logicalCursorKeymap, multipleSelections } from "@/lib/editor/logicalCursor"
import { insertTag, TAG_DRAG_TYPE } from "@/lib/editor/insertTag"
import { frontMatterMount } from "@/components/editor/frontMatterMount"
import { bidiIsolate, forcedDirection, strictDirection } from "@/lib/editor/bidiIsolate"
import { highlightActiveLineWhenCollapsed } from "@/lib/editor/activeLine"
import { colorSwatches, type ColorRequest } from "@/lib/editor/colorSwatches"
import { livePreview, type ConfigureRequest } from "@/lib/editor/livePreview"
import { minimap, minimapTheme } from "@/lib/editor/minimap"
import { indentGuides } from "@/lib/editor/indentGuides"
import { selectionBackground } from "@/lib/editor/selectionLayer"
import { captureEditorZoomAnchor, consumePendingEditorZoomAnchor, editorZoomShortcuts, type EditorZoomAnchor } from "@/lib/editor/editorZoom"
import { useSettingsStore } from "@/stores/useSettingsStore"
import { pasteImage } from "@/lib/editor/pasteImage"
import { hasFinePointer } from "@/lib/platform"
import { touchSelection, touchSelecting } from "@/lib/editor/touchSelection"
import { surroundOnType } from "@/lib/editor/surround"
import { tagFolding, tagFoldingKeymap } from "@/lib/editor/tagFolding"
import { taskListKeymap } from "@/lib/editor/taskList"
import { tagWrapOnType } from "@/lib/editor/tagWrap"
import { mathSyntax } from "@/lib/editor/mathSyntax"
import { variableMarks } from "@/lib/editor/variableMarks"
import { problemExtension, setProblems, type Problem } from "@/lib/editor/problems"
import { stickyHeadings, stickyTheme } from "@/lib/editor/stickyHeadings"
import { ATTR_DOMAIN_TABS, completeValue, type AttrDomainTab } from "@/lib/editor/completion"
import { completionSource, symbolPreview } from "@/lib/editor/completionSource"
import { typstCompletionSource } from "@/lib/editor/typstIde"
import { codeLanguageFor } from "@/lib/editor/codeLanguages"
import { rawComponentMarkdown } from "@/lib/editor/rawComponentMarkdown"
import { typstLanguage } from "@/lib/editor/typstLanguage"
import { editorHighlighting, editorTheme } from "@/lib/editor/theme"
import type { FileKind } from "@/lib/projects"
import { relativePath } from "@/lib/projects/paths"
import { cn } from "@/lib/utils"
import { useEditorViewStore } from "@/stores/useEditorViewStore"
import { useHtmlSourceStore } from "@/stores/useHtmlSourceStore"
import { useWorkspaceStore } from "@/stores/useWorkspaceStore"
import { usePreviewScrollStore } from "@/stores/usePreviewScrollStore"
import { useSchemaStore } from "@/stores/useSchemaStore"

/** Marks a change that came from outside (a rename, a reload): it is not reported back as an edit. */
const External = Annotation.define<boolean>()

export interface RevealRequest {
  path: string
  line: number
  column: number
  /** Changes on every request, so asking for the same place twice still scrolls. */
  id: number
}

interface CodeEditorProps {
  /** Identifies the file; each file keeps its own cursor, scroll and undo history while it is open. */
  path: string
  value: string
  kind: FileKind
  onChange: (text: string) => void
  /** Project files, offered when an attribute takes a path. */
  files?: readonly string[]
  reveal?: RevealRequest | null
  placeholder?: string
  lineNumbers?: boolean
  /** The main editor of the page: the format bar and undo / redo act on it. */
  primary?: boolean
  /** Draw Markdown like the result (live preview); the settings gears call `onConfigure`. */
  visual?: boolean
  onConfigure?: (request: ConfigureRequest) => void
  /** A miniature of the whole text at the side (a wide screen). */
  minimap?: boolean
  /** A color swatch was clicked, or a `#` was typed where a color goes. */
  onPickColor?: (request: ColorRequest) => void
  /** `config.toml` only: the settings the main document sets in its front matter; their lines get an info mark in the gutter. */
  frontMatter?: readonly FrontMatterEntry[]
  /** The info mark was hovered or tapped. */
  onOverrideInfo?: (request: OverrideRequest) => void
  /** Lines to mark as wrong (the compiler's problems in this file); they are also drawn in the minimap. */
  problems?: readonly Problem[]
  /** Base direction: "auto" lets every line follow its own first letter; "rtl" / "ltr" force it on the whole editor. */
  direction?: "auto" | "rtl" | "ltr"
  /** Long lines wrap (default) or run on with a sideways scroll. */
  wrap?: boolean
  className?: string
}

/** Tells the toolbars whether undo and redo have anything to do. */
function publishHistory(state: EditorState): void {
  const canUndo = undoDepth(state) > 0
  const canRedo = redoDepth(state) > 0
  const selecting = state.field(touchSelecting, false) ?? false
  const current = useEditorViewStore.getState()
  if (current.canUndo !== canUndo || current.canRedo !== canRedo || current.touchSelecting !== selecting) current.set({ canUndo, canRedo, touchSelecting: selecting })
}

function languageFor(kind: FileKind, path: string): Extension {
  if (kind === "markdown") return markdown({ base: markdownLanguage, extensions: rawComponentMarkdown })
  if (kind === "toml") return StreamLanguage.define(toml)
  if (kind === "typst") return typstLanguage
  if (kind === "code") return codeLanguageFor(path)
  return []
}

/**
 * CodeMirror 6 with the engine's autocomplete. Text in either direction: each line takes the direction of its own first strong
 * letter, so a Persian paragraph and an English one in the same file both read correctly.
 */
export function CodeEditor({ path, value, kind, onChange, files, reveal, placeholder, lineNumbers: showLineNumbers = true, primary = false, visual = false, minimap: showMinimap = false, onConfigure, onPickColor, onOverrideInfo, frontMatter, problems, direction = "auto", wrap = true, className }: CodeEditorProps) {
  const { t, i18n } = useTranslation()
  // The tags autocomplete knows: the built-in ones and the user's components (the app refreshes it when a component changes)
  const schema = useSchemaStore((state) => state.schema)
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const states = useRef(new Map<string, EditorState>())
  const current = useRef({ path, kind })

  // The newest props, read by callbacks the editor keeps for its whole life
  const latest = useRef({ onChange, files, language: i18n.language, schema, primary, onConfigure, onPickColor, onOverrideInfo, frontMatter, markLabel: t("overrides.mark") })
  latest.current = { onChange, files, language: i18n.language, schema, primary, onConfigure, onPickColor, onOverrideInfo, frontMatter, markLabel: t("overrides.mark") }
  // The direction too: switched without rebuilding. Forced, the whole editor (gutter included) takes that direction
  const [dir] = useState(() => new Compartment())
  // Only Markdown is prose: settings and code files (config.toml, Typst) are always left-to-right, whatever the setting says
  // Right to left with no wrapping: every line starts at the right, code too (a long line has one edge to start from); wrapped, code stays left to right
  const dirExtension = (setting: "auto" | "rtl" | "ltr", fileKind: FileKind, wrapped: boolean): Extension => {
    const value = fileKind === "markdown" ? setting : "ltr"
    return value === "auto"
      ? EditorView.perLineTextDirection.of(true)
      : [EditorView.perLineTextDirection.of(true), forcedDirection.of(value), strictDirection.of(value === "rtl" && !wrapped), EditorView.editorAttributes.of({ dir: value })]
  }
  // Automatic direction always wraps: only a forced direction can run on
  const wrapsFor = (setting: "auto" | "rtl" | "ltr", fileKind: FileKind): boolean => (fileKind === "markdown" && setting === "auto") || wrap
  // Line wrapping is switched without rebuilding too
  const [wrapping] = useState(() => new Compartment())
  // The live preview is switched on and off without rebuilding the editor
  const [live] = useState(() => new Compartment())
  const [mini] = useState(() => new Compartment())
  const liveExtension = (fileKind: FileKind, on: boolean): Extension =>
    on && fileKind === "markdown" ? livePreview(() => latest.current.schema, (request) => latest.current.onConfigure?.(request), frontMatterMount) : []

  const createState = (doc: string, fileKind: FileKind, filePath: string) => {
    // The attribute value the cursor is in, so the choices open once when it comes in (not on every key inside)
    let valueKey = ""
    return EditorState.create({
      doc,
      extensions: [
        showLineNumbers ? lineNumbers() : [],
        history(),
        // A finger selects with the system's own highlight and handles: the drawn one (below the text, per line) misses lines there
        hasFinePointer() ? [drawSelection(), selectionBackground()] : primary ? touchSelection : [],
        highlightActiveLineWhenCollapsed,
        highlightSelectionMatches(),
        // The next or previous match comes to the middle, not to the edge (where it can sit under the panel or the pinned headings)
        search({ top: true, createPanel: createEditorSearchPanel, scrollToMatch: (range) => EditorView.scrollIntoView(range, { y: "center" }) }),
        // A bracket or a quote typed over a selection goes around it; in Markdown `<` writes a tag around it, and tags fold, with a marker beside the line
        surroundOnType,
        // A line behind every level of indentation, like VS Code
        editorZoomShortcuts(),
        // Alt + 9 / [ / ] toggle round, square and curly brackets around the selection
        keymap.of(bracketKeymap),
        // The arrows follow the order of the text; Ctrl+D and Alt+click add selections
        Prec.high(keymap.of(logicalCursorKeymap)),
        multipleSelections,
        fileKind === "markdown" ? [tagFolding(), variableMarks(), mathSyntax(), tagWrapOnType(), pasteImage()] : [],
        indentGuides(),
        wrapping.of(wrapsFor(direction, fileKind) ? EditorView.lineWrapping : []),
        // The text scrolls on past its end, until its last line is at the top
        scrollPastEnd(),
        dir.of(dirExtension(direction, fileKind, wrapsFor(direction, fileKind))),
        EditorView.contentAttributes.of({ spellcheck: "false", autocorrect: "off", autocapitalize: "off" }),
        placeholder ? placeholderExtension(placeholder) : [],
        languageFor(fileKind, filePath),
        live.of(liveExtension(fileKind, visual)),
        colorSwatches((request) => latest.current.onPickColor?.(request)),
        // The headings above the first visible line stay pinned, and the whole text is a miniature at the side
        fileKind === "markdown" ? [stickyHeadings, stickyTheme, bidiIsolate] : [],
        problemExtension,
        // The settings of config.toml the main document overrides
        fileKind === "toml" ? [overrideGutter, overrideInfo.of((request) => latest.current.onOverrideInfo?.(request)), overrideLabel.of(latest.current.markLabel)] : [],
        mini.of(showMinimap ? [minimap, minimapTheme] : []),
        // A tile of the tag palette dropped into the text writes that tag where it landed
        EditorView.domEventHandlers({
          dragover: (event) => {
            if (!event.dataTransfer?.types.includes(TAG_DRAG_TYPE)) return false
            event.preventDefault()
            return true
          },
          drop: (event, view) => {
            const name = event.dataTransfer?.getData(TAG_DRAG_TYPE)
            if (!name) return false
            event.preventDefault()
            const position = view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.selection.main.head
            insertTag(view, name, latest.current.schema, position)
            return true
          },
        }),
        fileKind === "markdown" || fileKind === "toml"
          ? autocompletion({
              override: [
                completionSource(
                  () => ({
                    schema: latest.current.schema,
                    language: latest.current.language,
                    files: fileKind === "markdown" ? latest.current.files?.map((file) => relativePath(filePath, file)) : latest.current.files,
                    attrDomain: attrDomainRef.current,
                  }),
                  fileKind,
                  fileKind === "markdown"
                    ? {
                        onActive: (tab) => {
                          activeDomainTabRef.current = tab
                          if (tab) attrDomainRef.current = tab
                        },
                        onSelect: (tab) => switchDomainTab(viewRef.current, tab),
                      }
                    : undefined,
                ),
              ],
              icons: false,
              activateOnCompletion: (completion) => completion.type === "property",
              optionClass: (completion) => (completion.type === "symbol" ? "cm-completion-symbol" : ""),
              addToOptions: [{ position: 30, render: (completion) => (completion.type === "symbol" ? symbolPreview(completion.label) : null) }],
            })
          : // Typst's own completions, in a plain Typst project (the source answers nothing in any other)
            fileKind === "typst"
            ? autocompletion({ override: [typstCompletionSource(filePath)], icons: false })
            : [],
        keymap.of([
          ...(fileKind === "markdown"
            ? [
                { key: "Mod-b", run: (view: EditorView) => toggleWrap(view, "**") },
                { key: "Mod-i", run: (view: EditorView) => toggleWrap(view, "*") },
              ]
            : []),
          ...(fileKind === "markdown"
            ? [
                {
                  key: "Tab",
                  run: (view: EditorView) => {
                    if (completionStatus(view.state) !== "active" || !activeDomainTabRef.current) return false
                    const next = ATTR_DOMAIN_TABS[(ATTR_DOMAIN_TABS.indexOf(activeDomainTabRef.current) + 1) % ATTR_DOMAIN_TABS.length]
                    switchDomainTab(view, next)
                    return true
                  },
                },
                {
                  key: "Shift-Tab",
                  run: (view: EditorView) => {
                    if (completionStatus(view.state) !== "active" || !activeDomainTabRef.current) return false
                    const prev = ATTR_DOMAIN_TABS[(ATTR_DOMAIN_TABS.indexOf(activeDomainTabRef.current) + ATTR_DOMAIN_TABS.length - 1) % ATTR_DOMAIN_TABS.length]
                    switchDomainTab(view, prev)
                    return true
                  },
                },
              ]
            : []),
          ...completionKeymap,
          ...(fileKind === "markdown" ? [...tagFoldingKeymap, ...taskListKeymap] : []),
          ...searchKeymap,
          ...historyKeymap,
          ...defaultKeymap,
          indentWithTab,
        ]),
        editorTheme,
        editorHighlighting,
        EditorView.updateListener.of((update) => {
          if (latest.current.primary && update.view.hasFocus && (update.selectionSet || update.docChanged) && useWorkspaceStore.getState().previewMode === "html" && Date.now() >= usePreviewScrollStore.getState().manualUntil) {
            useHtmlSourceStore.getState().show(current.current.path ?? "", update.state.selection.main.head, false)
          }
          if (latest.current.primary) publishHistory(update.state)
          if (update.selectionSet && !update.docChanged) fallbackZoomAnchor.current = captureEditorZoomAnchor(update.view)
          // The cursor moved into the value of an attribute: offer the values it takes, to switch to another (a click, or a key along the line)
          if (fileKind === "markdown" && completionStatus(update.state) === null && activeDomainTabRef.current !== null) {
            activeDomainTabRef.current = null
            attrDomainRef.current = "shared"
          }
          if (update.docChanged) valueKey = ""
          else if (update.selectionSet && fileKind === "markdown" && update.view.hasFocus) {
            const head = update.state.selection.main.head
            const nearby = update.state.doc.sliceString(Math.max(0, head - 300), head)
            const value =
              update.state.selection.main.empty && nearby.includes("<")
                ? completeValue(update.state.doc.toString(), head, {
                    schema: latest.current.schema,
                    language: latest.current.language,
                    files: latest.current.files?.map((file) => relativePath(filePath, file)),
                  })
                : null
            if (!value) valueKey = ""
            else if (String(value.from) !== valueKey) {
              valueKey = String(value.from)
              const pointer = update.transactions.some((transaction) => transaction.isUserEvent("select.pointer"))
              const sameLine = update.startState.doc.lineAt(update.startState.selection.main.head).number === update.state.doc.lineAt(head).number
              // Up and Down belong to the list while it is open, so a move to another line by key does not open it
              if ((pointer || sameLine) && completionStatus(update.state) === null) setTimeout(() => startCompletion(update.view), 0)
            }
          }
          if (update.docChanged && !update.transactions.some((transaction) => transaction.annotation(External))) {
            latest.current.onChange(update.state.doc.toString())
          }
        }),
      ],
    })
  }

  // Create the view once
  useEffect(() => {
    const editor = new EditorView({ state: createState(value, kind, path), parent: host.current! })
    view.current = editor
    if (latest.current.primary) {
      useEditorViewStore.getState().set({ view: editor })
      publishHistory(editor.state)
    }
    const cache = states.current
    return () => {
      if (useEditorViewStore.getState().view === editor) useEditorViewStore.getState().set({ view: null, canUndo: false, canRedo: false, touchSelecting: false })
      editor.destroy()
      view.current = null
      cache.clear()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the view is created once; later props flow through effects below
  }, [])

  useEffect(() => {
    view.current?.dispatch({ effects: live.reconfigure(liveExtension(current.current.kind, visual)) })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the mode switches the preview
  }, [visual])

  useEffect(() => {
    const kind = current.current.kind
    const wrapped = wrapsFor(direction, kind)
    view.current?.dispatch({ effects: [dir.reconfigure(dirExtension(direction, kind, wrapped)), wrapping.reconfigure(wrapped ? EditorView.lineWrapping : [])] })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the settings switch the direction and the wrapping
  }, [direction, wrap])

  useEffect(() => {
    view.current?.dispatch({ effects: mini.reconfigure(showMinimap ? [minimap, minimapTheme] : []) })
  }, [showMinimap, path, mini])

  // Another file: keep the old one's state, restore or build the new one's
  useEffect(() => {
    const editor = view.current
    if (!editor || current.current.path === path) return
    states.current.set(current.current.path, editor.state)
    current.current = { path, kind }
    editor.setState(states.current.get(path) ?? createState(value, kind, path))
    editor.dispatch({ effects: [live.reconfigure(liveExtension(kind, visual)), dir.reconfigure(dirExtension(direction, kind, wrapsFor(direction, kind))), wrapping.reconfigure(wrapsFor(direction, kind) ? EditorView.lineWrapping : [])] })
    if (latest.current.primary) publishHistory(editor.state)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a different file replaces the state
  }, [path])

  // The overridden settings of config.toml are marked; another file brings its own state, so they are set again with it
  useEffect(() => {
    if (kind === "toml") view.current?.dispatch({ effects: setFrontMatter.of(frontMatter ?? []) })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `path` too: a state built for another file starts without marks
  }, [frontMatter, path, kind])

  // The compiler's problems of this file are marked; another file brings its own state, so they are set again with it
  useEffect(() => {
    view.current?.dispatch({ effects: setProblems.of(problems ?? []) })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `path` too: a state built for another file starts without marks
  }, [problems, path])

  // The text changed outside the editor (rename, reload)
  useEffect(() => {
    const editor = view.current
    if (!editor || editor.state.doc.toString() === value) return
    editor.dispatch({
      changes: { from: 0, to: editor.state.doc.length, insert: value },
      annotations: [External.of(true), Transaction.addToHistory.of(false)],
    })
  }, [value])

  // Go to a position (a click on a problem)
  useEffect(() => {
    const editor = view.current
    if (!reveal || reveal.path !== path || !editor) return
    const line = editor.state.doc.line(Math.min(Math.max(reveal.line, 1), editor.state.doc.lines))
    const position = Math.min(line.from + Math.max(reveal.column - 1, 0), line.to)
    editor.dispatch({ selection: { anchor: position }, effects: EditorView.scrollIntoView(position, { y: "center" }) })
    editor.focus()
  }, [reveal, path])

  // The zoom is a number the theme multiplies the sizes by; keep the anchored line/cursor pinned in place when it changes
  const zoom = useSettingsStore((state) => state.editorZoom)
  const prevZoom = useRef(zoom)
  const fallbackZoomAnchor = useRef<EditorZoomAnchor | null>(null)
  const attrDomainRef = useRef<AttrDomainTab>("shared")
  const activeDomainTabRef = useRef<AttrDomainTab | null>(null)
  const switchDomainTab = (view: EditorView | null, tab: AttrDomainTab) => {
    attrDomainRef.current = tab
    if (view) startCompletion(view)
  }
  useEffect(() => {
    const editor = view.current
    if (!editor) return
    const updateAnchor = () => {
      fallbackZoomAnchor.current = captureEditorZoomAnchor(editor)
    }
    updateAnchor()
    const scroller = editor.scrollDOM
    scroller.addEventListener("scroll", updateAnchor, { passive: true })
    return () => scroller.removeEventListener("scroll", updateAnchor)
  }, [path])

  useLayoutEffect(() => {
    const editor = view.current
    if (!editor) return
    if (prevZoom.current !== zoom) {
      const anchor = consumePendingEditorZoomAnchor(editor) ?? fallbackZoomAnchor.current
      prevZoom.current = zoom
      if (anchor) {
        const pos = Math.min(anchor.pos, editor.state.doc.length)
        const coords = editor.coordsAtPos(pos)
        const scrollerRect = editor.scrollDOM.getBoundingClientRect()
        if (coords) {
          const delta = (coords.top - scrollerRect.top) - anchor.offsetY
          if (Math.abs(delta) > 0.5) editor.scrollDOM.scrollTop += delta
        }
      }
      fallbackZoomAnchor.current = captureEditorZoomAnchor(editor)
    } else {
      consumePendingEditorZoomAnchor(editor)
    }
    editor.requestMeasure()
  }, [zoom])

  return <div ref={host} style={{ "--editor-zoom": zoom / 100 } as CSSProperties} className={cn("h-full min-h-0 min-w-0 overflow-hidden", className)} />
}
