import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy" };

// The privacy notice. Google asks for one before an app can offer "Continue with Google" to everyone.
// Keep it true to what the code does: if storage or processing changes, change this page.
export default function PrivacyPage() {
  return (
    <div data-standalone className="min-h-dvh bg-ground">
      <header className="border-b border-rule bg-surface">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center px-5 sm:px-8 lg:h-16">
          <Link href="/" className="text-[17px] font-semibold tracking-[-0.03em] lg:text-[18px]">
            Doc-to-Form
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
        <h1 className="text-[28px] font-semibold tracking-[-0.02em]">Privacy</h1>
        <p className="mt-2 text-[13px] text-ink-3">Last updated 8 December 2026</p>

        <div className="mt-8 max-w-[70ch] space-y-8 text-[15px] leading-relaxed text-ink-2 [&_h2]:mb-2 [&_h2]:text-[17px] [&_h2]:font-medium [&_h2]:text-ink">
          <p>
            Doc-to-Form turns Word and PDF documents into online forms. This page says what it keeps about you, why, who else handles it, and how
            to remove it.
          </p>

          <section>
            <h2>What is stored</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>Your account: your name, email address and, if you sign in with Google, your profile picture. Passwords are stored only as hashes.</li>
              <li>The documents you upload, the text read from them, and the forms you make.</li>
              <li>Answers people send through your published forms, with the sender&apos;s email when they were signed in.</li>
              <li>An activity log of uploads, analyses, publishing, sharing and deletes on your forms, with who did them and when.</li>
            </ul>
          </section>

          <section>
            <h2>Who can see it</h2>
            <p>
              Your documents and forms are visible only to you and the people you share a form with by email. A published form can be filled in
              by the people its owner allows: anyone with the link, anyone signed in, or only the people it is shared with. Original files open
              only through links that expire after ten minutes.
            </p>
          </section>

          <section>
            <h2>Who handles it for us</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>Neon stores the database, including accounts and sign-in sessions (Singapore region).</li>
              <li>Render runs the server that reads documents and checks answers (Singapore region). Vercel serves the website.</li>
              <li>
                OpenAI receives the text of a document when you choose to analyse it, to suggest the form. A scanned PDF (pictures of pages) is sent
                to OpenAI when you upload it, so its text can be read. OpenAI does not use data sent through its API to train its models by default.
              </li>
              <li>Google, if you choose &ldquo;Continue with Google&rdquo;, tells us your name, email address and profile picture. Nothing else is requested.</li>
            </ul>
            <p className="mt-3">Nothing is sold or used for advertising.</p>
          </section>

          <section>
            <h2>Cookies</h2>
            <p>One cookie keeps you signed in. There are no tracking or advertising cookies.</p>
          </section>

          <section>
            <h2>Removing your data</h2>
            <p>
              You can delete any document or form you own from inside the app; deleting a form deletes its answers too. To have your account
              removed, open an issue at{" "}
              <a href="https://github.com/Kushagra0301/doc-to-form-ai/issues" className="text-primary hover:underline">
                github.com/Kushagra0301/doc-to-form-ai
              </a>
              .
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
