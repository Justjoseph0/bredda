import { label, textInput } from "@/components/styles";
import { NAME_MAX, NIGERIAN_STATES, OUTSIDE_NIGERIA } from "@/lib/states";

/** Name and state boxes, both optional. Used by the one-time question and by Settings. */
export function AboutYouFields({ name, state }: { name: string | null; state: string | null }) {
  return (
    <>
      <div>
        <label htmlFor="about-name" className={label}>
          Your name <span className="font-medium text-muted">(optional)</span>
        </label>
        <input id="about-name" name="name" defaultValue={name ?? ""} maxLength={NAME_MAX} autoComplete="name" className={textInput} />
      </div>
      <div>
        <label htmlFor="about-state" className={label}>
          Your state <span className="font-medium text-muted">(optional)</span>
        </label>
        <select id="about-state" name="state" defaultValue={state ?? ""} className={textInput}>
          <option value="">Choose your state</option>
          {NIGERIAN_STATES.map((s) => (
            <option key={s}>{s}</option>
          ))}
          <option>{OUTSIDE_NIGERIA}</option>
        </select>
      </div>
    </>
  );
}
