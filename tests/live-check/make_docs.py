"""Builds varied test documents for the live deep test. Output: ./docs/*"""
import os, sys
from docx import Document
from docx.shared import Pt
from reportlab.lib.pagesizes import A4
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib import colors

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
BOX = "☐"


def table(doc, rows, style="Table Grid"):
    t = doc.add_table(rows=len(rows), cols=len(rows[0]))
    t.style = style
    for i, r in enumerate(rows):
        for j, v in enumerate(r):
            t.cell(i, j).text = v
    return t


# A. Employee onboarding form (Word template, every control in the brief's table)
d = Document()
d.add_heading("Employee Onboarding Form", 0)
d.add_paragraph("Northwind Logistics Ltd. | HR-ONB-04 | Revision 3 | Effective 1 March 2026")
d.add_paragraph("Please complete every section in block capitals. Fields marked * are mandatory. Return the form to HR within five working days of your start date.")
d.add_heading("1. Personal details", 1)
for l in ["Full name *: ____________________", "Date of birth *: __/__/____", "Age: ____ years", f"Gender *: {BOX} Male {BOX} Female {BOX} Non-binary {BOX} Prefer not to say",
          "Personal email *: ____________________", "Mobile phone *: ____________________", "Home address *: ______________________________________",
          "National insurance number: ____________________"]:
    d.add_paragraph(l)
d.add_heading("2. Employment", 1)
d.add_paragraph("Job title *: ____________________")
d.add_paragraph("Department *: (Operations / Finance / Sales / IT / HR)")
d.add_paragraph("Start date *: __/__/____")
d.add_paragraph("Weekly contracted hours (between 8 and 40): ____")
d.add_paragraph(f"Do you hold a valid right-to-work document? * {BOX} Yes {BOX} No")
d.add_paragraph(f"Have you worked for Northwind before? {BOX} Yes {BOX} No")
d.add_heading("3. Benefits enrolment", 1)
d.add_paragraph("Select all the benefits you want to join:")
for b in ["Private health insurance", "Dental cover", "Cycle-to-work scheme", "Pension salary sacrifice", "Season ticket loan"]:
    d.add_paragraph(f"{BOX} {b}")
d.add_paragraph("Pension contribution (% of salary, 3 to 15): ____ %")
d.add_heading("4. Emergency contacts", 1)
d.add_paragraph("List at least one person we can contact in an emergency. Add rows as needed.")
table(d, [["Name", "Relationship", "Phone number", "Email"], ["", "", "", ""], ["", "", "", ""], ["", "", "", ""]])
d.add_heading("5. Education history", 1)
table(d, [["Institution", "Qualification", "Year completed", "Grade"], ["", "", "", ""], ["", "", "", ""]])
d.add_heading("6. Medical and access needs", 1)
d.add_paragraph("Describe any condition or adjustment we should know about so we can support you at work (optional):")
d.add_paragraph("_____________________________________________________________")
d.add_heading("7. Declaration", 1)
d.add_paragraph("I confirm that the information in this form is true and complete. I understand that giving false information may lead to dismissal. Northwind will process this data under its Employee Privacy Notice.")
d.add_paragraph("Employee signature *: ____________________     Date *: __/__/____")
d.add_paragraph("HR officer signature: ____________________     Date: __/__/____")
d.save(f"{out}/A_onboarding.docx")

# B. Quarterly business report (semi-structured, prose heavy, KPI table)
d = Document()
d.add_heading("Quarterly Business Review Template", 0)
d.add_paragraph("Business unit: ______________   Quarter: Q__ 20__   Prepared by: ______________")
d.add_heading("Purpose of this template", 1)
d.add_paragraph("This template gives every business unit the same structure for its quarterly review. The finance team consolidates the reviews into the group report. Keep commentary short and refer to the numbers. Do not paste whole dashboards into the narrative sections.")
d.add_paragraph("The review is read by the executive committee in the second week after quarter end. Late submissions are escalated to the unit's managing director.")
d.add_heading("1. Executive summary", 1)
d.add_paragraph("Summarise the quarter in no more than 200 words: what went well, what did not, and the one decision you need from the committee.")
d.add_heading("2. Key performance indicators", 1)
d.add_paragraph("Enter target and actual figures for each indicator. Variance is shown as a percentage of target.")
table(d, [["Indicator", "Target", "Actual", "Variance (%)", "Status"],
          ["Revenue (GBP thousands)", "", "", "", ""], ["Gross margin (%)", "", "", "", ""], ["Operating cost (GBP thousands)", "", "", "", ""],
          ["Customer retention (%)", "", "", "", ""], ["Net promoter score", "", "", "", ""], ["Headcount (FTE)", "", "", "", ""]])
