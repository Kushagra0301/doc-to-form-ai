import type { FormField } from "@/lib/form-schema";

// A question someone filling in the form would find already answered. Calculated and static fields
// don't count: they aren't answers. Everyone who opens a published form sees these values, so the
// editor labels them and asks before publishing.
export const isPrefilled = (f: FormField) => f.type !== "static_text" && f.formula == null && !!f.defaultValue?.trim();
