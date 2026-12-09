"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { FormProvider, useForm, useFormContext, useWatch, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { Resolver } from "react-hook-form";
import { ChevronDown, ChevronsDownUp, ChevronsUpDown, CircleAlert, CircleCheck, History } from "lucide-react";
import { computeAll, hasFormulas } from "@/lib/formula";
import { cn } from "@/lib/utils";
import { api, ApiError } from "@/lib/api";
import { buildSchema, defaultValues, hasInputs, isAnswered, toSubmission, type FormValues } from "@/lib/build-zod";
import { withoutDisabled, type FormDefinition } from "@/lib/form-schema";
import { Button } from "@/components/ui/button";
import { FieldControl } from "./field-control";
import { useShake } from "@/components/ui/action";

// Renders a form definition as a working form.
// mode "live": a published form; Submit saves a response through the API.
// mode "preview": a draft; Submit only checks the answers, nothing is saved.
export function FormRenderer({
  definition: full,
  formId,
  mode,
  responsesHref,
}: {
  definition: FormDefinition;
  formId?: string;
  mode: "live" | "preview";
  responsesHref?: string;
}) {
  // Questions turned off in the editor are not shown or asked.
  const definition = useMemo(() => withoutDisabled(full), [full]);
  const schema = useMemo(() => buildSchema(definition), [definition]);
  const defaults = useMemo(() => defaultValues(definition), [definition]);
  const fields = useMemo(() => definition.sections.flatMap((s) => s.fields).filter((f) => f.type !== "static_text"), [definition]);

  // Answers are kept in this browser while a live form is filled in, so a refresh or a closed tab
  // doesn't lose them (save-and-continue in Typeform, Jotform and others). Cleared after sending.
  // The key includes the field ids, so answers saved for an older version of the form are ignored.
  // This component only mounts after hydration, so reading localStorage on first render is safe.
  const draftKey = mode === "live" && formId ? `answers:${formId}:${fields.map((f) => f.id).join(",")}` : null;
  const [draft] = useState<FormValues | null>(() => {
    if (!draftKey) return null;
    try {
      const saved = localStorage.getItem(draftKey);
      return saved ? (JSON.parse(saved) as FormValues) : null;
    } catch {
      return null;
    }
  });
  const [restored, setRestored] = useState(!!draft);
  const lockedDefaults = Object.fromEntries(fields.filter((f) => f.readOnly).map((f) => [f.id, defaults[f.id]]));

  const methods = useForm<FormValues>({
    // The schema is built at runtime, so TypeScript can't infer its type; FormValues describes it.
    resolver: zodResolver(schema) as unknown as Resolver<FormValues>,
    // A saved draft can't change a read-only answer.
    defaultValues: draft ? { ...defaults, ...draft, ...lockedDefaults } : defaults,
    // Errors appear when the user leaves a field, then update as they type (NN/g, CXL guidance).
    mode: "onTouched",
    // On a failed submit, focus goes to the error summary instead (GOV.UK pattern), which links to each field.
    shouldFocusError: false,
  });
  const [done, setDone] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const errors = methods.formState.errors;
  const errorList = fields.filter((f) => errors[f.id]).map((f) => ({ field: f, message: messageOf(errors[f.id]) }));
  const errorCount = errorList.length;

  const values = useWatch({ control: methods.control });
  const touched = methods.formState.isDirty;
  useEffect(() => {
    if (!draftKey || !touched) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(draftKey, JSON.stringify(values));
      } catch {}
    }, 500);
    return () => clearTimeout(t);
  }, [draftKey, values, touched]);
  const forgetDraft = () => {
    if (draftKey) localStorage.removeItem(draftKey);
  };

  const required = fields.filter((f) => f.required && hasInputs(f) && !(f.type === "checklist" && f.validation?.checklistRule === "none"));
  const answered = required.filter((f) => isAnswered(f, values[f.id])).length;

  // Sections can be folded away; a folded section stays in the page (hidden), so its answers
  // are kept and still checked.
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const sectionOf = (fieldId: string) => definition.sections.find((s) => s.fields.some((f) => f.id === fieldId))?.id;
  const toggleSection = (id: string) =>
    setFolded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allFolded = folded.size === definition.sections.length;

  // The submit button shakes once when the answers can't be sent; the summary says why.
  const [submitScope, shakeSubmit] = useShake<HTMLDivElement>();

  function showSummary(errs?: FieldErrors<FormValues>) {
    shakeSubmit();
    // Open any folded section that has a problem in it.
    if (errs) {
      const bad = new Set(Object.keys(errs).map(sectionOf).filter(Boolean) as string[]);
      setFolded((prev) => new Set([...prev].filter((id) => !bad.has(id))));
    }
    // Wait for the summary to render, then move focus to it so screen readers announce the errors.
    requestAnimationFrame(() => document.getElementById("error-summary")?.focus());
  }

  function goTo(fieldId: string) {
    const sec = sectionOf(fieldId);
    if (sec && folded.has(sec)) {
      toggleSection(sec);
      requestAnimationFrame(() => goTo(fieldId));
      return;
    }
    const el = document.querySelector<HTMLElement>(`[data-field-id="${CSS.escape(fieldId)}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.querySelector<HTMLElement>("input, select, textarea, button, [tabindex]")?.focus({ preventScroll: true });
  }

  async function onValid(values: FormValues) {
    setServerError(null);
    if (mode === "preview" || !formId) {
      setDone(true);
      return;
    }
    try {
      await api.submitForm(formId, toSubmission(definition, values));
      forgetDraft();
      setDone(true);
    } catch (e) {
      if (e instanceof ApiError && e.errors) {
        // The API found problems the browser didn't: show each under its field.
        for (const [key, messages] of Object.entries(e.errors)) methods.setError(key, { message: messages[0] });
        setServerError("Some answers need fixing.");
        showSummary();
      } else {
        setServerError(e instanceof ApiError ? (e.detail ?? e.title) : "Couldn't send the form. Try again.");
        shakeSubmit();
      }
    }
  }

  if (done)
    return (
      <div role="status" className="flex flex-col items-center rounded-[var(--radius-panel)] border border-rule px-6 py-14 text-center">
        <CircleCheck className="size-8 text-success" />
        <p className="mt-3 text-[18px] font-medium">{mode === "live" ? "Response saved" : "All answers are valid"}</p>
        <p className="mt-1 max-w-md text-[15px] text-ink-2">
          {mode === "live"
            ? "Thank you. Your answers were recorded."
            : "This is a preview, so nothing was saved. Publish the form to collect responses."}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button
            variant="secondary"
            onClick={() => {
              methods.reset(defaults);
              setRestored(false);
              setDone(false);
            }}
          >
            {mode === "live" ? "Fill in another response" : "Back to the form"}
          </Button>
          {mode === "live" && responsesHref && (
            <Button asChild>
              <Link href={responsesHref}>See all responses</Link>
            </Button>
          )}
        </div>
      </div>
    );

  return (
    <FormProvider {...methods}>
      {hasFormulas(definition) && <Calculations definition={definition} />}
      <form noValidate onSubmit={methods.handleSubmit(onValid, showSummary)} className="space-y-10">
        {restored && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[var(--radius-panel)] border border-rule bg-surface px-4 py-3 text-[14px]">
            <History className="size-4 shrink-0 text-ink-2" />
            <span className="flex-1">Your earlier answers on this device were brought back.</span>
            <button
              type="button"
              className="font-medium underline underline-offset-2 hover:no-underline"
              onClick={() => {
                forgetDraft();
                methods.reset(defaults);
                setRestored(false);
              }}
            >
              Start again
            </button>
          </div>
        )}

        {/* Error summary: what to fix, each linked to its field (GOV.UK, NN/g). */}
        {methods.formState.isSubmitted && errorCount > 0 && (
          <div
            id="error-summary"
            tabIndex={-1}
            role="alert"
            aria-labelledby="error-summary-title"
            className="rounded-[var(--radius-panel)] border-2 border-danger bg-danger-tint px-5 py-4 focus:outline-none"
          >
            <h2 id="error-summary-title" className="flex items-center gap-2 text-[16px] font-semibold text-danger">
              <CircleAlert className="size-5 shrink-0" />
              {errorCount === 1 ? "1 answer needs fixing" : `${errorCount} answers need fixing`}
            </h2>
            <ul className="mt-2 space-y-1 pl-7">
              {errorList.map(({ field, message }) => (
                <li key={field.id}>
                  <a
                    href={`#${field.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      goTo(field.id);
                    }}
                    className="text-[14px] text-danger underline underline-offset-2 hover:no-underline"
                  >
                    {message}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        {(definition.sections.length > 1 || required.length > 0) && (
          <div className="!mb-4 flex flex-wrap items-center justify-between gap-2">
            {required.length > 0 ? (
              <p className="text-[13px] text-ink-2">
                Questions marked{" "}
                <span aria-hidden className="font-medium text-danger">
                  *
                </span>
                <span className="sr-only">with an asterisk</span> must be answered.
              </p>
            ) : (
              <span />
            )}
            {definition.sections.length > 1 && (
              <Button type="button" variant="ghost" className="h-8 px-2 text-[13px] text-ink-2" onClick={() => setFolded(allFolded ? new Set() : new Set(definition.sections.map((s) => s.id)))}>
                {allFolded ? <ChevronsUpDown /> : <ChevronsDownUp />}
                {allFolded ? "Expand all sections" : "Collapse all sections"}
              </Button>
            )}
          </div>
        )}

        {definition.sections.map((s) => {
          const open = !folded.has(s.id);
          const inputs = s.fields.filter(hasInputs);
          const answeredHere = inputs.filter((f) => isAnswered(f, values[f.id])).length;
          return (
            <section key={s.id} aria-labelledby={`sec-${s.id}`} className="space-y-6">
              <div className="border-b border-rule pb-3">
                <h2 id={`sec-${s.id}`} className="text-[20px] font-medium tracking-[-0.02em]">
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={`sec-body-${s.id}`}
                    onClick={() => toggleSection(s.id)}
                    className="-mx-1 flex w-[calc(100%+0.5rem)] items-center gap-2 rounded-[var(--radius-control)] px-1 text-left hover:bg-ink/5"
                  >
                    <ChevronDown className={cn("size-5 shrink-0 text-ink-2 transition-transform duration-150", !open && "-rotate-90")} aria-hidden />
                    <span className="flex-1">{s.title}</span>
                    {inputs.length > 0 && (
                      <span className="tabular shrink-0 text-[13px] font-normal tracking-normal text-ink-2">
                        {answeredHere} of {inputs.length} answered
                      </span>
                    )}
                  </button>
                </h2>
                {s.description && open && <p className="mt-1 pl-8 text-[15px] text-ink-2">{s.description}</p>}
              </div>
              <div id={`sec-body-${s.id}`} hidden={!open} className="space-y-6">
                {s.fields.map((f) => (
                  <FieldControl key={f.id} field={f} />
                ))}
              </div>
            </section>
          );
        })}

        <div className="sticky bottom-0 -mx-4 border-t border-rule bg-ground/95 px-4 py-4 backdrop-blur-sm sm:mx-0 sm:rounded-[var(--radius-panel)] sm:border sm:px-5">
          {(serverError || (methods.formState.isSubmitted && errorCount > 0)) && (
            <p className="mb-3 flex items-center gap-2 text-[14px] text-danger">
              <CircleAlert className="size-4 shrink-0" />
              {serverError && errorCount === 0
                ? serverError
                : `${errorCount} answer${errorCount === 1 ? " needs" : "s need"} fixing. See the list at the top.`}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              {required.length > 0 && (
                <div className="mb-1.5 flex max-w-xs items-center gap-2.5">
                  <div
                    className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2"
                    role="progressbar"
                    aria-label="Required answers given"
                    aria-valuemin={0}
                    aria-valuemax={required.length}
                    aria-valuenow={answered}
                  >
                    <div
                      className="h-full rounded-full bg-ink transition-[width] duration-300"
                      style={{ width: `${(answered / required.length) * 100}%` }}
                    />
                  </div>
                  <span className="tabular shrink-0 text-[13px] font-medium">
                    {answered} of {required.length}
                  </span>
                </div>
              )}
              <p className="text-[13px] text-ink-2">
                {mode === "preview" ? "Preview: answers are checked but not saved." : "Questions marked * must be answered."}
              </p>
            </div>
            <div ref={submitScope}>
              <Button type="submit" size="lg" loading={methods.formState.isSubmitting}>
                {mode === "preview" ? "Check answers" : "Submit form"}
              </Button>
            </div>
          </div>
        </div>
      </form>
    </FormProvider>
  );
}

// The first message in a field's errors; tables keep theirs per row and cell.
function messageOf(err: FieldErrors[string]): string {
  if (!err) return "Check this field.";
  if (typeof err.message === "string" && err.message) return err.message;
  for (const v of Object.values(err)) {
    if (v && typeof v === "object") {
      const m = messageOf(v as FieldErrors[string]);
      if (m !== "Check this field.") return m;
    }
  }
  return "Check this field.";
}

// Keeps calculated answers up to date: whenever an answer changes, every formula is worked out
// again and the results are written into their (read-only) fields and table cells.
function Calculations({ definition }: { definition: FormDefinition }) {
  const { control, getValues, setValue, formState } = useFormContext<FormValues>();
  const values = useWatch({ control });
  const submitted = formState.isSubmitted;
  useEffect(() => {
    const results = computeAll(definition, getValues());
    for (const [name, value] of Object.entries(results))
      if ((getValues(name as never) as unknown) !== value) setValue(name as never, value as never, { shouldValidate: submitted });
  }, [definition, values, getValues, setValue, submitted]);
  return null;
}
