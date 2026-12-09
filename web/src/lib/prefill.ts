import type { FormField } from "@/lib/form-schema";

// A question someone filling in the form would find already answered. Calculated and static fields
// don't count: they aren't answers. Everyone who opens a published form sees these values, so the
// editor labels them and asks before publishing. A read-only answer was set on purpose, so it doesn't count.
export const isPrefilled = (f: FormField) => f.type !== "static_text" && f.formula == null && !f.readOnly && !!f.defaultValue?.trim();

// Kinds of question that can hold one fixed answer. Mirrors FormNormalizer.NoReadOnly.
export const canBeReadOnly = (f: FormField) => !["table", "repeating_table", "signature", "static_text"].includes(f.type);
