# Design brief: Doc-to-Form AI

Built from the impeccable skill (Operate mode, craft floor) and the parts of taste-skill that apply to a product tool (plain copy, quiet micro-interactions, equal edges). taste-skill's marketing-site rules (photographs, hero scenes, one section per screen) don't apply to an app screen and are not used.

## Mode and use scene

Operate. People in clinical operations, QA and business teams turn long documents into forms at a desk, in daylight, for 20-60 minutes at a time. They need to find things fast, trust what the AI did, and fix it. The interface is a working tool first; the look shows in type, palette, density and one signature move, never in the layout or the controls.

Visual reference (chosen by Kushagra on 7 Dec 2026): a monochrome CRM dashboard. White sidebar with grouped nav, an olive-cream band holding the toolbar and the key numbers, and a board of bordered cards below. Light and dark themes, switched from the sidebar; the first visit follows the operating system.

The dashboard is a grid of three cards (from the Datara and Plane references): fields drafted by AI with a small published bar, "Waiting for you", and recent activity. Each card has its title top left and a round arrow link top right, 16px corners (`--radius-card`), on `--surface-2` in light and `--ground` in dark.

Keep it simple (Kushagra, 7 Dec 2026: "the ui feels complex"). One primary action per screen, one way to do each thing, and anything rarely needed goes behind "More settings" or a menu. The sidebar holds only Upload document, Build a form, Search, Home, Dashboard, Documents and Forms. Upload is the primary button; Build a form sits under it as a secondary one and opens the same editor with an empty form (`/forms/new`). The form editor hides the sidebar and shows two panels, the document and the form, and a question opens for editing where it sits instead of in a separate settings panel. Its "Go to" menu (top left) reaches every page, so no screen is a dead end.

The home page (`/`) is a full landing page with its own top bar (links to its sections, the theme switch, Sign in and Get started; Open dashboard once signed in): the heading and paragraph with Get started, a still picture of a protocol paragraph and the form it became joined by the highlighter, a strip of what it reads, How it works, six features, security and sharing, who it's for, questions (plain `<details>`, no modal), a closing Get started band and a footer. Get started opens sign-up and then the upload page (Kushagra, 8 Dec 2026: "like the professional landing pages"). The dashboard lives at `/dashboard`. Every list of pages (sidebar, search, landing page, editor menu) reads `web/src/lib/nav.ts`.

## Signature move: the highlighter thread

Every field the AI suggests remembers the paragraph or table it came from (`sourceRef`). Selecting a field scrolls the document panel to that block and marks it with a highlighter-yellow wash, like a reviewer marking a printed protocol. Hovering a block in the document shows which fields it produced. This is what the reviewer needs most (why did the AI make this?) and it's the one place the design is allowed to be expressive.

## Palette

Tokens live in `web/src/app/globals.css`. `:root` is light, `.dark` on `<html>` swaps every value.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--ground` / `--surface` | `#FFFFFF` / `#FFFFFF` | `#0D1117` / `#151B23` | Page and panels |
| `--surface-2` | `#F6F8FA` | `#212830` | Hover rows, active nav, skeletons |
| `--band` | `#F6F8FA` | `#151B23` | The band at the top of a page |
| `--desk` / `--paper` | `#EFF2F5` / `#FFFFFF` | `#010409` / `#151B23` | The editor's document panel: the document on paper, on a desk that is a step away from the form's ground (lighter grey in light, recessed near-black in dark) |
| `--card-muted` | `#F6F8FA` | `#151B23` | Cards in a finished column (Published) |
| `--rule` / `--rule-strong` | `#D1D9E0` / `#AFB8C1` | `#3D444D` / `#656C76` | Borders, chart hatching |
| `--ink` / `--ink-2` / `--ink-3` | `#1F2328` / `#59636E` / `#6E7781` | `#F0F6FC` / `#9198A1` / `#848D97` | Text |
| `--primary` / `--on-primary` | `#0969DA` / white | `#1F6FEB` / white | Primary buttons, focus ring, selected controls |
| `--invert` / `--invert-ink` | `#1F2328` / white | `#F0F6FC` / `#0D1117` | The featured card (the draft you touched last) |
| `--highlight` | `#FAE17D` | `#5A4710` | The highlighter thread |
| danger / warning / success | `#D1242F` / `#9A6700` / `#1A7F37`, with tints | `#F85149` / `#D29922` / `#3FB950`, with tints | Only where they mean something |

