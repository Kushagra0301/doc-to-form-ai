"use client";

import { useState } from "react";
import { ArrowUp, ChevronDown, FileSearch, Plus, Trash2, X } from "lucide-react";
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

// Opens in place under the selected field. The everyday settings come first;
// example text, default value and validation wait behind "More settings".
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

  const hasValidation = info.hasRange || info.hasLength || info.hasPattern || info.hasChecklistRule;
  const hasMore = info.hasPlaceholder || (!info.isStatic && !info.hasColumns && f.type !== "signature") || hasValidation;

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
          <label className="flex w-fit items-center gap-3 text-[13px] font-medium">
            <Switch checked={f.required} onCheckedChange={(v) => edit((x) => void (x.required = v))} />
            Required
          </label>
        </>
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
          {info.hasChecklistRule && (
            <Row label="Rule" htmlFor={id("rule")}>
              <NativeSelect
                id={id("rule")}
                value={f.validation?.checklistRule ?? ""}
                onChange={(e) => editValidation((v) => void (v.checklistRule = (e.target.value || null) as never))}
              >
                <option value="">No rule</option>
                <option value="all">All must be ticked (inclusion criteria)</option>
                <option value="none">None may be ticked (exclusion criteria)</option>
                <option value="any">At least one ticked</option>
              </NativeSelect>
            </Row>
          )}
          {info.hasRange && (
            <div className="grid grid-cols-3 gap-2">
              <Row label="Min" htmlFor={id("min")}>
                <Input id={id("min")} type="number" value={f.validation?.min ?? ""} onChange={(e) => editValidation((v) => void (v.min = num(e.target.value)))} />
              </Row>
              <Row label="Max" htmlFor={id("max")}>
                <Input id={id("max")} type="number" value={f.validation?.max ?? ""} onChange={(e) => editValidation((v) => void (v.max = num(e.target.value)))} />
              </Row>
              <Row label="Unit" htmlFor={id("unit")}>
                <Input id={id("unit")} value={f.validation?.unit ?? ""} placeholder="mg" onChange={(e) => editValidation((v) => void (v.unit = e.target.value || null))} />
              </Row>
            </div>
          )}
          {info.hasLength && (
            <div className="grid grid-cols-2 gap-2">
              <Row label="Shortest answer" htmlFor={id("minl")}>
                <Input id={id("minl")} type="number" min={0} value={f.validation?.minLength ?? ""} onChange={(e) => editValidation((v) => void (v.minLength = num(e.target.value)))} />
              </Row>
              <Row label="Longest answer" htmlFor={id("maxl")}>
                <Input id={id("maxl")} type="number" min={0} value={f.validation?.maxLength ?? ""} onChange={(e) => editValidation((v) => void (v.maxLength = num(e.target.value)))} />
              </Row>
            </div>
          )}
          {info.hasPattern && (
            <Row label="Pattern" htmlFor={id("pat")} hint="A regular expression, for example ^\d{7}$ for exactly 7 digits.">
              <Input id={id("pat")} className="font-mono text-[12px]" value={f.validation?.pattern ?? ""} onChange={(e) => editValidation((v) => void (v.pattern = e.target.value || null))} />
            </Row>
          )}
          {hasValidation && (
            <Row label="Error message" htmlFor={id("msg")} hint="Say what to enter, for example “Use the format CTRI/YYYY/MM/NNNNNN.”">
              <Input id={id("msg")} value={f.validation?.message ?? ""} onChange={(e) => editValidation((v) => void (v.message = e.target.value || null))} />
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
            <label className="flex items-center gap-2 text-[12px]">
              <Switch checked={c.required} onCheckedChange={(v) => editCols((cs) => void (cs[i].required = v))} />
              Required
            </label>
          </div>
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
