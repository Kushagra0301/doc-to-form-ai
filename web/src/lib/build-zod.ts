import { z } from "zod";
import type { FormDefinition, FormField, TableColumn } from "./form-schema";
import { richToText } from "./rich-text";

// Turns a form definition into a Zod schema, so the browser checks the same rules the API checks
// in FormValidator.ValidateSubmission. Values are kept as strings while editing (inputs give strings)
// and converted to numbers and booleans in toSubmission().

export type Row = Record<string, string | boolean>;
export type FormValues = Record<string, string | boolean | string[] | Row[]>;

const isBlank = (v: unknown) => v === undefined || v === null || (typeof v === "string" && v.trim() === "");

// "today" or "YYYY-MM-DD" -> "YYYY-MM-DD" in the person's own time zone, or null.
export function dateLimit(limit?: string | null) {
  if (!limit) return null;
  if (limit.trim().toLowerCase() === "today") {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(limit.trim()) ? limit.trim() : null;
}

function describeDate(limit: string) {
  if (limit.trim().toLowerCase() === "today") return "today";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(new Date(limit));
}

// The question's label inside a sentence: "Choose an option for X." A label that is itself a
// question or ends with a colon loses that mark, so messages don't end in "?." or ":.".
function labelOf(f: FormField) {
  return f.label?.trim().replace(/[?.!:]+$/, "") || "This field";
}

// The server refuses longer answers (FormValidator.MaxAnswerChars).
const MAX_ANSWER_CHARS = 20_000;

export function isPhone(s: string) {
  const digits = s.replace(/\D/g, "").length;
  return /^\+?[0-9 ()\-.]+$/.test(s.trim()) && digits >= 7 && digits <= 15;
}

function cellSchema(col: TableColumn) {
  if (col.type === "checkbox") return z.boolean().optional();
  if (col.type === "static") return z.any().optional();
  if (col.required) return z.string({ error: `${col.label} is required.` }).trim().min(1, `${col.label} is required.`);
  return z.string().optional();
}

function fieldSchema(f: FormField): z.ZodType | null {
  const v = f.validation ?? {};
  const required = f.required;
  // Messages set in the editor win: one for a missing answer, one for an answer that breaks a check.
  const msg = (fallback: string) => v.message || fallback;
  const req = (fallback: string) => f.requiredMessage || fallback;

  switch (f.type) {
    case "static_text":
      return null;

    case "checkbox":
      return required ? z.literal(true, { error: req(`${labelOf(f)} must be ticked.`) }) : z.boolean();

    case "checkbox_group":
    case "checklist": {
      const total = f.options?.length ?? 0;
      const rule = f.type === "checklist" ? v.checklistRule : null;
      const counted = f.type === "checkbox_group";
      return z.array(z.string()).superRefine((arr, ctx) => {
        // A "none" checklist is answered correctly by ticking nothing, so it is never "missing".
        if (required && arr.length === 0 && rule !== "none") {
          ctx.addIssue({ code: "custom", message: req(rule === "all" ? msg(`Tick every item in ${labelOf(f)}.`) : `Select at least one option in ${labelOf(f)}.`) });
          return;
        }
        if (rule === "all" && arr.length > 0 && arr.length !== total)
          ctx.addIssue({ code: "custom", message: msg(`All items in ${labelOf(f)} must be met.`) });
        if (rule === "none" && arr.length > 0) ctx.addIssue({ code: "custom", message: msg(`No item in ${labelOf(f)} may apply.`) });
        if (rule === "any" && arr.length === 0 && required) ctx.addIssue({ code: "custom", message: msg(`Select at least one item in ${labelOf(f)}.`) });
        if (counted && arr.length > 0 && v.minSelected != null && arr.length < v.minSelected)
          ctx.addIssue({ code: "custom", message: msg(`Tick at least ${v.minSelected} in ${labelOf(f)}.`) });
        if (counted && v.maxSelected != null && arr.length > v.maxSelected)
          ctx.addIssue({ code: "custom", message: msg(`Tick at most ${v.maxSelected} in ${labelOf(f)}.`) });
      });
    }

    case "table":
    case "repeating_table": {
      const row = z.object(Object.fromEntries((f.columns ?? []).map((c) => [c.id, cellSchema(c)]))).passthrough();
      const arr = z.array(row);
      if (required && f.type === "repeating_table") {
        // A row left completely empty isn't an answer, so it doesn't count towards "at least one".
        return arr.refine((rows) => rows.some((r) => rowAnswered(f, r)), { message: req(`Add at least one row to ${labelOf(f)}.`) });
      }
      return arr;
    }

    case "number":
      return z.string().superRefine((s, ctx) => {
        if (isBlank(s)) {
          if (required) ctx.addIssue({ code: "custom", message: req(`${labelOf(f)} is required.`) });
          return;
        }
        const n = Number(s);
        if (Number.isNaN(n)) return ctx.addIssue({ code: "custom", message: msg(`${labelOf(f)} must be a number.`) });
        const unit = v.unit ? ` ${v.unit}` : "";
        if (v.min != null && n < v.min) ctx.addIssue({ code: "custom", message: msg(`${labelOf(f)} must be at least ${v.min}${unit}.`) });
        if (v.max != null && n > v.max) ctx.addIssue({ code: "custom", message: msg(`${labelOf(f)} must be at most ${v.max}${unit}.`) });
        if (v.wholeNumber && !Number.isInteger(n)) ctx.addIssue({ code: "custom", message: msg(`${labelOf(f)} must be a whole number.`) });
      });

    case "date":
      return z.string().superRefine((s, ctx) => {
        if (isBlank(s)) {
          if (required) ctx.addIssue({ code: "custom", message: req(`${labelOf(f)} is required.`) });
          return;
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return ctx.addIssue({ code: "custom", message: msg(`Enter a full date for ${labelOf(f)}.`) });
        const min = dateLimit(v.minDate);
        const max = dateLimit(v.maxDate);
        if (min && s < min) ctx.addIssue({ code: "custom", message: msg(`${labelOf(f)} can't be before ${describeDate(v.minDate!)}.`) });
        if (max && s > max) ctx.addIssue({ code: "custom", message: msg(`${labelOf(f)} can't be after ${describeDate(v.maxDate!)}.`) });
      });

    default:
      // Every other control holds a string: text, long text, email, phone, date, dropdown, radio, signature.
      return z.string().superRefine((raw, ctx) => {
        // Rich text is checked on its words, not its HTML.
        const s = f.type === "rich_text" ? richToText(raw) : raw;
        if (isBlank(s)) {
          if (required)
            ctx.addIssue({
              code: "custom",
              message: req(
                f.type === "signature" ? `Sign ${labelOf(f)}.` : f.type === "dropdown" || f.type === "radio" ? `Choose an option for ${labelOf(f)}.` : `${labelOf(f)} is required.`,
              ),
            });
          return;
        }
        if (f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) ctx.addIssue({ code: "custom", message: msg("Enter an email address like name@example.com.") });
        // A phone number without its own format still needs to look like one: 7 to 15 digits.
        if (f.type === "phone" && !v.pattern && !isPhone(s)) ctx.addIssue({ code: "custom", message: msg("Enter a phone number with 7 to 15 digits.") });
        if (f.type !== "signature" && raw.length > MAX_ANSWER_CHARS) ctx.addIssue({ code: "custom", message: msg(`Use at most ${MAX_ANSWER_CHARS.toLocaleString("en-IN")} characters.`) });
        if (v.minLength != null && s.length < v.minLength) ctx.addIssue({ code: "custom", message: msg(`Use at least ${v.minLength} characters.`) });
        if (v.maxLength != null && s.length > v.maxLength) ctx.addIssue({ code: "custom", message: msg(`Use at most ${v.maxLength} characters.`) });
        if (v.pattern) {
          try {
            if (!new RegExp(v.pattern).test(s)) ctx.addIssue({ code: "custom", message: msg(`${labelOf(f)} has the wrong format.`) });
          } catch {
            // An invalid pattern is reported in the editor, not to the person filling in the form.
          }
        }
      });
  }
}

export function buildSchema(def: FormDefinition) {
  const shape: Record<string, z.ZodType> = {};
  for (const f of def.sections.flatMap((s) => s.fields)) {
    const s = fieldSchema(f);
    if (s) shape[f.id] = s;
  }
  return z.object(shape);
}

// Starting values: the AI's defaultValue where there is one, otherwise empty.
export function defaultValues(def: FormDefinition): FormValues {
  const values: FormValues = {};
  for (const f of def.sections.flatMap((s) => s.fields)) {
    const d = f.defaultValue ?? "";
    switch (f.type) {
      case "static_text":
        break;
      case "checkbox":
        values[f.id] = d === "true";
        break;
      case "checkbox_group":
      case "checklist":
        values[f.id] = d ? d.split(",").map((x) => x.trim()).filter(Boolean) : [];
        break;
      case "table":
        values[f.id] = (f.fixedRows ?? []).map((label) => emptyRow(f.columns ?? [], label));
        break;
      case "repeating_table":
        values[f.id] = [];
        break;
      default:
        values[f.id] = d;
    }
  }
  return values;
}

const rowAnswered = (f: FormField, r: Record<string, unknown>) =>
  (f.columns ?? []).some((c) => c.type !== "static" && !c.formula && !isBlank(r[c.id]) && r[c.id] !== false);

// A table where every column is copied from the document has nothing to fill in.
export const hasInputs = (f: FormField) =>
  f.type !== "static_text" && ((f.type !== "table" && f.type !== "repeating_table") || (f.columns ?? []).some((c) => c.type !== "static" && !c.formula));

// Whether a question counts as done for the progress counts: a checklist only once its rule is
// met, a table only once a cell has been filled in.
export function isAnswered(f: FormField, v: unknown): boolean {
  if (v === undefined || v === null || v === false) return false;
  if (typeof v === "string") return v.trim() !== "";
  if (!Array.isArray(v)) return true;
  if (f.type === "table" || f.type === "repeating_table") return v.some((r) => rowAnswered(f, r as Record<string, unknown>));
  if (f.type === "checklist") {
    const rule = f.validation?.checklistRule;
    if (rule === "none") return v.length === 0;
    if (rule === "all") return v.length === (f.options?.length ?? 0);
  }
  if (f.type === "checkbox_group" && f.validation?.minSelected != null) return v.length >= f.validation.minSelected;
  return v.length > 0;
}

export function emptyRow(columns: TableColumn[], rowLabel?: string): Row {
  const row: Row = rowLabel ? { _row: rowLabel } : {};
  for (const c of columns) if (c.type !== "static") row[c.id] = c.type === "checkbox" ? false : "";
  return row;
}

// Converts the strings the inputs hold into the JSON the API expects (numbers as numbers).
export function toSubmission(def: FormDefinition, values: FormValues) {
  const out: Record<string, unknown> = {};
  for (const f of def.sections.flatMap((s) => s.fields)) {
    if (f.type === "static_text") continue;
    const v = values[f.id];
    if (f.type === "number") out[f.id] = isBlank(v) ? null : Number(v);
    else out[f.id] = v ?? null;
  }
  return out;
}