d.add_paragraph("Status must be one of: On track, At risk, Off track.")
d.add_heading("3. Risks and issues", 1)
d.add_heading("3.1 New risks", 2)
d.add_paragraph("Record each new risk, its likelihood (Low, Medium, High) and the owner.")
table(d, [["Risk", "Likelihood", "Impact", "Owner", "Mitigation"], ["", "", "", "", ""], ["", "", "", "", ""]])
d.add_heading("3.2 Closed risks", 2)
d.add_paragraph("Briefly list risks closed this quarter and why.")
d.add_heading("4. Outlook", 1)
d.add_paragraph("Forecast revenue for next quarter (GBP thousands): ________")
d.add_paragraph("Confidence in forecast: ____ % ")
d.add_paragraph(f"Is additional funding requested? {BOX} Yes {BOX} No")
d.add_paragraph("If yes, amount requested (GBP thousands) and justification: ________________")
d.add_heading("5. Sign-off", 1)
d.add_paragraph("Unit director: ______________  Signature: ______________  Date: ________")
d.add_paragraph("Finance business partner: ______________  Signature: ______________  Date: ________")
d.save(f"{out}/B_quarterly_review.docx")

# C. Incident report (nested numbering, required/optional words, severity checkboxes)
d = Document()
d.add_heading("Workplace Incident Report", 0)
d.add_paragraph("Form IR-2 | Health and Safety | Complete within 24 hours of the incident.")
d.add_heading("Part A: Incident details", 1)
d.add_heading("A.1 When and where", 2)
d.add_paragraph("Date of incident (required): ________   Time (required): ____:____")
d.add_paragraph("Site (required): Head office / Warehouse North / Warehouse South / Client site")
d.add_paragraph("Exact location (optional): ____________________")
d.add_heading("A.2 Type and severity", 2)
d.add_paragraph(f"Type of incident (required): {BOX} Injury {BOX} Near miss {BOX} Dangerous occurrence {BOX} Property damage {BOX} Environmental")
d.add_paragraph(f"Severity (required, choose one): {BOX} Low {BOX} Medium {BOX} High {BOX} Critical")
d.add_paragraph(f"Was first aid given? {BOX} Yes {BOX} No")
d.add_paragraph(f"Was the incident reported to the regulator (RIDDOR)? {BOX} Yes {BOX} No {BOX} Not required")
d.add_heading("A.3 Description", 2)
d.add_paragraph("Describe what happened, in order, in your own words (required):")
d.add_paragraph("_____________________________________________________________")
d.add_heading("Part B: People involved", 1)
d.add_paragraph("List everyone involved, including witnesses.")
table(d, [["Full name", "Role", "Employee? (Y/N)", "Injured? (Y/N)", "Contact number"], ["", "", "", "", ""], ["", "", "", "", ""]])
d.add_heading("Part C: Immediate actions", 1)
d.add_paragraph("Tick every action already taken:")
for a in ["Area made safe", "Equipment isolated", "Manager informed", "Photographs taken", "CCTV preserved"]:
    d.add_paragraph(f"{BOX} {a}")
d.add_heading("Part D: Sign-off", 1)
d.add_paragraph("Reported by (required): __________ Signature: __________ Date: ________")
d.add_paragraph("Line manager (optional): __________ Signature: __________ Date: ________")
d.save(f"{out}/C_incident_report.docx")

# PDFs
ss = getSampleStyleSheet()
H1, H2, P = ss["Title"], ss["Heading2"], ss["BodyText"]
grid = TableStyle([("GRID", (0, 0), (-1, -1), 0.5, colors.black), ("BACKGROUND", (0, 0), (-1, 0), colors.lightgrey)])


def pdf(name, story):
    SimpleDocTemplate(f"{out}/{name}", pagesize=A4).build(story)


def T(rows, widths=None):
    t = Table(rows, colWidths=widths)
    t.setStyle(grid)
    return t


