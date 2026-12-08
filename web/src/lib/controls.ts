import {
  AlignLeft,
  Calendar,
  CheckSquare,
  ChevronDownSquare,
  CircleDot,
  Hash,
  ListChecks,
  ListTodo,
  Mail,
  PenLine,
  Phone,
  Rows3,
  Table2,
  Text,
  TextQuote,
  Type,
  type LucideIcon,
} from "lucide-react";
import type { FieldType } from "./form-schema";

// One entry per control type: what the editor shows, and which settings apply to it.
// If a setting is false here, the field editor hides it for that type.
export interface ControlInfo {
  label: string;
  icon: LucideIcon;
  group: "Text" | "Choice" | "Number & date" | "Structure" | "Other";
  hasOptions: boolean;
  hasColumns: boolean;
  hasFixedRows: boolean;
  hasPlaceholder: boolean;
  hasLength: boolean;
  hasRange: boolean;
  hasPattern: boolean;
  hasChecklistRule: boolean;
  hasDateRange: boolean;
  hasSelectionCount: boolean;
  isStatic: boolean;
}

const base = {
  hasOptions: false,
  hasColumns: false,
  hasFixedRows: false,
  hasPlaceholder: false,
  hasLength: false,
  hasRange: false,
  hasPattern: false,
  hasChecklistRule: false,
  hasDateRange: false,
  hasSelectionCount: false,
  isStatic: false,
};

export const CONTROLS: Record<FieldType, ControlInfo> = {
  text: { ...base, label: "Text", icon: Type, group: "Text", hasPlaceholder: true, hasLength: true, hasPattern: true },
  textarea: { ...base, label: "Long text", icon: AlignLeft, group: "Text", hasPlaceholder: true, hasLength: true, hasPattern: true },
  rich_text: { ...base, label: "Rich text", icon: TextQuote, group: "Text", hasPlaceholder: true, hasLength: true },
  email: { ...base, label: "Email", icon: Mail, group: "Text", hasPlaceholder: true, hasLength: true, hasPattern: true },
  phone: { ...base, label: "Phone", icon: Phone, group: "Text", hasPlaceholder: true, hasLength: true, hasPattern: true },
  number: { ...base, label: "Number", icon: Hash, group: "Number & date", hasPlaceholder: true, hasRange: true },
  date: { ...base, label: "Date", icon: Calendar, group: "Number & date", hasDateRange: true },
  dropdown: { ...base, label: "Dropdown", icon: ChevronDownSquare, group: "Choice", hasOptions: true },
  radio: { ...base, label: "Radio buttons", icon: CircleDot, group: "Choice", hasOptions: true },
  checkbox: { ...base, label: "Single checkbox", icon: CheckSquare, group: "Choice" },
  checkbox_group: { ...base, label: "Checkboxes", icon: ListTodo, group: "Choice", hasOptions: true, hasSelectionCount: true },
  checklist: { ...base, label: "Checklist", icon: ListChecks, group: "Choice", hasOptions: true, hasChecklistRule: true },
  table: { ...base, label: "Table", icon: Table2, group: "Structure", hasColumns: true, hasFixedRows: true },
  repeating_table: { ...base, label: "Repeating table", icon: Rows3, group: "Structure", hasColumns: true },
  signature: { ...base, label: "Signature", icon: PenLine, group: "Other" },
  static_text: { ...base, label: "Static text", icon: Text, group: "Other", isStatic: true },
};

export const CONTROL_GROUPS: ControlInfo["group"][] = ["Text", "Choice", "Number & date", "Structure", "Other"];
