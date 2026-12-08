"use client";

import Link from "next/link";
import { ArrowRight, FileUp } from "lucide-react";
import { authClient } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";
import { UPLOAD } from "@/lib/nav";

const SIGN_UP = "/auth/sign-in?mode=sign-up&next=/documents/new";
const SIGN_IN = "/auth/sign-in?next=/dashboard";

// The landing page's buttons depend on whether the visitor is signed in. Until the session is
// known, the signed-out buttons show, since that is who usually lands here.
function useSignedIn() {
  const { data } = authClient.useSession();
  return !!data?.user;
}

export function HeaderActions() {
  const signedIn = useSignedIn();
  if (signedIn)
    return (
      <Button asChild size="sm">
        <Link href="/dashboard">Open dashboard</Link>
      </Button>
    );
  return (
    <>
      <Button asChild size="sm" variant="ghost" className="hidden sm:inline-flex">
        <Link href={SIGN_IN}>Sign in</Link>
      </Button>
      <Button asChild size="sm">
        <Link href={SIGN_UP}>Get started</Link>
      </Button>
    </>
  );
}

export function HeroActions() {
  const signedIn = useSignedIn();
  return (
    <div className="mt-8 flex flex-wrap items-center gap-3">
      {signedIn ? (
        <>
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
        </>
      ) : (
        <>
          <Button asChild size="lg">
            <Link href={SIGN_UP}>
              Get started
              <ArrowRight />
            </Link>
          </Button>
          <Button asChild size="lg" variant="secondary">
            <Link href="#how">See how it works</Link>
          </Button>
        </>
      )}
    </div>
  );
}

export function ClosingAction() {
  const signedIn = useSignedIn();
  return (
    <Button asChild size="lg">
      <Link href={signedIn ? UPLOAD.href : SIGN_UP}>
        {signedIn ? "Upload document" : "Get started"}
        <ArrowRight />
      </Link>
    </Button>
  );
}
