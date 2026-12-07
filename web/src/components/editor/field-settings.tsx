"use client";

import { ArrowDown, ArrowUp, FileSearch, Plus, Trash2, X } from "lucide-react";
import { CONTROL_GROUPS, CONTROLS } from "@/lib/controls";
import { FIELD_TYPES, COLUMN_TYPES, type ColumnType, type FieldType, type FormField, type FormSection, type ValidationIssue } from "@/lib/form-schema";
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

// Right-hand panel: settings for the selected field or section.
export function SettingsPanel({ issues, onShowSource }: { issues: ValidationIssue[]; onShowSource: (ref: string) => void }) {
  const def = useEditor((s) => s.definition);
  const selection = useEditor((s) => s.selection);
  if (!def || !selection)
    return (
      <div className="px-5 py-10 text-center text-[13px] text-ink-2">
        <p className="font-medium text-ink">Nothing selected</p>
        <p className="mt-1">Select a field or section in the form to change its settings.</p>
      </div>
    );

  if (selection.kind === "section") {
    const section = def.sections.find((s) => s.id === selection.sectionId);
    return section ? <SectionSettings section={section} onShowSource={onShowSource} /> : null;
  }
  const found = findField(def, selection.fieldId);
  if (!found) return null;
  const sIndex = def.sections.indexOf(found.section);
  const fIndex = found.section.fields.indexOf(found.field);
  const mine = issues.filter((i) => i.path.startsWith(`sections[${sIndex}].fields[${fIndex}]`));
  return <FieldSettings key={found.field.id} field={found.field} issues={mine} onShowSource={onShowSource} />;
}

function Row({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-[12px] text-ink-3">{hint}</p>}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 border-t border-rule px-5 py-5">
      <h3 className="text-[13px] font-semibold tracking-normal">{title}</h3>
      {children}
    </section>
  );
}

const num = (v: string) => (v.trim() === "" || Number.isNaN(Number(v)) ? null : Number(v));

function SectionSettings({ section, onShowSource }: { section: FormSection; onShowSource: (ref: string) => void }) {
  const update = useEditor((s) => s.update);
  const edit = (fn: (s: FormSection) => void) =>
    update((d) => {
      const s = d.sections.find((x) => x.id === section.id);
      if (s) fn(s);
    });

  return (
    <div>
      <div className="px-5 py-4">
        <p className="text-[12px] text-ink-3">Section</p>
        <p className="mt-0.5 truncate text-[15px] font-medium">{section.title || "Untitled section"}</p>
      </div>
      <Group title="Content">
        <Row label="Title" htmlFor="sec-title">
          <Input id="sec-title" value={section.title} onChange={(e) => edit((s) => void (s.title = e.target.value))} />
        </Row>
        <Row label="Description" htmlFor="sec-desc" hint="Shown under the title. Leave empty if the title says enough.">
          <Textarea id="sec-desc" value={section.description ?? ""} onChange={(e) => edit((s) => void (s.description = e.target.value || null))} />
        </Row>
      </Group>
      {!!section.sourceRefs?.length && (
        <Group title="Source in document">
          <div className="flex flex-wrap gap-1.5">
            {section.sourceRefs.map((r) => (
              <button key={r} onClick={() => onShowSource(r)} className="h-7 rounded-md border border-rule px-2 font-mono text-[11px] hover:bg-surface-2">
                {r}
              </button>
            ))}
          </div>
        </Group>
      )}
    </div>
  );
}

