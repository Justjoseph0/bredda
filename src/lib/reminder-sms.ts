// Builds the daily reminder SMS. Pure, relative imports only.
import { type AnimalTypeValue } from "./animals";
import { daysBetween } from "./breeding";
import { birthDateFor, type ReminderTypeValue } from "./reminders";
import { toSmsSafe } from "./sms";

/** Reminders are only for females, so name them the way farmers do. */
const KIND: Record<AnimalTypeValue, string> = {
  PIG: "Sow",
  GOAT: "Goat",
  SHEEP: "Ewe",
  CATTLE: "Cow",
  RABBIT: "Doe",
};

/** Two SMS pages. Longer messages list what fits and point to the app. */
export const MAX_SMS_LENGTH = 306;

export type ReminderForSms = {
  type: ReminderTypeValue;
  dueDate: string; // YYYY-MM-DD
  /** Her birth date has passed and Bredda asks whether she has given birth. */
  asking?: boolean;
  animal: { id: string; name: string | null; tagNumber: string | null; type: AnimalTypeValue };
};

function whatToDo(r: ReminderForSms, todayIso: string): string {
  if (r.type === "HEAT_CHECK") return "check for heat";
  if (r.type === "PREGNANCY_CHECK") return "check if pregnant";
  if (r.asking) return "has she given birth?";
  const days = daysBetween(todayIso, birthDateFor(r.dueDate, r.animal.type));
  if (days > 1) return `birth in ${days} days`;
  if (days === 1) return "birth tomorrow";
  if (days === 0) return "birth due today";
  return "birth overdue";
}

/** "Bredda: Sow Rosie - check for heat. Goat Ada - birth in 7 days." */
export function buildReminderSms(reminders: ReminderForSms[], todayIso: string): string {
  // One line per animal, in the order given (oldest due first).
  const byAnimal = new Map<string, { label: string; actions: string[] }>();
  for (const r of reminders) {
    const entry = byAnimal.get(r.animal.id) ?? {
      label: toSmsSafe(`${KIND[r.animal.type]} ${r.animal.name ?? r.animal.tagNumber ?? ""}`),
      actions: [],
    };
    const action = whatToDo(r, todayIso);
    if (!entry.actions.includes(action)) entry.actions.push(action);
    byAnimal.set(r.animal.id, entry);
  }

  const parts = [...byAnimal.values()].map((a) => {
    const text = `${a.label} - ${a.actions.join(", ")}`;
    return text.endsWith("?") ? text : `${text}.`;
  });
  let message = "Bredda:";
  for (let i = 0; i < parts.length; i++) {
    const rest = parts.length - i - 1;
    // Leave room for the "+N more" note in case we have to stop after this part.
    const note = rest > 0 ? ` +${rest} more in the app.` : "";
    if (`${message} ${parts[i]}${note}`.length > MAX_SMS_LENGTH) {
      return `${message} +${parts.length - i} more in the app.`;
    }
    message = `${message} ${parts[i]}`;
  }
  return message;
}
