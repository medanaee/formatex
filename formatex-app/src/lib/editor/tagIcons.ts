import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import {
  Anchor,
  AlignCenter,
  Asterisk,
  Bell,
  BookOpen,
  Blocks,
  Captions,
  ChartColumn,
  ChartLine,
  CircleHelp,
  ClipboardList,
  Code,
  Columns2,
  Columns3,
  Copy,
  CornerDownRight,
  Eye,
  FileInput,
  FileText,
  FolderTree,
  GitCompare,
  Hash,
  Image,
  Keyboard,
  Languages,
  Layers,
  LayoutGrid,
  Library,
  Link,
  List,
  ListCollapse,
  ListOrdered,
  ListTodo,
  ListTree,
  Mail,
  MessagesSquare,
  MousePointerClick,
  MoveVertical,
  PanelTop,
  PenTool,
  Quote,
  SeparatorHorizontal,
  Sigma,
  SlidersHorizontal,
  Smile,
  Settings2,
  Square,
  StickyNote,
  Tag,
  TextCursorInput,
  ToggleRight,
  TrendingUp,
  TriangleAlert,
  Type,
  type LucideIcon,
} from "lucide-react"

/** An icon for each of the engine's tags (and a few families of them); anything else, including a user's own tag, gets `Blocks`. */
const ICONS: Record<string, LucideIcon> = {
  accordion: ListCollapse,
  alert: TriangleAlert,
  align: AlignCenter,
  badge: Tag,
  box: Square,
  btn: MousePointerClick,
  cetz: PenTool,
  chart: ChartColumn,
  lilaq: ChartLine,
  chat: MessagesSquare,
  cite: Quote,
  bibliography: Library,
  code: Code,
  compare: Columns2,
  copybox: Copy,
  counter: Hash,
  def: BookOpen,
  diff: GitCompare,
  dir: Languages,
  div: Square,
  docheader: PanelTop,
  picheader: PanelTop,
  exercise: ClipboardList,
  fig: Image,
  flashcard: Layers,
  img: Image,
  caption: Captions,
  inputbox: TextCursorInput,
  lof: List,
  lot: List,
  lol: List,
  grid: LayoutGrid,
  icon: Smile,
  kbd: Keyboard,
  letter: Mail,
  a: Link,
  span: Type,
  anchor: Anchor,
  note: StickyNote,
  pill: Tag,
  progress: ChartColumn,
  pullquote: Quote,
  quiz: CircleHelp,
  ref: CornerDownRight,
  reveal: Eye,
  segmented: Columns3,
  slider: SlidersHorizontal,
  stat: TrendingUp,
  v: MoveVertical,
  pagebreak: SeparatorHorizontal,
  steps: ListOrdered,
  stickynote: StickyNote,
  tabs: PanelTop,
  textbox: FileText,
  theorem: Sigma,
  lemma: Sigma,
  definition: Sigma,
  corollary: Sigma,
  example: Sigma,
  remark: Sigma,
  proof: Sigma,
  toast: Bell,
  toc: ListTree,
  todo: ListTodo,
  todos: ListTodo,
  toggle: ToggleRight,
  tree: FolderTree,
  fn: Asterisk,
  footnote: Asterisk,
  include: FileInput,
}

export const tagIcon = (name: string): LucideIcon => ICONS[name] ?? Blocks

const svgCache = new Map<string, string>()

/** The icon as an SVG string, for places that are not React (the editor's widgets). */
export function tagIconSvg(name: string, size = 14): string {
  const key = `${name}:${size}`
  let svg = svgCache.get(key)
  if (!svg) {
    svg = renderToStaticMarkup(createElement(tagIcon(name), { size, "aria-hidden": true }))
    svgCache.set(key, svg)
  }
  return svg
}

/** The settings gear used by the editor's widgets. */
export function gearSvg(size = 14): string {
  const key = `gear:${size}`
  let svg = svgCache.get(key)
  if (!svg) {
    svg = renderToStaticMarkup(createElement(Settings2, { size, "aria-hidden": true }))
    svgCache.set(key, svg)
  }
  return svg
}
