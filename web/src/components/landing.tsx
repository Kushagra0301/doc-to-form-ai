import Link from "next/link";
import { Check, ChevronDown, FileUp, Highlighter, History, Inbox, KeyRound, ListChecks, Lock, ScrollText, Send, Sparkles, Users, Wand2 } from "lucide-react";
import { MobileNav } from "@/components/app-shell";
import { ClosingAction, HeaderActions, HeroActions } from "@/components/landing-auth";
import { ThemeToggle } from "@/components/motion/theme-toggle";
import { NAV, UPLOAD } from "@/lib/nav";

// The home page: what the tool does, in one screen, with a way into every part of the app.
// data-standalone hides the app sidebar (see globals.css); this page has its own top bar.
export function Landing() {
  return (
    <div data-standalone className="flex min-h-dvh flex-col bg-ground">
      <TopBar />

      <div>
        <section className="mx-auto grid w-full max-w-6xl items-center gap-10 px-5 pt-12 pb-16 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:pt-20 lg:pb-24">
          <div>
            <h1 className="max-w-[16ch] text-[36px] leading-[1.08] font-medium tracking-[-0.035em] sm:text-[48px]">
              Turn Word and PDF documents into working forms
            </h1>
            <p className="mt-5 max-w-[52ch] text-[16px] leading-relaxed text-ink-2">
              Upload a protocol, questionnaire or template. AI finds the sections, questions, tables and criteria, picks a control for
              each one and suggests the rules. You check it next to the original, change what you want and publish.
            </p>
            <HeroActions />
            <p className="mt-4 text-[13px] text-ink-3">Sign in with Google or an email address. Your documents stay private to you.</p>
          </div>
          <Preview />
        </section>

        <section aria-label="What it reads" className="border-t border-rule bg-surface">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-5 py-6 text-[13px] text-ink-2 sm:px-8">
            <span className="font-medium text-ink">Reads what the document holds:</span>
            {READS.map((r) => (
              <span key={r} className="flex items-center gap-1.5">
                <Check className="size-3.5 text-success" />
                {r}
              </span>
            ))}
          </div>
        </section>

        <Band id="how" title="How it works" intro="Three steps from a document on your desk to answers coming in.">
          <ul className="grid gap-8 md:grid-cols-3">
            <Step icon={FileUp} title="Upload the document">
              Word or PDF, one page or fifty. Tables, checkboxes and fill-in lines are read as they are laid out.
            </Step>
            <Step icon={Highlighter} title="Review it with the source">
              Every question remembers where it came from. Select one and its paragraph is highlighted in the original.
            </Step>
            <Step icon={Send} title="Publish and collect answers">
              Share one link. The form checks answers as people type, and the server checks them again before saving.
            </Step>
          </ul>
        </Band>

        <Band id="features" title="Everything a reviewer needs" intro="The AI does the first draft. You stay in charge of every question." surface>
          <ul className="grid gap-px overflow-hidden rounded-[var(--radius-card)] border border-rule bg-rule sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <li key={f.title} className="bg-surface p-6">
                <f.icon className="size-5 text-ink" />
                <h3 className="mt-3 text-[15px] font-medium">{f.title}</h3>
                <p className="mt-1.5 text-[14px] leading-relaxed text-ink-2">{f.text}</p>
              </li>
            ))}
          </ul>
        </Band>

        <Band id="security" title="Private by default, shared on purpose" intro="Built for documents that shouldn't leave the team: protocols, audits, patient-facing forms.">
          <div className="grid gap-x-10 gap-y-6 md:grid-cols-2">
            {SECURITY.map((s) => (
              <div key={s.title} className="flex gap-3">
                <s.icon className="mt-0.5 size-5 shrink-0 text-ink" />
                <div>
                  <h3 className="text-[15px] font-medium">{s.title}</h3>
                  <p className="mt-1 max-w-[52ch] text-[14px] leading-relaxed text-ink-2">{s.text}</p>
                </div>
              </div>
            ))}
          </div>
        </Band>

        <Band id="uses" title="Who it's for" surface>
          <ul className="grid gap-4 md:grid-cols-3">
            {USES.map((u) => (
              <li key={u.title} className="rounded-[var(--radius-card)] border border-rule bg-ground p-6">
                <h3 className="text-[15px] font-medium">{u.title}</h3>
                <p className="mt-1.5 text-[14px] leading-relaxed text-ink-2">{u.text}</p>
                <ul className="mt-4 space-y-1.5 text-[13px] text-ink-2">
                  {u.examples.map((e) => (
                    <li key={e} className="flex items-center gap-2">
                      <Check className="size-3.5 shrink-0 text-ink-3" />
                      {e}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </Band>

        <Band id="faq" title="Questions">
          <div className="divide-y divide-rule border-y border-rule">
            {FAQ.map((q) => (
              <details key={q.q} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15px] font-medium [&::-webkit-details-marker]:hidden">
                  {q.q}
                  <ChevronDown className="size-4 shrink-0 text-ink-2 transition-transform duration-150 group-open:rotate-180" />
                </summary>
                <p className="mt-2 max-w-[70ch] text-[14px] leading-relaxed text-ink-2">{q.a}</p>
              </details>
            ))}
          </div>
        </Band>

        <section className="border-t border-rule bg-surface">
          <div className="mx-auto flex w-full max-w-6xl flex-col items-start gap-6 px-5 py-16 sm:px-8 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-[24px] font-medium tracking-[-0.02em]">Turn your next document into a form</h2>
              <p className="mt-2 text-[15px] text-ink-2">Upload it, check the draft next to the original, and publish.</p>
            </div>
            <ClosingAction />
          </div>
        </section>
      </div>

      <footer className="border-t border-rule bg-ground">
        <div className="mx-auto grid w-full max-w-6xl gap-8 px-5 py-10 text-[13px] sm:px-8 md:grid-cols-[2fr_1fr_1fr]">
          <div>
            <p className="text-[15px] font-semibold tracking-[-0.02em]">Doc-to-Form</p>
            <p className="mt-2 max-w-[36ch] text-ink-2">Word and PDF documents in, reviewed and published forms out.</p>
          </div>
          <nav aria-label="Product" className="flex flex-col gap-2 text-ink-2">
            <p className="font-medium text-ink">Product</p>
            {[...NAV, UPLOAD].map((n) => (
              <Link key={n.href} href={n.href} className="hover:text-ink">
                {n.label}
              </Link>
            ))}
          </nav>
          <nav aria-label="About" className="flex flex-col gap-2 text-ink-2">
            <p className="font-medium text-ink">About</p>
            <Link href="/privacy" className="hover:text-ink">
              Privacy
            </Link>
            <a href="https://github.com/Kushagra0301/doc-to-form-ai" className="hover:text-ink">
              Source code
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}

const READS = ["Sections", "Questions", "Tables and grids", "Checkboxes", "Dates and numbers", "Inclusion and exclusion criteria"];

const FEATURES = [
  { icon: Sparkles, title: "An AI first draft", text: "Sections, questions and tables come out with a control picked for each one: text, number, date, choice, checklist or grid." },
  { icon: Highlighter, title: "Checked against the source", text: "The document and the form sit side by side. Select a question and the paragraph it came from lights up." },
  { icon: Wand2, title: "Rewrite one section", text: "Tell the AI what to change in a section and compare its proposal before you accept it." },
  { icon: ListChecks, title: "Rules that hold", text: "Required fields, ranges, formats and conditions are checked as people type, and again on the server." },
  { icon: History, title: "Versions, not overwrites", text: "Editing a published form starts a new version, so answers always match the form people saw." },
  { icon: Inbox, title: "Answers in one place", text: "Every response is stored with the version it answered and who sent it, ready to review." },
];

const SECURITY = [
  { icon: Lock, title: "Only you see your documents", text: "Uploads and drafts belong to your account. Anyone else asking for them gets nothing back, not even a sign they exist." },
  { icon: Users, title: "Editors and viewers", text: "Share a form by email. Editors can change and publish it; viewers can read it and its answers." },
  { icon: KeyRound, title: "Choose who can fill it in", text: "Anyone with the link, anyone signed in, or only the people you added." },
  { icon: ScrollText, title: "Activity log", text: "Uploads, analysis, publishing and every sharing change are recorded with who did it and when." },
];

const USES = [
  {
    title: "Clinical research",
    text: "Turn protocols into screening and data collection forms without retyping criteria.",
    examples: ["Eligibility checklists", "Case report forms", "Visit questionnaires"],
  },
  {
    title: "Quality and compliance",
    text: "Make audit and inspection templates into forms people can fill in on any device.",
    examples: ["Audit checklists", "Deviation reports", "SOP sign-offs"],
  },
  {
    title: "Operations and HR",
    text: "Stop emailing Word templates around and collecting them back by hand.",
    examples: ["Intake and onboarding", "Requests and approvals", "Feedback surveys"],
  },
];

const FAQ = [
  {
    q: "What kinds of documents work?",
    a: "Word (.docx) and PDF, including scanned PDFs of up to 30 pages: when a PDF has pictures of pages instead of text, the AI reads the pages first. Check that reading against the original before you analyse it.",
  },
  {
    q: "Do I have to accept what the AI suggests?",
    a: "No. The AI makes a first draft. You can change, move or delete any question, add your own, and nothing is shared until you publish.",
  },
  {
    q: "Who can see my documents and answers?",
    a: "Only you, until you share a form. People you add as editors or viewers can see that form, its answers and its source document. People filling it in see only the form.",
  },
  {
    q: "Do people need an account to fill in a form?",
    a: "Not unless you want them to. Each form can be open to anyone with the link, to anyone signed in, or only to the people you added.",
  },
  {
    q: "Is my document used to train AI models?",
    a: "The document's text is sent to OpenAI's API to draft the form. OpenAI does not train on data sent through its API. The privacy page lists every service involved.",
  },
];

function Band({
  id,
  title,
  intro,
  surface,
  children,
}: {
  id: string;
  title: string;
  intro?: string;
  surface?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-title`} id={id} className={`scroll-mt-16 border-t border-rule ${surface ? "bg-surface-2/40" : ""}`}>
      <div className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8">
        <h2 id={`${id}-title`} className="text-[24px] font-medium tracking-[-0.02em]">
          {title}
        </h2>
        {intro && <p className="mt-2 max-w-[60ch] text-[15px] text-ink-2">{intro}</p>}
        <div className="mt-8">{children}</div>
      </div>
    </section>
  );
}

const SECTIONS = [
  { href: "#how", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#security", label: "Security" },
  { href: "#faq", label: "Questions" },
];

function TopBar() {
  // Below lg: the app menu, the name, the theme switch and the main button.
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-surface/95 backdrop-blur-sm lg:bg-ground/95">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-2 px-4 lg:h-16 lg:px-8">
        <div className="lg:hidden">
          <MobileNav />
        </div>
        <Link href="/" className="text-[17px] font-semibold tracking-[-0.03em] lg:mr-4 lg:text-[18px]">
          Doc-to-Form
        </Link>
        <nav aria-label="Page" className="hidden items-center gap-1 lg:flex">
          {SECTIONS.map((n) => (
            <a
              key={n.href}
              href={n.href}
              className="rounded-[var(--radius-control)] px-3 py-2 text-[14px] text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
            >
              {n.label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <HeaderActions />
        </div>
      </div>
    </header>
  );
}

function Step({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <li className="border-t border-rule pt-5">
      <Icon className="size-5 text-ink" />
      <h3 className="mt-3 text-[16px] font-medium">{title}</h3>
      <p className="mt-1.5 max-w-[40ch] text-[14px] leading-relaxed text-ink-2">{children}</p>
    </li>
  );
}

// A still picture of the editor: a protocol paragraph on the left, the form it became on the right,
// joined by the highlighter. Built from text so it stays sharp and follows the theme.
function Preview() {
  return (
    <figure aria-label="A protocol's eligibility section next to the form made from it" className="grid gap-3 sm:grid-cols-2">
      <div aria-hidden className="rounded-[var(--radius-card)] border border-rule bg-surface p-5 text-[12px] leading-relaxed text-ink-2">
        <p className="text-[11px] text-ink-3">Protocol.docx</p>
        <p className="mt-3 text-[13px] font-semibold text-ink">5. Study population</p>
        <p className="mt-2">Participants are screened from outpatient heart failure clinics.</p>
        <p className="mt-2 font-medium text-ink">Inclusion criteria (all must be met)</p>
        <p className="source-highlight-static mt-1 rounded-[4px] px-1 text-ink">1. Adults aged 40 to 85 years, with signed consent.</p>
        <p className="mt-1">2. NYHA class II or III for at least 3 months.</p>
        <p className="mt-1">3. LVEF of 50% or more by echocardiography.</p>
        <p className="mt-2 font-medium text-ink">Exclusion criteria</p>
        <p className="mt-1">1. Prior LVEF below 40%.</p>
      </div>
      <div
        aria-hidden
        className="rounded-[var(--radius-card)] border border-rule-strong bg-surface p-5 text-[12px] shadow-[var(--shadow-float)]"
      >
        <p className="text-[13px] font-semibold">Study population</p>
        <p className="mt-3 font-medium">Inclusion criteria</p>
        <p className="text-[11px] text-ink-3">All must be met</p>
        {["Adults aged 40 to 85 years", "NYHA class II or III", "LVEF of 50% or more"].map((c, i) => (
          <div key={c} className={`mt-1.5 flex items-center gap-2 rounded-[4px] px-1 py-0.5 ${i === 0 ? "source-highlight-static" : ""}`}>
            <span className="grid size-3.5 place-items-center rounded-[3px] bg-ink text-on-primary">
              <Check className="size-2.5" strokeWidth={3} />
            </span>
            {c}
          </div>
        ))}
        <p className="mt-4 font-medium">Age</p>
        <div className="mt-1 flex h-7 items-center justify-between rounded-[5px] border border-rule-strong px-2 text-ink-3">
          <span className="tabular text-ink">54</span>
          years
        </div>
        <p className="mt-3 font-medium">Gender</p>
        <div className="mt-1 flex h-7 items-center justify-between rounded-[5px] border border-rule-strong px-2 text-ink-3">
          Choose...
          <ChevronDown className="size-3.5" />
        </div>
      </div>
    </figure>
  );
}
