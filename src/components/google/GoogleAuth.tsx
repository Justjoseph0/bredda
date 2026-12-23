import { connection } from "next/server";
import { googleConfig } from "@/lib/google";
import { GOOGLE_PROBLEMS } from "@/lib/google-messages";
import { errorBox } from "../styles";
import { GoogleLink, OrLine } from "./GoogleButton";

// Server parts of "Continue with Google" on the login and sign-up pages. Both read the settings
// when the page is opened (not when the app is built), so render them inside <Suspense>.

/** "or" and the Google button, under the phone form. Nothing when the Google keys are not set. */
export async function GoogleOption({ hint }: { hint?: React.ReactNode }) {
  await connection();
  if (!googleConfig()) return null;
  return (
    <div data-testid="google-option">
      <OrLine />
      <GoogleLink />
      {hint && <p className="mt-4 text-center text-base text-muted">{hint}</p>}
    </div>
  );
}

/** Why the last Google sign-in did not work (from ?google=...), above the form. */
export async function GoogleProblem({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const key = (await searchParams).google;
  const message = typeof key === "string" ? GOOGLE_PROBLEMS[key] : undefined;
  if (!message) return null;
  return (
    <p role="alert" className={`${errorBox} mb-6`}>
      {message}
    </p>
  );
}
