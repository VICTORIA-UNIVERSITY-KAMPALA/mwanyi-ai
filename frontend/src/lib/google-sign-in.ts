/**
 * Sign-in codes sent by Google (Firebase Authentication).
 *
 * Used only when the web app was built with its Firebase settings. Without them the app's own code
 * flow asks the API for a code. Google's library is loaded on first use, so a build without the
 * settings never downloads it.
 */

import type { Auth } from "firebase/auth";

const SETTINGS = {
  apiKey: "NEXT_PUBLIC_FIREBASE_API_KEY",
  authDomain: "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
  projectId: "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
  appId: "NEXT_PUBLIC_FIREBASE_APP_ID",
} as const;

/** The proof Google gives after it has checked the code. `confirm` returns the proof the API checks. */
export type Confirmation = { confirm(code: string): Promise<string> };

export function googleSignInEnabled(): boolean {
  return Object.values(SETTINGS).every((name) => Boolean(process.env[name]));
}

let starting: Promise<Auth> | null = null;

/** Google's sign-in service, started once from the build settings. */
function service(): Promise<Auth> {
  if (!starting) {
    starting = (async () => {
      const { initializeApp } = await import("firebase/app");
      const { getAuth } = await import("firebase/auth");
      const options = {
        apiKey: process.env[SETTINGS.apiKey] ?? "",
        authDomain: process.env[SETTINGS.authDomain] ?? "",
        projectId: process.env[SETTINGS.projectId] ?? "",
        appId: process.env[SETTINGS.appId] ?? "",
      };
      return getAuth(initializeApp(options));
    })().catch((problem: unknown) => {
      starting = null;
      throw problem;
    });
  }
  return starting;
}

/** Asks Google to send a code to the phone number. `container` is where Google draws its bot check. */
export async function sendCode(phoneE164: string, container: HTMLElement | string): Promise<Confirmation> {
  const { RecaptchaVerifier, signInWithPhoneNumber } = await import("firebase/auth");
  const auth = await service();
  const check = new RecaptchaVerifier(auth, container, { size: "invisible" });
  const sent = await signInWithPhoneNumber(auth, phoneE164, check);
  return {
    confirm: async (code: string) => (await sent.confirm(code)).user.getIdToken(),
  };
}

/** A line for the sign-in page when Google would not send a code. */
export function googleProblem(error: unknown): string {
  const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
  switch (code) {
    case "auth/too-many-requests":
      return "Google has blocked code requests for this phone for now. Try again later.";
    case "auth/invalid-phone-number":
      return "Google did not accept that mobile number. Check it and try again.";
    case "auth/captcha-check-failed":
      return "Google's security check could not be completed. Check your connection and try again.";
    case "auth/invalid-verification-code":
    case "auth/code-expired":
      return "That code is wrong or has expired. Check it, or go back and ask for a new one.";
    default:
      return "Google could not send the code. Try again.";
  }
}
