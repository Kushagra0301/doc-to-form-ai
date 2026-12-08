# Demo video script (3 to 5 minutes, DAPA protocol)

Live app: https://doctoform-eight.vercel.app

## Before recording

1. Open https://doc-to-form-api.onrender.com/health and wait for a reply. The free Render plan sleeps, and the first call takes up to a minute.
2. Open the app in a fresh tab. A tab left open across a deploy can stay stuck on the editor skeleton.
3. Upload the DAPA protocol fresh, so the form comes from the current code (the old DAPA form was made before the table and date fixes).
4. Optional: delete the test documents and forms from the live runs so the dashboard looks clean.

## 0:00 to 0:20, what it is

"This is Doc-to-Form. You give it a Word or PDF document, it reads the structure, and AI turns it into a working form you can check, edit, publish and fill in. I'll show it on a clinical trial protocol for DAPA."

## 0:20 to 1:00, upload and analyse

- Dashboard, then Upload. Drop the DAPA file.
- Show the preview: headings, paragraphs and tables read from the file, before any AI.
- Click Analyse. While it runs (30 to 40 seconds): "The extractor keeps headings, tables and checkboxes as blocks, and the model gets those blocks, not raw text. Its answer has to match a strict schema, so it can't invent field types."

## 1:00 to 2:30, review the form

- Editor opens side by side with the source. Click a section and show the source highlight.
- Show the schedule of activities: the visit matrix came through as a table with fixed rows.
- Show inclusion and exclusion criteria as checklists, the placebo question as a radio, and the ethics sign-off as name, signature and date per role.
- Edit a label, mark a field required, add an option. Change a type.
- Regenerate one section with an instruction, for example "make the compliance fields percentages". Point out it isn't saved until you accept it.
- Point out the two panels: the document sits on a warm desk with its own header and an Open file link, and the form sits on the plain ground with a count of sections and questions.
- Press Preview. A new tab opens the draft as the person filling it in will see it, with a "Draft preview" badge. Press Check answers to show the rules work, and point out nothing is saved. Go back to the editor.
- Open the menu next to Preview: Duplicate form, and Download or Copy JSON. Every form is one JSON definition, and the Forms page can import one back.
- Press Mark checked on a few sections. The top bar counts them.
- Press Publish. The dialog warns that some sections aren't checked. Publish anyway.

## 2:30 to 3:40, fill it in

- Open the public form link.
- Press Submit with nothing filled in. The error summary at the top lists each problem and links to the field.
- Fill a few fields, reload the page. "Your answers on this device were brought back."
- Show the progress count going up, then fill the required fields and submit.
- Back in the app, open the submissions for the form.

## 3:40 to 4:30, the rest

- Briefly show another document type already analysed (the purchase order PDF with its order lines table, or the survey with its rating grid).
- Show that a scanned PDF or a non-form file is refused with a clear message.
- "The code is on GitHub. The README covers the design, the tests (over a hundred) and what I'd do next: sign-in and access control, and OCR for scanned PDFs."
