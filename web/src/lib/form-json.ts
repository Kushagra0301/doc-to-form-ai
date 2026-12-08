import { api } from "@/lib/api";
import type { FormDefinition } from "@/lib/form-schema";

// Every form is stored as one JSON definition (see form-schema.ts). These helpers let people
// take that JSON out, bring it back in, and copy a form.

function fileName(title: string) {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${slug || "form"}.form.json`;
}

export function downloadFormJson(def: FormDefinition) {
  const blob = new Blob([JSON.stringify(def, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName(def.title);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function copyFormJson(def: FormDefinition) {
  return navigator.clipboard.writeText(JSON.stringify(def, null, 2));
}

export function duplicateForm(def: FormDefinition, documentId?: string | null) {
  return api.createForm({ ...def, title: `${def.title} (copy)` }, documentId);
}

// Accepts a definition, or a whole form as the API returns it ({ definition: ... }).
export async function importFormJson(file: File) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error("This file isn't valid JSON.");
  }
  const def = (parsed as { definition?: unknown })?.definition ?? parsed;
  if (!def || typeof def !== "object" || !Array.isArray((def as FormDefinition).sections))
    throw new Error("This JSON isn't a form. It needs a title and a list of sections.");
  return api.createForm(def as FormDefinition, null);
}
