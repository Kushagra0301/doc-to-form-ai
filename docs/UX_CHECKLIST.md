# UX checklist

Rules this app follows, with where each one comes from. Researched 7 Dec 2026.

## Accessibility (WCAG 2.2 AA)

- Click and tap targets are at least 24 by 24 px (2.5.8 Target Size, Minimum). Main actions on phones are 40 px or more.
- Anything you can drag also works without dragging (2.5.7 Dragging Movements). Fields in the editor can be reordered with Move up / Move down buttons as well as by drag.
- A focused control is never fully hidden by sticky headers or panels (2.4.11 Focus Not Obscured). Sticky bars leave scroll padding.
- Every control has a visible label and a visible focus ring. Text contrast is at least 4.5:1 in both themes.
- Motion is short and stops when the OS asks for reduced motion.
- A "Skip to content" link is the first thing a keyboard user reaches.

Sources: [W3C, What's new in WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/), [WebAIM WCAG 2.2 checklist](https://webaim.org/standards/wcag/wcag22).

## Forms (the generated forms people fill in)

- Labels sit above the control. Placeholders are only examples, never the label.
- Optional fields say "Optional" next to the label instead of putting an asterisk on required ones.
- Errors show inline under the field, in words that say how to fix it. They appear when you leave the field or submit, not while you are typing, and disappear as soon as the value is fixed.
- After a failed submit, focus moves to the first field with an error.
- Units sit beside number fields (mg, %, kg).

Sources: [NN/g, Error message guidelines for forms](https://www.nngroup.com/articles/errors-forms-design-guidelines/), [web.dev, Form design basics](https://web.dev/learn/forms/design-basics), [CXL, Form design best practices](https://cxl.com/form-design-best-practices/).

## Upload

- Drag and drop plus a visible "Choose file" button that works with the keyboard.
- File type and size are checked before uploading, with a message that names the limit ("Files must be under 20 MB").
- Progress shows the real percentage, and is announced to screen readers.
- A failed upload says why and offers to try again.

Sources: [Uploadcare, File uploader UX](https://uploadcare.com/blog/file-uploader-ux-best-practices/), [PatternFly, File upload guidelines](https://patternfly.org/components/file-upload/multiple-file-upload/design-guidelines), [Visa Design System, File upload](https://design.visa.com/patterns/file-upload/usage/).

## Reviewing AI output

- AI output is a proposal. Nothing is published until a person reviews it and clicks Publish.
- Every suggested field links to the exact paragraph or table it came from (the highlighter thread), so the reviewer can check it.
- Regenerate works on one section at a time and shows the new version next to the current one with Keep and Discard, so it never wipes out edits silently.
- Problems found by validation are listed and each one jumps to the field.

Sources: [MIT Sloan, Nudge users to catch generative AI errors](https://sloanreview.mit.edu/article/nudge-users-to-catch-generative-ai-errors/), [Telerik, AI UX patterns for user control](https://www.telerik.com/blogs/ai-ux-patterns-user-control).

## General (Nielsen's heuristics applied)

- System status is always visible: loading skeletons, saving and saved, analysis steps.
- Every screen has empty, loading and error states, and every error says how to recover.
- Destructive actions ask for confirmation and name what will be lost.
- Undo and redo in the editor.
