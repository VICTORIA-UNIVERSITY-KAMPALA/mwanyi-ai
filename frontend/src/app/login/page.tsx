"use client";

import { DrawnCheck, Spinner, Swap, checkSeen, shake } from "@/components/feedback";
import { Label } from "@/components/hub";
import { CoffeeBranch } from "@/components/illustrations";
import { Logo } from "@/components/logo";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode, type Ref } from "react";
import { api, ApiError } from "@/lib/api";
import { googleProblem, googleSignInEnabled, sendCode, type Confirmation } from "@/lib/google-sign-in";
import { normalizeUgPhone } from "@/lib/phone";
import { homeFor, setPin, setSession, usableSession } from "@/lib/session";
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
  // Someone already signed in on this phone, who opens the sign-in page from a link or the back button,
  // goes straight to their home screen. Sign-in is only for someone who is not signed in.
  // The one way past: the link "Sign in again" (the menu and Settings), which adds again=1 to the address.
  // It is shown when the server will not take the sign-in on this phone any more. The old session stays
  // until the new one is finished, and setSession then takes its place. The records on the phone stay.
  const again = useRef(false);
  useEffect(() => {
    const stored = usableSession();
    if (!stored) return;
    // Read from the address here, not with useSearchParams, which would need a Suspense boundary round the page.
    if (new URLSearchParams(window.location.search).get("again") === "1") { again.current = true; return; }
    router.replace(homeFor(stored.role));
  }, [router]);
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [pin, setPinValue] = useState("");
  const [session, setPending] = useState<Session | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  // The server was never reached. That is a lost connection, not a refusal: the line says so plainly and nothing shakes.
  const [cut, setCut] = useState(false);
  const [busy, setBusy] = useState(false);
  // The code was sent: the check draws on the button for a moment before the next step arrives.
  const [sent, setSent] = useState(false);
  // What Google is holding for this sign-in, when Google sends the code. Nothing when the API sends it.
  const [google, setGoogle] = useState<Confirmation | null>(null);
  const [demo, setDemo] = useState(false);
  // What a screen reader hears when a step goes through. It stays on the page across the steps.
  const [said, setSaid] = useState("");
  // A ref, not state: a second Enter in the same frame must see the lock before React re-renders.
  const working = useRef(false);
  // The one line that holds the field and its button. It is what shakes when the step is refused.
  const row = useRef<HTMLDivElement>(null);

  /** Says no: the reason under the line, and the line shakes once. */
  function refuse(message: string) {
    setErrors([message]);
    shake(row.current);
  }

  async function run(fn: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true); setErrors([]); setCut(false);
    try { await fn(); }
    catch (e) {
      if (offline(e)) {
        setCut(true);
        setErrors([`No connection to the server. Check the network, then press ${step === "code" ? "Continue" : "the button"} again.`]);
      }
      else if (e instanceof ApiError) refuse(e.message);
      // With Google sending the code, a refusal from Google has its own words.
      else refuse(google || googleSignInEnabled() ? googleProblem(e) : "Something went wrong. Try again.");
    }
    finally { working.current = false; setBusy(false); }
  }

  const requestCode = () => run(async () => {
    const e164 = normalizeUgPhone(phone);
    if (!e164) { refuse("Enter a Ugandan mobile number, for example 0772 123 456."); return; }
    if (googleSignInEnabled()) {
      // Google sends the code itself. The API hears about it only after the code has been checked.
      setGoogle(await sendCode(e164, "sign-in-check"));
      setSent(true);
      setSaid(`Code sent to ${e164}.`);
      await checkSeen();
      setSent(false); setPhone(e164); setStep("code");
      return;
    }
    setGoogle(null);
    let reached = true;
    try {
      await api("/v1/auth/otp/request", { method: "POST", auth: false, json: { phone_e164: e164 } });
    } catch (e) {
      // Someone signing in again keeps their own sign-in when no server answers: a demo one must not take its place.
      if (!offline(e) || again.current) throw e;
      // No server answered, so no code was sent. The demo sign-in takes over, and no check is drawn.
      reached = false;
      setDemo(true);
    }
    if (reached) {
      setSent(true);
      setSaid(`Code sent to ${e164}.`);
      await checkSeen();
    } else {
      setSaid("No server answered, so no code was sent. Demo sign-in: enter any 6 digits.");
    }
    setSent(false); setPhone(e164); setStep("code");
  });

  const verify = () => run(async () => {
    if (demo) { setPending(demoSession()); setStep("pin"); setSaid("Code accepted. Choose a PIN."); return; }
    const proof = google ? await google.confirm(code) : null;
    const r = await api<{ access_token: string; expires_in_days: number }>(
      proof ? "/v1/auth/google" : "/v1/auth/otp/verify",
      { method: "POST", auth: false, json: proof ? { id_token: proof } : { phone_e164: phone, code } });
    const me = await api<{
      id: string; org_id: string; org_name: string; receipt_prefix: string; full_name: string;
      role: Session["role"]; preferred_lang: string;
    }>("/v1/auth/me", { auth: false, headers: { Authorization: `Bearer ${r.access_token}` } });
    setPending({
      token: r.access_token, expiresAt: new Date(Date.now() + r.expires_in_days * 86_400_000).toISOString(),
      userId: me.id, orgId: me.org_id, orgName: me.org_name, orgPrefix: me.receipt_prefix, fullName: me.full_name,
      // The number just proven by the code. Settings shows it.
      phone,
      role: me.role, lang: me.preferred_lang === "lg" ? "lg" : "en",
    });
    setStep("pin");
    setSaid("Code accepted. Choose a PIN.");
  });

  const finish = () => run(async () => {
    if (!session) return;
    if (!/^\d{4,6}$/.test(pin)) { refuse("Choose a PIN of 4 to 6 digits."); return; }
    await setPin(pin, session.userId);
    setSession(session);
    router.replace(homeFor(session.role));
  });

  // Why the button of this step cannot be pressed yet, in words. Empty when it can, and while it is at work,
  // so a digit taken out during the check does not swap "Checking" for a reason.
  const why = !busy && step === "code" && code.length !== 6 ? "Enter 6 digits" : "";
  // A button that cannot be pressed, or one already at work, does nothing. Enter in the field included.
  const submit = () => {
    if (why || busy) return;
    void (step === "phone" ? requestCode() : step === "code" ? verify() : finish());
  };
  const error = errors[0];
  // A lost connection is said plainly. It does not mark the field, because nothing in it was wrong.
  const invalid = !!error && !cut;

  return (
    // One open scene, no halves and no boxes: the branch crosses the whole page, the words sit on the ground,
    // and the form is a single line. The scene is one window tall, never taller: the headline and the branch are
    // sized against the height of the window as well as its width, so they shrink before anything is cut off.
    // overflow-clip, not hidden: a hidden box can still be scrolled sideways when a field takes focus, which pushed
    // the headline off the left edge.
    <main className="arrive relative flex h-dvh min-h-0 flex-none flex-col overflow-clip bg-background px-6 pb-8 pt-6 sm:px-10 lg:px-16 lg:pb-14 lg:pt-10">
      <title>Sign in | Mwanyi Ai</title>
      <CoffeeBranch className="pointer-events-none absolute -right-[18%] top-[4%] w-[min(125%,58vh)] -rotate-6 text-foreground sm:w-[min(95%,58vh)] lg:-right-[9%] lg:top-[-20%] lg:w-[min(72%,112vh)]" />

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
                id="phone" label="Mobile number" action="Send code" working="Sending" busy={busy} doneWord="Sent" done={sent}
                invalid={invalid} rowRef={row}
                input={{ type: "tel", inputMode: "tel", autoComplete: "tel", placeholder: "0772 123 456", value: phone, onChange: (e) => setPhone(e.target.value) }}
              />
              {/* Google draws its check for robots and people here. Empty until Google sends a code. */}
              {googleSignInEnabled() && <div id="sign-in-check" />}
              <Note error={error} cut={cut}>We send a 6-digit code by SMS. Your office adds your number; there is no form to fill.</Note>
            </>
          )}
          {step === "code" && (
            <>
              <h1 className="text-[32px] leading-tight">Enter the code</h1>
              <Line
                id="code" label="6-digit code" action="Continue" working="Checking" busy={busy} why={why} invalid={invalid} rowRef={row}
                input={{ inputMode: "numeric", pattern: "[0-9]*", autoComplete: "one-time-code", maxLength: 6, className: "num tracking-[0.3em]", value: code, onChange: (e) => setCode(e.target.value.replace(/\D/g, "")) }}
              />
              <Note error={error} cut={cut}>
                {demo
                  ? "Demo: no server is connected, so no SMS was sent. Enter any 6 digits."
                  // Google does not say how long its code lasts, so no time is promised for it.
                  : google || googleSignInEnabled() ? <>Sent to <span className="num">{phone}</span>.</>
                  : <>Sent to <span className="num">{phone}</span>. It lasts 5 minutes.</>}
              </Note>
              <button type="button" className="min-h-11 self-start font-medium underline underline-offset-4" onClick={() => { setStep("phone"); setCode(""); setErrors([]); setCut(false); setDemo(false); setGoogle(null); }}>
                Use a different number
              </button>
            </>
          )}
          {step === "pin" && (
            <>
              <h1 className="text-[32px] leading-tight">Choose a PIN</h1>
              <Line
                id="pin" label="PIN, 4 to 6 digits" action="Finish" working="Opening" busy={busy} invalid={invalid} rowRef={row}
                input={{ type: "password", inputMode: "numeric", pattern: "[0-9]*", maxLength: 6, value: pin, onChange: (e) => setPinValue(e.target.value.replace(/\D/g, "")) }}
              />
              <Note error={error} cut={cut}>It opens the app when there is no network. You stay signed in on this phone for 30 days.</Note>
            </>
          )}
          {/* Outside the steps, so it stays on the page and a screen reader hears each step go through. */}
          <p role="status" className="sr-only">{said}</p>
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

