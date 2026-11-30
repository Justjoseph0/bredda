/**
 * Turns anything a Nigerian farmer might type into +234XXXXXXXXXX.
 * Accepts 08031234567, 0803 123 4567, 8031234567, 2348031234567, +234 803 123 4567.
 * Returns null if it is not a valid Nigerian mobile number.
 */
export function normalizeNigerianPhone(input: string): string | null {
  let digits = input.replace(/[\s\-().]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (digits.startsWith("234")) digits = digits.slice(3);
  if (digits.startsWith("0")) digits = digits.slice(1);
  // Nigerian mobile numbers: 70x, 71x, 80x, 81x, 90x, 91x followed by 7 more digits.
  if (!/^[789][01]\d{8}$/.test(digits)) return null;
  return `+234${digits}`;
}

/** +2348031234567 -> 0803 123 4567 */
export function formatNigerianPhone(e164: string): string {
  const local = "0" + e164.replace(/^\+234/, "");
  return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`;
}
