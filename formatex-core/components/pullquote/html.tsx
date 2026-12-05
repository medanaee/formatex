import { paintOf, resolveDir, textOf } from "formatex"

export default function Component({ node, context }) {
  const p = context.props(node)
  const author = p.author ? String(p.author) : ""
  const source = p.source ? String(p.source) : ""
  const paint = paintOf(p.color ?? "purple")
  const dir = resolveDir(p.dir, textOf(node), context.language)
  return (
    <blockquote dir={dir} className={`lc-pullquote ${paint.className}`} style={paint.style}>
      <div className="lc-pullquote-body">{context.children(node)}</div>
      {(author || source) && (
        <footer className="lc-pullquote-meta">
          — {author && <strong>{author}</strong>}
          {author && source && "، "}
          {source && <span>{source}</span>}
        </footer>
      )}
    </blockquote>
  )
}