/**
 * One line holds the field and its action, so a step is a single shape, not a stack of boxes.
 * The button is never switched off with `disabled`, so a keyboard and a screen reader still reach it:
 *   - `why`: it cannot be pressed yet. It is drawn dashed and the reason is its label.
 *   - `busy`: the press is being worked on. It keeps its look, an arc turns beside the `working` word.
 *   - `done`: the step went through. A check draws beside `doneWord` for a moment, then the next step arrives.
 */
function Line({
  id, label, action, working, busy, why = "", doneWord = "", done = false, invalid, input, rowRef,
}: {
  id: string; label: string; action: string; working: string; busy: boolean; why?: string;
  doneWord?: string; done?: boolean; invalid: boolean;
  input: InputHTMLAttributes<HTMLInputElement>;
  /** The row that shakes when the step is refused. */
  rowRef: Ref<HTMLDivElement>;
}) {
  const show = done ? "done" : busy ? "busy" : "idle";
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-medium">{label}</label>
      <div
        ref={rowRef}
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
          type="submit" aria-disabled={!!why || busy || undefined} aria-busy={busy || undefined}
          className={clsx(
            "h-12 shrink-0 rounded-md font-medium",
            why ? "cursor-not-allowed border border-dashed border-current bg-transparent px-4"
              : ["bg-primary px-5 text-primary-foreground", busy ? "cursor-wait" : "hover:bg-primary-hover active:bg-primary-pressed"],
          )}
        >
          {why || (
            // The three words share one place, so the button does not change size while it works.
            <Swap<string>
              show={show}
              lines={{
                idle: action,
                busy: <span className="inline-flex items-center gap-2">{show === "busy" ? <Spinner /> : <span className="size-5" />}{working}</span>,
                // Only a step that draws a check holds a place for it. The check is put on the page only when the step
                // goes through, so it draws then and not before.
                ...(doneWord ? { done: <span className="inline-flex items-center gap-2">{done ? <DrawnCheck /> : <span className="size-5" />}{doneWord}</span> } : {}),
              }}
            />
          )}
        </button>
      </div>
    </div>
  );
}

/** The line under the field. A refusal is in cherry. A lost connection is not a refusal, so it is said in the text colour. */
function Note({ error, cut = false, children }: { error?: string; cut?: boolean; children: ReactNode }) {
  return error
    ? <p id="note" role="alert" className={clsx("font-medium", !cut && "text-destructive")}>{error}</p>
    : <p id="note" className="text-sm text-muted-foreground">{children}</p>;
}