function FieldSettings({ field: f, issues, onShowSource }: { field: FormField; issues: ValidationIssue[]; onShowSource: (ref: string) => void }) {
  const update = useEditor((s) => s.update);
  const info = CONTROLS[f.type];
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

  const Icon = info.icon;

  return (
    <div>
      <div className="flex items-center gap-3 px-5 py-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-surface-2">
          <Icon className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="text-[12px] text-ink-3">{info.label}</p>
          <p className="truncate text-[15px] font-medium">{f.label || "Untitled field"}</p>
        </div>
      </div>

      {issues.length > 0 && (
        <ul className="mx-5 mb-4 space-y-1 rounded-[var(--radius-control)] bg-danger-tint px-3 py-2 text-[13px] text-danger">
          {issues.map((i) => (
            <li key={i.path + i.message}>{i.message}</li>
          ))}
        </ul>
      )}

      <Group title="Basics">
        <Row label="Control type" htmlFor="f-type">
          <NativeSelect id="f-type" value={f.type} onChange={(e) => changeType(e.target.value as FieldType)}>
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

        {info.isStatic ? (
          <Row label="Text to show" htmlFor="f-content" hint="Instructions or information. People can't type into it.">
            <Textarea id="f-content" rows={6} value={f.content ?? ""} onChange={(e) => edit((x) => void (x.content = e.target.value))} />
          </Row>
        ) : (
          <>
            <Row label="Label" htmlFor="f-label">
              <Input id="f-label" value={f.label} onChange={(e) => edit((x) => void (x.label = e.target.value))} />
            </Row>
            <Row label="Help text" htmlFor="f-desc" hint="Optional. Shown under the label.">
              <Textarea id="f-desc" rows={2} value={f.description ?? ""} onChange={(e) => edit((x) => void (x.description = e.target.value || null))} />
            </Row>
            <label className="flex min-h-9 items-center justify-between gap-3 text-[13px] font-medium">
              Required
              <Switch checked={f.required} onCheckedChange={(v) => edit((x) => void (x.required = v))} />
            </label>
          </>
        )}
        {info.hasPlaceholder && (
          <Row label="Example text" htmlFor="f-ph" hint="Shown inside the empty box as an example, never as the label.">
            <Input id="f-ph" value={f.placeholder ?? ""} onChange={(e) => edit((x) => void (x.placeholder = e.target.value || null))} />
          </Row>
        )}
        {!info.isStatic && !info.hasColumns && f.type !== "signature" && (
          <Row label="Default value" htmlFor="f-def" hint={info.hasOptions ? "Use the option's value. Separate several with commas." : undefined}>
            <Input id="f-def" value={f.defaultValue ?? ""} onChange={(e) => edit((x) => void (x.defaultValue = e.target.value || null))} />
          </Row>
        )}
      </Group>

      {info.hasOptions && (
        <Group title="Options">
          <OptionsEditor
            options={f.options ?? []}
            onChange={(fn) => edit((x) => fn((x.options ??= [])))}
          />
        </Group>
      )}

      {info.hasColumns && (
        <Group title="Columns">
          <ColumnsEditor field={f} edit={edit} />
        </Group>
      )}

      {info.hasFixedRows && (
        <Group title="Rows">
          <Row label="One row per line" htmlFor="f-rows" hint="These rows are fixed. People fill in the cells.">
            <Textarea
              id="f-rows"
              rows={5}
              value={(f.fixedRows ?? []).join("\n")}
              onChange={(e) => edit((x) => void (x.fixedRows = e.target.value.split("\n")))}
              onBlur={() => edit((x) => void (x.fixedRows = (x.fixedRows ?? []).map((r) => r.trim()).filter(Boolean)))}
            />
          </Row>
        </Group>
      )}

      {(info.hasRange || info.hasLength || info.hasPattern || info.hasChecklistRule) && (
        <Group title="Validation">
          {info.hasChecklistRule && (
            <Row label="Rule" htmlFor="f-rule">
              <NativeSelect
                id="f-rule"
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
              <Row label="Min" htmlFor="f-min">
                <Input id="f-min" type="number" value={f.validation?.min ?? ""} onChange={(e) => editValidation((v) => void (v.min = num(e.target.value)))} />
              </Row>
              <Row label="Max" htmlFor="f-max">
                <Input id="f-max" type="number" value={f.validation?.max ?? ""} onChange={(e) => editValidation((v) => void (v.max = num(e.target.value)))} />
              </Row>
              <Row label="Unit" htmlFor="f-unit">
                <Input id="f-unit" value={f.validation?.unit ?? ""} placeholder="mg" onChange={(e) => editValidation((v) => void (v.unit = e.target.value || null))} />
              </Row>
            </div>
          )}
          {info.hasLength && (
            <div className="grid grid-cols-2 gap-2">
              <Row label="Min length" htmlFor="f-minl">
                <Input id="f-minl" type="number" min={0} value={f.validation?.minLength ?? ""} onChange={(e) => editValidation((v) => void (v.minLength = num(e.target.value)))} />
              </Row>
              <Row label="Max length" htmlFor="f-maxl">
                <Input id="f-maxl" type="number" min={0} value={f.validation?.maxLength ?? ""} onChange={(e) => editValidation((v) => void (v.maxLength = num(e.target.value)))} />
              </Row>
            </div>
          )}
          {info.hasPattern && (
            <Row label="Pattern" htmlFor="f-pat" hint="A regular expression, for example ^\d{7}$ for exactly 7 digits.">
              <Input id="f-pat" className="font-mono text-[12px]" value={f.validation?.pattern ?? ""} onChange={(e) => editValidation((v) => void (v.pattern = e.target.value || null))} />
            </Row>
          )}
          <Row label="Error message" htmlFor="f-msg" hint="Optional. Say what to enter, for example “Use the format CTRI/YYYY/MM/NNNNNN.”">
            <Input id="f-msg" value={f.validation?.message ?? ""} onChange={(e) => editValidation((v) => void (v.message = e.target.value || null))} />
          </Row>
        </Group>
      )}

      <Group title="Source in document">
        {f.sourceRef ? (
          <Button variant="secondary" size="sm" onClick={() => onShowSource(f.sourceRef!)}>
            <FileSearch />
            Show block <span className="font-mono text-[11px]">{f.sourceRef}</span>
          </Button>
        ) : (
          <p className="text-[13px] text-ink-2">Added by hand, not from the document.</p>
        )}
        <p className="font-mono text-[11px] text-ink-3">id: {f.id}</p>
      </Group>
    </div>
  );
}

