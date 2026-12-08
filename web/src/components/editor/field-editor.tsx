"use client";

import { useState } from "react";
import { ArrowUp, Calculator, ChevronDown, FileSearch, Plus, Trash2, X } from "lucide-react";
import { checkFormula } from "@/lib/formula";
import { CONTROL_GROUPS, CONTROLS } from "@/lib/controls";
import { FIELD_TYPES, COLUMN_TYPES, type ColumnType, type FieldType, type FormField, type ValidationIssue } from "@/lib/form-schema";
import { findField, slug, useEditor } from "@/lib/editor-store";
import { Input, Label, NativeSelect, Switch, Textarea } from "@/components/ui/inputs";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const COLUMN_LABELS: Record<ColumnType, string> = {
  text: "Text",
  textarea: "Long text",
  number: "Number",
  date: "Date",
  dropdown: "Dropdown",
  checkbox: "Checkbox",
  static: "Read-only",
};

function Row({ label, htmlFor, hint, children, className }: { label: string; htmlFor?: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-[12px] text-ink-3">{hint}</p>}
    </div>
  );
}

const num = (v: string) => (v.trim() === "" || Number.isNaN(Number(v)) ? null : Number(v));

// Opens in place under the selected field. The everyday settings come first, then every rule
// that applies to this answer type. Example text and a default answer wait behind "More settings".
export function FieldEditor({
  field: f,
  issues,
  onShowSource,
  onDone,
}: {
  field: FormField;
  issues: ValidationIssue[];
  onShowSource: (ref: string) => void;
  onDone: () => void;
}) {
  const update = useEditor((s) => s.update);
  const [more, setMore] = useState(false);
  const info = CONTROLS[f.type];
  const id = (name: string) => `${f.id}-${name}`;

  const edit = (fn: (x: FormField) => void) =>
    update((d) => {
      const found = findField(d, f.id);
      if (found) fn(found.field);
    });
  const editValidation = (fn: (v: NonNullable<FormField["validation"]>) => void) =>
    edit((x) => {
      x.validation ??= {};
      fn(x.validation);
    });

  // Switching type adds what the new type needs but keeps the rest, so switching back loses nothing.
  function changeType(type: FieldType) {
    edit((x) => {
      x.type = type;
      const t = CONTROLS[type];
      if (t.hasOptions && !x.options?.length)
        x.options = [
          { value: "option_1", label: "Option 1" },
          { value: "option_2", label: "Option 2" },
        ];
      if (t.hasColumns && !x.columns?.length) x.columns = [{ id: "column_1", label: "Column 1", type: "text", required: false }];
      if (type === "table" && !x.fixedRows?.length) x.fixedRows = ["Row 1", "Row 2"];
      if (type === "static_text" && !x.content) x.content = x.label;
      if (type === "checklist") {
        x.validation ??= {};
        x.validation.checklistRule ??= "all";
      }
    });
  }

  const hasRules = info.hasRange || info.hasLength || info.hasPattern || info.hasChecklistRule || info.hasDateRange || info.hasSelectionCount;
  const hasMore = info.hasPlaceholder || (!info.isStatic && !info.hasColumns && f.type !== "signature");
  const v = f.validation ?? {};

  return (
    <div className="space-y-4 px-3 pt-2 pb-3">
      {issues.length > 0 && (
        <ul className="space-y-1 rounded-[var(--radius-control)] bg-danger-tint px-3 py-2 text-[13px] text-danger">
          {issues.map((i) => (
            <li key={i.path + i.message}>{i.message}</li>
          ))}
        </ul>
      )}

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
        {info.isStatic ? (
          <Row label="Text to show" htmlFor={id("content")}>
            <Textarea id={id("content")} rows={4} value={f.content ?? ""} onChange={(e) => edit((x) => void (x.content = e.target.value))} />
          </Row>
        ) : (
          <Row label="Question" htmlFor={id("label")}>
            <Input id={id("label")} autoFocus value={f.label} onChange={(e) => edit((x) => void (x.label = e.target.value))} />
          </Row>
        )}
        <Row label="Answer type" htmlFor={id("type")}>
          <NativeSelect id={id("type")} value={f.type} onChange={(e) => changeType(e.target.value as FieldType)}>
            {CONTROL_GROUPS.map((g) => (
              <optgroup key={g} label={g}>
                {FIELD_TYPES.filter((t) => CONTROLS[t].group === g).map((t) => (
                  <option key={t} value={t}>
                    {CONTROLS[t].label}
                  </option>
                ))}
              </optgroup>
            ))}
          </NativeSelect>
        </Row>
      </div>

      {!info.isStatic && (
        <>
          <Row label="Help text" htmlFor={id("desc")}>
            <Input
              id={id("desc")}
              value={f.description ?? ""}
              placeholder="Optional. Shown under the question."
              onChange={(e) => edit((x) => void (x.description = e.target.value || null))}
            />
          </Row>
          {!f.formula && (
            <label className="flex w-fit items-center gap-3 text-[13px] font-medium">
              <Switch checked={f.required} onCheckedChange={(v) => edit((x) => void (x.required = v))} />
              Required
            </label>
          )}
        </>
      )}

      {f.type === "number" && (
        <FormulaBox
          id={id("formula")}
          fieldId={f.id}
          value={f.formula}
          example="years(date_of_birth, today())"
          onChange={(formula) =>
            edit((x) => {
              x.formula = formula;
              if (formula !== null) x.required = false;
            })
          }
        />
      )}

      {info.hasOptions && (
        <Row label="Choices">
          <OptionsEditor options={f.options ?? []} onChange={(fn) => edit((x) => fn((x.options ??= [])))} />
        </Row>
      )}

      {info.hasColumns && (
        <Row label="Columns">
          <ColumnsEditor field={f} edit={edit} />
        </Row>
      )}

      {info.hasFixedRows && (
        <Row label="Rows, one per line" htmlFor={id("rows")} hint="These rows are fixed. People fill in the cells.">
          <Textarea
            id={id("rows")}
            rows={4}
            value={(f.fixedRows ?? []).join("\n")}
            onChange={(e) => edit((x) => void (x.fixedRows = e.target.value.split("\n")))}
            onBlur={() => edit((x) => void (x.fixedRows = (x.fixedRows ?? []).map((r) => r.trim()).filter(Boolean)))}
          />
        </Row>
      )}

      {hasRules && (
        <fieldset className="space-y-3 rounded-[var(--radius-control)] border border-rule p-3">
          <legend className="px-1 text-[13px] font-medium">Rules for the answer</legend>
          {info.hasChecklistRule && (
            <Row label="Which items must be ticked" htmlFor={id("rule")}>
              <NativeSelect
                id={id("rule")}
                value={v.checklistRule ?? ""}
                onChange={(e) => editValidation((x) => void (x.checklistRule = (e.target.value || null) as never))}
              >
                <option value="">No rule</option>
                <option value="all">All of them (inclusion criteria)</option>
                <option value="none">None of them (exclusion criteria)</option>
                <option value="any">At least one</option>
              </NativeSelect>
            </Row>
          )}
          {info.hasSelectionCount && (
            <div className="grid grid-cols-2 gap-2">
              <Row label="Tick at least" htmlFor={id("mins")}>
                <Input id={id("mins")} type="number" min={0} value={v.minSelected ?? ""} onChange={(e) => editValidation((x) => void (x.minSelected = num(e.target.value)))} />
              </Row>
              <Row label="Tick at most" htmlFor={id("maxs")}>
                <Input id={id("maxs")} type="number" min={0} value={v.maxSelected ?? ""} onChange={(e) => editValidation((x) => void (x.maxSelected = num(e.target.value)))} />
              </Row>
            </div>
          )}
          {info.hasRange && (
            <>
              <div className="grid grid-cols-3 gap-2">
                <Row label="Lowest" htmlFor={id("min")}>
                  <Input id={id("min")} type="number" value={v.min ?? ""} onChange={(e) => editValidation((x) => void (x.min = num(e.target.value)))} />
                </Row>
                <Row label="Highest" htmlFor={id("max")}>
                  <Input id={id("max")} type="number" value={v.max ?? ""} onChange={(e) => editValidation((x) => void (x.max = num(e.target.value)))} />
                </Row>
                <Row label="Unit" htmlFor={id("unit")}>
                  <Input id={id("unit")} value={v.unit ?? ""} placeholder="kg" onChange={(e) => editValidation((x) => void (x.unit = e.target.value || null))} />
                </Row>
              </div>
              <label className="flex w-fit items-center gap-3 text-[13px]">
                <Switch checked={!!v.wholeNumber} onCheckedChange={(on) => editValidation((x) => void (x.wholeNumber = on || null))} />
                Whole numbers only
              </label>
            </>
          )}
          {info.hasDateRange && (
            <div className="grid gap-2 sm:grid-cols-2">
              <DateLimit label="Earliest date" id={id("mind")} value={v.minDate} onChange={(d) => editValidation((x) => void (x.minDate = d))} />
              <DateLimit label="Latest date" id={id("maxd")} value={v.maxDate} onChange={(d) => editValidation((x) => void (x.maxDate = d))} />
            </div>
          )}
          {info.hasLength && (
            <div className="grid grid-cols-2 gap-2">
              <Row label="Fewest characters" htmlFor={id("minl")}>
                <Input id={id("minl")} type="number" min={0} value={v.minLength ?? ""} onChange={(e) => editValidation((x) => void (x.minLength = num(e.target.value)))} />
              </Row>
              <Row label="Most characters" htmlFor={id("maxl")}>
                <Input id={id("maxl")} type="number" min={0} value={v.maxLength ?? ""} onChange={(e) => editValidation((x) => void (x.maxLength = num(e.target.value)))} />
              </Row>
            </div>
          )}
          {info.hasPattern && (
            <Row label="Format" htmlFor={id("pat")}>
              <PatternPicker id={id("pat")} value={v.pattern ?? ""} onChange={(p, message) => editValidation((x) => {
                x.pattern = p || null;
                if (message !== undefined) x.message = message;
              })} />
            </Row>
          )}
          <Row label="Message when the answer breaks a rule" htmlFor={id("msg")} hint="Optional. Say what to enter, for example “Use the format CTRI/YYYY/MM/NNNNNN.”">
            <Input id={id("msg")} value={v.message ?? ""} onChange={(e) => editValidation((x) => void (x.message = e.target.value || null))} />
          </Row>
        </fieldset>
      )}

      {hasMore && more && (
        <div className="space-y-4 border-t border-rule pt-4">
          {info.hasPlaceholder && (
            <Row label="Example text" htmlFor={id("ph")} hint="Shown inside the empty box, never as the question.">
              <Input id={id("ph")} value={f.placeholder ?? ""} onChange={(e) => edit((x) => void (x.placeholder = e.target.value || null))} />
            </Row>
          )}
          {!info.isStatic && !info.hasColumns && f.type !== "signature" && (
            <Row label="Default answer" htmlFor={id("def")} hint={info.hasOptions ? "Use the choice's value. Separate several with commas." : undefined}>
              <Input id={id("def")} value={f.defaultValue ?? ""} onChange={(e) => edit((x) => void (x.defaultValue = e.target.value || null))} />
            </Row>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        {hasMore && (
          <Button variant="ghost" size="sm" className="-ml-2" onClick={() => setMore((m) => !m)} aria-expanded={more}>
            <ChevronDown className={cn("transition-transform", more && "rotate-180")} />
            {more ? "Fewer settings" : "More settings"}
          </Button>
        )}
        {f.sourceRef && (
          <Button variant="ghost" size="sm" className="lg:hidden" onClick={() => onShowSource(f.sourceRef!)}>
            <FileSearch />
            See in document
          </Button>
        )}
        <Button size="sm" variant="secondary" className="ml-auto" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}

// A date limit is empty, "today", or a fixed "YYYY-MM-DD" date.
function DateLimit({ label, id, value, onChange }: { label: string; id: string; value?: string | null; onChange: (v: string | null) => void }) {
  const mode = !value ? "none" : value === "today" ? "today" : "date";
  return (
    <Row label={label} htmlFor={id}>
      <NativeSelect
        id={id}
        value={mode}
        onChange={(e) => onChange(e.target.value === "none" ? null : e.target.value === "today" ? "today" : new Date().toISOString().slice(0, 10))}
      >
        <option value="none">No limit</option>
        <option value="today">Today</option>
        <option value="date">A set date</option>
      </NativeSelect>
      {mode === "date" && (
        <Input aria-label={`${label}, set date`} type="date" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} />
      )}
    </Row>
  );
}

// Common formats, so nobody has to write a regular expression. "Custom" shows the raw pattern.
const FORMATS = [
  { key: "", label: "Any format", pattern: "", message: null },
  { key: "digits", label: "Digits only", pattern: "^[0-9]+$", message: "Use digits only." },
  { key: "letters", label: "Letters and spaces only", pattern: "^[A-Za-z .'-]+$", message: "Use letters and spaces only." },
  { key: "mobile_in", label: "Indian mobile number", pattern: "^(\\+91[ -]?)?[6-9]\\d{4} ?\\d{5}$", message: "Enter a 10-digit Indian mobile number, for example 98765 43210." },
  { key: "phone", label: "Phone number, any country", pattern: "^\\+?[0-9][0-9 ()-]{6,18}[0-9]$", message: "Enter a phone number with 8 to 15 digits." },
  { key: "pin", label: "Indian PIN code", pattern: "^[1-9][0-9]{5}$", message: "Enter a 6-digit PIN code." },
  { key: "pan", label: "PAN", pattern: "^[A-Z]{5}[0-9]{4}[A-Z]$", message: "Enter a PAN like ABCDE1234F." },
  { key: "url", label: "Web address", pattern: "^https?://\\S+$", message: "Enter a web address starting with http:// or https://." },
] as const;

function PatternPicker({ id, value, onChange }: { id: string; value: string; onChange: (pattern: string, message?: string | null) => void }) {
  const known = FORMATS.find((x) => x.pattern === value);
  const [custom, setCustom] = useState(!known);
  return (
    <div className="space-y-2">
      <NativeSelect
        id={id}
        value={custom ? "custom" : known?.key ?? ""}
        onChange={(e) => {
          if (e.target.value === "custom") return setCustom(true);
          setCustom(false);
          const fmt = FORMATS.find((x) => x.key === e.target.value)!;
          onChange(fmt.pattern, fmt.message);
        }}
      >
        {FORMATS.map((x) => (
          <option key={x.key} value={x.key}>
            {x.label}
          </option>
        ))}
        <option value="custom">Custom pattern</option>
      </NativeSelect>
      {custom && (
        <Input
          aria-label="Custom pattern"
          className="font-mono text-[12px]"
          placeholder="^[A-Z]{3}-[0-9]{4}$"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );
}

type Option = { value: string; label: string };

function OptionsEditor({ options, onChange }: { options: Option[]; onChange: (fn: (o: Option[]) => void) => void }) {
  return (
    <div className="space-y-1.5">
      {options.map((o, i) => (
        <div key={i} className="flex items-center gap-1">
          <Input
            aria-label={`Choice ${i + 1}`}
            value={o.label}
            onChange={(e) =>
              onChange((opts) => {
                const old = opts[i];
                // Keep the stored value in step with the label until someone saves answers against it.
                if (old.value === slug(old.label) || old.value.startsWith("option_")) old.value = slug(e.target.value);
                old.label = e.target.value;
              })
            }
          />
          <IconBtn label="Move choice up" disabled={i === 0} onClick={() => onChange((opts) => void opts.splice(i - 1, 0, opts.splice(i, 1)[0]))}>
            <ArrowUp />
          </IconBtn>
          <IconBtn label="Remove choice" danger onClick={() => onChange((opts) => void opts.splice(i, 1))}>
            <X />
          </IconBtn>
        </div>
      ))}
      <Button
        variant="ghost"
        size="sm"
        className="-ml-2"
        onClick={() =>
          onChange((opts) => {
            const n = opts.length + 1;
            opts.push({ value: `option_${n}`, label: `Option ${n}` });
          })
        }
      >
        <Plus />
        Add choice
      </Button>
    </div>
  );
}

function ColumnsEditor({ field: f, edit }: { field: FormField; edit: (fn: (x: FormField) => void) => void }) {
  const cols = f.columns ?? [];
  const editCols = (fn: (c: NonNullable<FormField["columns"]>) => void) => edit((x) => fn((x.columns ??= [])));
  return (
    <div className="space-y-2">
      {cols.map((c, i) => (
        <div key={i} className="space-y-2 rounded-[var(--radius-control)] border border-rule p-2.5">
          <div className="flex items-center gap-1">
            <Input
              aria-label={`Column ${i + 1} name`}
              value={c.label}
              onChange={(e) =>
                editCols((cs) => {
                  if (cs[i].id === slug(cs[i].label) || cs[i].id.startsWith("column_")) cs[i].id = slug(e.target.value);
                  cs[i].label = e.target.value;
                })
              }
            />
            <IconBtn label="Move column left" disabled={i === 0} onClick={() => editCols((cs) => void cs.splice(i - 1, 0, cs.splice(i, 1)[0]))}>
              <ArrowUp />
            </IconBtn>
            <IconBtn label="Remove column" danger onClick={() => editCols((cs) => void cs.splice(i, 1))}>
              <Trash2 />
            </IconBtn>
          </div>
          <div className="flex items-center gap-2">
            <NativeSelect
              aria-label={`Column ${i + 1} type`}
              value={c.type}
              onChange={(e) =>
                editCols((cs) => {
                  cs[i].type = e.target.value as ColumnType;
                  if (cs[i].type === "dropdown" && !cs[i].options?.length) cs[i].options = [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }];
                })
              }
              className="h-8 flex-1 text-[13px]"
            >
              {COLUMN_TYPES.map((t) => (
                <option key={t} value={t}>
                  {COLUMN_LABELS[t]}
                </option>
              ))}
            </NativeSelect>
            {c.type !== "static" && !c.formula && (
              <label className="flex items-center gap-2 text-[12px]">
                <Switch checked={c.required} onCheckedChange={(v) => editCols((cs) => void (cs[i].required = v))} />
                Required
              </label>
            )}
          </div>
          {c.type === "number" && (
            <FormulaBox
              id={`${f.id}-col-${i}-formula`}
              fieldId={f.id}
              columnId={c.id}
              compact
              value={c.formula}
              example="actual - target"
              onChange={(formula) =>
                editCols((cs) => {
                  cs[i].formula = formula;
                  if (formula !== null) cs[i].required = false;
                })
              }
            />
          )}
          {c.type === "dropdown" && (
            <Input
              aria-label={`Column ${i + 1} choices`}
              className="h-8 text-[13px]"
              placeholder="Choices, separated by commas"
              defaultValue={(c.options ?? []).map((o) => o.label).join(", ")}
              onBlur={(e) =>
                editCols(
                  (cs) =>
                    void (cs[i].options = e.target.value
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean)
                      .map((label) => ({ value: slug(label), label }))),
                )
              }
            />
          )}
          {c.type === "static" && f.type === "table" && (f.fixedRows ?? []).length > 0 && (
            <fieldset className="space-y-1">
              <legend className="mb-1 text-[12px] text-ink-2">Text shown in each row</legend>
              {(f.fixedRows ?? []).map((row, r) => (
                <label key={r} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-2 text-[12px]">
                  <span className="truncate text-ink-2" title={row}>
                    {row}
                  </span>
                  <Input
                    className="h-8 text-[13px]"
                    value={c.values?.[r] ?? ""}
                    onChange={(e) =>
                      editCols((cs) => {
                        const vals = (cs[i].values ??= []);
                        while (vals.length < r) vals.push("");
                        vals[r] = e.target.value;
                      })
                    }
                  />
                </label>
              ))}
            </fieldset>
          )}
        </div>
      ))}
      <Button
        variant="ghost"
        size="sm"
        className="-ml-2"
        onClick={() =>
          editCols((cs) => {
            const n = cs.length + 1;
            cs.push({ id: `column_${n}`, label: `Column ${n}`, type: "text", required: false });
          })
        }
      >
        <Plus />
        Add column
      </Button>
    </div>
  );
}

export function IconBtn({
  label,
  onClick,
  disabled,
  danger,
  children,
  className,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-[var(--radius-control)] text-ink-2 transition-colors disabled:opacity-30 [&_svg]:size-4",
        danger ? "hover:bg-danger-tint hover:text-danger" : "hover:bg-surface-2 hover:text-ink",
        className,
      )}
    >
      {children}
    </button>
  );
}

// "Work it out from other answers": a formula instead of a typed answer (see lib/formula.ts).
// Lists the names the formula can use and says at once what's wrong with it.
function FormulaBox({
  id,
  fieldId,
  columnId,
  value,
  example,
  compact,
  onChange,
}: {
  id: string;
  fieldId: string;
  columnId?: string;
  value?: string | null;
  example: string;
  compact?: boolean;
  onChange: (formula: string | null) => void;
}) {
  const def = useEditor((s) => s.definition)!;
  const [text, setText] = useState(value ?? "");
  const on = value != null;

  const fields = def.sections.flatMap((s) => s.fields);
  const table = columnId ? fields.find((x) => x.id === fieldId) : undefined;
  // Names a formula can use: number and date fields, and in a table the row's other number and date columns.
  const usable = [
    ...(table?.columns ?? []).filter((c) => c.id !== columnId && (c.type === "number" || c.type === "date")).map((c) => ({ name: c.id, label: c.label })),
    ...fields.filter((x) => x.id !== fieldId && (x.type === "number" || x.type === "date")).map((x) => ({ name: x.id, label: x.label })),
    ...fields
      .filter((x) => x.id !== fieldId && x.columns)
      .flatMap((x) => x.columns!.filter((c) => c.type === "number").map((c) => ({ name: `sum(${x.id}.${c.id})`, label: `Total of ${c.label}` }))),
  ];
  const names = new Set([...fields.map((x) => x.id), ...(table?.columns ?? []).map((c) => c.id)]);
  const tableColumns = new Set(fields.flatMap((x) => (x.columns ?? []).map((c) => `${x.id}.${c.id}`)));
  const problem = on && text.trim() ? checkFormula(text, names, tableColumns) : null;

  function set(next: string) {
    setText(next);
    onChange(next.trim() ? next : "");
  }

  return (
    <div className={cn("space-y-2", !compact && "rounded-[var(--radius-control)] border border-rule p-3")}>
      <label className={cn("flex w-fit items-center gap-3", compact ? "text-[12px]" : "text-[13px] font-medium")}>
        <Switch checked={on} onCheckedChange={(v) => onChange(v ? text || "" : null)} />
        <Calculator className="size-3.5 text-ink-2" aria-hidden />
        Work it out from other answers
      </label>
      {on && (
        <>
          <Input
            id={id}
            aria-label="Formula"
            value={text}
            placeholder={example}
            spellCheck={false}
            onChange={(e) => set(e.target.value)}
            aria-invalid={!!problem || undefined}
            className={cn("font-mono text-[13px]", compact && "h-8")}
          />
          {problem ? (
            <p className="text-[12px] text-danger">{problem}</p>
          ) : (
            <p className="text-[12px] text-ink-3">
              Use + - * / and brackets, and today(), years(a, b), days(a, b), round(x, 1), min, max or sum(table.column).
            </p>
          )}
          {usable.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {usable.slice(0, 12).map((u) => (
                <button
                  key={u.name}
                  type="button"
                  title={u.label}
                  onClick={() => set(`${text}${text && !/[\s(+\-*/,]$/.test(text) ? " " : ""}${u.name}`)}
                  className="rounded-md border border-rule px-1.5 py-0.5 font-mono text-[11px] text-ink-2 hover:border-rule-strong hover:text-ink"
                >
                  {u.name}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
