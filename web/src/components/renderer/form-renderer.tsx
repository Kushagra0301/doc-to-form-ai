"use client";

import { useMemo, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { Resolver } from "react-hook-form";
import { CircleAlert, CircleCheck } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { buildSchema, defaultValues, toSubmission, type FormValues } from "@/lib/build-zod";
import type { FormDefinition } from "@/lib/form-schema";
import { Button } from "@/components/ui/button";
import { FieldControl } from "./field-control";

// Renders a form definition as a working form.
// mode "live": a published form; Submit saves a response through the API.
// mode "preview": a draft; Submit only checks the answers, nothing is saved.
export function FormRenderer({ definition, formId, mode }: { definition: FormDefinition; formId?: string; mode: "live" | "preview" }) {
  const schema = useMemo(() => buildSchema(definition), [definition]);
  const defaults = useMemo(() => defaultValues(definition), [definition]);
  const methods = useForm<FormValues>({
    // The schema is built at runtime, so TypeScript can't infer its type; FormValues describes it.
    resolver: zodResolver(schema) as unknown as Resolver<FormValues>,
    defaultValues: defaults,
    // Errors appear when the user leaves a field, then update as they type (NN/g, CXL guidance).
    mode: "onTouched",
    shouldFocusError: true,
  });
  const [done, setDone] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const errorCount = Object.keys(methods.formState.errors).length;

  async function onValid(values: FormValues) {
    setServerError(null);
    if (mode === "preview" || !formId) {
      setDone(true);
      return;
    }
    try {
      await api.submitForm(formId, toSubmission(definition, values));
      setDone(true);
    } catch (e) {
      if (e instanceof ApiError && e.errors) {
        // The API found problems the browser didn't: show each under its field.
        for (const [key, messages] of Object.entries(e.errors)) methods.setError(key, { message: messages[0] });
        setServerError("Some answers need fixing. They are marked below.");
      } else setServerError(e instanceof ApiError ? (e.detail ?? e.title) : "Couldn't send the form. Try again.");
    }
  }

  if (done)
    return (
      <div role="status" className="flex flex-col items-center rounded-[var(--radius-panel)] border border-rule px-6 py-14 text-center">
        <CircleCheck className="size-8 text-success" />
        <p className="mt-3 text-[18px] font-medium">{mode === "live" ? "Response saved" : "All answers are valid"}</p>
        <p className="mt-1 max-w-md text-[15px] text-ink-2">
          {mode === "live" ? "Thank you. Your answers were recorded." : "This is a preview, so nothing was saved. Publish the form to collect responses."}
        </p>
        <Button
          variant="secondary"
          className="mt-6"
          onClick={() => {
            methods.reset(defaults);
            setDone(false);
          }}
        >
          {mode === "live" ? "Fill in another response" : "Back to the form"}
        </Button>
      </div>
    );

  return (
    <FormProvider {...methods}>
      <form noValidate onSubmit={methods.handleSubmit(onValid)} className="space-y-10">
        {definition.sections.map((s) => (
          <section key={s.id} aria-labelledby={`sec-${s.id}`} className="space-y-6">
            <div className="border-b border-rule pb-3">
              <h2 id={`sec-${s.id}`} className="text-[20px] font-medium tracking-[-0.02em]">
                {s.title}
              </h2>
              {s.description && <p className="mt-1 text-[15px] text-ink-2">{s.description}</p>}
            </div>
            {s.fields.map((f) => (
              <FieldControl key={f.id} field={f} />
            ))}
          </section>
        ))}

        <div className="sticky bottom-0 -mx-4 border-t border-rule bg-ground/95 px-4 py-4 backdrop-blur-sm sm:mx-0 sm:rounded-[var(--radius-panel)] sm:border sm:px-5">
          {(serverError || (methods.formState.isSubmitted && errorCount > 0)) && (
            <p role="alert" className="mb-3 flex items-center gap-2 text-[14px] text-danger">
              <CircleAlert className="size-4 shrink-0" />
              {serverError ?? `${errorCount} answer${errorCount === 1 ? " needs" : "s need"} fixing. The first one is selected.`}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13px] text-ink-2">{mode === "preview" ? "Preview: answers are checked but not saved." : "Fields without “Optional” must be filled in."}</p>
            <Button type="submit" size="lg" loading={methods.formState.isSubmitting}>
              {mode === "preview" ? "Check answers" : "Submit form"}
            </Button>
          </div>
        </div>
      </form>
    </FormProvider>
  );
}