type Option = { value: string; label: string };

function OptionsEditor({ options, onChange }: { options: Option[]; onChange: (fn: (o: Option[]) => void) => void }) {
  return (
    <div className="space-y-2">
      {options.map((o, i) => (
        <div key={i} className="flex items-center gap-1">
          <Input
            aria-label={`Option ${i + 1}`}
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
          <IconBtn label="Move option up" disabled={i === 0} onClick={() => onChange((opts) => void opts.splice(i - 1, 0, opts.splice(i, 1)[0]))}>
            <ArrowUp />
          </IconBtn>
          <IconBtn label="Move option down" disabled={i === options.length - 1} onClick={() => onChange((opts) => void opts.splice(i + 1, 0, opts.splice(i, 1)[0]))}>
            <ArrowDown />
          </IconBtn>
          <IconBtn label="Remove option" danger onClick={() => onChange((opts) => void opts.splice(i, 1))}>
            <X />
          </IconBtn>
        </div>
      ))}
      <Button
        variant="ghost"
        size="sm"
        onClick={() =>
          onChange((opts) => {
            const n = opts.length + 1;
            opts.push({ value: `option_${n}`, label: `Option ${n}` });
          })
        }
      >
        <Plus />
        Add option
      </Button>
    </div>
  );
}

function ColumnsEditor({ field: f, edit }: { field: FormField; edit: (fn: (x: FormField) => void) => void }) {
  const cols = f.columns ?? [];
  const editCols = (fn: (c: NonNullable<FormField["columns"]>) => void) => edit((x) => fn((x.columns ??= [])));
  return (
    <div className="space-y-3">
      {cols.map((c, i) => (
        <div key={i} className="space-y-2 rounded-[var(--radius-control)] border border-rule p-3">
          <div className="flex items-center gap-1">
            <Input
              aria-label={`Column ${i + 1} label`}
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
