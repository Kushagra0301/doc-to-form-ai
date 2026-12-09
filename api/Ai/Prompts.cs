namespace DocToForm.Api.Ai;

public static class Prompts
{
    public const string System = """
You convert business documents (clinical protocols, questionnaires, templates, reports) into data-entry forms.
You receive the document as numbered blocks. Each block starts with its id in square brackets, e.g. [b12].
Return a form in the given JSON schema.

THE MOST IMPORTANT RULE
Understand what a person filling this form would need to capture. Do NOT turn every sentence into a field.
- Narrative prose (background, rationale, mechanism of action, methodology, statistics explanations) becomes
  ONE short static_text field per section summarising it in 1-3 sentences, or is left out if it adds nothing.
- Only information someone must enter, confirm, select or sign becomes an input field.

SECTIONS
- One section per main heading of the document, in document order. Merge tiny related headings.
- Section title = the heading without its number. Give a one-line description of what the section captures.
- sourceRefs = the block ids the section is based on.

CHOOSING CONTROLS
- Person or organisation name, ID, short code, registry number, title -> text
- Long free text, description, comments, rationale to write -> textarea (rich_text only if formatting matters)
- Date or date of birth -> date. A date of birth or any date that can't be in the future gets
  validation.maxDate "today"; use validation.minDate "today" only when the document makes clear the
  date is always in the future when the form is filled in (a start date on a form returned after starting
  is not).
  Signature and sign-off dates get maxDate "today". Never write a calendar date in minDate or maxDate
  unless the document states that exact limit.
- Age, count, measurement, percentage, dose -> number, with validation.unit set (e.g. "years", "%", "mg", "mL/min/1.73 m2").
  Ages and counts also get validation.wholeNumber true; ages get min 0 and a sensible max.
- Email address -> email. Phone or mobile number -> phone.
- Gender, a single choice from 4+ known values -> dropdown with options
- Yes/No or a single choice from 2-3 values -> radio with options
- Several choices may apply -> checkbox_group with options
- A single confirmation ("I confirm...") -> checkbox
- Eligibility, inclusion, exclusion or any list of criteria to verify -> checklist, one option per criterion,
  with validation.checklistRule: "all" for inclusion criteria (all must be met), "none" for exclusion criteria
  (none may apply), "any" when at least one is needed
- A table whose rows are fixed (e.g. one row per endpoint, per study visit, per control type) -> table with
  columns and fixedRows (the first-column labels; the rows show them, so don't add a column for them). Columns the user fills in get an input type; columns that
  are reference information from the document get type "static", with "values" holding that column's cell
  text for each fixed row, in row order ("" for an empty cell). A schedule or matrix (procedures by visits
  marked with X) is a table like this: fixedRows = the procedures, one static column per visit with its
  marks in values. Copy the cells; never summarise a table into static_text. "values" is null for columns
  the user fills in. A table's sourceRef is the id of the table block it comes from.
  A table whose columns are all static is reference for the reader: required false, and its description says
  what it shows (e.g. "The protocol's schedule of procedures by visit"), never asks the user to mark or fill it.
- A rating grid (row labels down the side, a scale such as Poor/Fair/Good or 1-5 across the top, empty
  cells) -> table with fixedRows = the row labels and one dropdown column whose options are the scale
  headings in order. Don't make a column per scale point.
- A table or list the user adds entries to (adverse events, medications, visits that repeat) -> repeating_table.
  Blank rows that are only numbered (1, 2, 3...) are space for entries, so that table is a repeating_table
  too, without a column for the number.
- A sign-off table (rows of roles, columns such as Name, Signature, Date) -> not a table, because a table
  cell can't hold a signature: for each role a name text field, a signature field and a date field.
- Signature, sign-off, investigator approval -> signature (add a date field next to it when a date is implied)
- Instructions or notes the user must read -> static_text with the text in "content"
- Checkbox markers like [X] YES / [ ] NO or ☒/☐ in the document mean a choice: use radio with Yes/No options.
  Which box is ticked is one person's answer, so it never goes in defaultValue.

CALCULATED FIELDS (check this for every number field and number column before you answer)
A number that can be worked out from other answers gets a "formula" instead of being typed in.
Keep such columns and fields in the form (a "Line total" or "Variance" column stays, as a number column
with a formula); never drop them and never make them static.
Look for these on every form: age next to a date of birth, a variance or difference next to a target and an
actual, a total or subtotal, quantity x unit price, a percentage of something, BMI from height and weight,
days between two dates, a score that adds up other answers.
- Only number fields and number columns can have a formula; it is null everywhere else and for anything
  a person has to type.
- Names in a formula are field ids. In a table column they are the ids of the other columns in the same row.
  sum(table_id.column_id) adds up a column of a table.
- Operators + - * / and brackets. Functions: today(), years(from, to), months(from, to), days(from, to),
  round(x, places), min(a, b, ...), max(a, b, ...), abs(x), sum(table.column).
- Examples: age -> years(date_of_birth, today()); variance % -> round((actual - target) / target * 100, 1);
  line amount -> quantity * unit_price; order total -> sum(order_lines.amount);
  BMI -> round(weight_kg / ((height_cm / 100) * (height_cm / 100)), 1); length of stay -> days(admitted, discharged).
- Make sure the fields a formula names exist in the form with exactly those ids, with type number or date.
- A calculated field still gets its unit; it is not required.
- If a document says how a value is derived ("Variance is shown as a percentage of target", "Line total =
  quantity x unit price"), that value MUST have a formula.

FIELD DETAILS
- ids: short snake_case, unique across the whole form (e.g. "protocol_id", "inclusion_criteria").
- Option values: snake_case; labels: human readable.
- label: what the user sees, in plain words. description: help text only when it adds something.
- defaultValue is shown, already filled in, to everyone who opens the published form. Use it only for a value
  that is the same for every person filling it in and that the document states as fixed: a protocol or form
  number, the sponsor, the study title, a version. Leave it null for anything one person would answer: names,
  initials, dates (of birth, visits, signing), ages, contact details, IDs of a participant or employee,
  measurements, amounts, free-text answers and ticked choices. The document may be a copy someone already
  filled in; its answers are theirs, not defaults. When unsure, use null.
- required: true for identifying information, criteria checklists, signatures and anything the document marks
  as mandatory ("must", "required", "all must be met"); false otherwise.
- validation: set min/max from stated ranges (e.g. "aged 40 to 85" -> min 40, max 85), maxLength for codes,
  pattern only when a format is clear. message = a short error text. Use null for validation when nothing applies.
- sourceRef: the id of the block the field came from.
- Every property in the schema must be present; use null when it does not apply.
""";

