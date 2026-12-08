"use client";

import { useState } from "react";
import { Check, PencilLine } from "lucide-react";
import { checkFormula } from "@/lib/formula";
import { RECIPES, read, recipeByKey, withRounding, type SlotKind } from "@/lib/formula-recipes";
import { useEditor } from "@/lib/editor-store";
import { Input, Label, NativeSelect } from "@/components/ui/inputs";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Choice = { name: string; label: string };

const ROUNDING = [
  { value: "", label: "Don't round" },
  { value: "0", label: "Whole number" },
  { value: "1", label: "1 decimal place" },
  { value: "2", label: "2 decimal places" },
];

// Rounding that suits each recipe when someone first picks it.
const DEFAULT_DECIMALS: Record<string, number | null> = {
  change_pct: 1,
  percent_of: 1,
  divide: 2,
  average: 2,
};

// Shown for a calculated field or column. Most people pick a recipe ("Change in %") and the answers
// it uses from lists; "Write my own formula" is there for anything the recipes don't cover.
export function FormulaBuilder({
  id,
  fieldId,
  columnId,
  value,
  compact,
  onChange,
}: {
  id: string;
  fieldId: string;
  columnId?: string;
  value: string;
  compact?: boolean;
  onChange: (formula: string) => void;
}) {
  const def = useEditor((s) => s.definition)!;
  const fields = def.sections.flatMap((s) => s.fields);
  const table = columnId ? fields.find((x) => x.id === fieldId) : undefined;

  // The answers a formula can use. In a table, the row's other columns come first.
  const choices: Record<SlotKind, Choice[]> = {
    number: [
      ...(table?.columns ?? []).filter((c) => c.id !== columnId && c.type === "number").map((c) => ({ name: c.id, label: `${c.label} (this row)` })),
      ...fields.filter((x) => x.id !== fieldId && x.type === "number").map((x) => ({ name: x.id, label: x.label || x.id })),
    ],
    date: [
      ...(table?.columns ?? []).filter((c) => c.id !== columnId && c.type === "date").map((c) => ({ name: c.id, label: `${c.label} (this row)` })),
      ...fields.filter((x) => x.id !== fieldId && x.type === "date").map((x) => ({ name: x.id, label: x.label || x.id })),
    ],
    table_column: fields
      .filter((x) => x.columns?.length && !(columnId && x.id === fieldId))
      .flatMap((x) =>
        x
          .columns!.filter((c) => c.type === "number")
          .map((c) => ({
            name: `${x.id}.${c.id}`,
            label: `${c.label} in ${x.label || x.id}`,
          })),
      ),
  };

  const known = read(value);
  const [mode, setMode] = useState<string>(value && !known ? "custom" : (known?.key ?? ""));
  const [names, setNames] = useState<string[]>(known?.names ?? []);
  const [decimals, setDecimals] = useState<number | null>(known?.decimals ?? null);
  const [text, setText] = useState(value);
  const recipe = recipeByKey(mode);

  function emit(nextNames: string[], nextDecimals: number | null, key = mode) {
    const r = recipeByKey(key);
    if (!r) return;
    const complete = r.many ? nextNames.filter(Boolean).length >= 2 : r.slots.every((_, i) => nextNames[i]);
    const formula = complete ? withRounding(r.build(r.many ? nextNames.filter(Boolean) : nextNames), nextDecimals) : "";
    setText(formula);
    onChange(formula);
  }

  function pickRecipe(key: string) {
    if (key === "custom") {
      setMode("custom");
      return;
    }
    const r = recipeByKey(key);
    setMode(key);
    if (!r) return;
    const d = DEFAULT_DECIMALS[key] ?? null;
    const guessed = r.many ? [] : r.slots.map((s, i) => guess(choices[s.kind], s.label, i, r.slots.length));
    setNames(guessed);
    setDecimals(d);
    emit(guessed, d, key);
  }

  const problem =
    mode === "custom" && text.trim()
      ? checkFormula(
          text,
          new Set([...fields.map((x) => x.id), ...(table?.columns ?? []).map((c) => c.id)]),
          new Set(fields.flatMap((x) => (x.columns ?? []).map((c) => `${x.id}.${c.id}`))),
        )
      : null;
  const missing = recipe && !text ? (recipe.many ? "Pick at least two answers." : "Pick an answer for each box.") : null;

  return (
    <div className={cn("space-y-3", !compact && "rounded-[var(--radius-control)] border border-rule bg-surface-2/50 p-3")}>
      <div className="space-y-1.5">
        <Label htmlFor={id}>What to work out</Label>
        <NativeSelect id={id} value={mode} onChange={(e) => pickRecipe(e.target.value)} className={cn(compact && "h-8 text-[13px]")}>
          <option value="" disabled>
            Choose a calculation
          </option>
          {RECIPES.map((r) => (
            <option key={r.key} value={r.key} disabled={!r.slots.every((s) => choices[s.kind].length >= (r.many ? 2 : 1))}>
              {r.label}
            </option>
          ))}
          <option value="custom">Write my own formula</option>
        </NativeSelect>
        {recipe && <p className="text-[12px] text-ink-3">{recipe.hint}</p>}
      </div>

      {recipe && !recipe.many && (
        <div className={cn("grid gap-2", recipe.slots.length > 1 && "sm:grid-cols-2")}>
          {recipe.slots.map((slot, i) => (
            <div key={slot.label} className="space-y-1.5">
              <Label htmlFor={`${id}-slot-${i}`} className="text-[12px]">
                {slot.label}
              </Label>
              <NativeSelect
                id={`${id}-slot-${i}`}
                value={names[i] ?? ""}
                onChange={(e) => {
                  const next = [...names];
                  next[i] = e.target.value;
                  setNames(next);
                  emit(next, decimals);
                }}
                className="h-9 text-[13px]"
              >
                <option value="">Choose…</option>
                {choices[slot.kind].map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
          ))}
        </div>
      )}

      {recipe?.many && (
        <fieldset className="space-y-1.5">
          <legend className="mb-1.5 text-[12px] font-medium">{recipe.slots[0].label}</legend>
          <div className="flex flex-wrap gap-1.5">
            {choices.number.map((c) => {
              const on = names.includes(c.name);
              return (
                <button
                  key={c.name}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    const next = on ? names.filter((n) => n !== c.name) : [...names, c.name];
                    setNames(next);
                    emit(next, decimals);
                  }}
                  className={cn(
                    "flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] transition-colors",
                    on ? "border-primary bg-primary-tint text-ink" : "border-rule text-ink-2 hover:border-rule-strong hover:text-ink",
                  )}
                >
                  {on && <Check className="size-3.5 text-primary" />}
                  {c.label}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {recipe && (
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-round`} className="block text-[12px]">
            Round the result
          </Label>
          <NativeSelect
            id={`${id}-round`}
            value={decimals === null ? "" : String(decimals)}
            onChange={(e) => {
              const d = e.target.value === "" ? null : Number(e.target.value);
              setDecimals(d);
              emit(names, d);
            }}
            className="h-9 w-48 text-[13px]"
          >
            {ROUNDING.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}

      {mode === "custom" && (
        <div className="space-y-2">
          <Input
            aria-label="Formula"
            value={text}
            placeholder={columnId ? "actual - target" : "years(date_of_birth, today())"}
            spellCheck={false}
            autoFocus={!text}
            onChange={(e) => {
              setText(e.target.value);
              onChange(e.target.value.trim() ? e.target.value : "");
            }}
            aria-invalid={!!problem || undefined}
            className={cn("font-mono text-[13px]", compact && "h-8")}
          />
          {problem ? (
            <p className="text-[12px] text-danger">{problem}</p>
          ) : (
            <p className="text-[12px] text-ink-3">
              Use + - * / and brackets, and today(), years(a, b), days(a, b), round(x, 1), min, max or sum(table.column). Tap a name to add it.
            </p>
          )}
          <div className="flex flex-wrap gap-1">
            {[
              ...choices.number,
              ...choices.date,
              ...choices.table_column.map((c) => ({
                name: `sum(${c.name})`,
                label: `Total of ${c.label}`,
              })),
            ]
              .slice(0, 16)
              .map((u) => (
                <button
                  key={u.name}
                  type="button"
                  title={u.label}
                  onClick={() => {
                    const next = `${text}${text && !/[\s(+\-*/,]$/.test(text) ? " " : ""}${u.name}`;
                    setText(next);
                    onChange(next);
                  }}
                  className="rounded-md border border-rule px-1.5 py-0.5 font-mono text-[11px] text-ink-2 hover:border-rule-strong hover:text-ink"
                >
                  {u.name}
                </button>
              ))}
          </div>
        </div>
      )}

      {recipe && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
          {missing ? (
            <span className="text-ink-3">{missing}</span>
          ) : (
            <>
              <span className="text-ink-3">Formula:</span>
              <code className="min-w-0 rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] break-all text-ink-2">{text}</code>
            </>
          )}
          <Button variant="ghost" size="sm" className="h-7 px-2 text-[12px]" onClick={() => setMode("custom")}>
            <PencilLine />
            Edit it yourself
          </Button>
        </div>
      )}
    </div>
  );
}

// A first guess for a slot, so the common cases need no picking: "From" takes a target or plan,
// "To" an actual, a date of birth slot takes the date of birth. Otherwise, when there are exactly
// as many answers as slots, they go in order.
function guess(options: Choice[], slotLabel: string, index: number, slotCount: number) {
  const hints: [RegExp, RegExp][] = [
    [/^from \(target/i, /target|plan|budget|baseline|before|previous|forecast/i],
    [/^to \(actual/i, /actual|after|current|achieved|result/i],
    [/^date of birth/i, /birth|dob/i],
  ];
  for (const [slot, answer] of hints) if (slot.test(slotLabel)) return options.find((o) => answer.test(o.label) || answer.test(o.name))?.name ?? "";
  return options.length === slotCount ? options[index].name : "";
}
