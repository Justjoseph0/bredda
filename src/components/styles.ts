// Shared class names so every screen has the same big, easy-to-tap controls.
const button =
  "flex h-14 w-full items-center justify-center gap-2 rounded-2xl px-5 text-lg font-bold transition-[background-color,transform] active:scale-[0.98] disabled:opacity-60 disabled:active:scale-100";
export const primaryButton = `${button} bg-brand-800 text-white shadow-[0_6px_16px_-6px_rgb(11_74_49/0.6)] active:bg-brand-900`;
export const accentButton = `${button} bg-accent-400 text-brand-950 shadow-[0_6px_16px_-6px_rgb(233_154_18/0.7)] active:bg-accent-500`;
export const secondaryButton = `${button} border-2 border-brand-800 bg-white text-brand-800 active:bg-brand-50`;
export const quietButton = `${button} bg-transparent text-muted active:bg-black/5`;
export const dangerButton = `${button} bg-red-700 text-white active:bg-red-800`;
export const textInput =
  "block h-14 w-full rounded-2xl border-2 border-line bg-white px-4 text-xl text-ink placeholder:text-stone-400 transition-colors focus:border-brand-700 focus:outline-none focus:ring-4 focus:ring-brand-100";
export const label = "mb-2 block text-base font-bold text-ink";
export const errorBox =
  "flex gap-3 rounded-2xl border-2 border-red-200 bg-red-50 p-4 text-lg font-medium text-red-900";
/** A white rounded card with a soft shadow. */
export const card = "rounded-3xl bg-white shadow-card ring-1 ring-black/[0.03]";
export const textLink = "font-bold text-brand-800 underline decoration-2 underline-offset-4";
