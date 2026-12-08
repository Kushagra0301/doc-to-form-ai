"use client";
import { createAuthClient } from "@neon/auth/next";

// Browser side of Neon Auth. It talks to /api/auth/* on this site, never to Neon directly.
export const authClient = createAuthClient();