# D. Customer satisfaction questionnaire (multi-page PDF, matrix, NPS)
s = [Paragraph("Customer Satisfaction Survey 2026", H1),
     Paragraph("Thank you for shopping with Brightwell Home. This survey takes about five minutes. Your answers are anonymous unless you choose to leave contact details at the end.", P),
     Paragraph("Section 1: About your purchase", H2),
     Paragraph("1. Where did you buy from us? (choose one): [ ] Online store  [ ] Mobile app  [ ] High street shop  [ ] Phone order", P),
     Paragraph("2. Date of purchase: ____/____/______", P),
     Paragraph("3. Order value (GBP): __________", P),
     Paragraph("4. Which product categories did you buy? (tick all that apply): [ ] Furniture  [ ] Lighting  [ ] Kitchenware  [ ] Textiles  [ ] Garden", P),
     Paragraph("Section 2: Your experience", H2),
     Paragraph("5. Please rate each part of your experience.", P),
     T([["", "Very poor", "Poor", "Average", "Good", "Excellent"], ["Website or app", "", "", "", "", ""], ["Product quality", "", "", "", "", ""],
        ["Delivery speed", "", "", "", "", ""], ["Packaging", "", "", "", "", ""], ["Customer service", "", "", "", "", ""]]),
     Spacer(1, 12),
     Paragraph("6. How likely are you to recommend us to a friend, from 0 (not at all likely) to 10 (extremely likely)? ______", P),
     Paragraph("7. Did your order arrive on the promised date? [ ] Yes  [ ] No", P),
     PageBreak(),
     Paragraph("Section 3: Returns", H2),
     Paragraph("8. Did you return any item? [ ] Yes  [ ] No", P),
     Paragraph("9. If yes, reason for return: [ ] Damaged  [ ] Wrong item  [ ] Not as described  [ ] Changed my mind  [ ] Other", P),
     Paragraph("10. What percentage of your order did you return? ______ %", P),
     Paragraph("Section 4: Anything else", H2),
     Paragraph("11. Tell us what we could do better:", P),
     Paragraph("_______________________________________________________________", P),
     Paragraph("Section 5: Contact details (optional)", H2),
     Paragraph("Leave your details only if you would like us to contact you about your answers.", P),
     Paragraph("Name: ____________________   Email: ____________________   Phone: ____________________", P),
     Paragraph("[ ] I agree that Brightwell Home may contact me about this survey.", P)]
pdf("D_customer_survey.pdf", s)

# E. Purchase order (PDF, repeating line items, currency, percentages, dropdown terms)
s = [Paragraph("Purchase Order", H1),
     Paragraph("Kestrel Engineering Group | Procurement Department | PO form PRC-11", P),
     Paragraph("Order information", H2),
     T([["PO number", "", "Order date", ""], ["Requested by", "", "Cost centre", ""], ["Required delivery date", "", "Currency", "GBP / EUR / USD"]]),
     Paragraph("Supplier", H2),
     T([["Supplier name", ""], ["Supplier address", ""], ["Contact email", ""], ["VAT registration number", ""]]),
     Paragraph("Order lines", H2),
     Paragraph("Add one line per item. Unit price excludes VAT.", P),
     T([["Line", "Item code", "Description", "Quantity", "Unit price", "Line total"], ["1", "", "", "", "", ""], ["2", "", "", "", "", ""], ["3", "", "", "", "", ""], ["4", "", "", "", "", ""]]),
     Spacer(1, 8),
     Paragraph("Discount (%): ______    VAT rate (%): ______    Order total: ______", P),
     Paragraph("Payment terms: Net 15 / Net 30 / Net 60 / Payment on delivery", P),
     Paragraph("Delivery method: [ ] Courier  [ ] Supplier van  [ ] Collection", P),
     Paragraph("Approval", H2),
     Paragraph("Orders above GBP 5,000 need a second approver.", P),
     T([["Role", "Name", "Signature", "Date"], ["Requester", "", "", ""], ["Budget holder", "", "", ""], ["Second approver (if over GBP 5,000)", "", "", ""]])]
pdf("E_purchase_order.pdf", s)

# F. Long multi-page policy with a small form at the end (tests 'don't turn paragraphs into fields')
s = [Paragraph("Remote Working Policy and Request Form", H1)]
for i, (h, n) in enumerate([("Scope", 3), ("Eligibility", 3), ("Equipment", 3), ("Data security", 4), ("Health and safety", 3), ("Expenses", 2)], 1):
    s.append(Paragraph(f"{i}. {h}", H2))
    for k in range(n):
        s.append(Paragraph(f"{i}.{k+1} This clause sets out how the {h.lower()} rules apply to employees who work away from the office on a regular basis. Managers should apply it consistently and record any exceptions in the HR system. The company may change this clause after consulting staff representatives. " * 2, P))
s += [PageBreak(), Paragraph("Request form", H2),
      Paragraph("Employee name: ______________   Employee ID: ______________   Team: ______________", P),
      Paragraph("Requested days at home: [ ] Monday [ ] Tuesday [ ] Wednesday [ ] Thursday [ ] Friday", P),
      Paragraph("Start date of arrangement: ____/____/______", P),
      Paragraph("Is your home workspace compliant with section 5? [ ] Yes [ ] No", P),
      Paragraph("Reason for request: ________________________________________", P),
      Paragraph("Manager decision: [ ] Approved [ ] Approved with changes [ ] Declined", P),
      Paragraph("Manager signature: ______________   Date: ____/____/______", P)]
pdf("F_remote_policy.pdf", s)

# Edge cases
open(f"{out}/X_fake.pdf", "wb").write(b"This is plain text pretending to be a PDF.\n")
Document().save(f"{out}/X_empty.docx")
# image-only PDF: draw shapes, no text layer
from reportlab.pdfgen import canvas
c = canvas.Canvas(f"{out}/X_scanned.pdf", pagesize=A4)
for y in range(100, 800, 40):
    c.rect(60, y, 400, 20, fill=1)
c.save()
print("done", sorted(os.listdir(out)))
