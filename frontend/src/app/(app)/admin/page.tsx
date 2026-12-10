"use client";

import { note } from "@/components/notes";
import clsx from "clsx";
import Link from "next/link";
import { useCallback, useRef, useState, type ButtonHTMLAttributes, type ReactNode, type Ref } from "react";
import { useSession } from "@/components/app-shell";
import { shake } from "@/components/feedback";
import { Hub, Label, StateTag } from "@/components/hub";
import { Hold, NoConnection, Unknown, isOffline } from "@/components/states";
import { Button, Chips, Field, Input, Select } from "@/components/ui";
import { useLoad } from "@/lib/hooks";
import { api, ApiError } from "@/lib/api";
import { normalizeUgPhone } from "@/lib/phone";
import { hubFor } from "@/lib/session";
import type { Role } from "@/lib/types";

interface User { id: string; full_name: string; phone_e164?: string; role: Role; is_active: boolean }
interface Center { id: string; name: string; district: string; buying_days: string[]; scale_verified_on: string | null }

const ROLE_LABEL: Record<Role, string> = {
  org_admin: "Admin", exporter_manager: "Exporter manager", mill_manager: "Mill or station manager",
  buying_agent: "Buying agent", agronomist: "Agronomist",
};

type Coffee = "kiboko" | "faq" | "arabica_parchment";
const COFFEE_LABEL: Record<Coffee, string> = { kiboko: "Kiboko", faq: "FAQ", arabica_parchment: "Arabica parchment" };

/** The centre panel shows one section at a time. The side panels choose which. */
type View = "people" | "add" | "centres" | "prices";
const TITLE: Record<View, string> = {
  people: "People", add: "Add a person", centres: "Collection centres", prices: "Public price board",
};

const errText = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Try again.");

const big = "text-[30px] leading-[1.05] sm:text-[38px]";
const figure = "num !font-mono text-[21px] font-medium tracking-tight sm:text-[28px]";

/**
 * A side panel that can be pressed. The title stays a real h2 and the button inside it is
 * stretched over the whole panel, because a heading cannot sit inside a button.
 * The arrow is the same drawing the hub gives to a link panel.
 */
function Side({
  label, titleClass = big, note, end = false, priority = false, dim = false, current = false, busy = false, holder, children, ...button
}: {
  label: string;
  titleClass?: string;
  note?: ReactNode;
  end?: boolean;
  priority?: boolean;
  /** A question is open in the centre, so this panel steps back and cannot be pressed. */
  dim?: boolean;
  /** This panel's section is the one in the centre now. */
  current?: boolean;
  /** The press is being worked on. The panel keeps its look and its focus, and a second press does nothing. */
  busy?: boolean;
  /** The whole panel, for the shake when its press is refused. */
  holder?: Ref<HTMLDivElement>;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <div
      ref={holder}
      className={clsx(
        "panel",
        priority && "panel-priority",
        !dim && !busy && (priority ? "hover:bg-primary-hover" : "hover:bg-accent"),
        busy && "cursor-wait",
        end && "items-end text-right",
        dim && "opacity-30",
        // The focus line is drawn inside the panel edge, so the rounded corner cannot hide it.
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-8 has-[:focus-visible]:outline-ring",
      )}
    >
      <Label>{label}</Label>
      <h2 className={titleClass}>
        <button
          type="button" {...button} disabled={dim} aria-current={current ? "true" : undefined}
          aria-disabled={busy || undefined} aria-busy={busy || undefined}
          className={clsx(
            "after:absolute after:inset-0 focus-visible:outline-none",
            end ? "text-right" : "text-left",
            current && "underline decoration-proven decoration-2 underline-offset-8",
          )}
        >
          {children}
        </button>
      </h2>
      {note}
      <svg
        width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"
        className={clsx("panel-arrow pointer-events-none", end && "panel-arrow-end")}
      >
        <path d="M4 14L14 4M6 4h8v8" />
      </svg>
    </div>
  );
}

