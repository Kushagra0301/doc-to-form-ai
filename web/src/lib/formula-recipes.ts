// Ready-made formulas for the editor, so nobody has to type one. Each recipe has slots that are
// filled by picking answers from a list, and turns them into the same formula language as
// lib/formula.ts. read() goes the other way: it recognises a formula a recipe (or the AI) wrote,
// so an existing calculated field opens on the right recipe with its answers picked.

export type SlotKind = "number" | "date" | "table_column";

export type Recipe = {
  key: string;
  label: string;
  /** One line that says what the result is, using the slot labels. */
  hint: string;
  slots: { label: string; kind: SlotKind }[];
  /** Add up and Average take two or more numbers instead of fixed slots. */
  many?: boolean;
  build: (names: string[]) => string;
};

export const RECIPES: Recipe[] = [
  {
    key: "add",
    label: "Add up",
    hint: "The total of the answers you pick.",
    slots: [{ label: "Answers to add", kind: "number" }],
    many: true,
    build: (n) => n.join(" + "),
  },
  {
    key: "subtract",
    label: "Subtract",
    hint: "The first answer minus the second.",
    slots: [
      { label: "Start with", kind: "number" },
      { label: "Take away", kind: "number" },
    ],
    build: ([a, b]) => `${a} - ${b}`,
  },
  {
    key: "multiply",
    label: "Multiply",
    hint: "One answer times another, like quantity × price.",
    slots: [
      { label: "Multiply", kind: "number" },
      { label: "By", kind: "number" },
    ],
    build: ([a, b]) => `${a} * ${b}`,
  },
  {
    key: "divide",
    label: "Divide",
    hint: "One answer divided by another.",
    slots: [
      { label: "Divide", kind: "number" },
      { label: "By", kind: "number" },
    ],
    build: ([a, b]) => `${a} / ${b}`,
  },
  {
    key: "average",
    label: "Average",
    hint: "The average of the answers you pick.",
    slots: [{ label: "Answers to average", kind: "number" }],
    many: true,
    build: (n) => `(${n.join(" + ")}) / ${n.length}`,
  },
  {
    key: "change_pct",
    label: "Change in %",
    hint: "How far the second answer is above or below the first, in %. Variance against a target is this.",
    slots: [
      { label: "From (target, before)", kind: "number" },
      { label: "To (actual, after)", kind: "number" },
    ],
    build: ([a, b]) => `(${b} - ${a}) / ${a} * 100`,
  },
  {
    key: "percent_of",
    label: "Percentage of",
    hint: "The first answer as a percentage of the second.",
    slots: [
      { label: "Part", kind: "number" },
      { label: "Of the whole", kind: "number" },
    ],
    build: ([a, b]) => `${a} / ${b} * 100`,
  },
  {
    key: "column_total",
    label: "Total of a table column",
    hint: "Adds up one column across every row of a table.",
    slots: [{ label: "Column", kind: "table_column" }],
    build: ([c]) => `sum(${c})`,
  },
  {
    key: "age",
    label: "Age from a date of birth",
    hint: "Whole years from the date to today.",
    slots: [{ label: "Date of birth", kind: "date" }],
    build: ([d]) => `years(${d}, today())`,
  },
  {
    key: "years_between",
    label: "Years between two dates",
    hint: "Whole years from the first date to the second.",
    slots: [
      { label: "From", kind: "date" },
      { label: "To", kind: "date" },
    ],
    build: ([a, b]) => `years(${a}, ${b})`,
  },
  {
    key: "days_between",
    label: "Days between two dates",
    hint: "Days from the first date to the second.",
    slots: [
      { label: "From", kind: "date" },
      { label: "To", kind: "date" },
    ],
    build: ([a, b]) => `days(${a}, ${b})`,
  },
  {
    key: "days_since",
    label: "Days since a date",
    hint: "Days from the date to today.",
    slots: [{ label: "Date", kind: "date" }],
    build: ([d]) => `days(${d}, today())`,
  },
];

export const recipeByKey = (key: string) => RECIPES.find((r) => r.key === key);

/** Wraps a formula in round(…, n) when n is set. */
export function withRounding(formula: string, decimals: number | null) {
  return decimals === null ? formula : `round(${formula}, ${decimals})`;
}

const squash = (s: string) => s.replace(/\s+/g, "");
const NAME = String.raw`[A-Za-z_][A-Za-z0-9_]*`;
const COL = String.raw`${NAME}\.${NAME}`;

/**
 * Recognises a formula: which recipe, which answers, and any rounding around it.
 * Returns null for anything else, which the editor shows as a custom formula.
 */
export function read(formula: string): { key: string; names: string[]; decimals: number | null } | null {
  let text = squash(formula);
  if (!text) return null;
  let decimals: number | null = null;
  const round = text.match(/^round\((.*),(\d)\)$/);
  if (round) {
    text = round[1];
    decimals = Number(round[2]);
  }
  const m = (re: string) => text.match(new RegExp(`^${re}$`));
  let x: RegExpMatchArray | null;
  const found = (key: string, names: string[]) => ({ key, names, decimals });

  if ((x = m(String.raw`sum\((${COL})\)`))) return found("column_total", [x[1]]);
  if ((x = m(String.raw`years\((${NAME}),today\(\)\)`))) return found("age", [x[1]]);
  if ((x = m(String.raw`days\((${NAME}),today\(\)\)`))) return found("days_since", [x[1]]);
  if ((x = m(String.raw`years\((${NAME}),(${NAME})\)`))) return found("years_between", [x[1], x[2]]);
  if ((x = m(String.raw`days\((${NAME}),(${NAME})\)`))) return found("days_between", [x[1], x[2]]);
  if ((x = m(String.raw`\((${NAME})-(${NAME})\)/(${NAME})\*100`)) && x[2] === x[3]) return found("change_pct", [x[2], x[1]]);
  if ((x = m(String.raw`(${NAME})/(${NAME})\*100`))) return found("percent_of", [x[1], x[2]]);
  if ((x = m(String.raw`\((${NAME}(?:\+${NAME})+)\)/(\d+)`))) {
    const names = x[1].split("+");
    if (names.length === Number(x[2])) return found("average", names);
  }
  if ((x = m(String.raw`${NAME}(?:\+${NAME})+`))) return found("add", text.split("+"));
  if ((x = m(String.raw`(${NAME})([-*/])(${NAME})`))) return found({ "-": "subtract", "*": "multiply", "/": "divide" }[x[2]]!, [x[1], x[3]]);
  return null;
}
