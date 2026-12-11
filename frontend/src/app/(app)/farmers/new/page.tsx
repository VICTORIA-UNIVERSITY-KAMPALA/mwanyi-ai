"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { PlotShape, fmtCoord, plotAnchor } from "@/components/evidence";
import { Label, StateTag } from "@/components/hub";
import { useLeaveGuard } from "@/components/leave-guard";
import { AccuracyBar, PlotCapture, type CapturedPlot } from "@/components/plot-capture";
import { Button, Chips, ErrorList, Field, Input, Select } from "@/components/ui";
import { saveManyAndQueue } from "@/lib/db";
import { POLYGON_REQUIRED_HA, checkPlot } from "@/lib/geo";
import { FARMER_LANGUAGES, t } from "@/lib/i18n";
import { normalizeUgPhone } from "@/lib/phone";
import { syncNow } from "@/lib/sync";
import type { Consent, Farmer, Lang, LandTenure, Plot } from "@/lib/types";
import { uuidv7 } from "@/lib/uuid";

type Answer = "yes" | "no";
type FieldKey = "name" | "phone" | "consent" | "tenure" | "labour";

/** The order the fields appear on the screen, so focus goes to the first one that is wrong. */
const FIELD_ORDER: FieldKey[] = ["name", "phone", "consent", "tenure", "labour"];

const LANGUAGE_LABEL = Object.fromEntries(FARMER_LANGUAGES.map((l) => [l.code, l.name])) as Record<Lang, string>;
const METHOD_LABEL: Record<Consent["method"], string> = {
  read_aloud: "I read it aloud",
  self_read: "The farmer read it",
  paper: "Signed a paper form",
};
const ANSWER_LABEL: Record<Answer, string> = { yes: "The farmer agrees", no: "The farmer does not agree" };
const VARIETY_LABEL: Record<Plot["coffeeVariety"], string> = { robusta: "Robusta", arabica: "Arabica", mixed: "Mixed" };

/**
 * Register a farmer: who, consent, land, the plot, then save. One page, one grid of panels.
 * Nothing is stored until the farmer agrees and the agent presses save. All of it works offline.
 * The form does not animate. Only the plot boundary draws itself.
 */
