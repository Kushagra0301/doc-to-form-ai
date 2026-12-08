"use client";

import { useState } from "react";
import { Dialog } from "radix-ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Users, X } from "lucide-react";
import { api } from "@/lib/api";
import { errorText } from "@/lib/queries";
import type { FillAccess, FormAccess } from "@/lib/form-schema";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/inputs";
import { timeAgo } from "@/lib/utils";

const FILL: { value: FillAccess; label: string; help: string }[] = [
  { value: "Anyone", label: "Anyone with the link", help: "No sign-in needed to fill it in." },
  { value: "SignedIn", label: "Anyone signed in", help: "People sign in first, so you know who answered." },
  { value: "Shared", label: "Only people added here", help: "Everyone else is told the form isn't shared with them." },
];

const ACTIONS: Record<string, string> = {
  "form.created": "created the form",
  "document.analysed": "made the form from the document",
  "form.published": "published",
  "form.new_version": "started a new version",
  "form.shared": "shared with",
  "form.share_changed": "changed access for",
  "form.unshared": "removed",
  "form.fill_access": "set who can fill it in to",
};

// The log stores the setting's name ("SignedIn"); show the words from the menu instead.
function detailText(action: string, detail: string) {
  if (action !== "form.fill_access") return detail;
  const label = FILL.find((f) => f.value === detail)?.label ?? detail;
  return `"${label.charAt(0).toLowerCase()}${label.slice(1)}"`;
}

