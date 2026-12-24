import { saveAboutYou, skipAboutYou } from "@/app/actions/about-you";
import { AboutYouFields } from "@/components/AboutYouFields";
import { SubmitButton } from "@/components/LinkPending";
import { card, primaryButton, secondaryButton } from "@/components/styles";

/**
 * "About you" on Today: an optional name and state. Shown from the day after the first animal
 * until the farmer taps Save or Skip, then never again (it lives in Settings).
 */
export function AboutYouCard() {
  return (
    <section aria-labelledby="about-you-h" className={`${card} mt-9 p-5`}>
      <h2 id="about-you-h" className="text-xl font-extrabold tracking-tight">
        About you
      </h2>
      <p className="mb-4 mt-1 text-lg text-muted">If you like. You can skip it, or change it later in Settings.</p>
      <form action={saveAboutYou} className="space-y-5">
        <input type="hidden" name="next" value="/today" />
        <AboutYouFields name={null} state={null} />
        <div className="grid grid-cols-2 gap-3">
          <SubmitButton pendingLabel="Saving…" className={primaryButton}>
            Save
          </SubmitButton>
          <button type="submit" formAction={skipAboutYou} formNoValidate className={secondaryButton}>
            Skip
          </button>
        </div>
      </form>
    </section>
  );
}
