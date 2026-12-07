"use client";

import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import type { FieldType, FormDefinition, FormField, FormSection } from "./form-schema";

// The editor's state. Every change goes through update(), which saves the previous version
// for undo. Immer lets the recipes "mutate" a draft while the store stays immutable.

export type Selection = { kind: "section"; sectionId: string } | { kind: "field"; sectionId: string; fieldId: string } | null;

interface EditorState {
  // Which form is loaded, so the editor knows when the store holds the right one.
  formId: string | null;
  definition: FormDefinition | null;
  selection: Selection;
  past: FormDefinition[];
  future: FormDefinition[];
  // Increases on every change; the autosave watches it.
  revision: number;
  load: (formId: string, def: FormDefinition) => void;
  update: (recipe: (def: FormDefinition) => void) => void;
  select: (s: Selection) => void;
  undo: () => void;
  redo: () => void;
}

const HISTORY = 100;

export const useEditor = create<EditorState>()(
  immer((set, get) => ({
    formId: null,
    definition: null,
    selection: null,
    past: [],
    future: [],
    revision: 0,

    load: (formId, def) => set({ formId, definition: def, past: [], future: [], selection: null, revision: 0 }),

    update: (recipe) => {
      const before = get().definition;
      if (!before) return;
      set((s) => {
        recipe(s.definition!);
        s.past.push(before);
        if (s.past.length > HISTORY) s.past.shift();
        s.future = [];
        s.revision++;
      });
    },

    select: (selection) => set({ selection }),

    undo: () =>
      set((s) => {
        const prev = s.past.pop();
        if (!prev || !s.definition) return;
        s.future.push(s.definition);
        s.definition = prev;
        s.revision++;
      }),

    redo: () =>
      set((s) => {
        const next = s.future.pop();
        if (!next || !s.definition) return;
        s.past.push(s.definition);
        s.definition = next;
        s.revision++;
      }),
  })),
);

// ---- helpers used by the editor ----

export function slug(text: string) {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40) || "item"
  );
}

// A new id that no other field or section uses yet: "dosage", then "dosage_2", ...
export function uniqueId(def: FormDefinition, base: string) {
  const used = new Set(def.sections.flatMap((s) => [s.id, ...s.fields.map((f) => f.id)]));
  const root = slug(base);
  if (!used.has(root)) return root;
  let i = 2;
  while (used.has(`${root}_${i}`)) i++;
  return `${root}_${i}`;
}

export function newField(def: FormDefinition, type: FieldType): FormField {
  const label = type === "static_text" ? "Note" : "New question";
  const f: FormField = { id: uniqueId(def, type === "static_text" ? "note" : "question"), type, label, required: false };
  if (["dropdown", "radio", "checkbox_group", "checklist"].includes(type))
    f.options = [
      { value: "option_1", label: "Option 1" },
      { value: "option_2", label: "Option 2" },
    ];
  if (type === "table" || type === "repeating_table") f.columns = [{ id: "column_1", label: "Column 1", type: "text", required: false }];
  if (type === "table") f.fixedRows = ["Row 1", "Row 2"];
  if (type === "static_text") f.content = "Write the instructions or information to show here.";
  if (type === "checklist") f.validation = { checklistRule: "all" };
  return f;
}

export function newSection(def: FormDefinition): FormSection {
  return { id: uniqueId(def, "section"), title: "New section", fields: [] };
}

export function findField(def: FormDefinition, fieldId: string) {
  for (const s of def.sections) {
    const f = s.fields.find((x) => x.id === fieldId);
    if (f) return { section: s, field: f };
  }
  return null;
}

// "sections[2].fields[4].options" -> the section and field it points to.
export function selectionFromPath(def: FormDefinition, path: string): Selection {
  const m = path.match(/^sections\[(\d+)\](?:\.fields\[(\d+)\])?/);
  if (!m) return null;
  const section = def.sections[Number(m[1])];
  if (!section) return null;
  const field = m[2] !== undefined ? section.fields[Number(m[2])] : undefined;
  return field ? { kind: "field", sectionId: section.id, fieldId: field.id } : { kind: "section", sectionId: section.id };
}
