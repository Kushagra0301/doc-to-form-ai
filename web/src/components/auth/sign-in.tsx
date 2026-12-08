"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Mail } from "lucide-react";
import { authClient } from "@/lib/auth/client";
import { forgetToken } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/inputs";
import { Segmented } from "@/components/motion/segmented";
import { ThemeToggle } from "@/components/motion/theme-toggle";

type Mode = "sign-in" | "sign-up" | "verify" | "forgot" | "reset";

// Better Auth answers { data, error } and sometimes throws; this turns either into a sentence.
type Result = { data?: unknown; error?: { code?: string; message?: string; status?: number } | null };
async function call(fn: () => Promise<Result>): Promise<{ ok: true } | { ok: false; code?: string; message: string }> {
  try {
    const r = await fn();
    if (r?.error) return { ok: false, code: r.error.code, message: friendly(r.error.code, r.error.message) };
    return { ok: true };
  } catch (e) {
    const err = e as { code?: string; message?: string };
    return { ok: false, code: err.code, message: friendly(err.code, err.message) };
  }
}

// The server says EMAIL_NOT_VERIFIED; the Neon SDK may pass it on under its own name.
const needsVerifying = (code?: string) => /NOT_VERIFIED|NOT_CONFIRMED|VERIFICATION_REQUIRED/.test((code ?? "").toUpperCase());

function friendly(code?: string, message?: string) {
  if (needsVerifying(code)) return "Confirm your email address first. We've sent you a code.";
  // Some answers carry only a message ("Invalid OTP"), so the message is tried as a code too.
  const known = mapped(code) ?? mapped(message?.trim().replace(/\s+/g, "_"));
  return known ?? (message || "Something went wrong. Try again.");
}

function mapped(code?: string): string | undefined {
  switch ((code ?? "").toUpperCase()) {
    case "INVALID_EMAIL_OR_PASSWORD":
    case "INVALID_CREDENTIALS":
      return "That email and password don't match. Check them, or reset your password.";
    case "EMAIL_EXISTS":
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "There's already an account with this email. Sign in instead.";
    case "WEAK_PASSWORD":
    case "PASSWORD_TOO_SHORT":
      return "Use at least 8 characters for the password.";
    case "INVALID_OTP":
    case "INVALID_CODE":
      return "That code isn't right. Check the latest email, or send a new code.";
    case "OTP_EXPIRED":
      return "That code has expired. Send a new one.";
    case "TOO_MANY_ATTEMPTS":
      return "Too many tries. Send a new code.";
    case "OVER_EMAIL_SEND_RATE_LIMIT":
    case "OVER_REQUEST_RATE_LIMIT":
      return "Too many emails or tries in a short time. Wait a minute, then try again.";
    default:
      return undefined;
  }
}

