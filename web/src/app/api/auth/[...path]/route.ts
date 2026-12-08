import { auth } from "@/lib/auth/server";

// Passes every sign-in request (sign up, sign in, Google, email codes, sign out) on to Neon Auth.
export const { GET, POST, PUT, DELETE, PATCH } = auth.handler();
