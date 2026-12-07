import "server-only";
import {z} from "zod";

export const bookingCookie = "mobilut-booking-google";
export const bookingCookieOptions = (secure: boolean) => ({
  httpOnly:true, sameSite:"lax" as const, secure, path:"/api/webs-booking/google/callback", maxAge:600,
});

const resource = z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/);
const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const state = z.string().regex(/^cms-[A-Za-z0-9_-]{43}$/);
const slug = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/);

export const bookingSession = z.object({
  owner:slug, repo:slug, branch:z.string().min(1).max(255), resource, verifier:token, state, email:z.string().email(),
});

export function validateGoogleStart(input: unknown) {
  const started=z.object({authorizationUrl:z.string().url(),verifier:token,state}).parse(input);
  const url=new URL(started.authorizationUrl);
  if(url.origin!=="https://accounts.google.com" || url.pathname!=="/o/oauth2/v2/auth" || url.searchParams.get("state")!==started.state) {
    throw new Error("Neplatná autorizační adresa Google.");
  }
  return started;
}