/**
 * Organization setup: who can sign in, the collection centres, and the indicative prices
 * on the public board. One page: the chosen section in the centre, four panels around it.
 * This is a working screen, so nothing moves.
 */
export default function AdminPage() {
  const session = useSession();
  // Null means the server has not answered yet. It must never read as an empty list.
  const [users, setUsers] = useState<User[] | null>(null);
  const [centers, setCenters] = useState<Center[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // True when the last request never reached the server. That is a lost connection, not a refusal.
  const [offline, setOffline] = useState(false);
  const [view, setView] = useState<View>("people");
  const [asking, setAsking] = useState<User | null>(null);
  const [notice, setNotice] = useState("");
  const titleRef = useRef<HTMLHeadingElement>(null);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<Role>("buying_agent");
  const [inviteErrors, setInviteErrors] = useState<{ uname?: string; uphone?: string }>({});
  const [inviteFail, setInviteFail] = useState("");
  // The save never reached the server, so the person may or may not have been added.
  const [inviteCut, setInviteCut] = useState(false);

  const [type, setType] = useState<Coffee>("kiboko");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [source, setSource] = useState("MAAIF");
  const [priceErrors, setPriceErrors] = useState<{ pmin?: string; pmax?: string }>({});
  const [priceFail, setPriceFail] = useState("");
  // The same for the price board: with no answer, the figures may or may not be published.
  const [priceCut, setPriceCut] = useState(false);

  // The form being saved, so the ink panel says so and a second press sends nothing.
  const [saving, setSaving] = useState<"invite" | "price" | null>(null);
  // A ref, not state: a second press in the same frame must see the lock before React re-renders.
  const sending = useRef(false);
  // The ink panel. It shakes once when the save it was pressed for is refused.
  const actionPanel = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const [u, c] = await Promise.all([api<User[]>("/v1/admin/users"), api<Center[]>("/v1/admin/centers")]);
      setUsers(u); setCenters(c); setError(null); setOffline(false);
    } catch (e) { setError(errText(e)); setOffline(isOffline(e)); }
  }, []);
  useLoad(load);

  if (session && session.role !== "org_admin") {
    return (
      <div className="full flex min-h-0 flex-1 flex-col justify-center p-4 sm:p-7">
        <title>Admin | Mwanyi Ai</title>
        <div className="panel panel-refused mx-auto w-full max-w-xl !flex-none gap-3">
          <Label>Admin</Label>
          <h1 className="text-[32px] leading-[1.05] sm:text-[40px]">This screen is for the admin</h1>
          <p role="status" className="font-medium">Only an organization admin can open this screen. Ask your admin to make the change for you.</p>
          <Link href={hubFor(session.role)} className="inline-flex min-h-11 items-center self-start font-medium underline underline-offset-4 hover:no-underline">
            Go to your home screen
          </Link>
        </div>
      </div>
    );
  }

  /** Puts the keyboard and the screen reader on the title of the section that just arrived. */
  const focusTitle = () => requestAnimationFrame(() => titleRef.current?.focus());

  function go(v: View) {
    setView(v); setNotice("");
    // The add form puts the cursor in its first field by itself.
    if (v !== "add") focusTitle();
  }

  async function setActive(u: User, active: boolean) {
    setNotice("");
    try {
      await api(`/v1/admin/users/${u.id}`, { method: "PATCH", json: { is_active: active } });
      await load();
      note(active ? `${u.full_name} can sign in again.` : `${u.full_name} can no longer sign in.`);
    } catch (e) { setError(errText(e)); setOffline(isOffline(e)); }
  }

  function closeAsk() { setAsking(null); focusTitle(); }

  async function invite() {
    if (sending.current) return;
    setNotice(""); setInviteFail(""); setInviteCut(false);
    const p = normalizeUgPhone(phone);
    const errs: typeof inviteErrors = {};
    if (name.trim().length < 3) errs.uname = "Enter the person's full name.";
    if (!p) errs.uphone = "Enter a Ugandan mobile number.";
    setInviteErrors(errs);
    const first = errs.uname ? "uname" : errs.uphone ? "uphone" : null;
    if (first) {
      // Put the admin on the first field that needs fixing. The save was refused, so its panel shakes once.
      requestAnimationFrame(() => document.getElementById(first)?.focus());
      shake(actionPanel.current);
      return;
    }
    sending.current = true;
    setSaving("invite");
    try {
      const added = name.trim();
      await api("/v1/admin/users", { method: "POST", json: { full_name: added, phone_e164: p, role } });
      setName(""); setPhone("");
      void load();
      // Back to the list, where the new person appears.
      setView("people"); note(`${added} added.`); focusTitle();
    } catch (err) {
      // A lost connection is not a refusal, so nothing shakes.
      if (isOffline(err)) setInviteCut(true);
      else { setInviteFail(errText(err)); shake(actionPanel.current); }
    } finally {
      sending.current = false;
      setSaving(null);
    }
  }

  async function publish() {
    if (sending.current) return;
    setNotice(""); setPriceFail(""); setPriceCut(false);
    const lo = Number(min), hi = Number(max);
    const errs: typeof priceErrors = {};
    if (!(lo > 0)) errs.pmin = "Enter the lower price.";
    if (!(hi > 0)) errs.pmax = "Enter the upper price.";
    // Kept short, because the message sits under a narrow field on a phone.
    else if (lo > 0 && hi < lo) errs.pmax = "Below the lower price.";
    setPriceErrors(errs);
    const first = errs.pmin ? "pmin" : errs.pmax ? "pmax" : null;
    if (first) {
      requestAnimationFrame(() => document.getElementById(first)?.focus());
      shake(actionPanel.current);
      return;
    }
    sending.current = true;
    setSaving("price");
    try {
      await api("/v1/admin/price-board", { method: "POST", json: { coffee_type: type, price_min_ugx_per_kg: lo, price_max_ugx_per_kg: hi, source: source.trim() || "MAAIF" } });
      note("Published for today."); setMin(""); setMax("");
    } catch (err) {
      if (isOffline(err)) setPriceCut(true);
      else { setPriceFail(errText(err)); shake(actionPanel.current); }
    } finally {
      sending.current = false;
      setSaving(null);
    }
  }

  /** Marks a field as wrong and points the screen reader at its message. */
  const bad = (id: string, message?: string) => (message ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {});
  const marked = (n: number) => (n === 1 ? "1 field needs fixing. It is marked." : `${n} fields need fixing. They are marked.`);
  const inviteMarked = Object.keys(inviteErrors).length;
  const priceMarked = Object.keys(priceErrors).length;

  // Every figure on the side panels is counted from what the server sent.
  const active = users?.filter((u) => u.is_active).length;
  const off = users ? users.length - (active ?? 0) : 0;
  const unverified = centers?.filter((c) => !c.scale_verified_on).length ?? 0;
  const dim = asking !== null;
  // The server has not answered yet. Until it does, blocks hold the place of every figure and no words are half-written.
  const loading = !users && !error;
  // No connection: the read never reached the server. It is said as a quiet note, never as a refusal.
  const cut = !!error && offline;
  // A holding block keeps the place of a figure that has not arrived, so nothing false is shown.
  const holding = <span aria-hidden="true" className="h-7 w-24 bg-muted-foreground/20" />;
  // Under a figure that never arrived: a block while it loads, a plain reason when there is no connection.
  const missing = loading ? holding : cut ? <span className="text-muted-foreground">Needs a connection</span> : null;

  // The ink panel is always the one thing to do: open the form, or save the form that is open.
  const action =
    view === "add" ? { label: "When the form is right", title: saving === "invite" ? "Saving" : "Save this person", form: "invite" }
    : view === "prices" ? { label: "Shown on the public board", title: saving === "price" ? "Publishing" : "Publish for today", form: "price" }
    : { label: "Someone new", title: "Add a person", form: undefined };

  return (
    // On a phone the centre takes three parts in five, so a whole form fits and a list shows several rows.
    <Hub>
      <title>Admin | Mwanyi Ai</title>

      {/* One element for every state, so the status line below is never rebuilt and is always heard. */}
      <div className={clsx("panel hub-c gap-3", asking ? "panel-priority justify-center" : "!justify-start")}>
        {asking ? (
          // The question takes the centre and the rest dims. The safe choice is the button.
          <div
            role="group" aria-labelledby="ask-title"
            className="flex w-full flex-col items-center gap-5 text-center"
            onKeyDown={(e) => { if (e.key === "Escape") closeAsk(); }}
          >
            <Label>Before you take access away</Label>
            <h1 id="ask-title" className="text-[32px] leading-[1.05] sm:text-[40px]">Stop {asking.full_name} signing in?</h1>
            <p>They will not be able to sign in. You can give access back from the people list.</p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button" autoFocus
                className="inline-flex min-h-12 items-center rounded-md bg-primary-foreground px-6 font-semibold text-primary"
                onClick={closeAsk}
              >
                Keep access
              </button>
              <button
                type="button" className="min-h-12 px-2 underline underline-offset-4 hover:no-underline"
                onClick={() => { const u = asking; closeAsk(); void setActive(u, false); }}
              >
                Deactivate
              </button>
            </div>
          </div>
        ) : (
          <div className="flex w-full flex-col gap-1">
            <Label>Admin</Label>
            <h1 ref={titleRef} tabIndex={-1} className="text-[36px] leading-none outline-none sm:text-[48px]">{TITLE[view]}</h1>
          </div>
        )}

        {!asking && error && !cut && (
          <div role="alert" className="panel panel-refused w-full !flex-none gap-2 !p-3 font-medium">
            <p>{error}</p>
            {!users && <Button className="self-start" onClick={() => void load()}>Load the people again</Button>}
          </div>
        )}

        {!asking && cut && (
          // A lost connection is not a refusal. With nothing read yet the note always offers Try again.
          // Once the lists are here, a form has its own save to press again, so only the lists offer the button.
          <NoConnection
            alert={!!users} onRetry={!users || view === "people" || view === "centres" ? load : undefined}
            // Once a list is on the page, the button reads it again. It does not repeat the change that got no answer.
            retryLabel={users ? "Read the list again" : undefined}
          >
            {users
              ? "The server could not be reached, so the last change is not confirmed. Read the list again when the connection is back, before you repeat it."
              : "People, centres and prices are kept on the server, so they cannot be shown or changed now. Farmers and every record saved on this phone still open."}
          </NoConnection>
        )}

        {!asking && view === "people" && !users && !error && (
          // Holding blocks keep the list's place until the server answers.
          <div aria-hidden="true" className="flex w-full flex-col gap-px">
            <div className="h-14 bg-muted-foreground/20" /><div className="h-14 bg-muted-foreground/20" /><div className="h-14 bg-muted-foreground/20" />
          </div>
        )}

        {!asking && view === "people" && users && (
          // The list scrolls inside the panel, never the page.
          <div role="region" aria-label="People list" tabIndex={0} className="min-h-0 w-full flex-1 overflow-auto border-t border-border">
            <ul className="flex flex-col">
              {users.map((u) => (
                <li key={u.id} className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-border py-2.5">
                  <div className="min-w-0">
                    <p className="font-semibold">{u.full_name}{u.id === session?.userId && <span className="font-normal">, you</span>}</p>
                    <p className="text-sm">
                      {ROLE_LABEL[u.role]}
                      {u.phone_e164 && <>, <span className="num font-mono">{u.phone_e164}</span></>}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    {u.is_active ? <StateTag state="neutral">Active</StateTag> : <StateTag state="refused">Access off</StateTag>}
                    {/* An admin cannot lock themselves out, so their own row has no action. */}
                    {u.id !== session?.userId && (u.is_active ? (
                      // Taking access away asks first, so it is a plain link and never a filled button.
                      <button
                        type="button" aria-label={`Deactivate ${u.full_name}`}
                        className="min-h-11 px-1 underline underline-offset-4 hover:no-underline"
                        onClick={() => { setNotice(""); setAsking(u); }}
                      >
                        Deactivate
                      </button>
                    ) : (
                      <Button aria-label={`Reactivate ${u.full_name}`} onClick={() => void setActive(u, true)}>Reactivate</Button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {!asking && view === "add" && (
          // A form is not a long list, so it never scrolls. Name and number share a row so it fits a phone.
          // The way back without saving is the People panel beside it.
          <form
            id="invite" noValidate aria-label="Add a person"
            className="flex w-full flex-col gap-3"
            onSubmit={(e) => { e.preventDefault(); void invite(); }}
          >
            <div className="grid w-full grid-cols-2 gap-3">
              <Field label="Full name" htmlFor="uname" error={inviteErrors.uname}>
                <Input id="uname" autoFocus autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} {...bad("uname", inviteErrors.uname)} />
              </Field>
              <Field label="Mobile number" htmlFor="uphone" error={inviteErrors.uphone}>
                <Input id="uphone" type="tel" autoComplete="off" className="num font-mono" value={phone} onChange={(e) => setPhone(e.target.value)} {...bad("uphone", inviteErrors.uphone)} />
              </Field>
            </div>
            {/* Five roles are one too many for chips, so this stays the phone's own picker. */}
            <Field label="Role" htmlFor="urole">
              <Select id="urole" value={role} onChange={(e) => setRole(e.target.value as Role)}>
                {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            {(inviteMarked > 0 || inviteFail) && (
              // The save panel shakes when this appears, so this message stands still and only one thing moves.
              <p role="alert" className="panel panel-refused still !flex-none !p-3 font-medium">{inviteFail || marked(inviteMarked)}</p>
            )}
            {inviteCut && (
              <NoConnection alert>
                The server could not be reached, so this person is not confirmed. When the connection is back, look at the people list before you save again.
              </NoConnection>
            )}
          </form>
        )}

        {!asking && view === "centres" && !centers && !error && (
          <div aria-hidden="true" className="flex w-full flex-col gap-px">
            <div className="h-14 bg-muted-foreground/20" /><div className="h-14 bg-muted-foreground/20" />
          </div>
        )}

        {!asking && view === "centres" && centers && (centers.length === 0 ? (
          <p>No collection centres yet. This build cannot add one from this screen.</p>
        ) : (
          <div role="region" aria-label="Collection centre list" tabIndex={0} className="min-h-0 w-full flex-1 overflow-auto border-t border-border">
            <ul className="flex flex-col">
              {centers.map((c) => (
                <li key={c.id} className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-border py-2.5">
                  <div className="min-w-0">
                    <p><span className="font-semibold">{c.name}</span>, {c.district}</p>
                    {c.buying_days.length > 0 && <p className="text-sm">Buys on {c.buying_days.join(", ")}</p>}
                  </div>
                  {c.scale_verified_on
                    ? <StateTag state="proven">Scale verified <span className="num">{c.scale_verified_on}</span></StateTag>
                    : <StateTag state="waiting">Scale not verified</StateTag>}
                </li>
              ))}
            </ul>
          </div>
        ))}

        {!asking && view === "prices" && (
          <form
            id="price" noValidate aria-label="Public price board"
            className="flex w-full flex-col gap-3"
            onSubmit={(e) => { e.preventDefault(); void publish(); }}
          >
            {/* The form never scrolls, so the explaining lines are left out on a phone, where there is no room for them. */}
            <p className="max-sm:hidden">Enter the published indicative figures and name the source. Farmers see this without signing in.</p>
            <div className="flex flex-col gap-1">
              <Label className="max-sm:hidden">Coffee</Label>
              <Chips label="Coffee" value={type} options={COFFEE_LABEL} onChange={setType} />
              <p className="text-sm text-muted-foreground max-sm:hidden">Kiboko is cherry dried whole. FAQ means fair average quality.</p>
            </div>
            {/* One row for the two prices and the source. The unit is said once above the row, and again in each field's spoken name. */}
            <div className="flex flex-col gap-1">
              <Label>UGX per kg, and who published it</Label>
              <div className="grid w-full grid-cols-3 gap-3">
                <Field label="From" htmlFor="pmin" error={priceErrors.pmin}>
                  <Input id="pmin" aria-label="From, UGX per kg" inputMode="numeric" className="num font-mono" value={min} onChange={(e) => setMin(e.target.value)} {...bad("pmin", priceErrors.pmin)} />
                </Field>
                <Field label="To" htmlFor="pmax" error={priceErrors.pmax}>
                  <Input id="pmax" aria-label="To, UGX per kg" inputMode="numeric" className="num font-mono" value={max} onChange={(e) => setMax(e.target.value)} {...bad("pmax", priceErrors.pmax)} />
                </Field>
                <Field label="Source" htmlFor="psrc">
                  <Input id="psrc" aria-label="Source, who published these figures" value={source} onChange={(e) => setSource(e.target.value)} />
                </Field>
              </div>
            </div>
            {(priceMarked > 0 || priceFail) && (
              <p role="alert" className="panel panel-refused still !flex-none !p-3 font-medium">{priceFail || marked(priceMarked)}</p>
            )}
            {priceCut && (
              <NoConnection alert>
                The server could not be reached, so these prices are not confirmed. When the connection is back, look at the price board, then publish again if they are missing.
              </NoConnection>
            )}
          </form>
        )}

        {/* Always on the page, so a screen reader hears each change as it happens. */}
        <p role="status" className={clsx("font-medium", (asking || !notice) && "sr-only")}>{notice || (loading ? "Loading" : cut && !users ? "No connection." : "")}</p>
      </div>

      {/* A new key makes a new button, so the press that opens a form can never also submit it.
          The key follows the form, not the words, so the button keeps its focus while it says "Saving". */}
      <Side
        key={action.form ?? "open"} priority dim={dim} label={action.label} holder={actionPanel} busy={!!saving}
        {...(action.form ? { type: "submit" as const, form: action.form } : { onClick: () => go("add") })}
      >
        {action.title}
      </Side>

      {/* While the add form is open this panel is the way back, so its label says so. */}
      <Side
        end dim={dim} current={view === "people"} label={view === "add" ? "Back without saving" : "People"} titleClass={figure}
        onClick={() => go("people")}
        note={!users ? missing : off > 0
          ? <StateTag state="refused"><span className="num">{off}</span> access off</StateTag>
          : <span className="text-muted-foreground">Nobody is switched off</span>}
      >
        {/* No half sentence while the count is on its way: a block holds the whole line, and a failed read is a dash alone. */}
        {users ? <><span className="num">{active}</span> can sign in</>
          : loading ? <Hold className="w-36" say="People, loading" />
          : <Unknown say="People, count not known" />}
      </Side>

      <Side
        dim={dim} current={view === "centres"} label="Collection centres" titleClass={figure}
        onClick={() => go("centres")}
        // The tag shares its line with the arrow and the panel number, so the words are short.
        // The full wording is in the centre list, and is still read out here.
        note={!centers ? missing : unverified > 0
          ? <StateTag state="waiting"><span className="num">{unverified}</span> pending<span className="sr-only">, scale not verified</span></StateTag>
          : centers.length > 0 ? <StateTag state="proven">Verified<span className="sr-only">, all scales</span></StateTag>
          : <span className="text-muted-foreground">None yet</span>}
      >
        {centers ? <><span className="num">{centers.length}</span> {centers.length === 1 ? "centre" : "centres"}</>
          : loading ? <Hold className="w-32" say="Collection centres, loading" />
          : <Unknown say="Collection centres, count not known" />}
      </Side>

      <Side end dim={dim} current={view === "prices"} label="Farmers see this" onClick={() => go("prices")}>
        Price board
      </Side>
    </Hub>
  );
}
