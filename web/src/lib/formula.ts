// Calculated fields: the browser half of api/Domain/Formula.cs. Same language, same results,
// so what people see while filling in is what the server stores. If you change one, change both.
//
//   age        years(date_of_birth, today())
//   variance   round((actual - target) / target * 100, 1)
//   total      sum(order_lines.amount)
//
// Names are field ids; inside a table they are the other columns of the same row (a column wins
// over a field). Values are numbers or dates; date - date gives days. Anything missing, or a
// division by zero, gives a blank. Results are rounded to 2 decimals.

import type { FormDefinition, FormField } from "./form-schema";

export const FUNCTIONS = ["today", "years", "months", "days", "round", "min", "max", "abs", "sum"] as const;

type Node =
  | { k: "num"; v: number }
  | { k: "ref"; name: string; col?: string }
  | { k: "neg"; arg: Node }
  | { k: "bin"; op: string; l: Node; r: Node }
  | { k: "call"; fn: string; args: Node[] };

class DateVal {
  constructor(public day: number) {}
}
type Val = number | DateVal | null;

export class FormulaError extends Error {}

export function parse(text: string): Node {
  let i = 0;
  const s = text;
  const space = () => {
    while (i < s.length && /\s/.test(s[i])) i++;
  };
  const eat = (c: string) => {
    space();
    if (s[i] === c) {
      i++;
      return true;
    }
    return false;
  };
  const name = () => {
    const start = i;
    while (i < s.length && /[A-Za-z0-9_]/.test(s[i])) i++;
    if (start === i) throw new FormulaError("A name is missing.");
    return s.slice(start, i);
  };
  const expr = (): Node => {
    let l = term();
    for (;;) {
      if (eat("+")) l = { k: "bin", op: "+", l, r: term() };
      else if (eat("-")) l = { k: "bin", op: "-", l, r: term() };
      else return l;
    }
  };
  const term = (): Node => {
    let l = factor();
    for (;;) {
      if (eat("*")) l = { k: "bin", op: "*", l, r: factor() };
      else if (eat("/")) l = { k: "bin", op: "/", l, r: factor() };
      else return l;
    }
  };
  const factor = (): Node => {
    if (eat("-")) return { k: "neg", arg: factor() };
    if (eat("+")) return factor();
    if (eat("(")) {
      const inner = expr();
      if (!eat(")")) throw new FormulaError("A bracket is not closed.");
      return inner;
    }
    space();
    if (i >= s.length) throw new FormulaError("The formula ends too early.");
    const c = s[i];
    if (/[0-9.]/.test(c)) {
      const start = i;
      while (i < s.length && /[0-9.]/.test(s[i])) i++;
      const n = Number(s.slice(start, i));
      if (Number.isNaN(n)) throw new FormulaError(`'${s.slice(start, i)}' is not a number.`);
      return { k: "num", v: n };
    }
    if (/[A-Za-z_]/.test(c)) {
      const id = name();
      if (eat("(")) {
        const fn = id.toLowerCase();
        if (!(FUNCTIONS as readonly string[]).includes(fn)) throw new FormulaError(`'${id}' is not a function. Use ${FUNCTIONS.join(", ")}.`);
        const args: Node[] = [];
        if (!eat(")")) {
          do args.push(expr());
          while (eat(","));
          if (!eat(")")) throw new FormulaError(`${fn}( is not closed.`);
        }
        arity(fn, args);
        return { k: "call", fn, args };
      }
      if (eat(".")) {
        space();
        return { k: "ref", name: id, col: name() };
      }
      return { k: "ref", name: id };
    }
    throw new FormulaError(`Unexpected '${c}'.`);
  };
  const node = expr();
  space();
  if (i < s.length) throw new FormulaError(`Unexpected '${s.slice(i)}'.`);
  return node;
}

function arity(fn: string, args: Node[]) {
  const [min, max] = fn === "today" ? [0, 0] : ["years", "months", "days"].includes(fn) ? [2, 2] : fn === "round" ? [1, 2] : fn === "abs" || fn === "sum" ? [1, 1] : [1, 20];
  if (args.length < min || args.length > max)
    throw new FormulaError(min === max ? `${fn}() takes ${min} value${min === 1 ? "" : "s"}.` : `${fn}() takes ${min} to ${max} values.`);
  if (fn === "sum" && !(args[0].k === "ref" && args[0].col)) throw new FormulaError("sum() takes a table column, like sum(order_lines.amount).");
}

export function refs(n: Node): { name: string; col?: string }[] {
  switch (n.k) {
    case "ref":
      return [n];
    case "neg":
      return refs(n.arg);
    case "bin":
      return [...refs(n.l), ...refs(n.r)];
    case "call":
      return n.args.flatMap(refs);
    default:
      return [];
  }
}

// null when the formula is fine, otherwise what's wrong, in words for the editor.
export function checkFormula(text: string, names: Set<string>, tableColumns: Set<string>): string | null {
  try {
    for (const r of refs(parse(text))) {
      if (r.col) {
        if (!tableColumns.has(`${r.name}.${r.col}`)) return `There's no table column '${r.name}.${r.col}'.`;
      } else if (!names.has(r.name)) return `There's no field or column called '${r.name}'.`;
    }
    return null;
  } catch (e) {
    return e instanceof FormulaError ? e.message : "The formula can't be read.";
  }
}

const dayOf = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
};
const ymd = (day: number) => {
  const d = new Date(day * 86_400_000);
  return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
};

