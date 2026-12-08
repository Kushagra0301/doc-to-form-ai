import { Suspense } from "react";
import type { Metadata } from "next";
import { SignIn } from "@/components/auth/sign-in";

export const metadata: Metadata = { title: "Sign in" };

// Only paths on this site are accepted as the place to go back to after signing in.
function safeNext(next: string | string[] | undefined) {
  const n = Array.isArray(next) ? next[0] : next;
  return n && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") && !n.startsWith("/auth") ? n : "/dashboard";
}

async function SignInFromQuery({ searchParams }: { searchParams: PageProps<"/auth/sign-in">["searchParams"] }) {
  const sp = await searchParams;
  return <SignIn next={safeNext(sp.next)} startWith={sp.mode === "sign-up" ? "sign-up" : "sign-in"} />;
}

// The query string is only known per request, so it is read inside Suspense (Cache Components).
export default function SignInPage({ searchParams }: PageProps<"/auth/sign-in">) {
  return (
    <Suspense fallback={<div data-standalone className="min-h-dvh bg-ground" />}>
      <SignInFromQuery searchParams={searchParams} />
    </Suspense>
  );
}
