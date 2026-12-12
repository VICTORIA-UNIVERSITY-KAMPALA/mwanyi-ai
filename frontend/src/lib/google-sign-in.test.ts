import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const google = vi.hoisted(() => ({
  initializeApp: vi.fn(() => "app"),
  getAuth: vi.fn(() => "auth"),
  RecaptchaVerifier: class {
    constructor(public a: unknown, public b: unknown, public c: unknown) {}
  },
  signInWithPhoneNumber: vi.fn(),
}));

vi.mock("firebase/app", () => ({ initializeApp: google.initializeApp }));
vi.mock("firebase/auth", () => ({
  getAuth: google.getAuth,
  RecaptchaVerifier: google.RecaptchaVerifier,
  signInWithPhoneNumber: google.signInWithPhoneNumber,
}));

const SETTINGS = {
  NEXT_PUBLIC_FIREBASE_API_KEY: "fake-key",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "mwanyi-test.firebaseapp.com",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: "mwanyi-test",
  NEXT_PUBLIC_FIREBASE_APP_ID: "1:1:web:fake",
};

function forgetSettings() {
  for (const name of Object.keys(SETTINGS)) delete process.env[name];
}

describe("Google sign-in", () => {
  // A fresh copy of the module for each test, so one test's started service never leaks into the next.
  beforeEach(() => {
    vi.resetModules();
    forgetSettings();
  });
  afterEach(() => {
    forgetSettings();
    vi.clearAllMocks();
  });

  it("is off until every build setting is present", async () => {
    const { googleSignInEnabled } = await import("./google-sign-in");
    expect(googleSignInEnabled()).toBe(false);
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY = SETTINGS.NEXT_PUBLIC_FIREBASE_API_KEY;
    expect(googleSignInEnabled()).toBe(false);
    Object.assign(process.env, SETTINGS);
    expect(googleSignInEnabled()).toBe(true);
  });

  it("sends the number to Google and hands back the proof for the code", async () => {
    const { sendCode } = await import("./google-sign-in");
    Object.assign(process.env, SETTINGS);
    const confirm = vi.fn().mockResolvedValue({ user: { getIdToken: async () => "proof-from-google" } });
    google.signInWithPhoneNumber.mockResolvedValue({ confirm });

    const confirmation = await sendCode("+256700000001", "sign-in-check");
    const proof = await confirmation.confirm("123456");

    expect(google.initializeApp).toHaveBeenCalledExactlyOnceWith({
      apiKey: "fake-key",
      authDomain: "mwanyi-test.firebaseapp.com",
      projectId: "mwanyi-test",
      appId: "1:1:web:fake",
    });
    expect(google.signInWithPhoneNumber).toHaveBeenCalledExactlyOnceWith(
      "auth", "+256700000001", expect.objectContaining({ a: "auth", b: "sign-in-check" }),
    );
    expect(confirm).toHaveBeenCalledExactlyOnceWith("123456");
    expect(proof).toBe("proof-from-google");
  });

  it("starts Google once, however many codes are asked for", async () => {
    const { sendCode } = await import("./google-sign-in");
    Object.assign(process.env, SETTINGS);
    google.signInWithPhoneNumber.mockResolvedValue({ confirm: vi.fn() });
    await sendCode("+256700000001", "sign-in-check");
    await sendCode("+256700000002", "sign-in-check");
    expect(google.initializeApp).toHaveBeenCalledTimes(1);
  });

  it("passes a Google refusal on unchanged, so the page can explain it", async () => {
    const { sendCode } = await import("./google-sign-in");
    Object.assign(process.env, SETTINGS);
    const refusal = Object.assign(new Error("blocked"), { code: "auth/too-many-requests" });
    google.signInWithPhoneNumber.mockRejectedValue(refusal);
    await expect(sendCode("+256700000001", "sign-in-check")).rejects.toBe(refusal);
  });

  it("turns Google's refusals into a line a person can read", async () => {
    const { googleProblem } = await import("./google-sign-in");
    expect(googleProblem({ code: "auth/too-many-requests" })).toMatch(/Try again later\./);
    expect(googleProblem({ code: "auth/invalid-phone-number" })).toMatch(/mobile number/);
    expect(googleProblem({ code: "auth/captcha-check-failed" })).toMatch(/security check/);
    expect(googleProblem({ code: "auth/invalid-verification-code" })).toMatch(/wrong or has expired/);
    expect(googleProblem(new Error("x"))).toMatch(/could not send the code/);
    expect(googleProblem(undefined)).not.toMatch(/auth\//);
  });

  it("names every build setting in full, so Next.js writes it into the browser bundle", () => {
    // process.env[name] passes here in Node but is always empty in the browser.
    const source = readFileSync(new URL("./google-sign-in.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/process\.env\[/);
    for (const name of Object.keys(SETTINGS)) expect(source).toContain(`process.env.${name}`);
  });
});