function evaluate(n: Node, look: (name: string) => Val, column: (t: string, c: string) => Val[], today: number): Val {
  switch (n.k) {
    case "num":
      return n.v;
    case "ref":
      return look(n.name);
    case "neg": {
      const a = evaluate(n.arg, look, column, today);
      return typeof a === "number" ? -a : null;
    }
    case "bin": {
      const a = evaluate(n.l, look, column, today);
      const b = evaluate(n.r, look, column, today);
      if (n.op === "-" && a instanceof DateVal && b instanceof DateVal) return a.day - b.day;
      if (typeof a !== "number" || typeof b !== "number") return null;
      return n.op === "+" ? a + b : n.op === "-" ? a - b : n.op === "*" ? a * b : b === 0 ? null : a / b;
    }
    case "call": {
      if (n.fn === "today") return new DateVal(today);
      if (n.fn === "sum") {
        const r = n.args[0] as { name: string; col: string };
        return column(r.name, r.col).reduce<number>((t, v) => t + (typeof v === "number" ? v : 0), 0);
      }
      const args = n.args.map((a) => evaluate(a, look, column, today));
      switch (n.fn) {
        case "years":
        case "months":
        case "days": {
          const [from, to] = args;
          if (!(from instanceof DateVal) || !(to instanceof DateVal)) return null;
          if (n.fn === "days") return to.day - from.day;
          const [fy, fm, fd] = ymd(from.day);
          const [ty, tm, td] = ymd(to.day);
          const months = (ty - fy) * 12 + tm - fm - (td < fd ? 1 : 0);
          return n.fn === "months" ? months : Math.floor(months / 12);
        }
        case "round": {
          const [x, p] = args;
          if (typeof x !== "number") return null;
          return roundTo(x, typeof p === "number" ? Math.min(6, Math.max(0, Math.trunc(p))) : 0);
        }
        case "abs":
          return typeof args[0] === "number" ? Math.abs(args[0]) : null;
        case "min":
        case "max": {
          if (!args.every((a) => typeof a === "number")) return null;
          return n.fn === "min" ? Math.min(...(args as number[])) : Math.max(...(args as number[]));
        }
      }
      return null;
    }
  }
}

// Half away from zero, like the server's MidpointRounding.AwayFromZero.
function roundTo(x: number, places: number) {
  const f = 10 ** places;
  return (Math.sign(x) * Math.round(Math.abs(x) * f + Number.EPSILON * f)) / f;
}

function fromAnswer(v: unknown): Val {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new DateVal(dayOf(s));
  if (s === "") return null;
  const n = Number(s);
  return Number.isNaN(n) ? null : n;
}

function localToday() {
  const d = new Date();
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
}

const asText = (v: Val) => (typeof v === "number" && Number.isFinite(v) ? String(roundTo(v, 2)) : "");

export const hasFormulas = (def: FormDefinition) =>
  def.sections.some((s) => s.fields.some((f) => f.formula || f.columns?.some((c) => c.formula)));

type Answers = Record<string, unknown>;

// Every calculated answer, as the text the inputs show: { fieldId: "42" } and { "table.0.col": "12.5" }.
export function computeAll(def: FormDefinition, values: Answers): Record<string, string> {
  const today = localToday();
  const fields = def.sections.flatMap((s) => s.fields);
  const byId = new Map(fields.map((f) => [f.id, f]));
  const out: Record<string, string> = {};
  const cache = new Map<string, Val>();
  const busy = new Set<string>();
  const parsed = new Map<string, Node | null>();
  const tree = (formula: string) => {
    if (!parsed.has(formula)) {
      try {
        parsed.set(formula, parse(formula));
      } catch {
        parsed.set(formula, null);
      }
    }
    return parsed.get(formula)!;
  };

  const rowsOf = (t: FormField) => (Array.isArray(values[t.id]) ? (values[t.id] as Answers[]) : []);

  const cell = (t: FormField, i: number, colId: string, cells: Map<string, Val>, rowBusy: Set<string>): Val => {
    if (cells.has(colId)) return cells.get(colId)!;
    const col = t.columns?.find((c) => c.id === colId);
    if (!col) return field(colId);
    let v: Val;
    if (!col.formula) v = fromAnswer(rowsOf(t)[i]?.[colId]);
    else if (rowBusy.has(colId)) v = null;
    else {
      rowBusy.add(colId);
      const node = tree(col.formula);
      v = node ? clean(evaluate(node, (n) => cell(t, i, n, cells, rowBusy), column, today)) : null;
    }
    cells.set(colId, v);
    return v;
  };

  const column = (tableId: string, colId: string): Val[] => {
    const t = byId.get(tableId);
    if (!t) return [];
    return rowsOf(t).map((_, i) => cell(t, i, colId, new Map(), new Set()));
  };

  function field(id: string): Val {
    if (cache.has(id)) return cache.get(id)!;
    const f = byId.get(id);
    if (!f) return null;
    let v: Val;
    if (!f.formula) v = fromAnswer(values[id]);
    else if (busy.has(id)) v = null;
    else {
      busy.add(id);
      const node = tree(f.formula);
      v = node ? clean(evaluate(node, field, column, today)) : null;
    }
    cache.set(id, v);
    return v;
  }

  for (const t of fields) {
    if (!t.columns?.some((c) => c.formula)) continue;
    rowsOf(t).forEach((_, i) => {
      const cells = new Map<string, Val>();
      for (const c of t.columns!) if (c.formula) out[`${t.id}.${i}.${c.id}`] = asText(cell(t, i, c.id, cells, new Set()));
    });
  }
  for (const f of fields) if (f.formula) out[f.id] = asText(field(f.id));
  return out;
}

const clean = (v: Val): Val => (typeof v === "number" ? (Number.isFinite(v) ? roundTo(v, 2) : null) : v);
