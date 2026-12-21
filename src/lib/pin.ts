import "server-only";
import { hashPin, verifyPin } from "./pin-hash";

export {
  hashPin,
  hashResetCode,
  hashSignupCode,
  isValidPin,
  resetCodeMatches,
  signupCodeMatches,
  verifyPin,
} from "./pin-hash";

let dummyHash: Promise<string> | undefined;
/** Used when the phone number has no account, so the response takes the same time. */
export async function verifyAgainstDummy(pin: string): Promise<void> {
  dummyHash ??= hashPin("0000");
  await verifyPin(pin, await dummyHash);
}
