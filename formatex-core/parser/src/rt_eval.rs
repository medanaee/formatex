use std::collections::BTreeMap;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

#[derive(Clone, Debug)]
enum Val {
    Undefined,
    Null,
    Bool(bool),
    Num(f64),
    Str(String),
    Arr(Vec<Val>),
    Obj(BTreeMap<String, Val>),
    Code(String),
    Slot { index: usize, holes: Vec<Val> },
    Func { params: Vec<String>, body: Box<Stmt>, closure: Vec<BTreeMap<String, Val>> },
    Builtin(&'static str),
}

impl Val {
    fn truthy(&self) -> bool {
        match self {
            Val::Undefined | Val::Null => false,
            Val::Bool(b) => *b,
            Val::Num(n) => *n != 0.0 && !n.is_nan(),
            Val::Str(s) => !s.is_empty(),
            Val::Code(s) => !s.is_empty(),
            Val::Arr(_) | Val::Obj(_) | Val::Slot { .. } | Val::Func { .. } | Val::Builtin(_) => true,
        }
    }
    fn to_num(&self) -> f64 {
        match self {
            Val::Undefined => f64::NAN,
            Val::Null | Val::Bool(false) => 0.0,
            Val::Bool(true) => 1.0,
            Val::Num(n) => *n,
            Val::Str(s) => s.trim().parse::<f64>().unwrap_or(f64::NAN),
            _ => f64::NAN,
        }
    }
    fn display(&self) -> String {
        match self {
            Val::Undefined | Val::Null => String::new(),
            Val::Bool(b) => if *b { "true".into() } else { "false".into() },
            Val::Num(n) => {
                if n.is_nan() { "NaN".into() }
                else if n.fract() == 0.0 && n.abs() < 1e15 { format!("{}", *n as i64) }
                else { n.to_string() }
            }
            Val::Str(s) => s.clone(),
            Val::Code(s) => s.clone(),
            Val::Arr(xs) => xs.iter().map(Val::display).collect::<Vec<_>>().join(", "),
            Val::Obj(_) => "[Object]".into(),
            Val::Slot { .. } => String::new(),
            Val::Func { .. } | Val::Builtin(_) => String::new(),
        }
    }
    fn from_json(v: &Value) -> Self {
        match v {
            Value::Null => Val::Null,
            Value::Bool(b) => Val::Bool(*b),
            Value::Number(n) => Val::Num(n.as_f64().unwrap_or(0.0)),
            Value::String(s) => Val::Str(s.clone()),
            Value::Array(xs) => Val::Arr(xs.iter().map(Val::from_json).collect()),
            Value::Object(m) => Val::Obj(m.iter().map(|(k, v)| (k.clone(), Val::from_json(v))).collect()),
        }
    }
    fn to_json(&self) -> Value {
        match self {
            Val::Undefined | Val::Null => Value::Null,
            Val::Bool(b) => Value::Bool(*b),
            Val::Num(n) => serde_json::Number::from_f64(*n).map(Value::Number).unwrap_or(Value::Null),
            Val::Str(s) => Value::String(s.clone()),
            Val::Arr(xs) => Value::Array(xs.iter().map(Val::to_json).collect()),
            Val::Obj(m) => Value::Object(m.iter().map(|(k, v)| (k.clone(), v.to_json())).collect()),
            Val::Code(s) => serde_json::json!({ "__fxCode": true, "value": s }),
            Val::Slot { index, .. } => serde_json::json!({ "__slot": index }),
            Val::Func { .. } | Val::Builtin(_) => Value::String("__fx_fn__".into()),
        }
    }
}

#[derive(Clone, Debug)]
enum Expr {
    Lit(Val),
    Template(Vec<(Option<String>, Option<Expr>)>),
    Ident(String),
    Array(Vec<Expr>),
    Object(Vec<(String, Expr)>),
    Member(Box<Expr>, String),
    Index(Box<Expr>, Box<Expr>),
    Call(Box<Expr>, Vec<Expr>),
    Arrow { params: Vec<String>, body: Box<Stmt> },
    Unary(String, Box<Expr>),
    Update { target: Box<Expr>, op: String, prefix: bool },
    Binary(String, Box<Expr>, Box<Expr>),
    Assign { target: Box<Expr>, op: String, value: Box<Expr> },
    Ternary(Box<Expr>, Box<Expr>, Box<Expr>),
}

#[derive(Clone, Debug)]
enum Stmt {
    Empty,
    Block(Vec<Stmt>),
    Var { names: Vec<String>, init: Option<Expr> },
    Expr(Expr),
    If(Expr, Box<Stmt>, Option<Box<Stmt>>),
    ForOf { name: String, iter: Expr, body: Box<Stmt> },
    ForC { init: Option<Box<Stmt>>, cond: Option<Expr>, step: Option<Expr>, body: Box<Stmt> },
    While(Expr, Box<Stmt>),
    Return(Option<Expr>),
    Break,
    Continue,
}

#[derive(Clone, Debug, PartialEq)]
enum Tok {
    Num(f64),
    Str(String),
    Template(String),
    Ident(String),
    Sym(&'static str),
    Eof,
}

fn tokenize(src: &str) -> Result<Vec<Tok>, String> {
    let bytes = src.as_bytes();
    let mut p = 0usize;
    let mut out = Vec::new();
    while p < src.len() {
        if bytes[p].is_ascii_whitespace() {
            p += 1;
            continue;
        }
        if bytes[p] == b'/' && bytes.get(p + 1) == Some(&b'/') {
            p = src[p..].find('\n').map_or(src.len(), |n| p + n + 1);
            continue;
        }
        if bytes[p] == b'/' && bytes.get(p + 1) == Some(&b'*') {
            p = src[p + 2..].find("*/").map_or(src.len(), |n| p + 2 + n + 2);
            continue;
        }
        if bytes[p] == b'\'' || bytes[p] == b'"' {
            let q = bytes[p];
            p += 1;
            let mut s = String::new();
            while p < src.len() && bytes[p] != q {
                if bytes[p] == b'\\' && p + 1 < src.len() {
                    p += 1;
                    match bytes[p] {
                        b'n' => s.push('\n'),
                        b't' => s.push('\t'),
                        b'r' => s.push('\r'),
                        _ => {
                            let c = src[p..].chars().next().unwrap();
                            s.push(c);
                            p += c.len_utf8();
                            continue;
                        }
                    }
                    p += 1;
                } else {
                    let c = src[p..].chars().next().unwrap();
                    s.push(c);
                    p += c.len_utf8();
                }
            }
            if p < src.len() { p += 1; }
            out.push(Tok::Str(s));
            continue;
        }
        if bytes[p] == b'`' {
            p += 1;
            let start = p;
            let mut depth = 0usize;
            while p < src.len() {
                if bytes[p] == b'\\' { p += 2.min(src.len() - p); continue; }
                if bytes[p] == b'$' && bytes.get(p + 1) == Some(&b'{') { depth += 1; p += 2; continue; }
                if bytes[p] == b'{' && depth > 0 { depth += 1; p += 1; continue; }
                if bytes[p] == b'}' && depth > 0 { depth -= 1; p += 1; continue; }
                if bytes[p] == b'`' && depth == 0 { break; }
                p += src[p..].chars().next().unwrap().len_utf8();
            }
            let raw = src[start..p].to_string();
            if p < src.len() { p += 1; }
            out.push(Tok::Template(raw));
            continue;
        }
        if bytes[p].is_ascii_digit() {
            let start = p;
            while p < src.len() && (bytes[p].is_ascii_digit() || bytes[p] == b'.') { p += 1; }
            let n = src[start..p].parse::<f64>().map_err(|_| format!("Invalid number {}", &src[start..p]))?;
            out.push(Tok::Num(n));
            continue;
        }
        let ch = src[p..].chars().next().unwrap();
        if ch.is_alphabetic() || ch == '_' || ch == '$' {
            let start = p;
            p += ch.len_utf8();
            while p < src.len() {
                let c = src[p..].chars().next().unwrap();
                if !c.is_alphanumeric() && c != '_' && c != '$' { break; }
                p += c.len_utf8();
            }
            out.push(Tok::Ident(src[start..p].to_string()));
            continue;
        }
        let multi: Option<&'static str> = ["===", "!==", "??", "=>", "++", "--", "==", "!=", "<=", ">=", "&&", "||", "+=", "-=", "*=", "/=", "?.", "..."]
            .into_iter()
            .find(|op| src[p..].starts_with(op));
        if let Some(op) = multi {
            out.push(Tok::Sym(op));
            p += op.len();
            continue;
        }
        let one: &'static str = match bytes[p] {
            b'(' => "(", b')' => ")", b'{' => "{", b'}' => "}", b'[' => "[", b']' => "]",
            b',' => ",", b';' => ";", b':' => ":", b'?' => "?", b'.' => ".",
            b'=' => "=", b'+' => "+", b'-' => "-", b'*' => "*", b'/' => "/", b'%' => "%",
            b'!' => "!", b'<' => "<", b'>' => ">",
            other => return Err(format!("Unsupported token `{}`", other as char)),
        };
        out.push(Tok::Sym(one));
        p += 1;
    }
    out.push(Tok::Eof);
    Ok(out)
}

struct Parser {
    toks: Vec<Tok>,
    pos: usize,
}

impl Parser {
    fn peek(&self) -> &Tok { &self.toks[self.pos] }
    fn next(&mut self) -> Tok {
        let t = self.toks[self.pos].clone();
        if self.pos + 1 < self.toks.len() { self.pos += 1; }
        t
    }
    fn eat(&mut self, sym: &str) -> bool {
        if matches!(self.peek(), Tok::Sym(s) if *s == sym) { self.next(); true } else { false }
    }
    fn eat_ident(&mut self, name: &str) -> bool {
        if matches!(self.peek(), Tok::Ident(s) if s == name) { self.next(); true } else { false }
    }
    fn expect(&mut self, sym: &str) -> Result<(), String> {
        if self.eat(sym) { Ok(()) } else { Err(format!("Expected `{sym}`")) }
    }
    fn skip_type_ann(&mut self) {
        if self.eat(":") {
            let mut depth = 0usize;
            loop {
                match self.peek() {
                    Tok::Eof => break,
                    Tok::Sym("(" | "[" | "{" | "<") => { depth += 1; self.next(); }
                    Tok::Sym(")" | "]" | "}" | ">") if depth > 0 => { depth -= 1; self.next(); }
                    Tok::Sym("=" | "," | ")" | ";") if depth == 0 => break,
                    Tok::Sym("=>") if depth == 0 => break,
                    _ => { self.next(); }
                }
            }
        }
    }
    fn parse_stmts(&mut self) -> Result<Vec<Stmt>, String> {
        let mut stmts = Vec::new();
        while !matches!(self.peek(), Tok::Eof | Tok::Sym("}")) {
            if self.eat(";") { continue; }
            stmts.push(self.parse_stmt()?);
        }
        Ok(stmts)
    }
    fn parse_stmt(&mut self) -> Result<Stmt, String> {
        if self.eat(";") { return Ok(Stmt::Empty); }
        if self.eat("{") {
            let body = self.parse_stmts()?;
            self.expect("}")?;
            return Ok(Stmt::Block(body));
        }
        if self.eat_ident("const") || self.eat_ident("let") || self.eat_ident("var") {
            let mut names = Vec::new();
            if self.eat("[") {
                while !self.eat("]") {
                    if let Tok::Ident(id) = self.next() { names.push(id); }
                    if !self.eat(",") { self.expect("]")?; break; }
                }
            } else if let Tok::Ident(id) = self.next() {
                names.push(id);
            } else {
                return Err("Expected variable name".into());
            }
            self.skip_type_ann();
            let init = if self.eat("=") { Some(self.parse_expr()?) } else { None };
            self.eat(";");
            return Ok(Stmt::Var { names, init });
        }
        if self.eat_ident("if") {
            self.expect("(")?;
            let cond = self.parse_expr()?;
            self.expect(")")?;
            let then_s = Box::new(self.parse_stmt()?);
            let else_s = if self.eat_ident("else") { Some(Box::new(self.parse_stmt()?)) } else { None };
            return Ok(Stmt::If(cond, then_s, else_s));
        }
        if self.eat_ident("while") {
            self.expect("(")?;
            let cond = self.parse_expr()?;
            self.expect(")")?;
            let body = Box::new(self.parse_stmt()?);
            return Ok(Stmt::While(cond, body));
        }
        if self.eat_ident("for") {
            self.expect("(")?;
            let saved = self.pos;
            if (self.eat_ident("const") || self.eat_ident("let") || self.eat_ident("var"))
                && matches!(self.peek(), Tok::Ident(_))
            {
                if let Tok::Ident(name) = self.next() {
                    if self.eat_ident("of") {
                        let iter = self.parse_expr()?;
                        self.expect(")")?;
                        let body = Box::new(self.parse_stmt()?);
                        return Ok(Stmt::ForOf { name, iter, body });
                    }
                }
            }
            self.pos = saved;
            let init = if self.eat(";") { None } else { Some(Box::new(self.parse_stmt()?)) };
            let cond = if matches!(self.peek(), Tok::Sym(";")) { None } else { Some(self.parse_expr()?) };
            self.expect(";")?;
            let step = if matches!(self.peek(), Tok::Sym(")")) { None } else { Some(self.parse_expr()?) };
            self.expect(")")?;
            let body = Box::new(self.parse_stmt()?);
            return Ok(Stmt::ForC { init, cond, step, body });
        }
        if self.eat_ident("return") {
            let val = if matches!(self.peek(), Tok::Sym(";") | Tok::Sym("}") | Tok::Eof) { None } else { Some(self.parse_expr()?) };
            self.eat(";");
            return Ok(Stmt::Return(val));
        }
        if self.eat_ident("break") { self.eat(";"); return Ok(Stmt::Break); }
        if self.eat_ident("continue") { self.eat(";"); return Ok(Stmt::Continue); }
        let e = self.parse_expr()?;
        self.eat(";");
        Ok(Stmt::Expr(e))
    }

