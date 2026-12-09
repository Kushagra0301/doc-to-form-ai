"use client";

import { useState } from "react";
import { isPrefilled } from "@/lib/prefill";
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
import { ArrowDown, ArrowUp, Calculator, Check, ChevronDown, CornerDownRight, ChevronsDownUp, ChevronsUpDown, CircleAlert, Copy, EllipsisVertical, Eye, EyeOff, GripVertical, Plus, Sparkles, Trash2, X } from "lucide-react";
import { CONTROLS } from "@/lib/controls";
import { PRESET_GROUPS, PRESETS, fromPreset, type Preset } from "@/lib/presets";
import type { FormField, FormSection, ValidationIssue } from "@/lib/form-schema";
import { newSection, uniqueId, useEditor } from "@/lib/editor-store";
import { useReview } from "@/lib/review";
import { cn } from "@/lib/utils";
import { undoToast } from "@/components/ui/action";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { FieldEditor, IconBtn } from "./field-editor";
import { SortableItem, SortableList } from "./sortable";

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
  const selectedSection = useEditor((s) => s.selection?.sectionId);
  // Folded sections show only their header. A section opens again when something in it is selected
  // (from the problems list or the document), so a selection is never hidden.
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const isOpen = (id: string) => !folded.has(id) || selectedSection === id;
  const allFolded = def.sections.length > 0 && def.sections.every((s) => !isOpen(s.id));
  function toggle(id: string) {
    const next = new Set(folded);
    if (isOpen(id)) {
      next.add(id);
      if (selectedSection === id) select(null);
    } else next.delete(id);
    setFolded(next);
  }

  return (
    <div className="space-y-4">
      <label htmlFor="form-desc" className="sr-only">
        Form description
      </label>
      <textarea
        id="form-desc"
        value={def.description ?? ""}
        onChange={(e) => update((d) => void (d.description = e.target.value || null))}
        placeholder="Add a short description of what this form is for"
        className="field-sizing-content min-h-16 w-full resize-none rounded-[var(--radius-control)] border border-transparent bg-transparent px-2 py-1.5 text-[14px] leading-relaxed text-ink-2 placeholder:text-ink-3 hover:border-rule focus:border-ink focus:outline-none"
      />

      {def.sections.length > 1 && (
        <div className="-mb-2 flex justify-end">
          <Button
            variant="ghost"
            size="sm"
            className="text-ink-2"
            onClick={() => {
              setFolded(allFolded ? new Set() : new Set(def.sections.map((s) => s.id)));
              if (!allFolded) select(null);
            }}
          >
            {allFolded ? <ChevronsUpDown /> : <ChevronsDownUp />}
            {allFolded ? "Expand all" : "Collapse all"}
          </Button>
        </div>
      )}

      <SortableList ids={def.sections.map((s) => s.id)} onMove={(from, to) => update((d) => void (d.sections = arrayMove(d.sections, from, to)))}>
        <div className="space-y-4">
          {def.sections.map((s, i) => (
            <SortableItem
              key={s.id}
              id={s.id}
              label={`Drag to reorder section ${s.title || "Untitled section"}. Or use Move up and Move down in its menu.`}
              handleClassName="mt-0.5 opacity-0 transition-opacity group-hover/section:opacity-100 focus-visible:opacity-100"
            >
              {(handle) => (
                <SectionCard
                  handle={def.sections.length > 1 ? handle : null}
                  open={isOpen(s.id)}
                  onToggle={() => toggle(s.id)}
                  section={s}
                  index={i}
                  count={def.sections.length}
                  issues={issues.filter((x) => x.path.startsWith(`sections[${i}]`))}
                  onRegenerate={() => onRegenerate(s)}
                  onShowSource={onShowSource}
                />
              )}
            </SortableItem>
          ))}
        </div>
      </SortableList>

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
  handle,
  open,
  onToggle,
  section: s,
  index,
  count,
  issues,
  onRegenerate,
  onShowSource,
}: {
  handle: React.ReactNode;
  open: boolean;
  onToggle: () => void;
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
  const reviewOn = useReview((r) => r.enabled);
  const isChecked = useReview((r) => r.checked.includes(s.id));
  const toggleChecked = useReview((r) => r.toggle);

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

  function addField(preset: Preset) {
    const f = fromPreset(def, preset);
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
      <header className="group/section flex items-start gap-0.5 py-2.5 pr-2 pl-0.5">
        {handle}
        <IconBtn label={open ? "Collapse section" : "Expand section"} onClick={onToggle} className="mt-0.5">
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
        {reviewOn && (
          <button
            type="button"
            aria-pressed={isChecked}
            onClick={() => toggleChecked(s.id)}
            title={isChecked ? "Checked against the document. Click to undo." : "Mark this section as checked against the document"}
            className={cn(
              "mt-0.5 flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] border px-2.5 text-[12px] font-medium transition-colors",
              isChecked ? "border-transparent bg-success-tint text-success" : "border-rule text-ink-2 hover:border-rule-strong hover:text-ink",
            )}
          >
            <Check key={String(isChecked)} className={cn("size-3.5", isChecked && "animate-[pop_250ms_var(--ease-spring)]")} />
            {isChecked ? "Checked" : "Mark checked"}
          </button>
        )}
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
                const removed = structuredClone(s);
                update((d) => void d.sections.splice(index, 1));
                select(null);
                // Put it back where it was, even if other edits happened since.
                undoToast(`Section “${s.title || "Untitled"}” deleted`, () =>
                  update((d) => void d.sections.splice(Math.min(index, d.sections.length), 0, removed)),
                );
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
                    otherSections={def.sections.filter((x) => x.id !== s.id).map((x) => ({ id: x.id, title: x.title || "Untitled section" }))}
                    onMoveToSection={(target) => {
                      update((d) => {
                        const from = d.sections.find((x) => x.id === s.id);
                        const to = d.sections.find((x) => x.id === target);
                        if (!from || !to) return;
                        const [moved] = from.fields.splice(from.fields.findIndex((x) => x.id === f.id), 1);
                        to.fields.push(moved);
                      });
                      select({ kind: "field", sectionId: target, fieldId: f.id });
                    }}
                    onToggleOff={() =>
                      editSection((sec) => {
                        const x = sec.fields.find((y) => y.id === f.id);
                        if (x) x.disabled = x.disabled ? undefined : true;
                      })
                    }
                    onDuplicate={() => {
                      const copy = { ...structuredClone(f), id: uniqueId(def, f.id), label: `${f.label} (copy)` };
                      editSection((sec) => void sec.fields.splice(fi + 1, 0, copy));
                      select({ kind: "field", sectionId: s.id, fieldId: copy.id });
                    }}
                    onDelete={() => {
                      const removed = structuredClone(f);
                      editSection((sec) => void sec.fields.splice(fi, 1));
                      select(null);
                      undoToast(f.type === "static_text" ? "Text deleted" : `“${f.label || "Untitled question"}” deleted`, () =>
                        editSection((sec) => void sec.fields.splice(Math.min(fi, sec.fields.length), 0, removed)),
                      );
                    }}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
          <AddQuestion key={s.fields.length === 0 ? "empty" : "filled"} onAdd={addField} startOpen={s.fields.length === 0} />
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
  otherSections,
  onMoveToSection,
  onToggleOff,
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
  otherSections: { id: string; title: string }[];
  onMoveToSection: (sectionId: string) => void;
  onToggleOff: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const select = useEditor((s) => s.select);
  const selected = useEditor((s) => s.selection?.kind === "field" && s.selection.fieldId === f.id);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: f.id });
  const calculated = f.type === "number" && f.formula != null;
  const info = calculated ? { ...CONTROLS.number, label: "Calculated", icon: Calculator } : CONTROLS[f.type];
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
          className="grid h-10 w-6 shrink-0 cursor-grab touch-none place-items-center text-ink-3 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 active:cursor-grabbing"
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
          <span className={cn("min-w-0 flex-1 truncate text-[14px]", f.type === "static_text" && "text-ink-2 italic", f.disabled && "text-ink-3 line-through")}>
            {title}
          </span>
          {f.disabled ? (
            <span className="flex shrink-0 items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-ink-2" title="Turned off: people filling in the form won't see it">
              <EyeOff className="size-3" />
              Off
            </span>
          ) : (
            f.required && (
              <span className="shrink-0 text-[15px] leading-none font-medium text-danger" title="Required">
                *<span className="sr-only">Required</span>
              </span>
            )
          )}
          {isPrefilled(f) && (
            <span
              className="shrink-0 rounded-full bg-warning-tint px-2 py-0.5 text-[11px] text-warning"
              title={`Starts filled in with "${f.defaultValue}" for everyone who opens the form`}
            >
              Prefilled
            </span>
          )}
          {f.readOnly && !f.disabled && (
            <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-ink-2" title="Shown with its default answer, which can't be changed">
              Read-only
            </span>
          )}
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
            <MenuItem onSelect={onToggleOff}>
              {f.disabled ? <Eye /> : <EyeOff />}
              {f.disabled ? "Turn on" : "Turn off"}
            </MenuItem>
            {otherSections.length > 0 && (
              <>
                <MenuSeparator />
                <MenuLabel>Move to section</MenuLabel>
                {otherSections.map((x) => (
                  <MenuItem key={x.id} onSelect={() => onMoveToSection(x.id)}>
                    <CornerDownRight />
                    <span className="max-w-56 truncate">{x.title}</span>
                  </MenuItem>
                ))}
              </>
            )}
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

