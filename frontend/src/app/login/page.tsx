"use client";

import { Label } from "@/components/hub";
import { CoffeeBranch } from "@/components/illustrations";
import { Logo } from "@/components/logo";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { api, ApiError } from "@/lib/api";
import { normalizeUgPhone } from "@/lib/phone";
import { homeFor, setPin, setSession } from "@/lib/session";
import type { Session } from "@/lib/types";

type Step = "phone" | "code" | "pin";
const STEP_NO: Record<Step, number> = { phone: 1, code: 2, pin: 3 };

/** The server gave no answer at all, as opposed to answering "no". */
const offline = (e: unknown) => e instanceof ApiError && e.status === 0;

/**
 * Demo sign-in. When no server answers, the same three steps still work: any Ugandan number, any six digits,
 * then a PIN. It opens the app as a buying agent, with whatever is stored on this device. Nothing is sent anywhere.
 * A server that answers always wins: a wrong code there is still refused.
 */
function demoSession(): Session {
  return {
    token: "demo", expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    userId: "demo-user", orgId: "demo-org", orgName: "Demo cooperative", orgPrefix: "DEMO", fullName: "Demo user",
    role: "buying_agent", lang: "en",
  };
}

export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [pin, setPinValue] = useState("");
  const [session, setPending] = useState<Session | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(false);

  async function run(fn: () => Promise<void>) {
    setBusy(true); setErrors([]);
    try { await fn(); }
    catch (e) { setErrors([e instanceof ApiError ? e.message : "Something went wrong. Try again."]); }
    finally { setBusy(false); }
  }

  const requestCode = () => run(async () => {
    const e164 = normalizeUgPhone(phone);
    if (!e164) { setErrors(["Enter a Ugandan mobile number, for example 0772 123 456."]); return; }
    try {
      await api("/v1/auth/otp/request", { method: "POST", auth: false, json: { phone_e164: e164 } });
    } catch (e) {
      if (!offline(e)) throw e;
      setDemo(true);
    }
    setPhone(e164); setStep("code");
  });

  const verify = () => run(async () => {
    if (demo) { setPending(demoSession()); setStep("pin"); return; }
    const r = await api<{ access_token: string; expires_in_days: number }>(
      "/v1/auth/otp/verify", { method: "POST", auth: false, json: { phone_e164: phone, code } });
    const me = await api<{
      id: string; org_id: string; org_name: string; receipt_prefix: string; full_name: string;
      role: Session["role"]; preferred_lang: string;
    }>("/v1/auth/me", { auth: false, headers: { Authorization: `Bearer ${r.access_token}` } });
    setPending({
      token: r.access_token, expiresAt: new Date(Date.now() + r.expires_in_days * 86_400_000).toISOString(),
      userId: me.id, orgId: me.org_id, orgName: me.org_name, orgPrefix: me.receipt_prefix, fullName: me.full_name,
      role: me.role, lang: me.preferred_lang === "lg" ? "lg" : "en",
    });
    setStep("pin");
  });

  const finish = () => run(async () => {
    if (!session) return;
    if (!/^\d{4,6}$/.test(pin)) { setErrors(["Choose a PIN of 4 to 6 digits."]); return; }
    await setPin(pin, session.userId);
    setSession(session);
    router.replace(homeFor(session.role));
  });

  const submit = () => void (step === "phone" ? requestCode() : step === "code" ? verify() : finish());
  const error = errors[0];

  return (
    // One open scene, no halves and no boxes: the branch crosses the whole page, the words sit on the ground,
    // and the form is a single line. The scene is one window tall, never taller: the headline and the branch are
    // sized against the height of the window as well as its width, so they shrink before anything is cut off.
    // overflow-clip, not hidden: a hidden box can still be scrolled sideways when a field takes focus, which pushed
    // the headline off the left edge.
    <main className="arrive relative flex h-dvh min-h-0 flex-none flex-col overflow-clip bg-background px-6 pb-8 pt-6 sm:px-10 lg:px-16 lg:pb-14 lg:pt-10">
      <title>Sign in | Mwanyi Ai</title>
      <CoffeeBranch className="pointer-events-none absolute -right-[18%] top-[4%] w-[125%] -rotate-6 text-foreground sm:w-[95%] lg:-right-[9%] lg:top-[-20%] lg:w-[min(72%,112vh)]" />

      <header className="relative flex items-center justify-between gap-4">
        <Logo size={24} />
        <Label className="hidden sm:inline lg:hidden">Uganda. Robusta and Arabica</Label>
      </header>

      <div className="relative mt-auto flex flex-col gap-[min(40px,4vh)] lg:flex-row lg:items-end lg:justify-between lg:gap-16">
        <p aria-hidden="true" className="max-w-[9ch] font-display text-[clamp(36px,min(13vw,8.5vh),84px)] leading-[0.94] lg:text-[clamp(56px,min(9.4vw,17vh),168px)]">
          Every bag, back to its plot.
        </p>

        <form
          className="flex w-full max-w-[440px] flex-col gap-3 lg:mb-[5vh]"
          onSubmit={(e) => { e.preventDefault(); submit(); }}
        >
          <Steps at={STEP_NO[step]} />
          {step === "phone" && (
            <>
              <h1 className="text-[32px] leading-tight">Sign in with your mobile number</h1>
              <Line
                id="phone" label="Mobile number" action={busy ? "Sending" : "Send code"} disabled={busy} invalid={!!error}
                input={{ type: "tel", inputMode: "tel", autoComplete: "tel", placeholder: "0772 123 456", value: phone, onChange: (e) => setPhone(e.target.value) }}
              />
              <Note error={error}>We send a 6-digit code by SMS. Your office adds your number; there is no form to fill.</Note>
            </>
          )}
          {step === "code" && (
            <>
              <h1 className="text-[32px] leading-tight">Enter the code</h1>
              <Line
                id="code" label="6-digit code" action={busy ? "Checking" : "Continue"} disabled={busy || code.length !== 6} invalid={!!error}
                input={{ inputMode: "numeric", pattern: "[0-9]*", autoComplete: "one-time-code", maxLength: 6, className: "num tracking-[0.3em]", value: code, onChange: (e) => setCode(e.target.value.replace(/\D/g, "")) }}
              />
              <Note error={error}>
                {demo
                  ? "Demo: no server is connected, so no SMS was sent. Enter any 6 digits."
                  : <>Sent to <span className="num">{phone}</span>. It lasts 5 minutes.</>}
              </Note>
              <button type="button" className="min-h-11 self-start font-medium underline underline-offset-4" onClick={() => { setStep("phone"); setCode(""); setErrors([]); setDemo(false); }}>
                Use a different number
              </button>
            </>
          )}
          {step === "pin" && (
            <>
              <h1 className="text-[32px] leading-tight">Choose a PIN</h1>
              <Line
                id="pin" label="PIN, 4 to 6 digits" action="Finish" disabled={busy} invalid={!!error}
                input={{ type: "password", inputMode: "numeric", pattern: "[0-9]*", maxLength: 6, value: pin, onChange: (e) => setPinValue(e.target.value.replace(/\D/g, "")) }}
              />
              <Note error={error}>It opens the app when there is no network. You stay signed in on this phone for 30 days.</Note>
            </>
          )}
        </form>
      </div>
    </main>
  );
}