export function SignIn({ next, startWith }: { next: string; startWith: "sign-in" | "sign-up" }) {
  const [mode, setMode] = useState<Mode>(startWith);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const go = (m: Mode) => {
    setMode(m);
    setError(null);
    setNotice(null);
    setCode("");
  };

  // A full page load, so the route guard sees the new session cookie.
  const done = () => {
    forgetToken();
    window.location.assign(next);
  };

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  }

  const sendCode = (type: "email-verification" | "forget-password") =>
    call(() => authClient.emailOtp.sendVerificationOtp({ email: email.trim(), type }) as Promise<Result>);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const addr = email.trim();
    if (mode === "sign-in")
      run("submit", async () => {
        const r = await call(() => authClient.signIn.email({ email: addr, password }) as Promise<Result>);
        if (r.ok) return done();
        if (needsVerifying(r.code)) {
          go("verify");
          setNotice(`We've sent a 6-digit code to ${addr}.`);
          return;
        }
        setError(r.message);
      });
    else if (mode === "sign-up")
      run("submit", async () => {
        if (password.length < 8) return setError("Use at least 8 characters for the password.");
        const r = await call(
          () => authClient.signUp.email({ email: addr, password, name: name.trim() || addr.split("@")[0] }) as Promise<Result>,
        );
        if (!r.ok) return setError(r.message);
        go("verify");
        setNotice(`We've sent a 6-digit code to ${addr}. It lasts 15 minutes.`);
      });
    else if (mode === "verify")
      run("submit", async () => {
        const r = await call(() => authClient.emailOtp.verifyEmail({ email: addr, otp: code.trim() }) as Promise<Result>);
        if (!r.ok) return setError(r.message);
        // Verifying signs people in. If it didn't (an old session, say), sign in with the password they typed.
        const session = await authClient.getSession().catch(() => null);
        if (!(session as Result | null)?.data && password) {
          const s = await call(() => authClient.signIn.email({ email: addr, password }) as Promise<Result>);
          if (!s.ok) {
            go("sign-in");
            setNotice("Email confirmed. Sign in to continue.");
            return;
          }
        }
        done();
      });
    else if (mode === "forgot")
      run("submit", async () => {
        const r = await sendCode("forget-password");
        if (!r.ok) return setError(r.message);
        go("reset");
        setNotice(`If ${addr} has an account, a 6-digit code is on its way.`);
      });
    else if (mode === "reset")
      run("submit", async () => {
        if (password.length < 8) return setError("Use at least 8 characters for the new password.");
        const r = await call(() => authClient.emailOtp.resetPassword({ email: addr, otp: code.trim(), password }) as Promise<Result>);
        if (!r.ok) return setError(r.message);
        const s = await call(() => authClient.signIn.email({ email: addr, password }) as Promise<Result>);
        if (s.ok) return done();
        go("sign-in");
        setNotice("Password changed. Sign in with the new one.");
      });
  };

  const google = () =>
    run("google", async () => {
      const r = await call(
        () => authClient.signIn.social({ provider: "google", callbackURL: window.location.origin + next }) as Promise<Result>,
      );
      if (!r.ok) setError(r.message);
    });

  const title = {
    "sign-in": "Sign in",
    "sign-up": "Create your account",
    verify: "Check your email",
    forgot: "Reset your password",
    reset: "Choose a new password",
  }[mode];

  const action = {
    "sign-in": "Sign in",
    "sign-up": "Create account",
    verify: "Confirm email",
    forgot: "Send code",
    reset: "Save new password",
  }[mode];

  return (
    <div data-standalone className="flex min-h-dvh flex-col bg-ground">
      <header className="border-b border-rule bg-surface/95">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center px-4 lg:h-16 lg:px-8">
          <Link href="/" className="text-[17px] font-semibold tracking-[-0.03em] lg:text-[18px]">
            Doc-to-Form
          </Link>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="flex flex-1 items-start justify-center px-4 py-12 sm:py-20">
        <div className="w-full max-w-[400px]">
          <h1 className="text-[24px] font-semibold tracking-[-0.02em]">{title}</h1>
          <p className="mt-2 text-[14px] text-ink-2">
            {mode === "verify" || mode === "reset"
              ? (notice ?? `Enter the 6-digit code we emailed to ${email}.`)
              : mode === "forgot"
                ? "We'll email you a code to set a new password."
                : "Your documents and forms are private to you and the people you share them with."}
          </p>

          {(mode === "sign-in" || mode === "sign-up") && (
            <>
              <Segmented
                label="Sign in or create an account"
                stretch
                className="mt-6"
                value={mode}
                onChange={(m) => go(m as Mode)}
                options={[
                  { value: "sign-in", label: "Sign in" },
                  { value: "sign-up", label: "Create account" },
                ]}
              />
              <Button variant="secondary" size="lg" className="mt-5 w-full" loading={busy === "google"} disabled={!!busy} onClick={google}>
                {busy !== "google" && <GoogleMark />}
                Continue with Google
              </Button>
              <div className="my-5 flex items-center gap-3 text-[12px] text-ink-3">
                <span className="h-px flex-1 bg-rule" />
                or with email
                <span className="h-px flex-1 bg-rule" />
              </div>
            </>
          )}

          <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
            {mode === "sign-up" && (
              <Field id="name" label="Your name">
                <Input id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
            )}
            {mode !== "verify" && mode !== "reset" && (
              <Field id="email" label="Email address">
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </Field>
            )}
            {(mode === "verify" || mode === "reset") && (
              <Field id="code" label="6-digit code">
                <Input
                  id="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  className="font-mono tracking-[0.3em]"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                />
              </Field>
            )}
            {(mode === "sign-in" || mode === "sign-up" || mode === "reset") && (
              <Field
                id="password"
                label={mode === "reset" ? "New password" : "Password"}
                aside={
                  mode === "sign-in" && (
                    <button type="button" className="text-[13px] text-primary hover:underline" onClick={() => go("forgot")}>
                      Forgot password?
                    </button>
                  )
                }
              >
                <Input
                  id="password"
                  type="password"
                  autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                {mode !== "sign-in" && <p className="mt-1.5 text-[12px] text-ink-3">At least 8 characters.</p>}
              </Field>
            )}

            {error && (
              <p role="alert" className="rounded-[var(--radius-control)] bg-danger-tint px-3 py-2 text-[13px] text-danger">
                {error}
              </p>
            )}
            {notice && mode !== "verify" && mode !== "reset" && (
              <p role="status" className="text-[13px] text-ink-2">
                {notice}
              </p>
            )}

            <Button
              type="submit"
              size="lg"
              className="w-full"
              loading={busy === "submit"}
              disabled={!!busy || !email.trim() || ((mode === "verify" || mode === "reset") && code.length !== 6)}
            >
              {action}
            </Button>
          </form>

          {(mode === "verify" || mode === "reset") && (
            <div className="mt-4 flex items-center justify-between text-[13px]">
              <button type="button" className="flex items-center gap-1 text-ink-2 hover:text-ink" onClick={() => go("sign-in")}>
                <ArrowLeft className="size-3.5" />
                Back to sign in
              </button>
              <button
                type="button"
                disabled={!!busy}
                className="flex items-center gap-1 text-primary hover:underline disabled:opacity-50"
                onClick={() =>
                  run("resend", async () => {
                    const r = await sendCode(mode === "verify" ? "email-verification" : "forget-password");
                    if (r.ok) setNotice(`We've sent a new code to ${email}.`);
                    else setError(r.message);
                  })
                }
              >
                <Mail className="size-3.5" />
                {busy === "resend" ? "Sending…" : "Send a new code"}
              </button>
            </div>
          )}
          {(mode === "sign-in" || mode === "sign-up") && (
            <p className="mt-6 text-[12px] text-ink-3">
              By continuing you agree to how we handle data, described in{" "}
              <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">
                Privacy
              </Link>
              .
            </p>
          )}
          {mode === "forgot" && (
            <button type="button" className="mt-4 flex items-center gap-1 text-[13px] text-ink-2 hover:text-ink" onClick={() => go("sign-in")}>
              <ArrowLeft className="size-3.5" />
              Back to sign in
            </button>
          )}
        </div>
      </main>
    </div>
  );
}

function Field({ id, label, aside, children }: { id: string; label: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <Label htmlFor={id}>{label}</Label>
        {aside}
      </div>
      {children}
    </div>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.7v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3a7.2 7.2 0 0 1-10.8-3.8h-4v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.4.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1A7.2 7.2 0 0 1 12 4.8z" />
    </svg>
  );
}
