"use client";

import Link from "next/link";
import { use } from "react";
import { FileQuestion, FileText, Inbox, Lock, LogIn, SquarePen } from "lucide-react";
import { ApiError } from "@/lib/api";
import { errorText, useForm } from "@/lib/queries";
import { useHydrated } from "@/lib/use-hydrated";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState, Skeleton } from "@/components/ui/misc";
import { CopyButton } from "@/components/ui/action";
import { PageHeader } from "@/components/page-header";
import { FormRenderer } from "@/components/renderer/form-renderer";

// /forms/[id]: fill in a published form, or preview a draft.
export function FormFill({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const hydrated = useHydrated();
  const form = useForm(id);

  if (!hydrated || form.isLoading)
    return (
      <div>
        <div className="bg-band px-4 pt-8 pb-7 sm:px-6 lg:px-9">
          <Skeleton className="h-8 w-96 max-w-full" />
          <Skeleton className="mt-3 h-4 w-64 max-w-full" />
        </div>
        <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-11" />
            </div>
          ))}
        </div>
      </div>
    );

  // The form's owner decides who may fill it in. The API says 401 when signing in would help
  // and 403 when the form is only for the people it is shared with.
  const status = form.error instanceof ApiError ? form.error.status : 0;
  if (status === 401)
    return (
      <EmptyState
        icon={LogIn}
        title="Sign in to fill in this form"
        className="py-24"
        action={
          <Button asChild>
            <Link href={`/auth/sign-in?next=${encodeURIComponent(`/forms/${id}`)}`}>Sign in</Link>
          </Button>
        }
      >
        The owner of this form asks people to sign in first, so they know who answered.
      </EmptyState>
    );
  if (status === 403)
    return (
      <EmptyState icon={Lock} title="This form is shared with specific people" className="py-24">
        {form.error instanceof ApiError && form.error.detail
          ? form.error.detail
          : "You haven't been given access. Ask the form's owner to share it with you."}
      </EmptyState>
    );

  if (form.isError || !form.data)
    return (
      <EmptyState
        icon={FileQuestion}
        title="Form not found"
        className="py-24"
        action={
          <Button asChild variant="secondary">
            <Link href="/forms">See all forms</Link>
          </Button>
        }
      >
        {errorText(form.error)}
      </EmptyState>
    );

  const f = form.data;
  const live = f.status === "Published";

  return (
    <div>
      <PageHeader
        back={f.role === "filler" ? undefined : { href: "/forms", label: "Forms" }}
        title={f.definition.title}
        description={f.definition.description}
        actions={
          <>
            {live && <CopyButton text={() => window.location.href} label="Copy link" copiedLabel="Link copied" />}
            {f.role !== "filler" && (
              <Button asChild variant="secondary">
                <Link href={`/forms/${f.id}/responses`}>
                  <Inbox />
                  Responses
                </Link>
              </Button>
            )}
            {(f.role === "owner" || f.role === "editor") && (
              <Button asChild variant="secondary">
                <Link href={`/forms/${f.id}/edit`}>
                  <SquarePen />
                  Edit form
                </Link>
              </Button>
            )}
          </>
        }
      >
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-ink-2">
          <Badge tone={live ? "success" : "neutral"}>{live ? "Published" : "Draft preview"}</Badge>
          <span className="tabular">Version {f.version}</span>
          {f.documentId && (
            <Link href={`/documents/${f.documentId}`} className="inline-flex items-center gap-1.5 hover:text-ink hover:underline">
              <FileText className="size-4" />
              View source document
            </Link>
          )}
        </div>
      </PageHeader>

      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:py-10">
        <FormRenderer
          definition={f.definition}
          formId={f.id}
          mode={live ? "live" : "preview"}
          responsesHref={f.role !== "filler" ? `/forms/${f.id}/responses` : undefined}
        />
      </div>
    </div>
  );
}
