// TypeScript mirror of api/Domain/FormSchema.cs.
// If you change one, change the other: the AI, the editor and the renderer all share this shape.

export const FIELD_TYPES = [
  "text",
  "textarea",
  "rich_text",
  "number",
  "date",
  "email",
  "phone",
  "dropdown",
  "radio",
  "checkbox",
  "checkbox_group",
  "checklist",
  "table",
  "repeating_table",
  "signature",
  "static_text",
] as const;

export type FieldType = (typeof FIELD_TYPES)[number];

export const COLUMN_TYPES = ["text", "textarea", "number", "date", "dropdown", "checkbox", "static"] as const;
export type ColumnType = (typeof COLUMN_TYPES)[number];

export type ChecklistRule = "all" | "none" | "any";

export interface FieldOption {
  value: string;
  label: string;
}

export interface FieldValidation {
  min?: number | null;
  max?: number | null;
  minLength?: number | null;
  maxLength?: number | null;
  pattern?: string | null;
  unit?: string | null;
  checklistRule?: ChecklistRule | null;
  message?: string | null;
  // Dates: "YYYY-MM-DD" or "today". A date of birth uses maxDate "today".
  minDate?: string | null;
  maxDate?: string | null;
  // Numbers: no decimals, for ages and counts.
  wholeNumber?: boolean | null;
  // Checkboxes: how few and how many boxes may be ticked.
  minSelected?: number | null;
  maxSelected?: number | null;
}

export interface TableColumn {
  id: string;
  label: string;
  type: ColumnType;
  required: boolean;
  options?: FieldOption[] | null;
  /** Read-only ("static") columns in a fixed table: the text shown in each row, in row order. */
  values?: string[] | null;
  /** number columns only: worked out from the other cells in the row, e.g. "actual - target". */
  formula?: string | null;
}

export interface FormField {
  id: string;
  type: FieldType;
  label: string;
  description?: string | null;
  required: boolean;
  placeholder?: string | null;
  defaultValue?: string | null;
  options?: FieldOption[] | null;
  validation?: FieldValidation | null;
  columns?: TableColumn[] | null;
  fixedRows?: string[] | null;
  content?: string | null;
  sourceRef?: string | null;
  /** number only: worked out from other answers instead of typed in. See lib/formula.ts. */
  formula?: string | null;
  /** Turned off in the editor: kept in the form, but not shown or asked when it is filled in. */
  disabled?: boolean;
  /** Shown with its default answer, which people filling in the form can't change. Calculated fields always are. */
  readOnly?: boolean;
  /** Shown instead of "X is required." when a required question is left empty. Set in the editor. */
  requiredMessage?: string | null;
}

export interface FormSection {
  id: string;
  title: string;
  description?: string | null;
  fields: FormField[];
  sourceRefs?: string[] | null;
}

export interface FormDefinition {
  title: string;
  description?: string | null;
  sections: FormSection[];
}

export interface ValidationIssue {
  path: string;
  message: string;
}

// ---- Document blocks (api/Extraction/DocumentBlock.cs) ----

export type BlockKind = "heading" | "paragraph" | "list_item" | "table";

export interface DocumentBlock {
  id: string;
  kind: BlockKind;
  level: number;
  text: string;
  page: number;
  rows?: string[][] | null;
}

// ---- API DTOs (api/Contracts/Dtos.cs) ----

export type DocumentStatus = "Uploaded" | "Analyzing" | "Analyzed" | "Failed";
export type FormStatus = "Draft" | "Published";

export interface DocumentSummary {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  pageCount: number;
  status: DocumentStatus;
  error?: string | null;
  uploadedAt: string;
  blockCount: number;
  latestFormId?: string | null;
}

export interface DocumentDetail extends Omit<DocumentSummary, "blockCount"> {
  blocks: DocumentBlock[];
  /** False when the document is visible only through a form shared with you. */
  isOwner: boolean;
}

/** What you may do with a form. "filler" means you may only fill it in. */
export type FormRole = "owner" | "editor" | "viewer" | "filler";
/** Who may fill in a published form: anyone with the link, anyone signed in, or only people it is shared with. */
export type FillAccess = "Anyone" | "SignedIn" | "Shared";

export interface FormSummary {
  id: string;
  title: string;
  status: FormStatus;
  version: number;
  documentId?: string | null;
  documentName?: string | null;
  sectionCount: number;
  fieldCount: number;
  updatedAt: string;
  publishedAt?: string | null;
  role: FormRole;
  ownerEmail?: string | null;
}

export interface FormDetail {
  id: string;
  title: string;
  status: FormStatus;
  version: number;
  documentId?: string | null;
  documentName?: string | null;
  aiModel?: string | null;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string | null;
  definition: FormDefinition;
  issues: ValidationIssue[];
  role: FormRole;
  ownerEmail?: string | null;
  fillAccess: FillAccess;
}

export interface FormShare {
  email: string;
  role: "editor" | "viewer";
  createdAt: string;
}

export interface FormAccess {
  ownerEmail?: string | null;
  fillAccess: FillAccess;
  shares: FormShare[];
  /** Only the owner changes who has access. */
  canManage: boolean;
  role: FormRole;
}

export interface AuditEvent {
  at: string;
  actor: string;
  action: string;
  detail?: string | null;
}

export type SubmissionData = Record<string, unknown>;

// A saved response, as the people the form is shared with see it (api SubmissionDto).
export interface Submission {
  id: string;
  formVersion: number;
  submittedAt: string;
  data: SubmissionData;
  submittedBy?: string | null;
}

/** The form as people fill it in: questions turned off are left out, and so is a section left empty. Mirrors FormDefinition.WithoutDisabled(). */
export function withoutDisabled(def: FormDefinition): FormDefinition {
  return {
    ...def,
    sections: def.sections.map((s) => ({ ...s, fields: s.fields.filter((f) => !f.disabled) })).filter((s) => s.fields.length > 0),
  };
}