    fn parse_expr(&mut self) -> Result<Expr, String> { self.parse_assign() }

    fn parse_assign(&mut self) -> Result<Expr, String> {
        let lhs = self.parse_ternary()?;
        for op in ["=", "+=", "-=", "*=", "/="] {
            if self.eat(op) {
                let rhs = self.parse_assign()?;
                return Ok(Expr::Assign { target: Box::new(lhs), op: op.into(), value: Box::new(rhs) });
            }
        }
        Ok(lhs)
    }

    fn parse_ternary(&mut self) -> Result<Expr, String> {
        let cond = self.parse_nullish()?;
        if self.eat("?") {
            let a = self.parse_assign()?;
            self.expect(":")?;
            let b = self.parse_assign()?;
            return Ok(Expr::Ternary(Box::new(cond), Box::new(a), Box::new(b)));
        }
        Ok(cond)
    }

    fn parse_nullish(&mut self) -> Result<Expr, String> {
        let mut lhs = self.parse_or()?;
        while self.eat("??") { lhs = Expr::Binary("??".into(), Box::new(lhs), Box::new(self.parse_or()?)); }
        Ok(lhs)
    }
    fn parse_or(&mut self) -> Result<Expr, String> {
        let mut lhs = self.parse_and()?;
        while self.eat("||") { lhs = Expr::Binary("||".into(), Box::new(lhs), Box::new(self.parse_and()?)); }
        Ok(lhs)
    }
    fn parse_and(&mut self) -> Result<Expr, String> {
        let mut lhs = self.parse_eq()?;
        while self.eat("&&") { lhs = Expr::Binary("&&".into(), Box::new(lhs), Box::new(self.parse_eq()?)); }
        Ok(lhs)
    }
    fn parse_eq(&mut self) -> Result<Expr, String> {
        let mut lhs = self.parse_rel()?;
        loop {
            let op = ["===", "!==", "==", "!="].into_iter().find(|s| self.eat(s));
            let Some(op) = op else { break; };
            lhs = Expr::Binary(op.into(), Box::new(lhs), Box::new(self.parse_rel()?));
        }
        Ok(lhs)
    }
    fn parse_rel(&mut self) -> Result<Expr, String> {
        let mut lhs = self.parse_add()?;
        loop {
            let op = ["<=", ">=", "<", ">"].into_iter().find(|s| self.eat(s));
            let Some(op) = op else { break; };
            lhs = Expr::Binary(op.into(), Box::new(lhs), Box::new(self.parse_add()?));
        }
        Ok(lhs)
    }
    fn parse_add(&mut self) -> Result<Expr, String> {
        let mut lhs = self.parse_mul()?;
        loop {
            let op = ["+", "-"].into_iter().find(|s| self.eat(s));
            let Some(op) = op else { break; };
            lhs = Expr::Binary(op.into(), Box::new(lhs), Box::new(self.parse_mul()?));
        }
        Ok(lhs)
    }
    fn parse_mul(&mut self) -> Result<Expr, String> {
        let mut lhs = self.parse_unary()?;
        loop {
            let op = ["*", "/", "%"].into_iter().find(|s| self.eat(s));
            let Some(op) = op else { break; };
            lhs = Expr::Binary(op.into(), Box::new(lhs), Box::new(self.parse_unary()?));
        }
        Ok(lhs)
    }
    fn parse_unary(&mut self) -> Result<Expr, String> {
        for op in ["++", "--"] {
            if self.eat(op) { return Ok(Expr::Update { target: Box::new(self.parse_unary()?), op: op.into(), prefix: true }); }
        }
        for op in ["!", "-", "+"] {
            if self.eat(op) { return Ok(Expr::Unary(op.into(), Box::new(self.parse_unary()?))); }
        }
        if self.eat_ident("typeof") {
            return Ok(Expr::Unary("typeof".into(), Box::new(self.parse_unary()?)));
        }
        self.parse_postfix()
    }
    fn parse_postfix(&mut self) -> Result<Expr, String> {
        let mut expr = self.parse_primary()?;
        loop {
            if self.eat(".") || self.eat("?.") {
                let Tok::Ident(prop) = self.next() else { return Err("Expected property name".into()); };
                expr = Expr::Member(Box::new(expr), prop);
            } else if self.eat("[") {
                let idx = self.parse_expr()?;
                self.expect("]")?;
                expr = Expr::Index(Box::new(expr), Box::new(idx));
            } else if self.eat("(") {
                let mut args = Vec::new();
                while !matches!(self.peek(), Tok::Sym(")") | Tok::Eof) {
                    args.push(self.parse_expr()?);
                    if !self.eat(",") { break; }
                }
                self.expect(")")?;
                expr = Expr::Call(Box::new(expr), args);
            } else if self.eat("++") {
                expr = Expr::Update { target: Box::new(expr), op: "++".into(), prefix: false };
            } else if self.eat("--") {
                expr = Expr::Update { target: Box::new(expr), op: "--".into(), prefix: false };
            } else {
                break;
            }
        }
        if self.eat_ident("as") {
            let _ = self.next();
        }
        Ok(expr)
    }
    fn try_arrow(&mut self) -> Option<Expr> {
        let saved = self.pos;
        if let Tok::Ident(param) = self.peek().clone() {
            self.next();
            if self.eat("=>") {
                let body = self.parse_arrow_body().ok()?;
                return Some(Expr::Arrow { params: vec![param], body: Box::new(body) });
            }
            self.pos = saved;
            return None;
        }
        if self.eat("(") {
            let mut params = Vec::new();
            while !self.eat(")") {
                let Tok::Ident(p) = self.next() else { self.pos = saved; return None; };
                params.push(p);
                self.eat("?");
                self.skip_type_ann();
                if !self.eat(",") {
                    if !self.eat(")") { self.pos = saved; return None; }
                    break;
                }
            }
            self.skip_type_ann();
            if self.eat("=>") {
                let body = self.parse_arrow_body().ok()?;
                return Some(Expr::Arrow { params, body: Box::new(body) });
            }
            self.pos = saved;
        }
        None
    }
    fn parse_arrow_body(&mut self) -> Result<Stmt, String> {
        if self.eat("{") {
            let stmts = self.parse_stmts()?;
            self.expect("}")?;
            Ok(Stmt::Block(stmts))
        } else {
            Ok(Stmt::Return(Some(self.parse_assign()?)))
        }
    }
    fn parse_primary(&mut self) -> Result<Expr, String> {
        if let Some(arrow) = self.try_arrow() { return Ok(arrow); }
        match self.next() {
            Tok::Num(n) => Ok(Expr::Lit(Val::Num(n))),
            Tok::Str(s) => Ok(Expr::Lit(Val::Str(s))),
            Tok::Template(raw) => {
                let mut parts = Vec::new();
                let mut p = 0usize;
                let mut lit = String::new();
                let bytes = raw.as_bytes();
                while p < raw.len() {
                    if bytes[p] == b'$' && bytes.get(p + 1) == Some(&b'{') {
                        if !lit.is_empty() { parts.push((Some(std::mem::take(&mut lit)), None)); }
                        p += 2;
                        let start = p;
                        let mut depth = 1usize;
                        while p < raw.len() && depth > 0 {
                            if bytes[p] == b'{' { depth += 1; } else if bytes[p] == b'}' { depth -= 1; if depth == 0 { break; } }
                            p += raw[p..].chars().next().unwrap().len_utf8();
                        }
                        let expr_src = &raw[start..p];
                        if p < raw.len() { p += 1; }
                        let mut sub = Parser { toks: tokenize(expr_src)?, pos: 0 };
                        parts.push((None, Some(sub.parse_expr()?)));
                        continue;
                    }
                    let c = raw[p..].chars().next().unwrap();
                    lit.push(c);
                    p += c.len_utf8();
                }
                if !lit.is_empty() { parts.push((Some(lit), None)); }
                Ok(Expr::Template(parts))
            }
            Tok::Ident(id) => match id.as_str() {
                "true" => Ok(Expr::Lit(Val::Bool(true))),
                "false" => Ok(Expr::Lit(Val::Bool(false))),
                "null" => Ok(Expr::Lit(Val::Null)),
                "undefined" => Ok(Expr::Lit(Val::Undefined)),
                _ => Ok(Expr::Ident(id)),
            },
            Tok::Sym("(") => {
                let e = self.parse_expr()?;
                self.expect(")")?;
                Ok(e)
            }
            Tok::Sym("[") => {
                let mut items = Vec::new();
                while !self.eat("]") {
                    if matches!(self.peek(), Tok::Eof) { return Err("Unclosed `[` array".into()); }
                    items.push(self.parse_expr()?);
                    if !self.eat(",") { self.expect("]")?; break; }
                }
                Ok(Expr::Array(items))
            }
            Tok::Sym("{") => {
                let mut entries = Vec::new();
                while !self.eat("}") {
                    let key = match self.next() {
                        Tok::Ident(k) | Tok::Str(k) => k,
                        other => return Err(format!("Expected object key, got {other:?}")),
                    };
                    let val = if self.eat(":") { self.parse_expr()? } else { Expr::Ident(key.clone()) };
                    entries.push((key, val));
                    if !self.eat(",") { self.expect("}")?; break; }
                }
                Ok(Expr::Object(entries))
            }
            other => Err(format!("Unexpected token `{other:?}`")),
        }
    }
}

enum Flow {
    None(Val),
    Return(Val),
    Break,
    Continue,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum EvalPiece {
    Text { value: String },
    Code { value: String },
    Slot { index: usize, holes: Vec<Value> },
}

struct Env {
    scopes: Vec<BTreeMap<String, Val>>,
    emitted: Vec<EvalPiece>,
}

impl Env {
    fn get(&self, name: &str) -> Val {
        for scope in self.scopes.iter().rev() {
            if let Some(v) = scope.get(name) { return v.clone(); }
        }
        Val::Undefined
    }
    fn declare(&mut self, name: String, v: Val) {
        if let Some(top) = self.scopes.last_mut() { top.insert(name, v); }
    }
    fn set(&mut self, name: &str, v: Val) {
        for scope in self.scopes.iter_mut().rev() {
            if scope.contains_key(name) { scope.insert(name.to_string(), v); return; }
        }
        self.declare(name.to_string(), v);
    }
    fn push_val(&mut self, val: &Val) {
        match val {
            Val::Undefined | Val::Null | Val::Bool(false) => {}
            Val::Arr(xs) => for x in xs { self.push_val(x); },
            Val::Code(s) => self.emitted.push(EvalPiece::Code { value: s.clone() }),
            Val::Slot { index, holes } => self.emitted.push(EvalPiece::Slot {
                index: *index,
                holes: holes.iter().map(Val::to_json).collect(),
            }),
            other => self.emitted.push(EvalPiece::Text { value: other.display() }),
        }
    }
    fn call(&mut self, fn_val: Val, args: Vec<Val>) -> Result<Val, String> {
        match fn_val {
            Val::Builtin(name) => match name {
                "__slot" => {
                    let index = args.first().map(|v| v.to_num() as usize).unwrap_or(0);
                    let holes = match args.get(1) { Some(Val::Arr(xs)) => xs.clone(), _ => vec![] };
                    Ok(Val::Slot { index, holes })
                }
                "__emit" => {
                    for arg in &args { self.push_val(arg); }
                    Ok(Val::Undefined)
                }
                "on" => Ok(args.get(2).cloned().unwrap_or(Val::Undefined)),
                "code" => Ok(Val::Code(args.first().map_or_else(String::new, Val::display))),
                "set" | "emit" | "console.log" => Ok(Val::Undefined),
                "Number" => Ok(Val::Num(args.first().map_or(0.0, Val::to_num))),
                "String" => Ok(Val::Str(args.first().map_or_else(String::new, Val::display))),
                "Boolean" => Ok(Val::Bool(args.first().is_some_and(Val::truthy))),
                "Math.round" => Ok(Val::Num(args.first().map_or(f64::NAN, Val::to_num).round())),
                "Math.floor" => Ok(Val::Num(args.first().map_or(f64::NAN, Val::to_num).floor())),
                "Math.ceil" => Ok(Val::Num(args.first().map_or(f64::NAN, Val::to_num).ceil())),
                "Math.abs" => Ok(Val::Num(args.first().map_or(f64::NAN, Val::to_num).abs())),
                "Math.min" => Ok(Val::Num(args.iter().map(Val::to_num).fold(f64::INFINITY, f64::min))),
                "Math.max" => Ok(Val::Num(args.iter().map(Val::to_num).fold(f64::NEG_INFINITY, f64::max))),
                "Object.keys" => match args.first() {
                    Some(Val::Obj(m)) => Ok(Val::Arr(m.keys().cloned().map(Val::Str).collect())),
                    _ => Ok(Val::Arr(vec![])),
                },
                "Object.values" => match args.first() {
                    Some(Val::Obj(m)) => Ok(Val::Arr(m.values().cloned().collect())),
                    _ => Ok(Val::Arr(vec![])),
                },
                "Object.entries" => match args.first() {
                    Some(Val::Obj(m)) => Ok(Val::Arr(m.iter().map(|(k, v)| Val::Arr(vec![Val::Str(k.clone()), v.clone()])).collect())),
                    _ => Ok(Val::Arr(vec![])),
                },
                "Array.isArray" => Ok(Val::Bool(matches!(args.first(), Some(Val::Arr(_))))),
                "JSON.stringify" => Ok(Val::Str(serde_json::to_string(&args.first().unwrap_or(&Val::Null).to_json()).unwrap_or_default())),
                _ => Ok(Val::Undefined),
            },
            Val::Func { params, body, closure } => {
                let mut saved = Vec::new();
                std::mem::swap(&mut self.scopes, &mut saved);
                self.scopes = closure;
                let mut frame = BTreeMap::new();
                for (i, p) in params.iter().enumerate() {
                    frame.insert(p.clone(), args.get(i).cloned().unwrap_or(Val::Undefined));
                }
                self.scopes.push(frame);
                let res = self.exec_stmt(&body);
                std::mem::swap(&mut self.scopes, &mut saved);
                match res? {
                    Flow::Return(v) | Flow::None(v) => Ok(v),
                    _ => Ok(Val::Undefined),
                }
            }
            _ => Ok(Val::Undefined),
        }
    }
    fn exec_stmts(&mut self, stmts: &[Stmt]) -> Result<Flow, String> {
        let mut last = Val::Undefined;
        for s in stmts {
            match self.exec_stmt(s)? {
                Flow::None(v) => last = v,
                flow => return Ok(flow),
            }
        }
        Ok(Flow::None(last))
    }
    fn exec_stmt(&mut self, stmt: &Stmt) -> Result<Flow, String> {
        match stmt {
            Stmt::Empty => Ok(Flow::None(Val::Undefined)),
            Stmt::Block(stmts) => {
                self.scopes.push(BTreeMap::new());
                let r = self.exec_stmts(stmts);
                self.scopes.pop();
                r
            }
            Stmt::Var { names, init } => {
                let val = if let Some(e) = init { self.eval_expr(e)? } else { Val::Undefined };
                if names.len() == 1 {
                    self.declare(names[0].clone(), val);
                } else if let Val::Arr(xs) = val {
                    for (i, n) in names.iter().enumerate() {
                        self.declare(n.clone(), xs.get(i).cloned().unwrap_or(Val::Undefined));
                    }
                }
                Ok(Flow::None(Val::Undefined))
            }
            Stmt::Expr(e) => Ok(Flow::None(self.eval_expr(e)?)),
            Stmt::If(c, t, e) => {
                if self.eval_expr(c)?.truthy() { self.exec_stmt(t) }
                else if let Some(el) = e { self.exec_stmt(el) }
                else { Ok(Flow::None(Val::Undefined)) }
            }
            Stmt::While(c, b) => {
                let mut guard = 0usize;
                while self.eval_expr(c)?.truthy() && guard < 10_000 {
                    guard += 1;
                    match self.exec_stmt(b)? {
                        Flow::Break => break,
                        Flow::Return(v) => return Ok(Flow::Return(v)),
                        _ => {}
                    }
                }
                Ok(Flow::None(Val::Undefined))
            }
            Stmt::ForOf { name, iter, body } => {
                let list = match self.eval_expr(iter)? {
                    Val::Arr(xs) => xs,
                    Val::Str(s) => s.chars().map(|c| Val::Str(c.to_string())).collect(),
                    _ => vec![],
                };
                for item in list {
                    self.scopes.push(BTreeMap::from([(name.clone(), item)]));
                    let flow = self.exec_stmt(body)?;
                    self.scopes.pop();
                    match flow {
                        Flow::Break => break,
                        Flow::Return(v) => return Ok(Flow::Return(v)),
                        _ => {}
                    }
                }
                Ok(Flow::None(Val::Undefined))
            }
            Stmt::ForC { init, cond, step, body } => {
                self.scopes.push(BTreeMap::new());
                if let Some(i) = init { let _ = self.exec_stmt(i)?; }
                let mut guard = 0usize;
                while guard < 10_000 {
                    guard += 1;
                    if let Some(c) = cond { if !self.eval_expr(c)?.truthy() { break; } }
                    match self.exec_stmt(body)? {
                        Flow::Break => break,
                        Flow::Return(v) => { self.scopes.pop(); return Ok(Flow::Return(v)); }
                        _ => {}
                    }
                    if let Some(s) = step { let _ = self.eval_expr(s)?; }
                }
                self.scopes.pop();
                Ok(Flow::None(Val::Undefined))
            }
            Stmt::Return(e) => Ok(Flow::Return(if let Some(ex) = e { self.eval_expr(ex)? } else { Val::Undefined })),
            Stmt::Break => Ok(Flow::Break),
            Stmt::Continue => Ok(Flow::Continue),
        }
    }
    fn eval_expr(&mut self, expr: &Expr) -> Result<Val, String> {
        match expr {
            Expr::Lit(v) => Ok(v.clone()),
            Expr::Ident(n) => Ok(self.get(n)),
            Expr::Template(parts) => {
                let mut out = String::new();
                for (s, e) in parts {
                    if let Some(lit) = s { out.push_str(lit); }
                    if let Some(ex) = e { out.push_str(&self.eval_expr(ex)?.display()); }
                }
                Ok(Val::Str(out))
            }
            Expr::Array(xs) => Ok(Val::Arr(xs.iter().map(|e| self.eval_expr(e)).collect::<Result<Vec<_>, _>>()?)),
            Expr::Object(entries) => {
                let mut m = BTreeMap::new();
                for (k, v) in entries { m.insert(k.clone(), self.eval_expr(v)?); }
                Ok(Val::Obj(m))
            }
            Expr::Member(obj, prop) => {
                let target = self.eval_expr(obj)?;
                Ok(match target {
                    Val::Obj(m) => m.get(prop).cloned().unwrap_or(Val::Undefined),
                    Val::Arr(xs) if prop == "length" => Val::Num(xs.len() as f64),
                    Val::Str(s) if prop == "length" => Val::Num(s.chars().count() as f64),
                    _ => Val::Undefined,
                })
            }
            Expr::Index(obj, idx) => {
                let target = self.eval_expr(obj)?;
                let key = self.eval_expr(idx)?;
                Ok(match (target, key) {
                    (Val::Arr(xs), Val::Num(n)) => xs.get(n as usize).cloned().unwrap_or(Val::Undefined),
                    (Val::Obj(m), Val::Str(k)) => m.get(&k).cloned().unwrap_or(Val::Undefined),
                    (Val::Str(s), Val::Num(n)) => s.chars().nth(n as usize).map_or(Val::Undefined, |c| Val::Str(c.to_string())),
                    _ => Val::Undefined,
                })
            }
            Expr::Call(callee, arg_exprs) => {
                if let Expr::Member(obj, method) = callee.as_ref() {
                    let receiver = self.eval_expr(obj)?;
                    let mut args = Vec::with_capacity(arg_exprs.len());
                    for a in arg_exprs { args.push(self.eval_expr(a)?); }
                    return self.call_method(receiver, method, args);
                }
                let fn_val = self.eval_expr(callee)?;
                let mut args = Vec::with_capacity(arg_exprs.len());
                for a in arg_exprs { args.push(self.eval_expr(a)?); }
                self.call(fn_val, args)
            }
            Expr::Arrow { params, body } => Ok(Val::Func { params: params.clone(), body: body.clone(), closure: self.scopes.clone() }),
            Expr::Unary(op, e) => {
                let v = self.eval_expr(e)?;
                Ok(match op.as_str() {
                    "!" => Val::Bool(!v.truthy()),
                    "-" => Val::Num(-v.to_num()),
                    "+" => Val::Num(v.to_num()),
                    "typeof" => Val::Str(match v {
                        Val::Undefined => "undefined", Val::Bool(_) => "boolean", Val::Num(_) => "number",
                        Val::Str(_) => "string", Val::Func { .. } | Val::Builtin(_) => "function", _ => "object",
                    }.into()),
                    _ => Val::Undefined,
                })
            }
            Expr::Update { target, op, prefix } => {
                let Expr::Ident(name) = target.as_ref() else { return Ok(Val::Undefined); };
                let cur = self.get(name).to_num();
                let next = if op == "++" { cur + 1.0 } else { cur - 1.0 };
                self.set(name, Val::Num(next));
                Ok(Val::Num(if *prefix { next } else { cur }))
            }
            Expr::Assign { target, op, value } => {
                let Expr::Ident(name) = target.as_ref() else { return Ok(Val::Undefined); };
                let rhs = self.eval_expr(value)?;
                let next = match op.as_str() {
                    "=" => rhs,
                    "+=" => match (self.get(name), rhs) {
                        (Val::Str(a), b) => Val::Str(a + &b.display()),
                        (a, Val::Str(b)) => Val::Str(a.display() + &b),
                        (a, b) => Val::Num(a.to_num() + b.to_num()),
                    },
                    "-=" => Val::Num(self.get(name).to_num() - rhs.to_num()),
                    "*=" => Val::Num(self.get(name).to_num() * rhs.to_num()),
                    "/=" => Val::Num(self.get(name).to_num() / rhs.to_num()),
                    _ => rhs,
                };
                self.set(name, next.clone());
                Ok(next)
            }
            Expr::Binary(op, l, r) => {
                if op == "&&" { let lv = self.eval_expr(l)?; return if !lv.truthy() { Ok(lv) } else { self.eval_expr(r) }; }
                if op == "||" { let lv = self.eval_expr(l)?; return if lv.truthy() { Ok(lv) } else { self.eval_expr(r) }; }
                if op == "??" { let lv = self.eval_expr(l)?; return if !matches!(lv, Val::Null | Val::Undefined) { Ok(lv) } else { self.eval_expr(r) }; }
                let lv = self.eval_expr(l)?;
                let rv = self.eval_expr(r)?;
                Ok(match op.as_str() {
                    "+" => match (lv, rv) {
                        (Val::Str(a), b) => Val::Str(a + &b.display()),
                        (a, Val::Str(b)) => Val::Str(a.display() + &b),
                        (a, b) => Val::Num(a.to_num() + b.to_num()),
                    },
                    "-" => Val::Num(lv.to_num() - rv.to_num()),
                    "*" => Val::Num(lv.to_num() * rv.to_num()),
                    "/" => Val::Num(lv.to_num() / rv.to_num()),
                    "%" => Val::Num(lv.to_num() % rv.to_num()),
                    "===" | "==" => Val::Bool(vals_eq(&lv, &rv)),
                    "!==" | "!=" => Val::Bool(!vals_eq(&lv, &rv)),
                    "<" => match (&lv, &rv) {
                        (Val::Str(a), Val::Str(b)) => Val::Bool(a < b),
                        _ => Val::Bool(lv.to_num() < rv.to_num()),
                    },
                    "<=" => match (&lv, &rv) {
                        (Val::Str(a), Val::Str(b)) => Val::Bool(a <= b),
                        _ => Val::Bool(lv.to_num() <= rv.to_num()),
                    },
                    ">" => match (&lv, &rv) {
                        (Val::Str(a), Val::Str(b)) => Val::Bool(a > b),
                        _ => Val::Bool(lv.to_num() > rv.to_num()),
                    },
                    ">=" => match (&lv, &rv) {
                        (Val::Str(a), Val::Str(b)) => Val::Bool(a >= b),
                        _ => Val::Bool(lv.to_num() >= rv.to_num()),
                    },
                    _ => Val::Undefined,
                })
            }
            Expr::Ternary(c, t, e) => if self.eval_expr(c)?.truthy() { self.eval_expr(t) } else { self.eval_expr(e) },
        }
    }
    fn call_method(&mut self, recv: Val, method: &str, args: Vec<Val>) -> Result<Val, String> {
        match recv {
            Val::Arr(xs) => match method {
                "map" => {
                    let Some(cb) = args.into_iter().next() else { return Ok(Val::Arr(vec![])); };
                    let mut out = Vec::with_capacity(xs.len());
                    for (i, item) in xs.into_iter().enumerate() {
                        out.push(self.call(cb.clone(), vec![item, Val::Num(i as f64)])?);
                    }
                    Ok(Val::Arr(out))
                }
                "filter" => {
                    let Some(cb) = args.into_iter().next() else { return Ok(Val::Arr(vec![])); };
                    let mut out = Vec::new();
                    for (i, item) in xs.into_iter().enumerate() {
                        if self.call(cb.clone(), vec![item.clone(), Val::Num(i as f64)])?.truthy() { out.push(item); }
                    }
                    Ok(Val::Arr(out))
                }
                "find" => {
                    let Some(cb) = args.into_iter().next() else { return Ok(Val::Undefined); };
                    for (i, item) in xs.into_iter().enumerate() {
                        if self.call(cb.clone(), vec![item.clone(), Val::Num(i as f64)])?.truthy() { return Ok(item); }
                    }
                    Ok(Val::Undefined)
                }
                "some" => {
                    let Some(cb) = args.into_iter().next() else { return Ok(Val::Bool(false)); };
                    for (i, item) in xs.into_iter().enumerate() {
                        if self.call(cb.clone(), vec![item, Val::Num(i as f64)])?.truthy() { return Ok(Val::Bool(true)); }
                    }
                    Ok(Val::Bool(false))
                }
                "every" => {
                    let Some(cb) = args.into_iter().next() else { return Ok(Val::Bool(true)); };
                    for (i, item) in xs.into_iter().enumerate() {
                        if !self.call(cb.clone(), vec![item, Val::Num(i as f64)])?.truthy() { return Ok(Val::Bool(false)); }
                    }
                    Ok(Val::Bool(true))
                }
                "reduce" => {
                    let Some(cb) = args.first().cloned() else { return Ok(Val::Undefined); };
                    let mut acc = args.get(1).cloned().unwrap_or_else(|| xs.first().cloned().unwrap_or(Val::Undefined));
                    let start = usize::from(args.get(1).is_none());
                    for (i, item) in xs.into_iter().enumerate().skip(start) {
                        acc = self.call(cb.clone(), vec![acc, item, Val::Num(i as f64)])?;
                    }
                    Ok(acc)
                }
                "forEach" => {
                    if let Some(cb) = args.into_iter().next() {
                        for (i, item) in xs.into_iter().enumerate() {
                            self.call(cb.clone(), vec![item, Val::Num(i as f64)])?;
                        }
                    }
                    Ok(Val::Undefined)
                }
                "includes" => Ok(Val::Bool(args.first().is_some_and(|a| xs.iter().any(|x| vals_eq(x, a))))),
                "join" => {
                    let sep = args.first().map_or_else(|| ",".into(), Val::display);
                    Ok(Val::Str(xs.iter().map(Val::display).collect::<Vec<_>>().join(&sep)))
                }
                "slice" => {
                    let start = args.first().map_or(0, |v| v.to_num().max(0.0) as usize).min(xs.len());
                    let end = args.get(1).map_or(xs.len(), |v| (v.to_num().max(0.0) as usize).min(xs.len()));
                    Ok(Val::Arr(if start < end { xs[start..end].to_vec() } else { vec![] }))
                }
                "entries" => Ok(Val::Arr(xs.into_iter().enumerate().map(|(i, v)| Val::Arr(vec![Val::Num(i as f64), v])).collect())),
                _ => Ok(Val::Undefined),
            },
            Val::Str(s) => match method {
                "includes" => Ok(Val::Bool(args.first().is_some_and(|a| s.contains(&a.display())))),
                "startsWith" => Ok(Val::Bool(args.first().is_some_and(|a| s.starts_with(&a.display())))),
                "endsWith" => Ok(Val::Bool(args.first().is_some_and(|a| s.ends_with(&a.display())))),
                "trim" => Ok(Val::Str(s.trim().to_string())),
                "toUpperCase" => Ok(Val::Str(s.to_uppercase())),
                "toLowerCase" => Ok(Val::Str(s.to_lowercase())),
                "split" => {
                    let sep = args.first().map_or_else(String::new, Val::display);
                    Ok(Val::Arr(s.split(&sep).map(|p| Val::Str(p.to_string())).collect()))
                }
                "padStart" | "padEnd" => {
                    let target_len = args.first().map_or(0, |v| v.to_num().max(0.0) as usize);
                    let pad = args.get(1).map_or_else(|| " ".to_string(), Val::display);
                    let cur_len = s.chars().count();
                    if cur_len >= target_len || pad.is_empty() {
                        Ok(Val::Str(s))
                    } else {
                        let pad_chars: Vec<char> = pad.chars().collect();
                        let need = target_len - cur_len;
                        let fill: String = (0..need).map(|i| pad_chars[i % pad_chars.len()]).collect();
                        Ok(Val::Str(if method == "padStart" { format!("{fill}{s}") } else { format!("{s}{fill}") }))
                    }
                }
                _ => Ok(Val::Undefined),
            },
            Val::Obj(m) => {
                if let Some(member) = m.get(method).cloned() {
                    self.call(member, args)
                } else {
                    Ok(Val::Undefined)
                }
            }
            _ => Ok(Val::Undefined),
        }
    }
}

fn vals_eq(a: &Val, b: &Val) -> bool {
    match (a, b) {
        (Val::Undefined, Val::Undefined) | (Val::Null, Val::Null) => true,
        (Val::Undefined, Val::Null) | (Val::Null, Val::Undefined) => true,
        (Val::Bool(x), Val::Bool(y)) => x == y,
        (Val::Num(x), Val::Num(y)) => x == y,
        (Val::Str(x), Val::Str(y)) => x == y,
        _ => false,
    }
}

#[derive(Deserialize)]
pub struct EvalRtInput {
    pub code: String,
    #[serde(default)]
    pub state: Map<String, Value>,
    #[serde(default)]
    pub prop: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EvalRtOutput {
    pub ok: bool,
    #[serde(default)]
    pub pieces: Vec<EvalPiece>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub value: Option<Value>,
    #[serde(default)]
    pub is_function: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

fn base_scope(state: &Map<String, Value>) -> BTreeMap<String, Val> {
    let mut scope = BTreeMap::new();
    let state_obj: BTreeMap<String, Val> = state.iter().map(|(k, v)| (k.clone(), Val::from_json(v))).collect();
    for (k, v) in &state_obj { scope.insert(k.clone(), v.clone()); }
    scope.insert("state".into(), Val::Obj(state_obj));
    for b in ["__slot", "__emit", "on", "set", "emit", "code", "Number", "String", "Boolean"] {
        scope.insert(b.into(), Val::Builtin(b));
    }
    scope.insert("Math".into(), Val::Obj(BTreeMap::from([
        ("round".into(), Val::Builtin("Math.round")), ("floor".into(), Val::Builtin("Math.floor")),
        ("ceil".into(), Val::Builtin("Math.ceil")), ("abs".into(), Val::Builtin("Math.abs")),
        ("min".into(), Val::Builtin("Math.min")), ("max".into(), Val::Builtin("Math.max")),
    ])));
    scope.insert("Object".into(), Val::Obj(BTreeMap::from([
        ("keys".into(), Val::Builtin("Object.keys")), ("values".into(), Val::Builtin("Object.values")), ("entries".into(), Val::Builtin("Object.entries")),
    ])));
    scope.insert("Array".into(), Val::Obj(BTreeMap::from([("isArray".into(), Val::Builtin("Array.isArray"))])));
    scope.insert("JSON".into(), Val::Obj(BTreeMap::from([("stringify".into(), Val::Builtin("JSON.stringify"))])));
    scope.insert("console".into(), Val::Obj(BTreeMap::from([("log".into(), Val::Builtin("console.log"))])));
    scope
}

pub fn eval_rt_value(input: EvalRtInput) -> EvalRtOutput {
    let toks = match tokenize(&input.code) {
        Ok(t) => t,
        Err(error) => return EvalRtOutput { ok: false, pieces: vec![], value: None, is_function: false, error: Some(error) },
    };
    let mut parser = Parser { toks, pos: 0 };
    let stmts = match parser.parse_stmts() {
        Ok(s) => s,
        Err(error) => return EvalRtOutput { ok: false, pieces: vec![], value: None, is_function: false, error: Some(error) },
    };
    let mut env = Env { scopes: vec![base_scope(&input.state)], emitted: Vec::new() };
    let flow = match env.exec_stmts(&stmts) {
        Ok(f) => f,
        Err(error) => return EvalRtOutput { ok: false, pieces: vec![], value: None, is_function: false, error: Some(error) },
    };
    let ret = match flow { Flow::Return(v) | Flow::None(v) => v, _ => Val::Undefined };
    if input.prop {
        let is_function = matches!(ret, Val::Func { .. } | Val::Builtin(_));
        return EvalRtOutput { ok: true, pieces: vec![], value: if is_function { None } else { Some(ret.to_json()) }, is_function, error: None };
    }
    if env.emitted.is_empty() {
        env.push_val(&ret);
    }
    EvalRtOutput { ok: true, pieces: env.emitted, value: None, is_function: false, error: None }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn code_helper_emits_code_piece_and_slot_hole_marker() {
        let mut state = Map::new();
        state.insert("tag".into(), Value::String("reactive".into()));

        let direct = eval_rt_value(EvalRtInput {
            code: "code(tag)".into(),
            state: state.clone(),
            prop: false,
        });
        assert!(direct.ok);
        assert!(matches!(direct.pieces.as_slice(), [EvalPiece::Code { value }] if value == "reactive"));

        let slotted = eval_rt_value(EvalRtInput {
            code: "__slot(0, [code(tag)])".into(),
            state,
            prop: false,
        });
        assert!(slotted.ok);
        match &slotted.pieces[0] {
            EvalPiece::Slot { index: 0, holes } => {
                assert_eq!(holes[0], serde_json::json!({ "__fxCode": true, "value": "reactive" }));
            }
            other => panic!("unexpected piece: {other:?}"),
        }
    }

    #[test]
    fn math_json_and_pad_methods_evaluate_in_rt_eval() {
        let mut state = Map::new();
        state.insert("secondsLeft".into(), Value::from(1500));
        state.insert("focusMins".into(), Value::from(25));
        state.insert("mode".into(), Value::String("focus".into()));

        let progress = eval_rt_value(EvalRtInput {
            code: "Math.max(0, Math.min(100, Math.round((1 - secondsLeft / (mode === 'focus' ? focusMins * 60 : 300)) * 100)))".into(),
            state: state.clone(),
            prop: true,
        });
        assert!(progress.ok);
        assert_eq!(progress.value, Some(serde_json::json!(0.0)));

        let clock = eval_rt_value(EvalRtInput {
            code: "String(Math.floor(secondsLeft / 60)).padStart(2, '0') + ':' + String(secondsLeft % 60).padStart(2, '0')".into(),
            state,
            prop: true,
        });
        assert!(clock.ok);
        assert_eq!(clock.value, Some(serde_json::json!("25:00")));

        let obj_fn = eval_rt_value(EvalRtInput {
            code: "JSON.stringify({ a: 1 })".into(),
            state: Map::new(),
            prop: true,
        });
        assert!(obj_fn.ok);
        assert_eq!(obj_fn.value, Some(serde_json::json!("{\"a\":1.0}")));
    }
}
