use serde::{Deserialize, Serialize};
use crate::grammar;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RtHole {
    pub code: String,
    pub is_expr: bool,
    #[serde(default)]
    pub mixed: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RtSlot {
    pub markdown: String,
    pub markdown_base: usize,
    pub holes: Vec<RtHole>,
    pub inline: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedRt {
    pub code: String,
    pub end: usize,
    pub is_block: bool,
    pub slots: Vec<RtSlot>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum TokKind {
    StmtBoundary,
    KeywordControlHeaderEnd,
    KeywordElse,
    Operator,
    ExprEnd,
    KeywordControl,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum ParenKind {
    Control,
    Normal,
}

fn skip_quoted(text: &str, start: usize, quote: u8) -> Result<usize, usize> {
    let bytes = text.as_bytes();
    let mut p = start + 1;
    while p < text.len() {
        let b = bytes[p];
        if b == b'\\' {
            p += 1;
            if p < text.len() {
                p += text[p..].chars().next().unwrap().len_utf8();
            }
            continue;
        }
        if quote == b'`' && b == b'$' && bytes.get(p + 1) == Some(&b'{') {
            p += 2;
            let mut depth = 1usize;
            while p < text.len() && depth > 0 {
                let c = bytes[p];
                if c == b'\'' || c == b'"' || c == b'`' {
                    p = skip_quoted(text, p, c)?;
                } else if c == b'{' {
                    depth += 1;
                    p += 1;
                } else if c == b'}' {
                    depth -= 1;
                    p += 1;
                } else if c == b'/' && bytes.get(p + 1) == Some(&b'/') {
                    p = text[p..].find('\n').map_or(text.len(), |n| p + n + 1);
                } else if c == b'/' && bytes.get(p + 1) == Some(&b'*') {
                    p = text[p + 2..].find("*/").map_or(text.len(), |n| p + 2 + n + 2);
                } else {
                    p += text[p..].chars().next().unwrap().len_utf8();
                }
            }
            continue;
        }
        if b == quote {
            return Ok(p + 1);
        }
        p += text[p..].chars().next().unwrap().len_utf8();
    }
    Err(start)
}

fn find_closing_bracket(text: &str, open_bracket: usize, base: usize) -> Result<usize, (usize, String)> {
    let bytes = text.as_bytes();
    let mut p = open_bracket + 1;
    let mut depth = 1usize;
    while p < text.len() {
        let b = bytes[p];
        if b == b'\\' && p + 1 < text.len() {
            let next = text[p + 1..].chars().next().unwrap();
            p += 1 + next.len_utf8();
            continue;
        }
        if b == b'`' {
            p += 1;
            while p < text.len() && bytes[p] != b'`' {
                p += text[p..].chars().next().unwrap().len_utf8();
            }
            if p < text.len() { p += 1; }
            continue;
        }
        if b == b'<' {
            if let Ok(Some(tag)) = grammar::tag(text, p, base) {
                p = tag.end;
                continue;
            }
        }
        if b == b'{' && bytes.get(p + 1) == Some(&b'%') {
            p = skip_rt_in_bracket(text, p, base)?;
            continue;
        }
        if b == b'[' {
            depth += 1;
        } else if b == b']' {
            depth -= 1;
            if depth == 0 {
                return Ok(p);
            }
        }
        p += text[p..].chars().next().unwrap().len_utf8();
    }
    let open_mark = if open_bracket > 0 && text.as_bytes()[open_bracket - 1] == b'#' { "#[" } else { "[" };
    Err((base + open_bracket.saturating_sub(usize::from(open_mark == "#[")), format!("Unclosed `{open_mark}` block inside {{% %}}")))
}

fn skip_rt_in_bracket(text: &str, open_pos: usize, base: usize) -> Result<usize, (usize, String)> {
    let bytes = text.as_bytes();
    let mut p = open_pos + 2;
    while p < text.len() {
        let b = bytes[p];
        if b == b'%' && bytes.get(p + 1) == Some(&b'}') {
            return Ok(p + 2);
        }
        if b == b'/' && bytes.get(p + 1) == Some(&b'/') {
            p = text[p..].find('\n').map_or(text.len(), |n| p + n + 1);
            continue;
        }
        if b == b'/' && bytes.get(p + 1) == Some(&b'*') {
            p = text[p + 2..].find("*/").map_or(text.len(), |n| p + 2 + n + 2);
            continue;
        }
        if b == b'\'' || b == b'"' || b == b'`' {
            p = skip_quoted(text, p, b).map_err(|s| (base + s, "Unclosed string inside {% %}".into()))?;
            continue;
        }
        if b == b'[' {
            let close = find_closing_bracket(text, p, base)?;
            p = close + 1;
            continue;
        }
        p += text[p..].chars().next().unwrap().len_utf8();
    }
    Err((base + open_pos, "Unclosed `{%` expression (missing `%}`)".into()))
}

fn is_ident_start(ch: char) -> bool {
    ch.is_alphabetic() || ch == '_' || ch == '$'
}

fn is_ident_cont(ch: char) -> bool {
    ch.is_alphanumeric() || ch == '_' || ch == '$'
}

fn dedent_slot(raw: &str) -> (String, bool) {
    let trimmed_all = raw.trim();
    if !raw.contains('\n') {
        return (trimmed_all.to_string(), true);
    }
    let mut lines: Vec<&str> = raw.split('\n').collect();
    while lines.first().is_some_and(|l| l.trim().is_empty()) {
        lines.remove(0);
    }
    while lines.last().is_some_and(|l| l.trim().is_empty()) {
        lines.pop();
    }
    if lines.is_empty() {
        return (String::new(), true);
    }
    let min_indent = lines
        .iter()
        .filter(|l| !l.trim().is_empty())
        .map(|l| l.bytes().take_while(|b| *b == b' ' || *b == b'\t').count())
        .min()
        .unwrap_or(0);
    let out = lines
        .iter()
        .map(|l| {
            let l = l.strip_suffix('\r').unwrap_or(l);
            if l.len() >= min_indent && l.as_bytes()[..min_indent].iter().all(|b| *b == b' ' || *b == b'\t') {
                &l[min_indent..]
            } else {
                l.trim_start()
            }
        })
        .collect::<Vec<_>>()
        .join("\n");
    let inline = !out.contains('\n');
    (out, inline)
}

/// Scans an attribute value containing `{% ... %}` into a pure JS expression (or mixed template string).
pub fn compile_attr_expr(raw: &str, base: usize) -> Result<RtHole, (usize, String)> {
    let trimmed = raw.trim();
    if trimmed.starts_with("{%") && trimmed.ends_with("%}") {
        // Check if it's one single `{% ... %}` expression covering the whole attribute.
        let scanned = scan_rt(trimmed, 0, base, false)?;
        if scanned.end == trimmed.len() && scanned.slots.is_empty() {
            return Ok(RtHole { code: scanned.code, is_expr: true, mixed: false });
        }
    }
    // Mixed string interpolation: "prefix {% expr %} suffix"
    let mut out = String::from("`");
    let mut p = 0usize;
    let bytes = raw.as_bytes();
    while p < raw.len() {
        if raw[p..].starts_with("\\{%") {
            out.push_str("{%");
            p += 3;
            continue;
        }
        if raw[p..].starts_with("{%") {
            let scanned = scan_rt(raw, p, base, false)?;
            out.push_str("${");
            out.push_str(scanned.code.trim());
            out.push('}');
            p = scanned.end;
            continue;
        }
        let ch = raw[p..].chars().next().unwrap();
        match ch {
            '`' => out.push_str("\\`"),
            '\\' => out.push_str("\\\\"),
            '$' if bytes.get(p + 1) == Some(&b'{') => out.push_str("\\$"),
            _ => out.push(ch),
        }
        p += ch.len_utf8();
    }
    out.push('`');
    Ok(RtHole { code: out, is_expr: true, mixed: true })
}

/// Scans `slot_md` to replace direct `{% ... %}` in Markdown body (`<!--fx-hole:m-->`) and inside tag attrs (`__fx_hole:m`).
fn extract_slot_holes(slot_md: &str, base: usize, slots: &mut Vec<RtSlot>) -> Result<(String, Vec<RtHole>), (usize, String)> {
    let mut out = String::with_capacity(slot_md.len());
    let mut holes = Vec::new();
    let mut p = 0usize;
    let bytes = slot_md.as_bytes();
    let mut fence: Option<(u8, usize)> = None;

    while p < slot_md.len() {
        let at_line_start = p == 0 || bytes[p - 1] == b'\n';
        if at_line_start {
            let rest = &slot_md[p..];
            let indent = rest.bytes().take(4).take_while(|b| *b == b' ').count();
            if indent <= 3 {
                let after = &rest[indent..];
                let fc = after.as_bytes().first().copied();
                if matches!(fc, Some(b'`' | b'~')) {
                    let count = after.bytes().take_while(|b| *b == fc.unwrap()).count();
                    if count >= 3 {
                        let line_end = slot_md[p..].find('\n').map_or(slot_md.len(), |n| p + n + 1);
                        if let Some((cur_c, cur_n)) = fence {
                            if cur_c == fc.unwrap() && count >= cur_n && after[count..].trim().is_empty() {
                                fence = None;
                            }
                        } else if fc.unwrap() != b'`' || !after[count..].split('\n').next().unwrap_or("").contains('`') {
                            fence = Some((fc.unwrap(), count));
                        }
                        out.push_str(&slot_md[p..line_end]);
                        p = line_end;
                        continue;
                    }
                }
            }
        }
        if fence.is_some() {
            let line_end = slot_md[p..].find('\n').map_or(slot_md.len(), |n| p + n + 1);
            out.push_str(&slot_md[p..line_end]);
            p = line_end;
            continue;
        }
        if bytes[p] == b'`' {
            let mut ticks = 0usize;
            while p + ticks < slot_md.len() && bytes[p + ticks] == b'`' { ticks += 1; }
            let mut q = p + ticks;
            let mut matched = None;
            while q < slot_md.len() {
                if bytes[q] == b'`' {
                    let mut c = 0usize;
                    while q + c < slot_md.len() && bytes[q + c] == b'`' { c += 1; }
                    if c == ticks { matched = Some(q + c); break; }
                    q += c;
                    continue;
                }
                q += 1;
            }
            let end = matched.unwrap_or(p + ticks);
            out.push_str(&slot_md[p..end]);
            p = end;
            continue;
        }
        if slot_md[p..].starts_with("<!--") {
            let end = slot_md[p..].find("-->").map_or(slot_md.len(), |n| p + n + 3);
            out.push_str(&slot_md[p..end]);
            p = end;
            continue;
        }
        if bytes[p] == b'<' {
            if let Ok(Some(tag)) = grammar::tag(slot_md, p, base) {
                if !tag.close && tag.attrs.values.values().any(|v| v.as_str().is_some_and(|s| s.contains("{%") && s.contains("%}"))) {
                    // Rewrite tag string with __fx_hole:m for reactive attributes
                    let raw_tag = &slot_md[p..tag.end];
                    let replaced_tag = rewrite_tag_holes(raw_tag, base + p, &mut holes)?;
                    out.push_str(&replaced_tag);
                    p = tag.end;
                    continue;
                }
                out.push_str(&slot_md[p..tag.end]);
                p = tag.end;
                continue;
            }
        }
        if slot_md[p..].starts_with("\\{%") {
            out.push_str("\\{%");
            p += 3;
            continue;
        }
        if slot_md[p..].starts_with("{%") {
            let scanned = scan_rt_inner(slot_md, p, base, slots)?;
            let hole_idx = holes.len();
            let trimmed = scanned.code.trim();
            let no_semi = trimmed.trim_end_matches(|c: char| c == ';' || c.is_whitespace());
            let is_stmt = trimmed.contains("__emit(")
                || trimmed.starts_with("if")
                || trimmed.starts_with("for")
                || trimmed.starts_with("while")
                || trimmed.starts_with("const ")
                || trimmed.starts_with("let ")
                || trimmed.starts_with("var ")
                || trimmed.starts_with("return ")
                || no_semi.contains(';');
            holes.push(RtHole { code: if is_stmt { trimmed.to_string() } else { no_semi.to_string() }, is_expr: !is_stmt, mixed: false });
            out.push_str(&format!("<!--fx-hole:{hole_idx}-->"));
            p = scanned.end;
            continue;
        }
        let ch = slot_md[p..].chars().next().unwrap();
        out.push(ch);
        p += ch.len_utf8();
    }
    Ok((out, holes))
}

fn rewrite_tag_holes(raw_tag: &str, base: usize, holes: &mut Vec<RtHole>) -> Result<String, (usize, String)> {
    let mut out = String::with_capacity(raw_tag.len());
    let mut p = 0usize;
    let bytes = raw_tag.as_bytes();
    while p < raw_tag.len() {
        let b = bytes[p];
        if b == b'\'' || b == b'"' {
            let quote = b;
            let val_start = p + 1;
            let mut q = val_start;
            let mut closed = false;
            while q < raw_tag.len() {
                if bytes[q] == b'\\' && q + 1 < raw_tag.len() {
                    q += 2;
                    continue;
                }
                if bytes[q] == quote {
                    closed = true;
                    break;
                }
                q += raw_tag[q..].chars().next().unwrap().len_utf8();
            }
            if closed {
                let val_raw = &raw_tag[val_start..q];
                if val_raw.contains("{%") && val_raw.contains("%}") {
                    let compiled = compile_attr_expr(val_raw, base + val_start)?;
                    let idx = holes.len();
                    holes.push(compiled);
                    out.push(quote as char);
                    out.push_str(&format!("__fx_hole:{idx}"));
                    out.push(quote as char);
                    p = q + 1;
                    continue;
                }
                out.push_str(&raw_tag[p..q + 1]);
                p = q + 1;
                continue;
            }
        }
        let ch = raw_tag[p..].chars().next().unwrap();
        out.push(ch);
        p += ch.len_utf8();
    }
    Ok(out)
}

/// Scans `{% ... %}` starting at `open_pos`, turning `#[ ... ]` Markdown blocks into `__slot(k, [holes...])`.
pub fn scan_rt(text: &str, open_pos: usize, base: usize, _nested: bool) -> Result<ScannedRt, (usize, String)> {
    let mut slots: Vec<RtSlot> = Vec::new();
    let res = scan_rt_inner(text, open_pos, base, &mut slots)?;
    Ok(ScannedRt { code: res.code, end: res.end, is_block: res.is_block, slots })
}

struct ScanInner {
    code: String,
    end: usize,
    is_block: bool,
}

fn scan_rt_inner(text: &str, open_pos: usize, base: usize, slots: &mut Vec<RtSlot>) -> Result<ScanInner, (usize, String)> {
    let bytes = text.as_bytes();
    let mut p = open_pos + 2;
    let mut code = String::new();
    let mut last = TokKind::StmtBoundary;
    let mut parens: Vec<ParenKind> = Vec::new();

    while p < text.len() {
        if bytes[p] == b'%' && bytes.get(p + 1) == Some(&b'}') {
            let line_before = text[..open_pos].rsplit('\n').next().unwrap_or("").trim().is_empty();
            let line_after = text[p + 2..].split('\n').next().unwrap_or("").trim().is_empty();
            return Ok(ScanInner { code, end: p + 2, is_block: line_before && line_after });
        }
        if bytes[p].is_ascii_whitespace() {
            let ch = text[p..].chars().next().unwrap();
            code.push(ch);
            p += ch.len_utf8();
            continue;
        }
        if bytes[p] == b'/' && bytes.get(p + 1) == Some(&b'/') {
            let end = text[p..].find('\n').map_or(text.len(), |n| p + n + 1);
            code.push_str(&text[p..end]);
            p = end;
            continue;
        }
        if bytes[p] == b'/' && bytes.get(p + 1) == Some(&b'*') {
            let end = text[p + 2..].find("*/").map_or(text.len(), |n| p + 2 + n + 2);
            code.push_str(&text[p..end]);
            p = end;
            continue;
        }
        if bytes[p] == b'\'' || bytes[p] == b'"' || bytes[p] == b'`' {
            let q = bytes[p];
            let end = skip_quoted(text, p, q).map_err(|s| (base + s, "Unclosed string literal inside {% %}".into()))?;
            code.push_str(&text[p..end]);
            last = TokKind::ExprEnd;
            p = end;
            continue;
        }
        if bytes[p] == b'#' && bytes.get(p + 1) == Some(&b'[') {
            let close_pos = find_closing_bracket(text, p + 1, base)?;
            let inner_raw = &text[p + 2..close_pos];
            let (dedented, inline) = dedent_slot(inner_raw);
            let slot_idx = slots.len();
            slots.push(RtSlot { markdown: String::new(), markdown_base: base + p + 2, holes: Vec::new(), inline });
            let (slot_md, holes) = extract_slot_holes(&dedented, base + p + 2, slots)?;
            let args = (0..holes.len())
                .map(|idx| {
                    let hole = &holes[idx];
                    if hole.is_expr {
                        format!("({})", hole.code.trim())
                    } else {
                        format!("(() => {{ const __out = []; const __emit = (v) => {{ if (Array.isArray(v)) {{ for (const x of v) __emit(x); }} else if (v !== null && v !== undefined && v !== false) {{ __out.push(v); }} }}; {} return __out; }})()", hole.code.trim())
                    }
                })
                .collect::<Vec<_>>()
                .join(", ");
            let call = format!("__slot({slot_idx}, [{args}])");
            slots[slot_idx] = RtSlot { markdown: slot_md, markdown_base: base + p + 2, holes, inline };
            let stmt_pos = matches!(last, TokKind::KeywordControlHeaderEnd | TokKind::KeywordElse | TokKind::StmtBoundary);
            if stmt_pos {
                code.push_str(&format!("{{ __emit({call}); }}"));
                last = TokKind::StmtBoundary;
            } else {
                code.push_str(&call);
                last = TokKind::ExprEnd;
            }
            p = close_pos + 1;
            continue;
        }
        if bytes[p] == b'[' {
            code.push('[');
            last = TokKind::Operator;
            p += 1;
            continue;
        }
        if bytes[p] == b']' {
            code.push(']');
            last = TokKind::ExprEnd;
            p += 1;
            continue;
        }
        if bytes[p] == b'(' {
            let pk = if last == TokKind::KeywordControl { ParenKind::Control } else { ParenKind::Normal };
            parens.push(pk);
            code.push('(');
            last = TokKind::Operator;
            p += 1;
            continue;
        }
        if bytes[p] == b')' {
            let pk = parens.pop().unwrap_or(ParenKind::Normal);
            code.push(')');
            last = if pk == ParenKind::Control { TokKind::KeywordControlHeaderEnd } else { TokKind::ExprEnd };
            p += 1;
            continue;
        }
        if bytes[p] == b'{' || bytes[p] == b'}' || bytes[p] == b';' {
            code.push(bytes[p] as char);
            last = TokKind::StmtBoundary;
            p += 1;
            continue;
        }
        if text[p..].starts_with("=>") {
            code.push_str("=>");
            last = TokKind::Operator;
            p += 2;
            continue;
        }
        let ch = text[p..].chars().next().unwrap();
        if is_ident_start(ch) {
            let start = p;
            p += ch.len_utf8();
            while p < text.len() {
                let c = text[p..].chars().next().unwrap();
                if !is_ident_cont(c) { break; }
                p += c.len_utf8();
            }
            let word = &text[start..p];
            code.push_str(word);
            last = match word {
                "if" | "for" | "while" => TokKind::KeywordControl,
                "else" => TokKind::KeywordElse,
                "const" | "let" | "var" | "return" | "yield" | "await" | "typeof" | "throw" | "case" | "in" | "of" => TokKind::Operator,
                _ => TokKind::ExprEnd,
            };
            continue;
        }
        if ch.is_ascii_digit() {
            let start = p;
            while p < text.len() && (text.as_bytes()[p].is_ascii_alphanumeric() || text.as_bytes()[p] == b'.') {
                p += 1;
            }
            code.push_str(&text[start..p]);
            last = TokKind::ExprEnd;
            continue;
        }
        code.push(ch);
        last = TokKind::Operator;
        p += ch.len_utf8();
    }
    Err((base + open_pos, "Unclosed `{%` expression (missing `%}`)".into()))
}
