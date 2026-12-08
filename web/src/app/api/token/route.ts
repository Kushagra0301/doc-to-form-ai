import { connection } from "next/server";
import { SignJWT } from "jose";
import { auth } from "@/lib/auth/server";

// GET /api/token -> a 5-minute token the browser sends to the .NET API as "Authorization: Bearer".
//
// The API never sees the Neon session. This route checks it here, on the Next server, and signs a
// short token with API_TOKEN_SECRET, which the API knows as Auth:SigningKey. The API checks its
// signature, issuer, audience and expiry (api/Auth/AuthOptions.cs).
//
// Sharing and form ownership go by email address, so only verified addresses get a token: nobody can
// sign up as someone else's address and see what was shared with them.
export async function GET() {
  await connection(); // per request only: never prerendered or cached
  const { data } = await auth.getSession();
  const user = data?.user;
  if (!user) return Response.json({ title: "Not signed in" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  if (!user.emailVerified)
    return Response.json({ title: "Confirm your email address first" }, { status: 403, headers: { "Cache-Control": "no-store" } });

  const secret = process.env.API_TOKEN_SECRET;
  if (!secret || secret.length < 32) return Response.json({ title: "Sign-in is not set up on the server" }, { status: 500 });

  const expiresIn = 5 * 60;
  const token = await new SignJWT({ email: user.email.toLowerCase(), name: user.name || undefined })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(user.id)
    .setIssuer("doc-to-form-web")
    .setAudience("doc-to-form-api")
    .setIssuedAt()
    .setExpirationTime(`${expiresIn}s`)
    .sign(new TextEncoder().encode(secret));

  return Response.json(
    { token, expiresIn, user: { id: user.id, email: user.email, name: user.name, image: user.image ?? null } },
    { headers: { "Cache-Control": "no-store" } },
  );
}
