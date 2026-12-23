// A small, safe formula language for the answers: numbers, names, + − × ÷,
// powers, brackets and a few functions, read into a tree and worked out
// against the values of a version. Nothing is ever passed to eval.
//
// Written the way a South African teacher writes it: a decimal comma or a
// point (9,8 or 9.8), × or *, ÷ or /, and the trig functions in degrees.
// A function with two inputs takes them separated by a semicolon, as a
// spreadsheet does here: max(a; b).

export type Node =
  | { kind: "num"; value: number; text: string }
  | { kind: "name"; name: string }
  | { kind: "neg"; arg: Node }
  | { kind: "bin"; op: "+" | "-" | "*" | "/" | "^"; left: Node; right: Node }
  | { kind: "call"; fn: string; args: Node[] }
  | { kind: "group"; arg: Node };

type Token =
  | { t: "num"; value: number; text: string }
  | { t: "name"; name: string }
  | { t: "op"; op: "+" | "-" | "*" | "/" | "^" }
  | { t: "("; }
  | { t: ")"; }
  | { t: "sep" };

export class FormulaError extends Error {}

const DEG = Math.PI / 180;

/** The functions a formula may use, all angles in degrees. */
export const FUNCTIONS: Record<string, { args: number; fn: (...xs: number[]) => number }> = {
  sqrt: { args: 1, fn: Math.sqrt },
  sin: { args: 1, fn: (x) => Math.sin(x * DEG) },
  cos: { args: 1, fn: (x) => Math.cos(x * DEG) },
  tan: { args: 1, fn: (x) => Math.tan(x * DEG) },
  asin: { args: 1, fn: (x) => Math.asin(x) / DEG },
  acos: { args: 1, fn: (x) => Math.acos(x) / DEG },
  atan: { args: 1, fn: (x) => Math.atan(x) / DEG },
  log: { args: 1, fn: Math.log10 },
  ln: { args: 1, fn: Math.log },
  exp: { args: 1, fn: Math.exp },
  abs: { args: 1, fn: Math.abs },
  min: { args: 2, fn: Math.min },
  max: { args: 2, fn: Math.max },
};

/**
 * The constants a formula may use, from the IEB data sheet (a number of the version's with the same name wins).
 * The memo writes them as the sheet does: 3,0 × 10⁸, not 3 × 10⁸.
 */
export const CONSTANTS: Record<string, { value: number; written: string; about: string }> = {
  g: { value: 9.8, written: "9,8", about: "g = 9,8 m·s⁻²" },
  G: { value: 6.7e-11, written: "6,7 × 10⁻¹¹", about: "G = 6,7 × 10⁻¹¹ N·m²·kg⁻²" },
  c: { value: 3e8, written: "3,0 × 10⁸", about: "c = 3,0 × 10⁸ m·s⁻¹" },
  h: { value: 6.6e-34, written: "6,6 × 10⁻³⁴", about: "h = 6,6 × 10⁻³⁴ J·s" },
  k: { value: 9e9, written: "9,0 × 10⁹", about: "k = 9,0 × 10⁹ N·m²·C⁻²" },
  e: { value: 1.6e-19, written: "1,6 × 10⁻¹⁹", about: "e = 1,6 × 10⁻¹⁹ C" },
  m_e: { value: 9.1e-31, written: "9,1 × 10⁻³¹", about: "m_e = 9,1 × 10⁻³¹ kg" },
  N_A: { value: 6.02e23, written: "6,02 × 10²³", about: "N_A = 6,02 × 10²³ mol⁻¹" },
  V_m: { value: 22.4, written: "22,4", about: "V_m = 22,4 dm³·mol⁻¹" },
  pi: { value: Math.PI, written: "3,14", about: "pi = π" },
  π: { value: Math.PI, written: "3,14", about: "π" },
};

/** A name a teacher can give a number: a letter, then letters, digits or _ (m, F, v_i, θ, m1). */
export const NAME = /^[\p{L}][\p{L}\p{Nd}_]*$/u;

