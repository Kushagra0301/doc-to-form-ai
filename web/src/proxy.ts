import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth/server";

// Route guard (Next 16 calls middleware "proxy"). The workspace needs a signed-in user; the landing
// page and the page for filling in a published form don't, because the form's own access setting
// decides who may answer it, and the API enforces that.
//
// Neon's guard also finishes a Google sign-in when the browser comes back, so it runs on every page.
const ALWAYS_OPEN = ["/", "/privacy", "/api/token", "/api/keep-alive"];
const LOGIN = "/auth/sign-in";

const workspace = auth.middleware({ loginUrl: LOGIN, publicRoutes: ALWAYS_OPEN });
const fillPage = auth.middleware({ loginUrl: LOGIN, publicRoutes: [...ALWAYS_OPEN, "/forms"] });

// /forms/<id> is the fill page; /forms (the list), /forms/new and /forms/<id>/edit are the workspace.
const isFillPage = (path: string) => /^\/forms\/(?!new\/?$)[^/]+\/?$/.test(path);

export default async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const response = await (isFillPage(path) ? fillPage : workspace)(request);

  // Send people back where they were going after they sign in.
  const location = response.headers.get("location");
  if (location) {
    const to = new URL(location, request.url);
    if (to.origin === request.nextUrl.origin && to.pathname === LOGIN && !to.searchParams.has("next")) {
      to.searchParams.set("next", path + request.nextUrl.search);
      response.headers.set("location", to.toString());
    }
  }
  return response;
}

// Static files in public/ (images, and Google's site-verification .html) skip the guard.
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\.(?:svg|png|jpg|ico|webp|html|txt)$).*)"],
};
