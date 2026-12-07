"use client";

import { useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, ChevronDown, CircleAlert, Copy, EllipsisVertical, GripVertical, Plus, Sparkles, Trash2 } from "lucide-react";
import { CONTROL_GROUPS, CONTROLS } from "@/lib/controls";
import { FIELD_TYPES, type FieldType, type FormField, type FormSection, type ValidationIssue } from "@/lib/form-schema";
import { newField, newSection, uniqueId, useEditor } from "@/lib/editor-store";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { IconBtn } from "./field-settings";

// Middle panel: the form's sections and fields, in order.
export function Outline({ issues, onRegenerate }: { issues: ValidationIssue[]; onRegenerate: (section: FormSection) => void }) {
  const def = useEditor((s) => s.definition)!;
  const update = useEditor((s) => s.update);
  const select = useEditor((s) => s.select);

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="form-desc" className="text-[12px] text-ink-2">
          Form description
        </label>
        <textarea
          id="form-desc"
          rows={2}
          value={def.description ?? ""}
          onChange={(e) => update((d) => void (d.description = e.target.value || null))}
          placeholder="What this form is for, in one or two sentences"
          className="w-full resize-none rounded-[var(--radius-control)] border border-transparent bg-transparent px-2 py-1.5 text-[14px] text-ink-2 placeholder:text-ink-3 hover:border-rule focus:border-ink focus:outline-none"
        />
      </div>

      {def.sections.map((s, i) => (
        <SectionCard
          key={s.id}
          section={s}
          index={i}
          count={def.sections.length}
          issues={issues.filter((x) => x.path.startsWith(`sections[${i}]`))}
          onRegenerate={() => onRegenerate(s)}
        />
      ))}

      <Button
        variant="secondary"
        className="w-full border-dashed"
        onClick={() => {
          const s = newSection(def);
          update((d) => void d.sections.push(s));
          select({ kind: "section", sectionId: s.id });
        }}
      >
        <Plus />
        Add section
      </Button>
    </div>
  );
}

