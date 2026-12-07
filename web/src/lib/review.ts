"use client";

import { create } from "zustand";

// Which sections of an AI-made form someone has checked against the original document.
// The AI can misread a document, so the editor asks for each section to be looked at
// before publishing (Adobe's and PlatoForms' import flows have the same review step).
// It's a working note for the person reviewing, so it lives in this browser only.
interface ReviewState {
  formId: string | null;
  // Off for forms not made from a document: there is nothing to check them against.
  enabled: boolean;
  checked: string[];
  load: (formId: string, enabled: boolean) => void;
  toggle: (sectionId: string) => void;
}

const key = (formId: string) => `review:${formId}`;

export const useReview = create<ReviewState>((set, get) => ({
  formId: null,
  enabled: false,
  checked: [],
  load: (formId, enabled) => {
    let checked: string[] = [];
    try {
      checked = JSON.parse(localStorage.getItem(key(formId)) ?? "[]");
    } catch {}
    set({ formId, enabled, checked });
  },
  toggle: (sectionId) => {
    const { formId, checked } = get();
    if (!formId) return;
    const next = checked.includes(sectionId) ? checked.filter((x) => x !== sectionId) : [...checked, sectionId];
    try {
      localStorage.setItem(key(formId), JSON.stringify(next));
    } catch {}
    set({ checked: next });
  },
}));
