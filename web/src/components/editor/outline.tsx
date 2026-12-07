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
import { FieldEditor, IconBtn } from "./field-editor";

// The form itself: sections and their fields, in order. Selecting a field opens its settings in place.
export function Outline({
  issues,
  onRegenerate,
  onShowSource,
}: {
  issues: ValidationIssue[];
  onRegenerate: (section: FormSection) => void;
  onShowSource: (ref: string) => void;
}) {
  const def = useEditor((s) => s.definition)!;
  const update = useEditor((s) => s.update);
  const select = useEditor((s) => s.select);

  return (
    <div className="space-y-4">
      <label htmlFor="form-desc" className="sr-only">
        Form description
      </label>
      <textarea
        id="form-desc"
        rows={2}
        value={def.description ?? ""}
        onChange={(e) => update((d) => void (d.description = e.target.value || null))}
        placeholder="Add a short description of what this form is for"
        className="w-full resize-none rounded-[var(--radius-control)] border border-transparent bg-transparent px-2 py-1.5 text-[14px] leading-relaxed text-ink-2 placeholder:text-ink-3 hover:border-rule focus:border-ink focus:outline-none"
      />

      {def.sections.map((s, i) => (
        <SectionCard
          key={s.id}
          section={s}
          index={i}
          count={def.sections.length}
          issues={issues.filter((x) => x.path.startsWith(`sections[${i}]`))}
          onRegenerate={() => onRegenerate(s)}
          onShowSource={onShowSource}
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
  onShowSource,
}: {
  section: FormSection;
  index: number;
  count: number;
  issues: ValidationIssue[];
  onRegenerate: () => void;
  onShowSource: (ref: string) => void;
}) {
  const def = useEditor((st) => st.definition)!;
  const update = useEditor((st) => st.update);
  const select = useEditor((st) => st.select);
  const selected = useEditor((st) => st.selection?.kind === "section" && st.selection.sectionId === s.id);
  const [open, setOpen] = useState(true);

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

  const sectionIssues = issues.filter((x) => !x.path.includes(".fields["));

  return (
    <section
      className={cn("rounded-[var(--radius-panel)] border bg-surface", selected ? "border-ink" : "border-rule")}
      aria-label={s.title || "Untitled section"}
      data-section={s.id}
    >
      <header className="flex items-start gap-1 py-2.5 pr-2 pl-1">
        <IconBtn label={open ? "Collapse section" : "Expand section"} onClick={() => setOpen((o) => !o)} className="mt-0.5">
          <ChevronDown className={cn("transition-transform", !open && "-rotate-90")} />
        </IconBtn>
        <div className="min-w-0 flex-1">
          <label htmlFor={`${s.id}-title`} className="sr-only">
            Section title
          </label>
          <input
            id={`${s.id}-title`}
            value={s.title}
            placeholder="Untitled section"
            onFocus={() => select({ kind: "section", sectionId: s.id })}
            onChange={(e) => editSection((sec) => void (sec.title = e.target.value))}
            className="w-full truncate rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[16px] font-medium tracking-[-0.01em] placeholder:text-ink-3 hover:border-rule focus:border-ink focus:outline-none"
          />
          {selected || s.description ? (
            <>
              <label htmlFor={`${s.id}-desc`} className="sr-only">
                Section description
              </label>
              <textarea
                id={`${s.id}-desc`}
                rows={1}
                value={s.description ?? ""}
                placeholder="Add a description (optional)"
                onFocus={() => select({ kind: "section", sectionId: s.id })}
                onChange={(e) => editSection((sec) => void (sec.description = e.target.value || null))}
                className="field-sizing-content w-full resize-none rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-[13px] text-ink-2 placeholder:text-ink-3 hover:border-rule focus:border-ink focus:outline-none"
              />
            </>
          ) : (
            <p className="px-1.5 text-[12px] text-ink-3">
              {s.fields.length} {s.fields.length === 1 ? "question" : "questions"}
            </p>
          )}
          {sectionIssues.map((x) => (
            <p key={x.message} className="mt-1 flex items-center gap-1.5 px-1.5 text-[12px] text-danger">
              <CircleAlert className="size-3.5" />
              {x.message}
            </p>
          ))}
        </div>
        <Menu>
          <MenuTrigger
            aria-label={`Actions for section ${s.title || "Untitled section"}`}
            className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-[var(--radius-control)] text-ink-2 hover:bg-surface-2 hover:text-ink"
          >
            <EllipsisVertical className="size-4" />
          </MenuTrigger>
          <MenuContent>
            <MenuItem onSelect={onRegenerate}>
              <Sparkles />
              Suggest again with AI
            </MenuItem>
            <MenuSeparator />
            <MenuItem disabled={index === 0} onSelect={() => update((d) => void d.sections.splice(index - 1, 0, d.sections.splice(index, 1)[0]))}>
              <ArrowUp />
              Move up
            </MenuItem>
            <MenuItem disabled={index === count - 1} onSelect={() => update((d) => void d.sections.splice(index + 1, 0, d.sections.splice(index, 1)[0]))}>
              <ArrowDown />
              Move down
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
                    issues={issues.filter((x) => x.path.startsWith(`sections[${index}].fields[${fi}]`))}
                    onShowSource={onShowSource}
                    onMove={(to) => editSection((sec) => void (sec.fields = arrayMove(sec.fields, fi, to)))}
                    onDuplicate={() => {
                      const copy = { ...structuredClone(f), id: uniqueId(def, f.id), label: `${f.label} (copy)` };
                      editSection((sec) => void sec.fields.splice(fi + 1, 0, copy));
                      select({ kind: "field", sectionId: s.id, fieldId: copy.id });
                    }}
                    onDelete={() => {
                      editSection((sec) => void sec.fields.splice(fi, 1));
                      select(null);
                    }}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
          {s.fields.length === 0 && <p className="px-3 py-4 text-center text-[13px] text-ink-3">No questions in this section yet.</p>}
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
  issues,
  onShowSource,
  onMove,
  onDuplicate,
  onDelete,
}: {
  field: FormField;
  sectionId: string;
  index: number;
  count: number;
  issues: ValidationIssue[];
  onShowSource: (ref: string) => void;
  onMove: (to: number) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const select = useEditor((s) => s.select);
  const selected = useEditor((s) => s.selection?.kind === "field" && s.selection.fieldId === f.id);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: f.id });
  const info = CONTROLS[f.type];
  const Icon = info.icon;
  const title = f.type === "static_text" ? f.content || "Text block" : f.label || "Untitled question";

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-field-row={f.id}
      className={cn(
        "group rounded-[var(--radius-control)] transition-colors",
        selected ? "bg-surface-2 ring-1 ring-rule-strong" : "hover:bg-surface-2/70",
        isDragging && "relative z-10 bg-surface shadow-[var(--shadow-float)]",
      )}
    >
      <div className="flex items-center gap-1 pr-1">
        <button
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={`Drag to reorder ${title}. Or use Move up and Move down in its menu.`}
          className="grid h-10 w-6 shrink-0 cursor-grab place-items-center text-ink-3 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 active:cursor-grabbing"
        >
          <GripVertical className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => select(selected ? null : { kind: "field", sectionId, fieldId: f.id })}
          aria-expanded={selected}
          className="flex min-h-10 min-w-0 flex-1 items-center gap-2.5 py-1.5 text-left"
        >
          <span title={info.label} className="grid size-7 shrink-0 place-items-center rounded-md border border-rule text-ink-2">
            <Icon className="size-3.5" />
            <span className="sr-only">{info.label}:</span>
          </span>
          <span className={cn("min-w-0 flex-1 truncate text-[14px]", f.type === "static_text" && "text-ink-2 italic")}>{title}</span>
          {f.required && <span className="shrink-0 text-[11px] text-ink-3">Required</span>}
          {issues.length > 0 && <CircleAlert className="size-4 shrink-0 text-danger" aria-label="Has a problem" />}
        </button>
        <Menu>
          <MenuTrigger
            aria-label={`Actions for ${title}`}
            className={cn(
              "grid size-8 shrink-0 place-items-center rounded-[var(--radius-control)] text-ink-2 opacity-0 transition-opacity hover:bg-surface hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100",
              selected && "opacity-100",
            )}
          >
            <EllipsisVertical className="size-4" />
          </MenuTrigger>
          <MenuContent>
            <MenuItem disabled={index === 0} onSelect={() => onMove(index - 1)}>
              <ArrowUp />
              Move up
            </MenuItem>
            <MenuItem disabled={index === count - 1} onSelect={() => onMove(index + 1)}>
              <ArrowDown />
              Move down
            </MenuItem>
            <MenuItem onSelect={onDuplicate}>
              <Copy />
              Duplicate
            </MenuItem>
            <MenuSeparator />
            <MenuItem danger onSelect={onDelete}>
              <Trash2 />
              Delete
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
      {selected && <FieldEditor key={f.id} field={f} issues={issues} onShowSource={onShowSource} onDone={() => select(null)} />}
    </li>
  );
}

function AddFieldMenu({ onAdd }: { onAdd: (t: FieldType) => void }) {
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" size="sm" className="mt-1 w-full justify-start text-ink-2">
          <Plus />
          Add question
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
