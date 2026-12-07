# Design brief: Doc-to-Form AI

Built from the impeccable skill (Operate mode, craft floor) and the parts of taste-skill that apply to a product tool (plain copy, quiet micro-interactions, equal edges). taste-skill's marketing-site rules (photographs, hero scenes, one section per screen) don't apply to an app screen and are not used.

## Mode and use scene

Operate. People in clinical operations, QA and business teams turn long documents into forms at a desk, in daylight, for 20-60 minutes at a time. They need to find things fast, trust what the AI did, and fix it. The interface is a working tool first; the look shows in type, palette, density and one signature move, never in the layout or the controls.

Light theme, chosen from the scene (office daylight, documents that are themselves white pages).

## Signature move: the highlighter thread

Every field the AI suggests remembers the paragraph or table it came from (`sourceRef`). Selecting a field scrolls the document panel to that block and marks it with a highlighter-yellow wash, like a reviewer marking a printed protocol. Hovering a block in the document shows which fields it produced. This is what the reviewer needs most (why did the AI make this?) and it's the one place the design is allowed to be expressive.

## Palette

| Token | Value | Use |
|---|---|---|
| `--ground` | `#F6F5F1` | App background, warm paper |
| `--surface` | `#FFFFFF` | Panels, inputs, the document page |
| `--surface-2` | `#EFEDE6` | Hover rows, table headers, subtle fills |
| `--rule` | `#DFDCD2` | Borders and dividers |
| `--ink` | `#17202B` | Main text |
| `--ink-2` | `#4A5361` | Secondary text (passes 4.5:1 on ground) |
| `--ink-3` | `#6B7280` | Placeholders, meta (only on white, large or 14px+) |
| `--primary` | `#0E5E52` | Primary actions, selection, links, focus ring |
| `--primary-hover` | `#0A4A41` | Primary hover |
| `--primary-tint` | `#E3EFEC` | Selected row, active tab background |
| `--highlight` | `#FBE38A` | The highlighter thread (source block) |
| `--highlight-edge` | `#E8C547` | Highlight border |
| `--danger` | `#B42318` / tint `#FDECEA` | Errors, delete, blocking issues |
| `--warning` | `#9A5B00` / tint `#FFF4DE` | Warnings, AI low confidence |
| `--success` | `#11714A` / tint `#E5F4EC` | Published, saved |

The shell has a deep ink sidebar (`#17202B`) with light text, so the app doesn't read as a grey screen with one accent. State colours appear only where they mean something.

## Type

- UI: **IBM Plex Sans** (400, 500, 600), self-hosted with `next/font`. Fits regulated, technical documents and isn't the default Inter look.
- Data: **IBM Plex Mono** only for real codes: field ids, block refs (b12), protocol numbers in tables. Never as decoration.
- Scale: 12 / 13 / 14 / 16 / 20 / 24 / 32 px. Editor panels at 13-14px (dense). The fill form at 16px (comfortable). Page titles 24px, weight 600, tracking -0.02em.
- Numbers in tables and counts use `font-variant-numeric: tabular-nums`.
- Body text max 70 characters wide.

## Space, shape, depth

- 4px spacing grid: 4, 8, 12, 16, 24, 32, 48. Tight inside groups, more space between groups, more above a heading than below.
- Radii: 6px inputs and buttons, 10px panels and menus, full pills only for small status badges.
- Depth is declared once: panels use a 1px `--rule` border and no shadow. Only floating things (menus, popovers, dialogs, toasts) get a shadow: `0 8px 24px -8px rgb(23 32 43 / 0.18)`.
- Equal left and right content edges on every screen.

## Components

Standard controls only (shadcn/ui on Radix): buttons, inputs, selects, tabs, toggles, dialogs, menus, tooltips, tables. Icons from lucide-react at 16px (20px in empty states), stroke 1.75, one weight everywhere. No emoji or unicode glyphs as icons.

Buttons: one primary action per area. Labels are a verb plus an object: "Upload document", "Analyse with AI", "Publish form", "Add field". Never "Submit" or "OK" alone.

## Motion

Quiet and fast, exponential ease-out (`cubic-bezier(0.16, 1, 0.3, 1)`), 120-200ms.
- Buttons darken on hover and press down 1px on click.
- Draggable rows lift with a shadow while dragged; others slide out of the way.
- The highlighter wash fades in over 250ms when a field is selected. This is the one authored moment.
- Analysis progress steps tick in one by one.
- Everything respects `prefers-reduced-motion`.

## States (every screen has all of these)

Empty, loading (skeletons shaped like the real content, not spinners), error (what went wrong plus how to recover), disabled (with a tooltip saying why), saving / saved, keyboard focus (2px `--primary` ring with 2px offset).

## Browser surfaces

Text selection in `--highlight`, the caret in `--primary`, thin themed scrollbars in the panels, link underline offset 3px.

## Copy

Plain product language. Errors name the problem and the fix: "This PDF is a scanned image, so there's no text to read. Upload the Word version or a text PDF." Empty states say what to do next.

## Banned here

Eyebrow labels above headings, gradient text, glass or blur as decoration, a coloured bar down one side of a box, nested cards, same-size icon cards as page structure, big-number stat tiles, section numbers like 01/02/03, a modal for anything that doesn't need to interrupt.