function tokenise(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  const s = src;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(s[i + 1] ?? ""))) {
      let j = i;
      while (/[0-9]/.test(s[j] ?? "")) j++;
      // A decimal point, or a comma straight after a digit and before one.
      if ((s[j] === "." || s[j] === ",") && /[0-9]/.test(s[j + 1] ?? "")) {
        j++;
        while (/[0-9]/.test(s[j] ?? "")) j++;
      } else if (s[j] === "." && !/[0-9]/.test(s[j + 1] ?? "")) {
        j++;
      }
      // Scientific notation: 6,67e-11.
      if (/[eE]/.test(s[j] ?? "") && /^[eE][+-]?[0-9]/.test(s.slice(j, j + 3))) {
        j++;
        if (s[j] === "+" || s[j] === "-") j++;
        while (/[0-9]/.test(s[j] ?? "")) j++;
      }
      const text = s.slice(i, j);
      out.push({ t: "num", value: Number(text.replace(",", ".")), text });
      i = j;
      continue;
    }
    const name = /^[\p{L}][\p{L}\p{Nd}_]*/u.exec(s.slice(i));
    if (name) {
      out.push({ t: "name", name: name[0] });
      i += name[0].length;
      continue;
    }
    if (ch === "+") out.push({ t: "op", op: "+" });
    else if (ch === "-" || ch === "−" || ch === "–") out.push({ t: "op", op: "-" });
    else if (ch === "*" || ch === "×" || ch === "·") out.push({ t: "op", op: "*" });
    else if (ch === "/" || ch === "÷") out.push({ t: "op", op: "/" });
    else if (ch === "^") out.push({ t: "op", op: "^" });
    else if (ch === "(") out.push({ t: "(" });
    else if (ch === ")") out.push({ t: ")" });
    else if (ch === ";" || ch === ",") out.push({ t: "sep" });
    else if (ch === "²" || ch === "³") {
      out.push({ t: "op", op: "^" });
      out.push({ t: "num", value: ch === "²" ? 2 : 3, text: ch === "²" ? "2" : "3" });
    } else throw new FormulaError(`“${ch}” can't be used in a formula.`);
    i++;
  }
  return out;
}

/** Read a formula into a tree, or throw a FormulaError that says what's wrong in plain words. */
export function parse(src: string): Node {
  const tokens = tokenise(src);
  if (tokens.length === 0) throw new FormulaError("The formula is empty.");
  let i = 0;
  const peek = () => tokens[i];
  const isOp = (op: string) => {
    const t = tokens[i];
    return t?.t === "op" && t.op === op;
  };

  function expr(): Node {
    let left = term();
    while (isOp("+") || isOp("-")) {
      const op = (tokens[i++] as { op: "+" | "-" }).op;
      left = { kind: "bin", op, left, right: term() };
    }
    return left;
  }
  function term(): Node {
    let left = unary();
    for (;;) {
      if (isOp("*") || isOp("/")) {
        const op = (tokens[i++] as { op: "*" | "/" }).op;
        left = { kind: "bin", op, left, right: unary() };
      } else if (peek() && (peek().t === "name" || peek().t === "(") && endsValue(tokens[i - 1])) {
        // Written side by side: 2m, 0,5 m v^2, 2(a + b) mean multiply.
        left = { kind: "bin", op: "*", left, right: unary() };
      } else return left;
    }
  }
  function unary(): Node {
    if (isOp("-")) {
      i++;
      return { kind: "neg", arg: unary() };
    }
    if (isOp("+")) {
      i++;
      return unary();
    }
    return power();
  }
  function power(): Node {
    const base = primary();
    if (isOp("^")) {
      i++;
      return { kind: "bin", op: "^", left: base, right: unary() };
    }
    return base;
  }
  function primary(): Node {
    const t = tokens[i];
    if (!t) throw new FormulaError("The formula stops too soon.");
    if (t.t === "num") {
      i++;
      return { kind: "num", value: t.value, text: t.text };
    }
    if (t.t === "name") {
      i++;
      if (tokens[i]?.t === "(") {
        const fn = FUNCTIONS[t.name];
        if (!fn) throw new FormulaError(`There is no function called “${t.name}”. Put a × between a name and a bracket.`);
        i++;
        const args = [expr()];
        while (tokens[i]?.t === "sep") {
          i++;
          args.push(expr());
        }
        if (tokens[i]?.t !== ")") throw new FormulaError(`A bracket is missing after ${t.name}(…`);
        i++;
        if (args.length !== fn.args) throw new FormulaError(`${t.name} takes ${fn.args === 1 ? "one number" : `${fn.args} numbers, separated by ;`}.`);
        return { kind: "call", fn: t.name, args };
      }
      return { kind: "name", name: t.name };
    }
    if (t.t === "(") {
      i++;
      const inner = expr();
      if (tokens[i]?.t !== ")") throw new FormulaError("A closing bracket is missing.");
      i++;
      return { kind: "group", arg: inner };
    }
    if (t.t === ")") throw new FormulaError("There is a closing bracket with no opening one.");
    if (t.t === "sep") throw new FormulaError("A ; or , is out of place. (Write decimals as 9,8 with no space.)");
    throw new FormulaError(`“${t.op === "*" ? "×" : t.op}” needs a number on each side.`);
  }

  const tree = expr();
  if (i < tokens.length) {
    const t = tokens[i];
    throw new FormulaError(t.t === ")" ? "There is a closing bracket with no opening one." : "Something in the formula is out of place.");
  }
  return tree;
}