// Ready-made questions, shown as buttons right in the section. Each one brings its own checks
// (an age is a whole number from 0 to 120, a date of birth can't be in the future, and so on).
function AddQuestion({ onAdd, startOpen }: { onAdd: (p: Preset) => void; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);

  if (!open)
    return (
      <Button variant="ghost" size="sm" className="mt-1 w-full justify-start text-ink-2" onClick={() => setOpen(true)} aria-expanded={false}>
        <Plus />
        Add question
      </Button>
    );

  return (
    <div className="mt-2 rounded-[var(--radius-control)] border border-rule bg-surface-2/60 p-3" role="group" aria-label="Add a question">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[13px] font-medium">Add a question</p>
        <IconBtn label="Close" onClick={() => setOpen(false)}>
          <X />
        </IconBtn>
      </div>
      <div className="space-y-3">
        {PRESET_GROUPS.map((g) => (
          <div key={g}>
            <h3 className="mb-1.5 text-[11px] font-medium text-ink-2">{g}</h3>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {PRESETS.filter((p) => p.group === g).map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => {
                    onAdd(p);
                    setOpen(false);
                  }}
                  className="flex min-h-9 items-center gap-2 rounded-[var(--radius-control)] border border-rule bg-surface px-2.5 py-1.5 text-left text-[13px] transition-colors hover:border-rule-strong hover:bg-ground"
                >
                  <p.icon className="size-4 shrink-0 text-ink-2" />
                  <span className="min-w-0 truncate">{p.label}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
