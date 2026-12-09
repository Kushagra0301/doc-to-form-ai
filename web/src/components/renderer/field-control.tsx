"use client";

import dynamic from "next/dynamic";
import { Controller, useFieldArray, useFormContext, type FieldError } from "react-hook-form";
import { CircleAlert, Plus, Trash2 } from "lucide-react";
import type { FormField, TableColumn } from "@/lib/form-schema";
import { dateLimit, emptyRow, hasInputs, type FormValues, type Row } from "@/lib/build-zod";
import { RichTextInput } from "./rich-text-input";
import { cn } from "@/lib/utils";
import { Input, NativeSelect, Textarea } from "@/components/ui/inputs";
import { Button } from "@/components/ui/button";
import { undoToast } from "@/components/ui/action";

// The signature pad touches the canvas, so it only loads in the browser.
const SignatureField = dynamic(() => import("./signature-field").then((m) => m.SignatureField), {
  ssr: false,
  loading: () => <div className="skeleton h-40 rounded-[var(--radius-control)]" />,
});

const big = "h-11 text-[16px]";
const tick = "size-[18px] shrink-0 accent-[var(--primary)] cursor-pointer disabled:cursor-not-allowed";

// A red asterisk after a required question's label; screen readers hear "required" instead.
export function RequiredMark() {
  return (
    <>
      <span aria-hidden className="ml-0.5 font-medium text-danger">
        *
      </span>
      <span className="sr-only"> (required)</span>
    </>
  );
}

// One field: label above, an asterisk when it must be answered, help text, the control, then the error.
export function FieldControl({ field: f }: { field: FormField }) {
  const { formState } = useFormContext<FormValues>();
  const error = formState.errors[f.id] as FieldError | undefined;
  const helpId = f.description ? `${f.id}-help` : undefined;
  const errId = error ? `${f.id}-error` : undefined;
  const describedBy = [helpId, errId].filter(Boolean).join(" ") || undefined;

  if (f.type === "static_text")
    return <div className="rounded-[var(--radius-control)] bg-band px-4 py-3 text-[15px] leading-relaxed whitespace-pre-line text-ink-2">{f.content}</div>;

  const grouped = ["radio", "checkbox_group", "checklist", "table", "repeating_table"].includes(f.type);
  const Wrapper = grouped ? "fieldset" : "div";
  const LabelTag = grouped ? "legend" : "label";

  return (
    <Wrapper className="min-w-0" data-field-id={f.id}>
      {f.type !== "checkbox" && (
        <LabelTag {...(!grouped ? { htmlFor: f.id } : {})} className="mb-1.5 block text-[15px] font-medium">
          {f.label}
          {f.formula ? (
            <span className="ml-2 text-[13px] font-normal text-ink-3">Calculated</span>
          ) : f.readOnly ? (
            <span className="ml-2 text-[13px] font-normal text-ink-3">Read-only</span>
          ) : !hasInputs(f) ? (
            <span className="ml-2 text-[13px] font-normal text-ink-3">For reference, from the document</span>
          ) : (
            f.required && <RequiredMark />
          )}
        </LabelTag>
      )}
      {f.description && f.type !== "checkbox" && (
        <p id={helpId} className="-mt-0.5 mb-2 text-[14px] text-ink-2">
          {f.description}
        </p>
      )}

      {/* A disabled fieldset locks every control inside it without touching the form state. */}
      {f.readOnly ? (
        <fieldset disabled className="contents [&_label]:cursor-not-allowed [&_label]:hover:bg-transparent">
          <Control field={f} invalid={!!error} describedBy={describedBy} />
        </fieldset>
      ) : (
        <Control field={f} invalid={!!error} describedBy={describedBy} />
      )}

      {error && <ErrorText id={errId!} message={error.message ?? "Check this field."} />}
    </Wrapper>
  );
}

export function ErrorText({ id, message }: { id?: string; message: string }) {
  return (
    <p id={id} className="mt-1.5 flex items-start gap-1.5 text-[14px] text-danger">
      <CircleAlert className="mt-0.5 size-4 shrink-0" />
      {message}
    </p>
  );
}