export default function NewFarmerPage() {
  const router = useRouter();
  // No answer is chosen for the agent. Consent must be a clear yes that the agent records.
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [method, setMethod] = useState<Consent["method"]>("read_aloud");

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [lang, setLang] = useState<Lang>("lg");
  const [maaif, setMaaif] = useState("");
  const [tenure, setTenure] = useState<LandTenure | "">("");
  const [labour, setLabour] = useState(false);

  const [plotName, setPlotName] = useState("");
  const [variety, setVariety] = useState<Plot["coffeeVariety"]>("robusta");
  const [captured, setCaptured] = useState<CapturedPlot | null>(null);
  const [declaredHa, setDeclaredHa] = useState("");
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [plotErrors, setPlotErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // The phone could not store the record. Said beside the save action, and it stays until the next try.
  const [saveError, setSaveError] = useState<string | null>(null);
  // A boundary is being walked, or a point is being read. Saving or leaving now would throw it away.
  const [capturing, setCapturing] = useState(false);
  // A ref, not state: a second press in the same frame must see the lock before React re-renders.
  const saving = useRef(false);

  // Anything the agent typed, chose or walked is work that leaving would lose. The chips that start with a
  // choice (language, how consent was given, coffee) do not count on their own. While it saves, and after
  // a save that worked, nothing is asked: the screen is leaving by itself. Nothing is asked either when the
  // farmer said no: without consent there is nothing here that could be saved.
  const dirty = !busy && answer !== "no" && (
    capturing || !!captured || answer !== null || tenure !== "" || labour
    || [name, phone, maaif, plotName, declaredHa].some((v) => v.trim() !== "")
  );
  useLeaveGuard(dirty, t("leave.farmer.title"), t("leave.farmer.body"));

  const refused = answer === "no";
  // A single point carries no area, so the agent types it. This only decides which field to mark and focus.
  const ha = Number(declaredHa);
  const areaWrong = captured?.method === "single_point" && !(ha > 0 && ha < POLYGON_REQUIRED_HA);
  const areaMarked = plotErrors.length > 0 && areaWrong;

  function checkDetails() {
    const e: Partial<Record<FieldKey, string>> = {};
    if (name.trim().length < 3) e.name = "Enter the farmer's full name.";
    if (phone.trim() && !normalizeUgPhone(phone)) e.phone = "That phone number does not look right. Leave it empty if the farmer has no phone.";
    if (answer !== "yes") e.consent = "Read the text to the farmer, then record a clear yes or no.";
    if (!tenure) e.tenure = "Choose how the farmer holds the land.";
    if (!labour) e.labour = "Confirm the labour declaration with the farmer.";
    return e;
  }

  /** Moves focus to a field, or to the first control inside it when the field is a group of chips. */
  function focusField(id: string) {
    requestAnimationFrame(() => {
      const el = document.getElementById(id);
      const target = el?.matches("input, select, button, [tabindex]") ? el : el?.querySelector<HTMLElement>("button, input, select");
      target?.focus();
    });
  }

  async function save(withPlot: boolean) {
    // A second press while the first is still being written would register the same farmer twice.
    if (saving.current) return;
    const now = new Date().toISOString();
    const detailErrors = checkDetails();
    const check = withPlot && captured
      ? checkPlot(captured.geom, captured.method === "single_point" ? Number(declaredHa) || null : null, captured.accuracyM)
      : null;
    const first = FIELD_ORDER.find((k) => detailErrors[k]);
    setSaveError(null);
    // Enter in any field sends the form. In the middle of a walk that would save the farmer with no plot
    // and leave the screen, and the walked boundary would be gone. So the save waits for the capture.
    if (first || capturing || (check && !check.ok)) {
      setErrors(detailErrors);
      setPlotErrors(check && !check.ok ? check.errors : capturing ? [t("register.capturing")] : []);
      // Put the agent on the first thing that needs fixing, not back at the top.
      focusField(first ?? (areaWrong ? "ha" : "plot-errors"));
      return;
    }
    const farmer: Farmer = {
      id: uuidv7(), fullName: name.trim(), phone: phone.trim() ? normalizeUgPhone(phone) : null, preferredLang: lang,
      maaifRegistrationNo: maaif.trim() || null, landTenure: tenure || null, labourDeclaration: labour, recordedOfflineAt: now,
    };
    const consent: Consent = {
      id: uuidv7(), farmerId: farmer.id, textVersion: t("consent.version"), language: "en",
      granted: true, method, recordedOfflineAt: now,
    };
    const items: Parameters<typeof saveManyAndQueue>[0] = [
      { type: "farmer", record: farmer }, { type: "consent", record: consent },
    ];
    if (withPlot && captured) {
      const area = captured.areaHa ?? Number(declaredHa);
      const plot: Plot = {
        id: uuidv7(), farmerId: farmer.id, plotName: plotName.trim() || "Plot 1", coffeeVariety: variety,
        areaHectares: Math.round(area * 10000) / 10000, geom: captured.geom, captureMethod: captured.method,
        captureAccuracyM: Math.round(captured.accuracyM * 100) / 100, riskStatus: "not_screened", recordedOfflineAt: now,
      };
      items.push({ type: "plot", record: plot });
    }
    // The lock stays on after a save that worked: the screen is leaving, and nothing more may be sent from it.
    saving.current = true;
    setBusy(true);
    try {
      await saveManyAndQueue(items);
    } catch {
      // Nothing was stored. Everything typed is still on the screen, so the agent can try again.
      saving.current = false;
      setBusy(false);
      setSaveError(t("register.saveFailed"));
      // Enter in a field near the top sends the form too, and the message is at the foot. Bring it into view.
      requestAnimationFrame(() => document.getElementById("save-error")?.scrollIntoView({ block: "nearest" }));
      return;
    }
    void syncNow();
    router.replace("/farmers");
  }

  /** Marks a field as wrong and points the screen reader at its message. */
  const bad = (k: FieldKey) => (errors[k] ? { "aria-invalid": true, "aria-describedby": `${k}-error` } : {});
  const errorCount = Object.keys(errors).length + (plotErrors.length > 0 ? 1 : 0);

  const cell = "panel -ml-px -mt-px !justify-start gap-3";
  return (
    <form
      noValidate aria-label="Register a farmer, with consent"
      className="full grid min-h-0 flex-1 auto-rows-[minmax(min-content,1fr)] overflow-auto sm:grid-cols-3"
      onSubmit={(e) => { e.preventDefault(); if (!refused) void save(!!captured); }}
    >
      <title>Register a farmer | Mwanyi Ai</title>

      {/* 1. Who */}
      <section className={cell}>
        <div className="flex flex-col gap-1">
          <Label>Who</Label>
          <h1 className="text-[28px] leading-[1.05] sm:text-[34px]">Register a farmer</h1>
        </div>
        <Field label="Full name" htmlFor="name" error={errors.name}>
          <Input id="name" autoFocus autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} {...bad("name")} />
        </Field>
        <Field label="Phone (optional)" htmlFor="phone" hint="For SMS receipts. It may be a shared family phone." error={errors.phone}>
          <Input
            id="phone" type="tel" inputMode="tel" className="num font-mono" value={phone} onChange={(e) => setPhone(e.target.value)}
            aria-describedby="phone-hint" {...bad("phone")}
          />
        </Field>
        <div className="flex w-full flex-col gap-1">
          <span className="font-medium">Receipt language</span>
          <Chips label="Receipt language" value={lang} options={LANGUAGE_LABEL} onChange={setLang} />
          <p className="text-sm text-muted-foreground">Receipts are sent in English until this language&apos;s wording has been checked by a native speaker.</p>
        </div>
      </section>

      {/* 2. Consent */}
      <section className={`${cell} bg-stone`}>
        <div className="flex flex-col gap-1">
          <Label>Consent</Label>
          <h2 className="text-[28px] leading-[1.1]">Ask for consent</h2>
        </div>
        <p className="text-sm text-muted-foreground">Read this to the farmer in a language they understand. Do not save without a clear yes.</p>
        <blockquote className="w-full border-l-2 border-foreground pl-3 text-[17px] leading-[1.45]">{t("consent.text")}</blockquote>
        <div className="panel panel-attention !flex-none !justify-start gap-2 !p-3">
          <StateTag state="waiting">Draft wording</StateTag>
          <p className="text-sm">This wording is a draft. It must be reviewed by a lawyer and translated before the first real registration.</p>
        </div>
        <div className="flex w-full flex-col gap-1">
          <span className="font-medium">How was it given?</span>
          <Chips label="How was it given?" value={method} options={METHOD_LABEL} onChange={setMethod} />
        </div>
        <div id="consent" className="flex w-full flex-col gap-1">
          <span className="font-medium">The farmer&apos;s answer</span>
          {/* No chip is pressed until the agent chooses one, so the empty value matches neither option. */}
          <Chips
            label="The farmer's answer" value={(answer ?? "") as Answer} options={ANSWER_LABEL}
            // The answer is the fix for its own error, so the message goes as soon as one is chosen.
            onChange={(a) => { setAnswer(a); setErrors((e) => { const rest = { ...e }; delete rest.consent; return rest; }); }}
          />
          {errors.consent && <p id="consent-error" role="alert" className="text-sm font-medium text-destructive">{errors.consent}</p>}
        </div>
        {/* The region is always present, so a screen reader announces the answer when it is recorded. */}
        <div role="status" className="w-full">
          {answer === "yes" && (
            <div className="flex flex-wrap items-center gap-2">
              <StateTag state="proven">Agreed</StateTag>
              <span className="text-sm">Consent is saved with the farmer.</span>
            </div>
          )}
          {refused && (
            <div className="panel panel-refused !flex-none !justify-start gap-2 !p-3">
              <StateTag state="refused">Not agreed</StateTag>
              <p className="font-medium">No consent, no record. Nothing has been saved. You can still buy from this farmer as conventional coffee.</p>
            </div>
          )}
        </div>
      </section>

      {/* 3. Land */}
      <section className={cell}>
        <Label>Land</Label>
        {/* Five ways to hold land is one more than chips allow, so this stays a native picker. */}
        <Field label="How does the farmer hold this land?" htmlFor="tenure" error={errors.tenure}>
          <Select id="tenure" value={tenure} onChange={(e) => setTenure(e.target.value as LandTenure)} {...bad("tenure")}>
            <option value="" disabled>Choose</option>
            <option value="owned">Owns it, with title</option>
            <option value="customary">Customary ownership</option>
            <option value="family">Family land</option>
            <option value="leased">Rents or leases it</option>
            <option value="other">Other</option>
          </Select>
        </Field>
        <div className="flex w-full flex-col gap-1">
          <label className="flex min-h-12 items-start gap-3">
            <input
              id="labour" type="checkbox" className="mt-0.5 size-6 shrink-0 accent-primary" checked={labour}
              onChange={(e) => setLabour(e.target.checked)} {...bad("labour")}
            />
            <span>The farmer declares that no forced labour is used on this farm and that children are not kept from school to work on it.</span>
          </label>
          {errors.labour && <p id="labour-error" role="alert" className="text-sm font-medium text-destructive">{errors.labour}</p>}
        </div>
        <Field label="MAAIF registration number (optional)" htmlFor="maaif">
          <Input id="maaif" autoComplete="off" className="num font-mono" value={maaif} onChange={(e) => setMaaif(e.target.value)} />
        </Field>
      </section>

      {/* 4. The plot. It takes two cells: the capture needs room for the shape and the accuracy bar. */}
      <section className={`${cell} bg-stone sm:col-span-2`}>
        <div className="flex flex-col gap-1">
          <Label>Plot</Label>
          <h2 className="text-[28px] leading-[1.1]">Map the plot</h2>
        </div>
        <div className="grid w-full gap-x-7 gap-y-3 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-3">
            <Field label="Plot name" htmlFor="plotName">
              <Input id="plotName" value={plotName} onChange={(e) => setPlotName(e.target.value)} placeholder="Home plot" />
            </Field>
            <div className="flex w-full flex-col gap-1">
              <span className="font-medium">Coffee</span>
              <Chips label="Coffee" value={variety} options={VARIETY_LABEL} onChange={setVariety} />
            </div>
            <p className="text-sm text-muted-foreground">You can save the farmer now and map the plot later.</p>
          </div>

          <div className="flex min-w-0 flex-col gap-3">
            {!captured ? (
              <PlotCapture
                onCaptured={(p) => { setCaptured(p); setCapturing(false); setPlotErrors([]); }}
                // The only plot message shown beside a capture is "finish it first". It goes when the capture starts or stops.
                onActive={(on) => { setCapturing(on); setPlotErrors([]); }}
              />
            ) : (
              <>
                <div className="flex w-full items-center gap-4">
                  <PlotShape
                    geom={captured.geom} size={96} draw className="text-proven"
                    label={captured.method === "walked_polygon" ? "Outline of the walked boundary" : "The recorded point"}
                  />
                  <div className="flex min-w-0 flex-col items-start gap-1">
                    <StateTag state="proven">{captured.method === "walked_polygon" ? "Boundary recorded" : "Point recorded"}</StateTag>
                    {captured.areaHa != null && (
                      <p>Area <span className="num font-mono text-lg font-medium">{captured.areaHa.toFixed(2)} ha</span></p>
                    )}
                    <p className="num break-words font-mono text-[12px] text-muted-foreground">{fmtCoord(plotAnchor(captured.geom))}</p>
                  </div>
                </div>
                <AccuracyBar accuracyM={captured.accuracyM} />
                {captured.areaHa == null && (
                  <div className="w-full max-w-56">
                    <Field label="Plot area in hectares" htmlFor="ha" hint="Under 4 ha. Larger plots must be walked.">
                      <Input
                        id="ha" inputMode="decimal" className="num font-mono text-lg" value={declaredHa}
                        onChange={(e) => setDeclaredHa(e.target.value)}
                        aria-invalid={areaMarked || undefined} aria-describedby={areaMarked ? "plot-errors" : "ha-hint"}
                      />
                    </Field>
                  </div>
                )}
                <Button type="button" onClick={() => { setCaptured(null); setPlotErrors([]); }}>Capture again</Button>
              </>
            )}
            {/* Focus lands here when the plot is refused for a reason no single field can fix. */}
            <div id="plot-errors" tabIndex={-1} className="w-full">
              <ErrorList errors={plotErrors} />
            </div>
          </div>
        </div>
      </section>

      {/* Save is the last panel, under the thumb. */}
      <section className="panel -ml-px -mt-px !p-0">
        {errorCount > 0 && !refused && (
          <p className="panel panel-refused m-4 mb-0 !flex-none !p-3 font-medium sm:m-7 sm:mb-0">
            {errorCount === 1 ? "Not saved. 1 thing needs fixing. It is marked." : `Not saved. ${errorCount} things need fixing. They are marked.`}
          </p>
        )}
        {saveError && !refused && (
          <p id="save-error" role="alert" className="panel panel-refused m-4 mb-0 !flex-none !p-3 font-medium sm:m-7 sm:mb-0">{saveError}</p>
        )}
        {captured && !refused && (
          <Button variant="ghost" type="button" busy={busy} className="mx-4 mt-4 underline underline-offset-4 sm:mx-7 sm:mt-7" onClick={() => void save(false)}>
            Save farmer only, map later
          </Button>
        )}
        {refused ? (
          // Without consent there is nothing to save. The button stays, dashed, and says why.
          <button
            type="button" aria-disabled="true"
            className="m-4 flex min-h-24 flex-1 items-center justify-center border border-dashed border-foreground p-4 text-center text-lg font-medium sm:m-7"
          >
            Cannot save. The farmer does not agree.
          </button>
        ) : (
          // While it saves the button keeps its look and its focus, says so, and a second press does nothing.
          <button
            type="submit" aria-disabled={busy || undefined} aria-busy={busy || undefined}
            className="panel panel-priority min-h-24 flex-1 items-center justify-center !gap-2 border-0 text-center aria-disabled:cursor-wait"
          >
            <span className="font-display text-[34px] leading-none sm:text-[44px]">{busy ? "Saving" : captured ? "Save farmer and plot" : "Save farmer"}</span>
            {!captured && <Label>No plot yet. Map it later.</Label>}
          </button>
        )}
      </section>
    </form>
  );
}
