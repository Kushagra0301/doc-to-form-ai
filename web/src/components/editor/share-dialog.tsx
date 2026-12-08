"use client";

import { useState } from "react";
import { Dialog } from "radix-ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Link2, Users, X } from "lucide-react";
import { useCopied } from "@/components/ui/action";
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
// Only the owner changes these, and only when they press Save; editors and viewers see them.
export function ShareButton({ formId }: { formId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" className="hidden sm:inline-flex" onClick={() => setOpen(true)}>
        <Users />
        Share
      </Button>
      <ShareDialog formId={formId} open={open} onOpenChange={setOpen} />
    </>
  );
}

// The dialog on its own, so the forms list can open it from a row.
export function ShareDialog({ formId, open, onOpenChange }: { formId: string | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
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
          {open && formId && <SharePanel formId={formId} onDone={() => onOpenChange(false)} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// The address people open to fill the form in, with a button that copies it.
function CopyLink({ formId }: { formId: string }) {
  const { copied, copy } = useCopied();
  const url = typeof window === "undefined" ? `/forms/${formId}` : `${window.location.origin}/forms/${formId}`;
  return (
    <div className="mt-2 flex gap-2">
      <label htmlFor="fill-link" className="sr-only">
        Link to fill it in
      </label>
      <Input id="fill-link" readOnly value={url} onFocus={(e) => e.target.select()} className="min-w-0 flex-1 text-[13px] text-ink-2" />
      <Button variant="secondary" onClick={() => copy(url)} className="w-32">
        {copied ? <Check className="text-success" /> : <Link2 />}
        {copied ? "Copied" : "Copy link"}
      </Button>
    </div>
  );
}

type Role = "editor" | "viewer";
type Draft = { fill: FillAccess; shares: { email: string; role: Role }[] };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const draftOf = (a: FormAccess): Draft => ({ fill: a.fillAccess, shares: a.shares.map((s) => ({ email: s.email, role: s.role as Role })) });

function SharePanel({ formId, onDone }: { formId: string; onDone: () => void }) {
  const access = useQuery({ queryKey: ["form-access", formId], queryFn: () => api.getAccess(formId) });
  if (access.isLoading) return <div className="skeleton mt-5 h-40" />;
  if (access.isError || !access.data) return <p className="mt-5 text-[13px] text-danger">{errorText(access.error)}</p>;
  return <ShareForm formId={formId} saved={access.data} onDone={onDone} />;
}

// Changes are held here until Save, so trying settings out doesn't fill the activity log
// or reach people half-done. Close or Cancel drops them.
function ShareForm({ formId, saved, onDone }: { formId: string; saved: FormAccess; onDone: () => void }) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => draftOf(saved));
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("editor");
  const [emailError, setEmailError] = useState<string | null>(null);
  const manage = saved.canManage;
  const fill = FILL.find((f) => f.value === draft.fill) ?? FILL[0];

  // An email typed but not yet in the list is added by Save too.
  const typed = email.trim().toLowerCase();
  function check(e: string): string | null {
    if (!EMAIL.test(e)) return "Enter a full email address, like name@example.com.";
    if (e === saved.ownerEmail?.toLowerCase()) return "That's the owner. They already have full access.";
    return null;
  }
  function addTyped(d: Draft): Draft | null {
    if (!typed) return d;
    const problem = check(typed);
    if (problem) {
      setEmailError(problem);
      return null;
    }
    const rest = d.shares.filter((s) => s.email !== typed);
    return { ...d, shares: [...rest, { email: typed, role }] };
  }

  const before = new Map(saved.shares.map((s) => [s.email, s.role as Role]));
  const changes = (d: Draft) => ({
    fill: d.fill !== saved.fillAccess,
    removed: saved.shares.filter((s) => !d.shares.some((x) => x.email === s.email)).map((s) => s.email),
    upserts: d.shares.filter((s) => before.get(s.email) !== s.role),
  });
  const c = changes(draft);
  const dirty = c.fill || c.removed.length > 0 || c.upserts.length > 0 || !!typed;

  const save = useMutation({
    mutationFn: async (d: Draft) => {
      const ch = changes(d);
      let latest = saved;
      if (ch.fill) latest = await api.setFillAccess(formId, d.fill);
      for (const e of ch.removed) latest = await api.unshare(formId, e);
      for (const s of ch.upserts) latest = await api.share(formId, s.email, s.role);
      return { latest, added: ch.upserts.filter((s) => !before.has(s.email)).map((s) => s.email) };
    },
    onSuccess: ({ latest, added }) => {
      qc.setQueryData(["form-access", formId], latest);
      qc.invalidateQueries({ queryKey: ["form-activity", formId] });
      toast.success("Sharing saved", {
        description: added.length ? `${added.join(", ")} will see it in their forms after signing in with that email.` : undefined,
      });
      onDone();
    },
    onError: (e) => {
      // Some changes may have gone through: show what the server has now.
      qc.invalidateQueries({ queryKey: ["form-access", formId] });
      toast.error("Couldn't save sharing", { description: errorText(e) });
    },
  });

  return (
    <div className="mt-5 space-y-6">
      <section>
        <Label htmlFor="fill-access">Who can fill it in</Label>
        <NativeSelect
          id="fill-access"
          className="mt-1.5 w-full"
          value={draft.fill}
          disabled={!manage}
          onChange={(e) => setDraft({ ...draft, fill: e.target.value as FillAccess })}
        >
          {FILL.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </NativeSelect>
        <p className="mt-1.5 text-[12px] text-ink-2">{fill.help} Only published forms can be filled in.</p>
        <CopyLink formId={formId} />
      </section>

      <section>
        <h3 className="text-[13px] font-medium">Who can edit it or see answers</h3>
        <p className="mt-0.5 text-[12px] text-ink-2">Your teammates. This is separate from who fills it in.</p>
        {manage && (
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const next = addTyped(draft);
              if (next) {
                setDraft(next);
                setEmail("");
              }
            }}
          >
            <label htmlFor="share-email" className="sr-only">
              Email address
            </label>
            <Input
              id="share-email"
              type="email"
              placeholder="Add someone by email"
              value={email}
              aria-invalid={!!emailError}
              aria-describedby={emailError ? "share-email-error" : undefined}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailError(null);
              }}
              className="min-w-0 flex-1"
            />
            <label htmlFor="share-role" className="sr-only">
              Role
            </label>
            <NativeSelect id="share-role" value={role} onChange={(e) => setRole(e.target.value as Role)} className="w-28">
              <option value="editor">Editor</option>
              <option value="viewer">Viewer</option>
            </NativeSelect>
          </form>
        )}
        {emailError && (
          <p id="share-email-error" className="mt-1.5 text-[12px] text-danger">
            {emailError}
          </p>
        )}
        <ul className="mt-3 divide-y divide-rule rounded-[var(--radius-control)] border border-rule">
          <li className="flex items-center gap-3 px-3 py-2 text-[13px]">
            <span className="min-w-0 flex-1 truncate">{saved.ownerEmail ?? "Unknown owner"}</span>
            <span className="text-ink-2">Owner</span>
          </li>
          {draft.shares.map((s) => (
            <li key={s.email} className="flex items-center gap-3 px-3 py-2 text-[13px]">
              <span className="min-w-0 flex-1 truncate">
                {s.email}
                {!before.has(s.email) && <span className="ml-2 text-[12px] text-ink-3">new</span>}
              </span>
              {manage ? (
                <>
                  <label htmlFor={`role-${s.email}`} className="sr-only">
                    Role for {s.email}
                  </label>
                  <NativeSelect
                    id={`role-${s.email}`}
                    value={s.role}
                    className="h-8 w-28 text-[13px]"
                    onChange={(e) =>
                      setDraft({ ...draft, shares: draft.shares.map((x) => (x.email === s.email ? { ...x, role: e.target.value as Role } : x)) })
                    }
                  >
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </NativeSelect>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${s.email}`}
                    onClick={() => setDraft({ ...draft, shares: draft.shares.filter((x) => x.email !== s.email) })}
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
        {manage && c.removed.length > 0 && (
          <p className="mt-2 text-[12px] text-ink-2">Removing {c.removed.join(", ")} when you save.</p>
        )}
        {!manage && <p className="mt-2 text-[12px] text-ink-2">Only the owner can change who has access.</p>}
      </section>

      <Activity formId={formId} />

      {manage && (
        <div className="sticky -bottom-5 -mx-5 -mb-5 flex items-center justify-end gap-2 border-t border-rule bg-surface px-5 py-3">
          <Button variant="ghost" onClick={onDone} disabled={save.isPending}>
            Cancel
          </Button>
          <Button
            loading={save.isPending}
            disabled={!dirty}
            title={dirty ? undefined : "Nothing has changed yet"}
            onClick={() => {
              const next = addTyped(draft);
              if (next) save.mutate(next);
            }}
          >
            Save changes
          </Button>
        </div>
      )}
    </div>
  );
}

function Activity({ formId }: { formId: string }) {
  const activity = useQuery({ queryKey: ["form-activity", formId], queryFn: () => api.activity(formId) });
  return (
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
  );
}