function Control({ field: f, invalid, describedBy }: { field: FormField; invalid: boolean; describedBy?: string }) {
  const { control } = useFormContext<FormValues>();
  const unit = f.validation?.unit;
  const aria = { "aria-invalid": invalid || undefined, "aria-describedby": describedBy };

  switch (f.type) {
    case "table":
    case "repeating_table":
      return <TableControl field={f} describedBy={describedBy} />;
  }

  return (
    <Controller
      name={f.id}
      control={control}
      render={({ field }) => {
        const str = typeof field.value === "string" ? field.value : "";
        const list = Array.isArray(field.value) ? (field.value as string[]) : [];

        switch (f.type) {
          case "rich_text":
            return (
              <RichTextInput
                id={f.id}
                value={str}
                onChange={field.onChange}
                onBlur={field.onBlur}
                label={f.label}
                readOnly={!!f.readOnly}
                invalid={invalid}
                describedBy={describedBy}
              />
            );

          case "textarea":
            return (
              <Textarea
                id={f.id}
                ref={field.ref}
                value={str}
                onChange={field.onChange}
                onBlur={field.onBlur}
                placeholder={f.placeholder ?? undefined}
                rows={4}
                className="text-[16px]"
                {...aria}
              />
            );

          case "number":
            return (
              <div className="flex max-w-xs items-center gap-2">
                <Input
                  id={f.id}
                  ref={field.ref}
                  type="number"
                  inputMode={f.validation?.wholeNumber ? "numeric" : "decimal"}
                  step={f.validation?.wholeNumber ? 1 : "any"}
                  value={str}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  readOnly={!!f.formula}
                  placeholder={f.formula ? "Worked out from your answers" : (f.placeholder ?? undefined)}
                  min={f.validation?.min ?? undefined}
                  max={f.validation?.max ?? undefined}
                  className={cn(big, "tabular", f.formula && "cursor-default bg-surface-2 text-ink focus-visible:ring-1")}
                  {...aria}
                />
                {unit && <span className="shrink-0 text-[14px] text-ink-2">{unit}</span>}
              </div>
            );

          case "date":
            return (
              <Input
                id={f.id}
                ref={field.ref}
                type="date"
                value={str}
                onChange={field.onChange}
                onBlur={field.onBlur}
                min={dateLimit(f.validation?.minDate) ?? undefined}
                max={dateLimit(f.validation?.maxDate) ?? undefined}
                className={cn(big, "max-w-xs")}
                {...aria}
              />
            );

          case "email":
          case "phone":
          case "text":
            return (
              <Input
                id={f.id}
                ref={field.ref}
                type={f.type === "email" ? "email" : f.type === "phone" ? "tel" : "text"}
                autoComplete={f.type === "email" ? "email" : f.type === "phone" ? "tel" : undefined}
                value={str}
                onChange={field.onChange}
                onBlur={field.onBlur}
                placeholder={f.placeholder ?? undefined}
                className={big}
                {...aria}
              />
            );

          case "dropdown":
            return (
              <NativeSelect id={f.id} ref={field.ref} value={str} onChange={field.onChange} onBlur={field.onBlur} className={cn(big, "max-w-md")} {...aria}>
                <option value="">Choose...</option>
                {f.options?.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </NativeSelect>
            );

          case "radio":
            return (
              <div className="flex flex-col gap-1" role="radiogroup" {...aria}>
                {f.options?.map((o, i) => (
                  <label key={o.value} className="flex min-h-10 cursor-pointer items-center gap-3 rounded-[var(--radius-control)] px-2 text-[16px] hover:bg-surface-2">
                    <input
                      ref={i === 0 ? field.ref : undefined}
                      type="radio"
                      name={f.id}
                      value={o.value}
                      checked={str === o.value}
                      onChange={() => field.onChange(o.value)}
                      onBlur={field.onBlur}
                      className={tick}
                    />
                    {o.label}
                  </label>
                ))}
              </div>
            );

          case "checkbox":
            return (
              <label className="flex min-h-10 cursor-pointer items-start gap-3 py-1 text-[16px]">
                <input
                  id={f.id}
                  ref={field.ref}
                  type="checkbox"
                  checked={field.value === true}
                  onChange={(e) => field.onChange(e.target.checked)}
                  onBlur={field.onBlur}
                  className={cn(tick, "mt-0.5")}
                  {...aria}
                />
                <span>
                  <span className="font-medium">{f.label}</span>
                  {f.required && <RequiredMark />}
                  {f.readOnly && <span className="ml-2 text-[13px] font-normal text-ink-3">Read-only</span>}
                  {f.description && <span className="mt-0.5 block text-[14px] text-ink-2">{f.description}</span>}
                </span>
              </label>
            );

          case "checkbox_group":
          case "checklist": {
            const rule = f.type === "checklist" ? f.validation?.checklistRule : null;
            const toggle = (v: string, on: boolean) => field.onChange(on ? [...list, v] : list.filter((x) => x !== v));
            return (
              <div {...aria}>
                {rule && (
                  <p className="mb-2 text-[13px] text-ink-2">
                    {rule === "all" ? "Tick every item that is met. All must be met." : rule === "none" ? "Tick any item that applies. None may apply." : "Tick at least one."}
                  </p>
                )}
                <div className={cn("flex flex-col", f.type === "checklist" && "divide-y divide-rule rounded-[var(--radius-control)] border border-rule")}>
                  {f.options?.map((o, i) => (
                    <label
                      key={o.value}
                      className={cn(
                        "flex min-h-10 cursor-pointer items-start gap-3 text-[16px]",
                        f.type === "checklist" ? "px-3 py-2.5 hover:bg-surface-2" : "rounded-[var(--radius-control)] px-2 py-1.5 hover:bg-surface-2",
                      )}
                    >
                      <input
                        ref={i === 0 ? field.ref : undefined}
                        type="checkbox"
                        checked={list.includes(o.value)}
                        onChange={(e) => toggle(o.value, e.target.checked)}
                        onBlur={field.onBlur}
                        className={cn(tick, "mt-0.5")}
                      />
                      <span>{o.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            );
          }

          case "signature":
            return <SignatureField id={f.id} value={str} onChange={field.onChange} onBlur={field.onBlur} invalid={invalid} describedBy={describedBy} />;

          default:
            return <Input id={f.id} value={str} onChange={field.onChange} onBlur={field.onBlur} className={big} {...aria} />;
        }
      }}
    />
  );
}

// Fixed tables have one row per item from the document; repeating tables let the user add rows.
function TableControl({ field: f, describedBy }: { field: FormField; describedBy?: string }) {
  const { control, register, formState, getValues } = useFormContext<FormValues>();
  const { fields: rows, append, remove, insert } = useFieldArray({ control, name: f.id as never });
  function removeRow(i: number) {
    const row = structuredClone(getValues(`${f.id}.${i}` as never));
    remove(i);
    undoToast(`Row ${i + 1} removed`, () => insert(Math.min(i, (getValues(f.id as never) as unknown as unknown[]).length), row as never));
  }
  const fixed = f.type === "table";
  // Read-only columns only have text to show in fixed tables, one value per row.
  const columns = (f.columns ?? []).filter((c) => fixed || c.type !== "static");
  const rowErrors = formState.errors[f.id] as unknown as Record<number, Record<string, FieldError>> | undefined;

  return (
    <div aria-describedby={describedBy}>
      <div className="overflow-x-auto rounded-[var(--radius-control)] border border-rule">
        <table className="w-full min-w-[560px] border-collapse text-[14px]">
          <thead className="bg-surface-2 text-left text-[13px]">
            <tr>
              {fixed && <th className="px-3 py-2 font-medium">Item</th>}
              {columns.map((c) => (
                <th key={c.id} className="px-3 py-2 font-medium">
                  {c.label}
                  {c.formula ? (
                    <span className="ml-1 font-normal text-ink-3">(calculated)</span>
                  ) : (
                    c.required && c.type !== "static" && <RequiredMark />
                  )}
                </th>
              ))}
              {!fixed && <th className="w-12 px-2" aria-label="Remove row" />}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={columns.length + 1} className="px-3 py-6 text-center text-ink-3">
                  No rows yet.
                </td>
              </tr>
            )}
            {rows.map((r, i) => {
              const label = (r as unknown as Row)._row as string | undefined;
              return (
                <tr key={r.id} className="border-t border-rule align-top">
                  {fixed && <th scope="row" className="max-w-56 px-3 py-2.5 text-left font-normal">{label}</th>}
                  {columns.map((c) => {
                    if (c.type === "static")
                      return (
                        <td key={c.id} className="px-3 py-2.5 text-ink-2">
                          {c.values?.[i] ?? ""}
                        </td>
                      );
                    const err = rowErrors?.[i]?.[c.id];
                    const name = `${f.id}.${i}.${c.id}`;
                    const a11y = { "aria-label": `${c.label}${label ? `, ${label}` : `, row ${i + 1}`}`, "aria-invalid": !!err || undefined };
                    return (
                      <td key={c.id} className="px-2 py-1.5">
                        <Cell column={c} name={name} register={register} a11y={a11y} />
                        {err && <p className="mt-1 text-[12px] text-danger">{err.message}</p>}
                      </td>
                    );
                  })}
                  {!fixed && (
                    <td className="px-1 py-1.5">
                      <button
                        type="button"
                        onClick={() => removeRow(i)}
                        className="grid size-9 place-items-center rounded-[var(--radius-control)] text-ink-2 hover:bg-danger-tint hover:text-danger"
                        aria-label={`Remove row ${i + 1}`}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!fixed && (
        <Button type="button" variant="secondary" className="mt-2" onClick={() => append(emptyRow(f.columns ?? []) as never)}>
          <Plus />
          Add row
        </Button>
      )}
    </div>
  );
}

function Cell({
  column: c,
  name,
  register,
  a11y,
}: {
  column: TableColumn;
  name: string;
  register: ReturnType<typeof useFormContext<FormValues>>["register"];
  a11y: Record<string, unknown>;
}) {
  const reg = register(name as never);
  switch (c.type) {
    case "checkbox":
      return (
        <div className="flex h-10 items-center px-1">
          <input type="checkbox" {...reg} {...a11y} className={tick} />
        </div>
      );
    case "dropdown":
      return (
        <NativeSelect {...reg} {...a11y} className="h-10 min-w-32">
          <option value="">Choose...</option>
          {c.options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </NativeSelect>
      );
    case "textarea":
      return <Textarea {...reg} {...a11y} rows={2} className="min-h-10 min-w-48" />;
    case "date":
      return <Input type="date" {...reg} {...a11y} className="h-10" />;
    case "number":
      if (c.formula) return <Input {...reg} {...a11y} readOnly tabIndex={-1} placeholder="Calculated" className="tabular h-10 min-w-24 cursor-default bg-surface-2" />;
      return <Input type="number" inputMode="decimal" step="any" {...reg} {...a11y} className="tabular h-10 min-w-24" />;
    default:
      return <Input {...reg} {...a11y} className="h-10 min-w-32" />;
  }
}
