// What the login and Settings pages say after "Continue with Google" (the callback adds
// ?google=<key> to the address). Plain data, so pages and client components can both use it.

import { BLOCKED_MESSAGE } from "./blocked";

export const GOOGLE_PROBLEMS: Record<string, string> = {
  cancelled: "Google sign-in was cancelled. You can try again, or use your phone number and PIN.",
  failed: "Google sign-in did not work. Please try again.",
  expired: "That took too long. Please tap “Continue with Google” again.",
  unverified: "Google has not confirmed the email of that account. Please use another Google account.",
  off: "Google sign-in is not available right now.",
  busy: "Too many tries. Please wait a few minutes and try again.",
  "no-account":
    "No Bredda account uses this Google account. Log in with your phone number and PIN, then add Google in Settings.",
  device: "Too many new accounts from this phone today. Please try again tomorrow.",
  network: "Too many new accounts from this network today. Please try again tomorrow.",
  app: "Bredda cannot open more new accounts today. Please try again tomorrow.",
  taken: "That Google account is already used by another Bredda account. Nothing was changed.",
  blocked: BLOCKED_MESSAGE,
};

export const GOOGLE_ADDED = "Google is added. You can now log in with Google too.";
export const GOOGLE_ALREADY = "This Google account is already added.";
