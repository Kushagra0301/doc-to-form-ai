"use client";

import { useEffect } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Italic, List, ListOrdered } from "lucide-react";
import { cn } from "@/lib/utils";

// A long answer with light formatting: bold, italic, bulleted and numbered lists. The value is the
// editor's HTML, or "" when nothing is written. Only those formats exist in the editor, so pasted
// headings, links or images come in as plain paragraphs.
export function RichTextInput({
  id,
  value,
  onChange,
  onBlur,
  label,
  readOnly,
  invalid,
  describedBy,
}: {
  id: string;
  value: string;
  onChange: (html: string) => void;
  onBlur: () => void;
  label: string;
  readOnly?: boolean;
  invalid?: boolean;
  describedBy?: string;
}) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        blockquote: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        strike: false,
        underline: false,
        link: false,
      }),
    ],
    content: value || "",
    editable: !readOnly,
    // The page renders on the client only, but this keeps React from rendering the editor twice.
    immediatelyRender: false,
    editorProps: {
      attributes: {
        id,
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": label,
        ...(invalid ? { "aria-invalid": "true" } : {}),
        ...(describedBy ? { "aria-describedby": describedBy } : {}),
        class: "min-h-36 px-3 py-2.5 text-[16px] leading-relaxed outline-none [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-1 [&_ul]:list-disc [&_ul]:pl-6",
      },
    },
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? "" : editor.getHTML()),
    onBlur: () => onBlur(),
  });

  // Follows changes made from outside, such as "Fill in another response" clearing the form.
  useEffect(() => {
    if (!editor || editor.isFocused) return;
    const current = editor.isEmpty ? "" : editor.getHTML();
    if (current !== (value || "")) editor.commands.setContent(value || "", { emitUpdate: false });
  }, [editor, value]);

  useEffect(() => {
    editor?.setEditable(!readOnly);
  }, [editor, readOnly]);

  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e?.isActive("bold") ?? false,
      italic: e?.isActive("italic") ?? false,
      bullets: e?.isActive("bulletList") ?? false,
      numbers: e?.isActive("orderedList") ?? false,
    }),
  });

  const tools = [
    { key: "bold", label: "Bold", icon: Bold, on: active?.bold, run: () => editor?.chain().focus().toggleBold().run() },
    { key: "italic", label: "Italic", icon: Italic, on: active?.italic, run: () => editor?.chain().focus().toggleItalic().run() },
    { key: "bullets", label: "Bulleted list", icon: List, on: active?.bullets, run: () => editor?.chain().focus().toggleBulletList().run() },
    { key: "numbers", label: "Numbered list", icon: ListOrdered, on: active?.numbers, run: () => editor?.chain().focus().toggleOrderedList().run() },
  ];

  return (
    <div
      className={cn(
        "overflow-hidden rounded-[var(--radius-control)] border border-rule bg-surface transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15",
        invalid && "border-danger ring-danger/15",
        readOnly && "bg-surface-2",
      )}
    >
      {!readOnly && (
        <div role="toolbar" aria-label={`Formatting for ${label}`} className="flex gap-1 border-b border-rule px-1.5 py-1">
          {tools.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-label={t.label}
              aria-pressed={!!t.on}
              title={t.label}
              onMouseDown={(e) => e.preventDefault()}
              onClick={t.run}
              className={cn(
                "grid size-8 place-items-center rounded-[var(--radius-control)] text-ink-2 hover:bg-surface-2 hover:text-ink",
                t.on && "bg-surface-2 text-ink",
              )}
            >
              <t.icon className="size-4" />
            </button>
          ))}
        </div>
      )}
      <EditorContent editor={editor} />
    </div>
  );
}