The palette is GitHub Primer's (chosen by Kushagra on 8 Dec 2026, over Zinc, Slate and indigo, and Sand): cool neutral greys with one blue for the primary action, focus and selection. Other colour appears only for state and the highlighter.

## Type

- UI: **Inter** (variable, self-hosted with @fontsource-variable/inter), to match the reference.
- Data: **IBM Plex Mono** only for real codes: field ids, block refs (b12), protocol numbers in tables. Never as decoration.
- Scale: 12 / 13 / 14 / 16 / 20 / 24 / 32 px. Editor panels at 13-14px (dense). The fill form at 16px (comfortable). Page titles 24px, weight 600, tracking -0.02em.
- Numbers in tables and counts use `font-variant-numeric: tabular-nums`.
- Body text max 70 characters wide.

## Space, shape, depth

- 4px spacing grid: 4, 8, 12, 16, 24, 32, 48. Tight inside groups, more space between groups, more above a heading than below.
- Radii: 8px inputs and buttons, 10px menus, 12px panels and cards, full pills only for small counts and badges.
- Depth is declared once: panels use a 1px `--rule` border and no shadow. Only floating things (menus, popovers, dialogs, toasts) get a shadow: `0 8px 24px -8px rgb(23 32 43 / 0.18)`.
- Equal left and right content edges on every screen.

## Components

Standard controls only (shadcn/ui on Radix): buttons, inputs, selects, tabs, toggles, dialogs, menus, tooltips, tables. Icons from lucide-react at 16px (20px in empty states), stroke 1.75, one weight everywhere. No emoji or unicode glyphs as icons.

Buttons: one primary action per area. Labels are a verb plus an object: "Upload document", "Analyse with AI", "Publish form", "Add field". Never "Submit" or "OK" alone.

## Motion

Quiet and fast, exponential ease-out (`cubic-bezier(0.16, 1, 0.3, 1)`), 120-200ms.
- Buttons darken on hover and press down 1px on click.
- Draggable rows lift with a shadow while dragged; others slide out of the way. Sections, questions, table columns and choices all drag by a grip, which keeps the inputs inside them clickable; the grip also works from the keyboard (Space, arrow keys, Space), and Move up / Move down stay in the menus.
- The highlighter wash fades in over 250ms when a field is selected. This is the one authored moment.
- Analysis progress steps tick in one by one.
- Every button that calls the server answers: spinner (and no second click), then a tick and a word, or a shake when it fails. Greyed-out buttons say why. Removals that are safe to take back show Undo. One version of each, in `components/ui/action.tsx`.
- Switches and the "checked" tick use a light spring (`--ease-spring`).
- Everything respects `prefers-reduced-motion`.

A few motion pieces live in `web/src/components/motion/`, adapted from outside libraries and kept to the tokens above:
- `theme-toggle.tsx`: the circular reveal theme switch, from Skiper UI (skiper-ui.com, ThemeToggleButton2). The free version asks for credit, which is kept in the file header.
- `scan-button.tsx`: the Scan Grid Button from Originkit (originkit.dev), used only for "Analyse with AI". It runs its scan while the analysis is in progress.
- `preloader.tsx`: a short stair preloader in the style of React Bits Pro. It plays once per browser session and never with reduced motion.
- `segmented.tsx`, `rolling-number.tsx`: tabs with a sliding pill and numbers that roll up, both in the React Bits App UI style.

The sidebar highlight slides between links, and the dashboard charts grow in once on load. Nothing loops while idle.

## States (every screen has all of these)

Empty, loading (skeletons shaped like the real content, not spinners), error (what went wrong plus how to recover), disabled (with a tooltip saying why), saving / saved, keyboard focus (2px `--primary` ring with 2px offset).

## Browser surfaces

Text selection in `--highlight`, the caret in `--primary`, thin themed scrollbars in the panels, link underline offset 3px.

## Copy

Plain product language. Errors name the problem and the fix: "This PDF is a scanned image, so there's no text to read. Upload the Word version or a text PDF." Empty states say what to do next.

## Banned here

Eyebrow labels above headings, gradient text, glass or blur as decoration, a coloured bar down one side of a box, nested cards, section numbers like 01/02/03, a modal for anything that doesn't need to interrupt. Big numbers are allowed in the dashboard cards, always with a title saying what they count.