/** Three cherries on a stem: the steps done and the step you are on are ripe. */
function Steps({ at }: { at: number }) {
  return (
    <div className="flex items-center" role="img" aria-label={`Step ${at} of 3`}>
      {[1, 2, 3].map((n) => (
        <span key={n} className="flex items-center">
          {n > 1 && <span className={clsx("h-px w-8", n <= at ? "bg-proven" : "bg-input")} />}
          <span className={clsx("size-3 rounded-full border", n <= at ? "border-proven bg-proven" : "border-input")} />
        </span>
      ))}
    </div>
  );
}

/** One line holds the field and its action, so a step is a single shape, not a stack of boxes. */
function Line({
  id, label, action, disabled, invalid, input,
}: { id: string; label: string; action: string; disabled: boolean; invalid: boolean; input: InputHTMLAttributes<HTMLInputElement> }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-medium">{label}</label>
      <div
        className={clsx(
          // The row is the one shape: 7 px of milk plus the hairline leaves the same 8 px round the button on three sides.
          "flex min-h-16 items-center gap-2 rounded-(--radius-panel) border bg-card p-[7px] pl-5",
          // One focus ring, on the row. The field inside shows none of its own (see the ! on its outline below).
          "has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-ring",
          invalid ? "border-dashed border-destructive" : "border-input",
        )}
      >
        <input
          {...input} id={id} autoFocus aria-invalid={invalid} aria-describedby="note"
          // The global focus rule is not in a layer, so only an important utility can switch the inner ring off.
          // The field is as tall as the button and its line is as tall as the field, so no letter is cut.
          className={clsx("h-12 min-w-0 flex-1 bg-transparent p-0 text-lg leading-[48px] !outline-none placeholder:text-muted-foreground", input.className)}
        />
        <button
          type="submit" disabled={disabled}
          className="h-12 shrink-0 rounded-md bg-primary px-5 font-medium text-primary-foreground hover:bg-primary-hover active:bg-primary-pressed disabled:opacity-50"
        >
          {action}
        </button>
      </div>
    </div>
  );
}

function Note({ error, children }: { error?: string; children: ReactNode }) {
  return error
    ? <p id="note" role="alert" className="font-medium text-destructive">{error}</p>
    : <p id="note" className="text-sm text-muted-foreground">{children}</p>;
}
