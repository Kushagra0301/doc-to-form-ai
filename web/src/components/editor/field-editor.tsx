"use client";

import { useState } from "react";
import { canBeReadOnly, isPrefilled } from "@/lib/prefill";
import { ArrowUp, ChevronDown, FileSearch, Plus, Trash2, X } from "lucide-react";
import { CONTROL_GROUPS, CONTROLS } from "@/lib/controls";
import { FIELD_TYPES, COLUMN_TYPES, type ColumnType, type FieldType, type FormField, type ValidationIssue } from "@/lib/form-schema";
import { findField, slug, useEditor } from "@/lib/editor-store";
import { Input, Label, NativeSelect, Switch, Textarea } from "@/components/ui/inputs";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { FormulaBuilder } from "./formula-builder";
import { SortableItem, SortableList } from "./sortable";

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

  // "Calculated" is a number worked out from a formula. It is listed as its own type so a plain
  // Number box only ever takes typed numbers.
  const calculated = f.type === "number" && f.formula != null;

  // Switching type adds what the new type needs but keeps the rest, so switching back loses nothing.
  function changeType(choice: FieldType | "calculated") {
    edit((x) => {
      if (choice === "calculated") {
        x.type = "number";
        x.formula ??= "";
        x.required = false;
        return;
      }
      const type = choice;
      x.formula = null;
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

  const hasRules = !calculated && (info.hasRange || info.hasLength || info.hasPattern || info.hasChecklistRule || info.hasDateRange || info.hasSelectionCount);
  const hasMore = !calculated && !info.isStatic && !info.hasColumns && f.type !== "signature";
  const v = f.validation ?? {};
  // Answer types the form checks beyond "is it filled in", so a message for a wrong answer makes sense.
  const hasCheck = hasRules || ["email", "number", "date"].includes(f.type);

  return (
    <div className="space-y-4 px-3 pt-2 pb-3">
      {issues.length > 0 && (
        <ul className="space-y-1 rounded-[var(--radius-control)] bg-danger-tint px-3 py-2 text-[13px] text-danger">
          {issues.map((i) => (
            <li key={i.path + i.message}>{i.message}</li>
          ))}
        </ul>
      )}
      {isPrefilled(f) && (
        <div className="flex items-start gap-3 rounded-[var(--radius-control)] bg-warning-tint px-3 py-2 text-[13px]">
          <p className="min-w-0 flex-1 text-ink">
            Starts filled in with <span className="font-medium [overflow-wrap:anywhere]">&ldquo;{f.defaultValue}&rdquo;</span> for everyone who
            opens the form. Keep it only if it is the same for everyone.
          </p>
          <Button size="sm" variant="secondary" onClick={() => edit((x) => void (x.defaultValue = null))}>
            Clear
          </Button>
        </div>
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
          <NativeSelect id={id("type")} value={calculated ? "calculated" : f.type} onChange={(e) => changeType(e.target.value as FieldType | "calculated")}>
            {CONTROL_GROUPS.map((g) => (
              <optgroup key={g} label={g}>
                {FIELD_TYPES.filter((t) => CONTROLS[t].group === g).flatMap((t) => [
                  <option key={t} value={t}>
                    {CONTROLS[t].label}
                  </option>,
                  ...(t === "number"
                    ? [
                        <option key="calculated" value="calculated">
                          Calculated
                        </option>,
                      ]
                    : []),
                ])}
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
          {info.hasPlaceholder && !calculated && (
            <Row label="Placeholder" htmlFor={id("ph")} hint="Example text shown inside the empty box until someone types, like “98765 43210”. It is never the question.">
              <Input
                id={id("ph")}
                value={f.placeholder ?? ""}
                placeholder="Optional"
                onChange={(e) => edit((x) => void (x.placeholder = e.target.value || null))}
              />
            </Row>
          )}
        </>
      )}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {!info.isStatic && !calculated && !f.readOnly && (
          <label className="flex w-fit items-center gap-3 text-[13px] font-medium">
            <Switch checked={f.required} disabled={!!f.disabled} onCheckedChange={(v) => edit((x) => void (x.required = v))} />
            Required
          </label>
        )}
        {canBeReadOnly(f) && (
          <label className="flex w-fit items-center gap-3 text-[13px] font-medium">
            <Switch
              checked={calculated || !!f.readOnly}
              disabled={calculated || !!f.disabled}
              onCheckedChange={(on) =>
                edit((x) => {
                  x.readOnly = on ? true : undefined;
                  if (on) x.required = false;
                })
              }
            />
            Read-only
          </label>
        )}
        <label className="flex w-fit items-center gap-3 text-[13px] font-medium">
          <Switch checked={!f.disabled} onCheckedChange={(on) => edit((x) => void (x.disabled = on ? undefined : true))} />
          Show in the form
        </label>
      </div>
      {!f.disabled && (calculated || f.readOnly) && (
        <p className="-mt-2 text-[12px] text-ink-3">
          {calculated
            ? "Shown but locked: it is worked out from other answers."
            : f.defaultValue?.trim()
              ? "Shown but locked: everyone sees the default answer and can't change it."
              : "Shown but locked. Give it a default answer, or it stays empty."}
        </p>
      )}
      {f.disabled && (
        <p className="-mt-2 text-[12px] text-ink-3">Turned off. It stays here with its settings, but people filling in the form won&rsquo;t see it.</p>
      )}

      {calculated && (
        <FormulaBuilder
          id={id("formula")}
          fieldId={f.id}
          value={f.formula ?? ""}
          onChange={(formula) =>
            edit((x) => {
              x.formula = formula;
              x.required = false;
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
        </fieldset>
      )}

      {!info.isStatic && !calculated && !f.disabled && (f.required || hasCheck) && (
        <fieldset className="space-y-3 rounded-[var(--radius-control)] border border-rule p-3">
          <legend className="px-1 text-[13px] font-medium">Error messages</legend>
          <p className="-mt-1 text-[12px] text-ink-3">Optional. Leave a box empty to use the message shown in grey.</p>
          {f.required && (
            <Row label="When it is left empty" htmlFor={id("reqmsg")}>
              <Input
                id={id("reqmsg")}
                value={f.requiredMessage ?? ""}
                placeholder={requiredFallback(f)}
                onChange={(e) => edit((x) => void (x.requiredMessage = e.target.value || null))}
              />
            </Row>
          )}
          {hasCheck && (
            <Row label="When the answer is not accepted" htmlFor={id("msg")} hint="Say what to enter, for example “Use the format CTRI/YYYY/MM/NNNNNN.”">
              <Input
                id={id("msg")}
                value={v.message ?? ""}
                placeholder={checkFallback(f)}
                onChange={(e) => editValidation((x) => void (x.message = e.target.value || null))}
              />
            </Row>
          )}
        </fieldset>
      )}

      {hasMore && (more || f.readOnly) && (
        <div className="space-y-4 border-t border-rule pt-4">
          {!info.isStatic && !info.hasColumns && f.type !== "signature" && (
            <Row
              label="Default answer"
              htmlFor={id("def")}
              hint={`Everyone who opens the form sees it filled in, so use it only for values that are the same for everyone.${info.hasOptions ? " Use the choice's value; separate several with commas." : ""}${f.type === "checkbox" ? ' Type "true" to start it ticked.' : ""}`}
            >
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

// The messages the form shows when no custom one is set (see lib/build-zod.ts), shown greyed in the boxes.
function requiredFallback(f: FormField) {
  const name = f.label || "This question";
  if (f.type === "signature") return `Sign ${name}.`;
  if (f.type === "dropdown" || f.type === "radio") return `Choose an option for ${name}.`;
  if (f.type === "checkbox") return `${name} must be ticked.`;
  if (f.type === "repeating_table") return `Add at least one row to ${name}.`;
  return `${name} is required.`;
}

function checkFallback(f: FormField) {
  const name = f.label || "This question";
  if (f.type === "email") return "Enter an email address like name@example.com.";
  if (f.type === "number") return `${name} must be a number in the allowed range.`;
  if (f.type === "date") return `${name} must be a date in the allowed range.`;
  return `${name} has the wrong format.`;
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
  const [sample, setSample] = useState("");
  // Checked here as it is typed; the server checks it again when the form is saved and published.
  let invalid: string | null = null;
  try {
    if (value) new RegExp(value);
  } catch (e) {
    invalid = e instanceof Error ? e.message.replace(/^Invalid regular expression: /, "") : "Not a valid pattern.";
  }
  const matches = !invalid && value && sample ? new RegExp(value).test(sample) : null;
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
        <option value="custom">Custom (regular expression)</option>
      </NativeSelect>
      {(custom || value) && (
        <>
          <Input
            aria-label="Regular expression"
            aria-invalid={!!invalid}
            className="font-mono text-[12px]"
            placeholder="^[A-Z]{3}-[0-9]{4}$"
            value={value}
            readOnly={!custom}
            onChange={(e) => onChange(e.target.value)}
          />
          {invalid ? (
            <p className="text-[12px] text-danger">This isn&apos;t a valid regular expression: {invalid}</p>
          ) : (
            custom && (
              <p className="text-[12px] text-ink-3">
                Start with ^ and end with $ to check the whole answer. Set the message people see under Error messages.
              </p>
            )
          )}
          {value && !invalid && (
            <div className="flex items-center gap-2">
              <Input aria-label="Try an answer" placeholder="Try an answer" value={sample} onChange={(e) => setSample(e.target.value)} className="h-8 min-w-0 flex-1 text-[13px]" />
              {matches !== null && (
                <span className={cn("shrink-0 text-[12px] font-medium", matches ? "text-success" : "text-danger")}>{matches ? "Accepted" : "Refused"}</span>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

type Option = { value: string; label: string };

function OptionsEditor({ options, onChange }: { options: Option[]; onChange: (fn: (o: Option[]) => void) => void }) {
  const ids = stableIds(options.map((o) => o.value));
  return (
    <div className="space-y-1.5">
      <SortableList ids={ids} onMove={(from, to) => onChange((opts) => void opts.splice(to, 0, opts.splice(from, 1)[0]))}>
        {options.map((o, i) => (
          <SortableItem key={ids[i]} id={ids[i]} label={`Drag to reorder choice ${o.label || i + 1}`} className="flex items-center gap-1">
            {(handle) => (
              <>
                {handle}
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
              </>
            )}
          </SortableItem>
        ))}
      </SortableList>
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
  const ids = stableIds(cols.map((c) => c.id));
  return (
    <div className="space-y-2">
      <SortableList ids={ids} onMove={(from, to) => editCols((cs) => void cs.splice(to, 0, cs.splice(from, 1)[0]))}>
        {cols.map((c, i) => {
          const calc = c.type === "number" && c.formula != null;
          return (
            <SortableItem
              key={ids[i]}
              id={ids[i]}
              label={`Drag to reorder column ${c.label || i + 1}`}
              className="space-y-2 rounded-[var(--radius-control)] border border-rule bg-surface p-2.5"
            >
              {(handle) => (
                <>
                <div className="flex items-center gap-1">
                  {handle}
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
                    value={calc ? "calculated" : c.type}
                    onChange={(e) =>
                      editCols((cs) => {
                        if (e.target.value === "calculated") {
                          cs[i].type = "number";
                          cs[i].formula ??= "";
                          cs[i].required = false;
                          return;
                        }
                        cs[i].formula = null;
                        cs[i].type = e.target.value as ColumnType;
                        if (cs[i].type === "dropdown" && !cs[i].options?.length) cs[i].options = [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }];
                      })
                    }
                    className="h-8 flex-1 text-[13px]"
                  >
                    {COLUMN_TYPES.flatMap((t) => [
                      <option key={t} value={t}>
                        {COLUMN_LABELS[t]}
                      </option>,
                      ...(t === "number"
                        ? [
                            <option key="calculated" value="calculated">
                              Calculated
                            </option>,
                          ]
                        : []),
                    ])}
                  </NativeSelect>
                  {c.type !== "static" && !calc && (
                    <label className="flex items-center gap-2 text-[12px]">
                      <Switch checked={c.required} onCheckedChange={(v) => editCols((cs) => void (cs[i].required = v))} />
                      Required
                    </label>
                  )}
                </div>
                {calc && (
                  <FormulaBuilder
                    id={`${f.id}-col-${i}-formula`}
                    fieldId={f.id}
                    columnId={c.id}
                    compact
                    value={c.formula ?? ""}
                    onChange={(formula) =>
                      editCols((cs) => {
                        cs[i].formula = formula;
                        cs[i].required = false;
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
                </>
              )}
            </SortableItem>
          );
        })}
      </SortableList>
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

// Ids for drag and drop: the items' own ids, made unique if two happen to match.
function stableIds(raw: string[]) {
  const seen = new Map<string, number>();
  return raw.map((id) => {
    const n = seen.get(id) ?? 0;
    seen.set(id, n + 1);
    return n ? `${id}~${n}` : id || "item";
  });
}