// Sharing: who can open the form in the workspace (editors and viewers), and who can fill it in.
// Only the owner changes these; editors and viewers see them.
export function ShareButton({ formId }: { formId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button variant="secondary" className="hidden sm:inline-flex">
          <Users />
          Share
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-[fade-in_150ms_ease-out]" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 max-h-[85vh] w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[var(--radius-panel)] border border-rule bg-surface p-5 shadow-[var(--shadow-float)] data-[state=open]:animate-[fade-in_150ms_ease-out]">
          <Dialog.Title className="text-[16px] font-semibold">Share this form</Dialog.Title>
          <Dialog.Description className="mt-1 text-[13px] text-ink-2">
            Editors can change and publish it. Viewers can look at it and its answers. Its source document is visible to both.
          </Dialog.Description>
          <Dialog.Close className="absolute top-4 right-4 grid size-8 place-items-center rounded-[var(--radius-control)] text-ink-2 hover:bg-surface-2">
            <X className="size-4" />
            <span className="sr-only">Close</span>
          </Dialog.Close>
          {open && <SharePanel formId={formId} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function SharePanel({ formId }: { formId: string }) {
  const qc = useQueryClient();
  const key = ["form-access", formId];
  const access = useQuery({ queryKey: key, queryFn: () => api.getAccess(formId) });
  const activity = useQuery({ queryKey: ["form-activity", formId], queryFn: () => api.activity(formId) });
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"editor" | "viewer">("editor");

  const apply = (a: FormAccess) => {
    qc.setQueryData(key, a);
    qc.invalidateQueries({ queryKey: ["form-activity", formId] });
  };
  const fail = (e: unknown) => toast.error("Couldn't change access", { description: errorText(e) });

  const setFill = useMutation({ mutationFn: (f: FillAccess) => api.setFillAccess(formId, f), onSuccess: apply, onError: fail });
  const share = useMutation({
    mutationFn: (v: { email: string; role: "editor" | "viewer" }) => api.share(formId, v.email, v.role),
    onSuccess: (a, v) => {
      apply(a);
      setEmail("");
      toast.success(`Shared with ${v.email.trim().toLowerCase()}`, { description: "They'll see it in their forms after they sign in with that email." });
    },
    onError: fail,
  });
  const unshare = useMutation({ mutationFn: (e: string) => api.unshare(formId, e), onSuccess: apply, onError: fail });

  if (access.isLoading) return <div className="skeleton mt-5 h-40" />;
  if (access.isError || !access.data) return <p className="mt-5 text-[13px] text-danger">{errorText(access.error)}</p>;
  const a = access.data;
  const manage = a.canManage;
  const fill = FILL.find((f) => f.value === a.fillAccess) ?? FILL[0];

  return (
    <div className="mt-5 space-y-6">
      <section>
        <Label htmlFor="fill-access">Who can fill it in</Label>
        <NativeSelect
          id="fill-access"
          className="mt-1.5 w-full"
          value={a.fillAccess}
          disabled={!manage || setFill.isPending}
          onChange={(e) => setFill.mutate(e.target.value as FillAccess)}
        >
          {FILL.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </NativeSelect>
        <p className="mt-1.5 text-[12px] text-ink-2">{fill.help} Only published forms can be filled in.</p>
      </section>

      <section>
        <h3 className="text-[13px] font-medium">Who can edit it or see answers</h3>
        <p className="mt-0.5 text-[12px] text-ink-2">Your teammates. This is separate from who fills it in.</p>
        {manage && (
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (email.trim()) share.mutate({ email, role });
            }}
          >
            <label htmlFor="share-email" className="sr-only">
              Email address
            </label>
            <Input
              id="share-email"
              type="email"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-w-0 flex-1"
            />
            <label htmlFor="share-role" className="sr-only">
              Role
            </label>
            <NativeSelect id="share-role" value={role} onChange={(e) => setRole(e.target.value as "editor" | "viewer")} className="w-28">
              <option value="editor">Editor</option>
              <option value="viewer">Viewer</option>
            </NativeSelect>
            <Button type="submit" loading={share.isPending} disabled={!email.trim()}>
              Add
            </Button>
          </form>
        )}
        <ul className="mt-3 divide-y divide-rule rounded-[var(--radius-control)] border border-rule">
          <li className="flex items-center gap-3 px-3 py-2 text-[13px]">
            <span className="min-w-0 flex-1 truncate">{a.ownerEmail ?? "Unknown owner"}</span>
            <span className="text-ink-2">Owner</span>
          </li>
          {a.shares.map((s) => (
            <li key={s.email} className="flex items-center gap-3 px-3 py-2 text-[13px]">
              <span className="min-w-0 flex-1 truncate">{s.email}</span>
              {manage ? (
                <>
                  <label htmlFor={`role-${s.email}`} className="sr-only">
                    Role for {s.email}
                  </label>
                  <NativeSelect
                    id={`role-${s.email}`}
                    value={s.role}
                    className="h-8 w-28 text-[13px]"
                    onChange={(e) => share.mutate({ email: s.email, role: e.target.value as "editor" | "viewer" })}
                  >
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </NativeSelect>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${s.email}`}
                    disabled={unshare.isPending}
                    onClick={() => unshare.mutate(s.email)}
                  >
                    <X />
                  </Button>
                </>
              ) : (
                <span className="text-ink-2 capitalize">{s.role}</span>
              )}
            </li>
          ))}
        </ul>
        {!manage && <p className="mt-2 text-[12px] text-ink-2">Only the owner can change who has access.</p>}
      </section>

      <section>
        <h3 className="text-[13px] font-medium">Recent activity</h3>
        {activity.data?.length ? (
          <ul className="mt-2 space-y-1.5 text-[12px] text-ink-2">
            {activity.data.slice(0, 8).map((e, i) => (
              <li key={i} className="flex gap-2">
                <span className="tabular shrink-0 text-ink-3">{timeAgo(e.at)}</span>
                <span className="min-w-0">
                  <span className="text-ink">{e.actor}</span> {ACTIONS[e.action] ?? e.action.replace(/[._]/g, " ")}
                  {e.detail && e.action !== "form.created" ? ` ${detailText(e.action, e.detail)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[12px] text-ink-3">{activity.isLoading ? "Loading…" : "Nothing recorded yet."}</p>
        )}
      </section>
    </div>
  );
}
