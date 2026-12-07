import Link from "next/link";
import { ArrowRight, Check, ChevronDown, FileUp, Highlighter, Menu as MenuIcon, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { ThemeToggle } from "@/components/motion/theme-toggle";
import { NAV, UPLOAD } from "@/lib/nav";

// The home page: what the tool does, in one screen, with a way into every part of the app.
// data-standalone hides the app sidebar (see globals.css); this page has its own top bar.
export function Landing() {
  return (
    <div data-standalone className="flex min-h-dvh flex-col bg-ground">
      <TopBar />

      <section className="mx-auto grid w-full max-w-6xl items-center gap-10 px-5 pt-12 pb-16 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:pt-20 lg:pb-24">
        <div>
          <h1 className="max-w-[16ch] text-[36px] leading-[1.08] font-medium tracking-[-0.035em] sm:text-[48px]">
            Turn Word and PDF documents into working forms
          </h1>
          <p className="mt-5 max-w-[52ch] text-[16px] leading-relaxed text-ink-2">
            Upload a protocol, questionnaire or template. AI finds the sections, questions, tables and criteria, picks a control for each
            one and suggests the rules. You check it next to the original, change what you want and publish.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href={UPLOAD.href}>
                <FileUp />
                Upload document
              </Link>
            </Button>
            <Button asChild size="lg" variant="secondary">
              <Link href="/dashboard">
                Open dashboard
                <ArrowRight />
              </Link>
            </Button>
          </div>
        </div>
        <Preview />
      </section>

      <section aria-labelledby="how" className="border-t border-rule bg-surface">
        <div className="mx-auto w-full max-w-6xl px-5 py-14 sm:px-8">
          <h2 id="how" className="text-[22px] font-medium tracking-[-0.02em]">
            How it works
          </h2>
          <ul className="mt-8 grid gap-8 md:grid-cols-3">
            <Step icon={FileUp} title="Upload the document">
              Word or PDF, one page or fifty. Tables, checkboxes and fill-in lines are read as they are laid out.
            </Step>
            <Step icon={Highlighter} title="Review it with the source">
              Every question remembers where it came from. Select one and its paragraph is highlighted in the original.
            </Step>
            <Step icon={Send} title="Publish and collect answers">
              The form checks answers as people type, and the server checks them again before saving.
            </Step>
          </ul>
        </div>
      </section>

      <footer className="border-t border-rule bg-surface">
        <nav
          aria-label="Footer"
          className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-6 text-[13px] text-ink-2 sm:px-8"
        >
          <span className="font-medium text-ink">Doc-to-Form</span>
          {[...NAV, UPLOAD].map((n) => (
            <Link key={n.href} href={n.href} className="hover:text-ink">
              {n.label}
            </Link>
          ))}
        </nav>
      </footer>
    </div>
  );
}

function TopBar() {
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-ground/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-2 px-5 sm:px-8">
        <Link href="/" className="mr-4 text-[18px] font-semibold tracking-[-0.03em]">
          Doc-to-Form
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className="rounded-[var(--radius-control)] px-3 py-2 text-[14px] text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <Button asChild className="hidden sm:inline-flex">
            <Link href={UPLOAD.href}>Upload document</Link>
          </Button>
          {/* On phones the links sit in a menu. */}
          <Menu>
            <MenuTrigger className="grid size-9 place-items-center rounded-[var(--radius-control)] hover:bg-surface-2 md:hidden">
              <MenuIcon className="size-5" />
              <span className="sr-only">Open menu</span>
            </MenuTrigger>
            <MenuContent className="min-w-52">
              {NAV.map((n) => (
                <MenuItem key={n.href} asChild>
                  <Link href={n.href}>
                    <n.icon />
                    {n.label}
                  </Link>
                </MenuItem>
              ))}
              <MenuSeparator />
              <MenuItem asChild>
                <Link href={UPLOAD.href}>
                  <UPLOAD.icon />
                  {UPLOAD.label}
                </Link>
              </MenuItem>
            </MenuContent>
          </Menu>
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