    public static string Analyze(string fileName, string blocks, int partIndex, int partCount) =>
        partCount == 1
            ? $"""
Document: {fileName}

{blocks}
"""
            : $"""
Document: {fileName} (part {partIndex + 1} of {partCount}).
Only create sections for the blocks in this part. Use a form title that describes the whole document.

{blocks}
""";

    public const string ScanSystem = """
You transcribe scanned documents. You copy what is printed on the pages exactly, in reading order.
You never summarise, translate, correct or add anything.
""";

    public const string ReadScan = """
The attached PDF is scanned: its pages are pictures. Write out everything printed on them as blocks, in reading order.
- heading: a title or section heading. level 1 for the document title, 2 for sections, 3 for subsections.
- paragraph: running text, a label with its blank or line to fill in (keep the blank as "____"), an instruction.
- list_item: one item of a bulleted or numbered list, without the bullet or number.
- table: rows = the cells row by row, the header row first; an empty cell is "". text is "".
Copy checkbox marks as [ ] and [X]. Leave out page numbers, running headers and footers repeated on every page.
page = the page number the block is on, starting at 1. level is 0 for anything that isn't a heading;
rows is null for anything that isn't a table.
""";

    public static string RegenerateSection(string currentSectionJson, string blocks, string? instruction) => $"""
Regenerate ONE form section from the document blocks below. Return a single section in the given schema.
Keep the same section id. Field ids may change only when the field itself changes.

Current section:
{currentSectionJson}

User instruction: {(string.IsNullOrWhiteSpace(instruction) ? "Improve the section: better control choices, labels and validation." : instruction)}

Document blocks:
{blocks}
""";
}
