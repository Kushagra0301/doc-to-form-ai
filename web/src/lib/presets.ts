import {
  Calculator,
  AlignLeft,
  Calendar,
  CalendarClock,
  CheckSquare,
  ChevronDownSquare,
  CircleDot,
  Hash,
  Hourglass,
  IdCard,
  ListChecks,
  ListTodo,
  Mail,
  MapPin,
  PenLine,
  Phone,
  Ruler,
  Rows3,
  Smartphone,
  Table2,
  Text,
  ThumbsUp,
  Type,
  Users,
  Weight,
  type LucideIcon,
} from "lucide-react";
import type { FormDefinition, FormField } from "./form-schema";
import { uniqueId } from "./editor-store";

// Ready-made questions for "Add question". Each comes with the checks that question needs,
// so a reviewer doesn't have to know how to write a pattern or a date rule.
export interface Preset {
  key: string;
  label: string;
  icon: LucideIcon;
  group: "Basic" | "Personal details" | "Measurements" | "Layout";
  // Everything except the id, which is made unique when the question is added.
  field: Omit<FormField, "id">;
}

const yesNo = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
];

export const PRESETS: Preset[] = [
  // Basic
  { key: "short", label: "Short answer", icon: Type, group: "Basic", field: { type: "text", label: "Short answer", required: false, validation: { maxLength: 200 } } },
  { key: "paragraph", label: "Paragraph", icon: AlignLeft, group: "Basic", field: { type: "textarea", label: "Paragraph", required: false, validation: { maxLength: 2000 } } },
  { key: "number", label: "Number", icon: Hash, group: "Basic", field: { type: "number", label: "Number", required: false } },
  { key: "calculated", label: "Calculated", icon: Calculator, group: "Basic", field: { type: "number", label: "Calculated", required: false, formula: "" } },
  { key: "date", label: "Date", icon: Calendar, group: "Basic", field: { type: "date", label: "Date", required: false } },
  { key: "yes_no", label: "Yes / No", icon: ThumbsUp, group: "Basic", field: { type: "radio", label: "Yes or no question", required: false, options: yesNo } },
  {
    key: "choice",
    label: "Multiple choice",
    icon: CircleDot,
    group: "Basic",
    field: { type: "radio", label: "Choose one", required: false, options: [{ value: "option_1", label: "Option 1" }, { value: "option_2", label: "Option 2" }, { value: "option_3", label: "Option 3" }] },
  },
  {
    key: "checkboxes",
    label: "Checkboxes",
    icon: ListTodo,
    group: "Basic",
    field: { type: "checkbox_group", label: "Tick all that apply", required: false, options: [{ value: "option_1", label: "Option 1" }, { value: "option_2", label: "Option 2" }, { value: "option_3", label: "Option 3" }] },
  },
  {
    key: "dropdown",
    label: "Dropdown",
    icon: ChevronDownSquare,
    group: "Basic",
    field: { type: "dropdown", label: "Choose from the list", required: false, options: [{ value: "option_1", label: "Option 1" }, { value: "option_2", label: "Option 2" }] },
  },
  { key: "consent", label: "Consent tick box", icon: CheckSquare, group: "Basic", field: { type: "checkbox", label: "I confirm the information above is correct", required: true } },

  // Personal details
  { key: "name", label: "Full name", icon: IdCard, group: "Personal details", field: { type: "text", label: "Full name", required: true, placeholder: "As on official ID", validation: { minLength: 2, maxLength: 100 } } },
  { key: "email", label: "Email", icon: Mail, group: "Personal details", field: { type: "email", label: "Email address", required: true, placeholder: "name@example.com", validation: { maxLength: 254 } } },
  {
    key: "mobile",
    label: "Mobile (India)",
    icon: Smartphone,
    group: "Personal details",
    field: {
      type: "phone",
      label: "Mobile number",
      required: true,
      placeholder: "98765 43210",
      validation: { pattern: "^(\\+91[ -]?)?[6-9]\\d{4} ?\\d{5}$", message: "Enter a 10-digit Indian mobile number, for example 98765 43210." },
    },
  },
  {
    key: "phone",
    label: "Phone (any country)",
    icon: Phone,
    group: "Personal details",
    field: {
      type: "phone",
      label: "Phone number",
      required: false,
      placeholder: "+44 20 7946 0958",
      validation: { pattern: "^\\+?[0-9][0-9 ()-]{6,18}[0-9]$", message: "Enter a phone number with 8 to 15 digits. Start with + for other countries." },
    },
  },
  { key: "age", label: "Age", icon: Hourglass, group: "Personal details", field: { type: "number", label: "Age", required: true, validation: { min: 0, max: 120, unit: "years", wholeNumber: true } } },
  {
    key: "dob",
    label: "Date of birth",
    icon: CalendarClock,
    group: "Personal details",
    field: { type: "date", label: "Date of birth", required: true, validation: { minDate: "1900-01-01", maxDate: "today" } },
  },
  {
    key: "gender",
    label: "Gender",
    icon: Users,
    group: "Personal details",
    field: {
      type: "dropdown",
      label: "Gender",
      required: false,
      options: [
        { value: "female", label: "Female" },
        { value: "male", label: "Male" },
        { value: "other", label: "Other" },
        { value: "prefer_not_to_say", label: "Prefer not to say" },
      ],
    },
  },
  { key: "address", label: "Address", icon: MapPin, group: "Personal details", field: { type: "textarea", label: "Address", required: false, validation: { maxLength: 500 } } },
  {
    key: "pin",
    label: "PIN code",
    icon: MapPin,
    group: "Personal details",
    field: { type: "text", label: "PIN code", required: false, placeholder: "560001", validation: { pattern: "^[1-9][0-9]{5}$", message: "Enter a 6-digit PIN code." } },
  },

  // Measurements
  { key: "weight", label: "Weight", icon: Weight, group: "Measurements", field: { type: "number", label: "Weight", required: false, validation: { min: 0.5, max: 300, unit: "kg" } } },
  { key: "height", label: "Height", icon: Ruler, group: "Measurements", field: { type: "number", label: "Height", required: false, validation: { min: 30, max: 250, unit: "cm" } } },
  { key: "count", label: "Count", icon: Hash, group: "Measurements", field: { type: "number", label: "How many", required: false, validation: { min: 0, wholeNumber: true } } },
  { key: "percent", label: "Percentage", icon: Hash, group: "Measurements", field: { type: "number", label: "Percentage", required: false, validation: { min: 0, max: 100, unit: "%" } } },
  { key: "past_date", label: "Date in the past", icon: Calendar, group: "Measurements", field: { type: "date", label: "Date it happened", required: false, validation: { maxDate: "today" } } },
  { key: "future_date", label: "Date from today", icon: Calendar, group: "Measurements", field: { type: "date", label: "Planned date", required: false, validation: { minDate: "today" } } },

  // Layout
  { key: "checklist", label: "Checklist", icon: ListChecks, group: "Layout", field: { type: "checklist", label: "Criteria", required: true, options: [{ value: "criterion_1", label: "Criterion 1" }, { value: "criterion_2", label: "Criterion 2" }], validation: { checklistRule: "all" } } },
  {
    key: "table",
    label: "Table",
    icon: Table2,
    group: "Layout",
    field: { type: "table", label: "Table", required: false, columns: [{ id: "value", label: "Value", type: "text", required: false }], fixedRows: ["Row 1", "Row 2"] },
  },
  {
    key: "repeating",
    label: "List people can add to",
    icon: Rows3,
    group: "Layout",
    field: { type: "repeating_table", label: "Entries", required: false, columns: [{ id: "description", label: "Description", type: "text", required: true }, { id: "date", label: "Date", type: "date", required: false }] },
  },
  { key: "signature", label: "Signature", icon: PenLine, group: "Layout", field: { type: "signature", label: "Signature", required: true } },
  { key: "note", label: "Text block", icon: Text, group: "Layout", field: { type: "static_text", label: "Note", required: false, content: "Write the instructions or information to show here." } },
];

export const PRESET_GROUPS: Preset["group"][] = ["Basic", "Personal details", "Measurements", "Layout"];

// A new question from a preset, with an id that is unique in the form (based on its label).
export function fromPreset(def: FormDefinition, preset: Preset): FormField {
  const f = structuredClone(preset.field) as FormField;
  f.id = uniqueId(def, f.type === "static_text" ? "note" : f.label);
  return f;
}