function SectionCard({
  section: s,
  index,
  count,
  issues,
  onRegenerate,
}: {
  section: FormSection;
  index: number;
  count: number;
  issues: ValidationIssue[];
  onRegenerate: () => void;
}) {
  const def = useEditor((st) => st.definition)!;
  const update = useEditor((st) => st.update);
  const select = useEditor((st) => st.select);
  const selection = useEditor((st) => st.selection);
  const [open, setOpen] = useState(true);
  const selected = selection?.kind === "section" && selection.sectionId === s.id;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const editSection = (fn: (sec: FormSection) => void) =>
    update((d) => {
      const sec = d.sections.find((x) => x.id === s.id);
      if (sec) fn(sec);
    });

  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    editSection((sec) => {
      const from = sec.fields.findIndex((f) => f.id === e.active.id);
      const to = sec.fields.findIndex((f) => f.id === e.over!.id);
      sec.fields = arrayMove(sec.fields, from, to);
    });
  }

  function addField(type: FieldType) {
    const f = newField(def, type);
    editSection((sec) => void sec.fields.push(f));
    select({ kind: "field", sectionId: s.id, fieldId: f.id });
  }

  const sectionIssue = issues.some((x) => !x.path.includes(".fields["));

  return (
    <section className={cn("rounded-[var(--radius-panel)] border bg-surface", selected ? "border-ink" : "border-rule")} aria-label={s.title}>
      <header className="flex items-center gap-1 py-2 pr-2 pl-1">
        <IconBtn label={open ? "Collapse section" : "Expand section"} onClick={() => setOpen((o) => !o)}>
          <ChevronDown className={cn("transition-transform", !open && "-rotate-90")} />
        </IconBtn>
        <button
          type="button"
          onClick={() => select({ kind: "section", sectionId: s.id })}
          className="min-w-0 flex-1 rounded-md px-1 py-1 text-left"
        >
          <span className="block truncate text-[15px] font-medium">{s.title || "Untitled section"}</span>
          <span className="block text-[12px] text-ink-3">
            {s.fields.length} field{s.fields.length === 1 ? "" : "s"}
            {sectionIssue && <span className="ml-2 text-danger">needs attention</span>}
          </span>
        </button>
        <Button variant="ghost" size="sm" className="hidden px-2 sm:inline-flex" onClick={onRegenerate} title="Ask AI to suggest this section again">
          <Sparkles />
          Regenerate
        </Button>
        <Menu>
          <MenuTrigger
            aria-label="Section actions"
            className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-control)] text-ink-2 hover:bg-surface-2 hover:text-ink"
          >
            <EllipsisVertical className="size-4" />
          </MenuTrigger>
          <MenuContent>
            <MenuItem className="sm:hidden" onSelect={onRegenerate}>
              <Sparkles />
              Regenerate with AI
            </MenuItem>
            <MenuItem disabled={index === 0} onSelect={() => update((d) => void d.sections.splice(index - 1, 0, d.sections.splice(index, 1)[0]))}>
              <ArrowUp />
              Move section up
            </MenuItem>
            <MenuItem disabled={index === count - 1} onSelect={() => update((d) => void d.sections.splice(index + 1, 0, d.sections.splice(index, 1)[0]))}>
              <ArrowDown />
              Move section down
            </MenuItem>
            <MenuSeparator />
            <MenuItem
              danger
              onSelect={() => {
                update((d) => void d.sections.splice(index, 1));
                select(null);
              }}
            >
              <Trash2 />
              Delete section
            </MenuItem>
          </MenuContent>
        </Menu>
      </header>

      {open && (
        <div className="border-t border-rule px-2 py-2">
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={s.fields.map((f) => f.id)} strategy={verticalListSortingStrategy}>
              <ul className="space-y-0.5">
                {s.fields.map((f, fi) => (
                  <FieldRow
                    key={f.id}
                    field={f}
                    sectionId={s.id}
                    index={fi}
                    count={s.fields.length}
                    hasIssue={issues.some((x) => x.path.startsWith(`sections[${index}].fields[${fi}]`))}
                    onMove={(to) => editSection((sec) => void (sec.fields = arrayMove(sec.fields, fi, to)))}
                    onDuplicate={() => {
                      const copy = { ...structuredClone(f), id: uniqueId(def, f.id), label: `${f.label} (copy)` };
                      editSection((sec) => void sec.fields.splice(fi + 1, 0, copy));
                      select({ kind: "field", sectionId: s.id, fieldId: copy.id });
                    }}
                    onDelete={() => {
                      editSection((sec) => void sec.fields.splice(fi, 1));
                      select({ kind: "section", sectionId: s.id });
                    }}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
          {s.fields.length === 0 && <p className="px-3 py-4 text-center text-[13px] text-ink-3">No fields in this section yet.</p>}
          <AddFieldMenu onAdd={addField} />
        </div>
      )}
    </section>
  );
}

function FieldRow({
  field: f,
  sectionId,
  index,
  count,
  hasIssue,
  onMove,
  onDuplicate,
  onDelete,
}: {
  field: FormField;
  sectionId: string;
  index: number;
  count: number;
  hasIssue: boolean;
  onMove: (to: number) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const select = useEditor((s) => s.select);
  const selected = useEditor((s) => s.selection?.kind === "field" && s.selection.fieldId === f.id);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: f.id });
  const info = CONTROLS[f.type];
  const Icon = info.icon;

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-field-row={f.id}
      className={cn(
        "group flex items-center gap-1 rounded-[var(--radius-control)] pr-1 transition-colors",
        selected ? "bg-surface-2" : "hover:bg-surface-2/70",
        isDragging && "relative z-10 bg-surface shadow-[var(--shadow-float)]",
      )}
    >
      <button
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Drag to reorder ${f.label}. Or use the move buttons.`}
        className="grid h-10 w-6 shrink-0 cursor-grab place-items-center text-ink-3 hover:text-ink active:cursor-grabbing"
      >
        <GripVertical className="size-4" />
      </button>
      <button
        type="button"
        onClick={() => select({ kind: "field", sectionId, fieldId: f.id })}
        aria-current={selected || undefined}
        className="flex min-h-10 min-w-0 flex-1 items-center gap-2.5 py-1.5 text-left"
      >
        <Icon className="size-4 shrink-0 text-ink-2" />
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate text-[14px]", f.type === "static_text" && "text-ink-2 italic")}>
            {f.type === "static_text" ? f.content || "Static text" : f.label || "Untitled field"}
            {f.required && <span className="ml-1 text-ink-3" aria-label="required">*</span>}
          </span>
          <span className="block text-[11px] text-ink-3">
            {info.label}
            {f.sourceRef && <span className="ml-1.5 font-mono">· {f.sourceRef}</span>}
          </span>
        </span>
        {hasIssue && <CircleAlert className="size-4 shrink-0 text-danger" aria-label="Has a problem" />}
      </button>
      <div className={cn("flex shrink-0 items-center opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100", selected && "opacity-100")}>
        <IconBtn label="Move up" disabled={index === 0} onClick={() => onMove(index - 1)}>
          <ArrowUp />
        </IconBtn>
        <IconBtn label="Move down" disabled={index === count - 1} onClick={() => onMove(index + 1)}>
          <ArrowDown />
        </IconBtn>
        <IconBtn label="Duplicate field" className="hidden sm:grid" onClick={onDuplicate}>
          <Copy />
        </IconBtn>
        <IconBtn label="Delete field" danger onClick={onDelete}>
          <Trash2 />
        </IconBtn>
      </div>
    </li>
  );
}

function AddFieldMenu({ onAdd }: { onAdd: (t: FieldType) => void }) {
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" size="sm" className="mt-1 w-full justify-start text-ink-2">
          <Plus />
          Add field
        </Button>
      </MenuTrigger>
      <MenuContent align="start" className="max-h-[60vh] w-60 overflow-y-auto">
        {CONTROL_GROUPS.map((g, gi) => (
          <div key={g}>
            {gi > 0 && <MenuSeparator />}
            <MenuLabel>{g}</MenuLabel>
            {FIELD_TYPES.filter((t) => CONTROLS[t].group === g).map((t) => {
              const Icon = CONTROLS[t].icon;
              return (
                <MenuItem key={t} onSelect={() => onAdd(t)}>
                  <Icon />
                  {CONTROLS[t].label}
                </MenuItem>
              );
            })}
          </div>
        ))}
      </MenuContent>
    </Menu>
  );
}