/** True for a token a value ends with, so a name or bracket after it means multiply. */
function endsValue(t: Token | undefined): boolean {
  return !!t && (t.t === "num" || t.t === "name" || t.t === ")");
}

/** The names a formula uses (not its functions). */
export function namesIn(node: Node, into = new Set<string>()): Set<string> {
  switch (node.kind) {
    case "name":
      into.add(node.name);
      break;
    case "neg":
    case "group":
      namesIn(node.arg, into);
      break;
    case "bin":
      namesIn(node.left, into);
      namesIn(node.right, into);
      break;
    case "call":
      node.args.forEach((a) => namesIn(a, into));
      break;
  }
  return into;
}

export type Scope = ReadonlyMap<string, number>;

/** The value of a name: the version's own number first, then a constant. */
function lookUp(name: string, scope: Scope): number {
  const own = scope.get(name);
  if (own !== undefined) return own;
  const constant = CONSTANTS[name];
  if (constant) return constant.value;
  throw new FormulaError(`“${name}” isn't one of the numbers.`);
}

/** Work a tree out. NaN or ±Infinity mean it can't be (a square root of a negative, a division by zero). */
export function evaluate(node: Node, scope: Scope): number {
  switch (node.kind) {
    case "num":
      return node.value;
    case "name":
      return lookUp(node.name, scope);
    case "neg":
      return -evaluate(node.arg, scope);
    case "group":
      return evaluate(node.arg, scope);
    case "bin": {
      const a = evaluate(node.left, scope);
      const b = evaluate(node.right, scope);
      switch (node.op) {
        case "+":
          return a + b;
        case "-":
          return a - b;
        case "*":
          return a * b;
        case "/":
          return a / b;
        case "^":
          return a ** b;
      }
      break;
    }
    case "call":
      return FUNCTIONS[node.fn].fn(...node.args.map((a) => evaluate(a, scope)));
  }
  return NaN;
}

/** Parse and work out in one go. */
export const calculate = (src: string, scope: Scope) => evaluate(parse(src), scope);

/**
 * The formula written out for the memo, each name as written or swapped for
 * its value: "F / m" → "24 / 5". Powers come out as ^{2} and subscripts stay
 * as _, for the document to raise and lower.
 */
export function writeOut(node: Node, show: (name: string) => string): string {
  const w = (n: Node): string => {
    switch (n.kind) {
      case "num":
        return n.text.replace(".", ",");
      case "name":
        return show(n.name);
      case "neg":
        return `−${w(n.arg)}`;
      case "group":
        return `(${w(n.arg)})`;
      case "call":
        return `${n.fn}(${n.args.map(w).join("; ")})`;
      case "bin": {
        if (n.op === "^") {
          const exp = n.right.kind === "num" || n.right.kind === "name" ? w(n.right) : null;
          return exp !== null && !exp.includes(" ") ? `${w(n.left)}^{${exp}}` : `${w(n.left)}^(${w(n.right)})`;
        }
        // Side by side for a number and a name (2m), else the sign written out.
        const op = { "+": "+", "-": "−", "*": "×", "/": "/" }[n.op];
        return `${w(n.left)} ${op} ${w(n.right)}`;
      }
    }
  };
  return w(node);
}
