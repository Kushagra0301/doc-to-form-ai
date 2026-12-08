import { createNeonAuth } from "@neon/auth/next/server";

// Sign-in is Neon Auth (managed Better Auth): users and sessions live in the neon_auth schema of
// the app's Neon database. This object runs on the Next server only: the /api/auth/* proxy,
// the route guard in proxy.ts, and session checks in route handlers.
export const auth = createNeonAuth({
  baseUrl: process.env.NEON_AUTH_BASE_URL!,
  cookies: { secret: process.env.NEON_AUTH_COOKIE_SECRET! },
});
