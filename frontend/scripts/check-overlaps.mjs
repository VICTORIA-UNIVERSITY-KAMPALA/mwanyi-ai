// Opens every signed-in page at phone, tablet and computer sizes and fails if anything overlaps.
//
//   npm run dev:web            (in another terminal)
//   npm run check:overlaps     (or: node scripts/check-overlaps.mjs http://localhost:3000)
//
// Uses the Chrome already installed on the computer (playwright-core, no browser download). It signs in with a
// demo session written to localStorage, so it needs no server and sends nothing. What it checks, on each page:
//   1. Nothing on the page sits under the top chip.
//   2. With the page scrolled to its foot, nothing sits under the dock.
//   3. Every photo stays inside the panel it belongs to.
//   4. No two buttons, links or fields lie on top of each other.
// Born from the 10 Dec 2026 phone screenshots: title under the chip, photos out of their panels, the
// Assistant's down-arrow on a message's time.

import { chromium } from "playwright-core";

const BASE = process.argv[2] ?? "http://localhost:3000";
const SIZES = [
  [360, 780], [375, 812], [414, 896], [768, 1024], [1024, 768], [1280, 800], [1440, 900],
];
const ROLES = {
  buying_agent: ["/field", "/intake", "/farmers", "/planting", "/market-board", "/settings"],
  org_admin: ["/dashboard", "/lots", "/farmers", "/admin", "/settings"],
};

function session(role) {
  return JSON.stringify({
    token: "demo", userId: "u-check", orgId: "o-check", orgName: "Masaka Centre", orgPrefix: "MSK",
    fullName: "Check User", role, lang: "en", expiresAt: "2099-12-31T00:00:00Z",
  });
}

// Runs in the page. Returns a list of plain-language problems.
function findClashes() {
  const problems = [];
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05
      && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  };
  const overlap = (a, b) => {
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return w > 2 && h > 2 ? Math.round(w * h) : 0;
  };
  const name = (el) => {
    const t = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("alt") || "").trim().replace(/\s+/g, " ");
    return `<${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.split(" ")[0] : ""}> "${t.slice(0, 40)}"`;
  };
  const main = document.querySelector("#main");
  if (!main) return ["no #main on the page"];
  const content = [...main.querySelectorAll("h1, h2, h3, p, a, button, input, textarea, select, img, label, [role=radiogroup], li")]
    .filter((el) => !el.closest("dialog, .passing-note") && vis(el));

  // 1. Under the top chip.
  const chip = document.querySelector(".top-chip");
  if (chip && vis(chip)) {
    const c = chip.getBoundingClientRect();
    for (const el of content) {
      const a = overlap(c, el.getBoundingClientRect());
      if (a > 0) problems.push(`top chip covers ${name(el)} (${a} px²)`);
    }
  }
  // 2. Under the dock, with the page at its foot (main scrolled to the end before this runs).
  const dock = document.querySelector(".dock");
  if (dock && vis(dock)) {
    const d = dock.getBoundingClientRect();
    for (const el of content) {
      const a = overlap(d, el.getBoundingClientRect());
      if (a > 0) problems.push(`dock covers ${name(el)} (${a} px²)`);
    }
  }
  // 3. Photos inside their panel.
  for (const img of main.querySelectorAll(".panel img")) {
    if (!vis(img)) continue;
    const p = img.closest(".panel").getBoundingClientRect();
    const i = img.getBoundingClientRect();
    if (i.top < p.top - 1 || i.bottom > p.bottom + 1 || i.left < p.left - 1 || i.right > p.right + 1) {
      problems.push(`photo ${name(img)} stands outside its panel`);
    }
  }
  // 4. Controls on top of each other (one inside the other is fine).
  const controls = content.filter((el) => el.matches("a, button, input, textarea, select"));
  for (let i = 0; i < controls.length; i++) {
    for (let j = i + 1; j < controls.length; j++) {
      const a = controls[i], b = controls[j];
      if (a.contains(b) || b.contains(a)) continue;
      const o = overlap(a.getBoundingClientRect(), b.getBoundingClientRect());
      if (o > 16) problems.push(`${name(a)} and ${name(b)} overlap (${o} px²)`);
    }
  }
  return problems;
}

const browser = await chromium.launch({ channel: "chrome", headless: true });

// First, prove the check can see: plant a clash (the page title pushed up under the top chip) and require it
// to be reported. "No clashes" from a check that cannot see would be the one answer nobody questions.
{
  const page = await browser.newPage({ viewport: { width: 360, height: 780 } });
  await page.goto(`${BASE}/login`);
  await page.evaluate((s) => {
    localStorage.setItem("mwanyi.session", s);
    localStorage.setItem("mwanyi.unlockedAt", String(Date.now()));
  }, session("buying_agent"));
  await page.goto(`${BASE}/farmers`, { waitUntil: "networkidle" }).catch(() => {});
  await page.waitForSelector(".dock", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  // Move the title onto the chip by their measured positions; the frame is scaled, so CSS offsets would miss.
  await page.evaluate(() => {
    const h = document.querySelector("#main h1"), c = document.querySelector(".top-chip");
    if (!h || !c) return;
    const hr = h.getBoundingClientRect(), cr = c.getBoundingClientRect();
    const k = hr.width / h.offsetWidth || 1; // layout px per screen px under the frame's zoom
    h.style.translate = `${(cr.left - hr.left) / k}px ${(cr.top - hr.top) / k}px`;
  });
  const planted = await page.evaluate(findClashes);
  await page.close();
  if (!planted.some((p) => p.startsWith("top chip covers"))) {
    console.log("CHECK IS BLIND: a planted clash under the top chip was not reported. Is the dev server running and signed in?");
    console.log(planted);
    await browser.close();
    process.exit(2);
  }
}

let failures = 0;
for (const [role, routes] of Object.entries(ROLES)) {
  for (const [w, h] of SIZES) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.goto(`${BASE}/login`);
    await page.evaluate((s) => {
      localStorage.setItem("mwanyi.session", s);
      localStorage.setItem("mwanyi.unlockedAt", String(Date.now()));
    }, session(role));
    for (const route of routes) {
      await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" }).catch(() => {});
      await page.waitForSelector(".dock", { timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(1200); // the splash veil and first arrivals settle
      const top = await page.evaluate(findClashes);
      await page.evaluate(() => {
        const m = document.querySelector("#main");
        if (m) m.scrollTop = m.scrollHeight;
        for (const el of document.querySelectorAll("#main *")) if (el.scrollHeight > el.clientHeight + 4 && getComputedStyle(el).overflowY !== "visible") el.scrollTop = el.scrollHeight;
      });
      await page.waitForTimeout(300);
      // At the foot only the dock is asked about; the chip may cover what has scrolled up under it.
      const foot = (await page.evaluate(findClashes)).filter((p) => p.startsWith("dock covers"));
      const all = [...new Set([...top.filter((p) => !p.startsWith("dock covers")), ...foot])];
      if (all.length) {
        failures += all.length;
        console.log(`\n${route}  ${w}x${h}  (${role})`);
        for (const p of all) console.log(`  - ${p}`);
      }
    }
    await page.close();
  }
}
await browser.close();
console.log(failures ? `\n${failures} clash(es) found.` : "No clashes on any page at any size.");
process.exit(failures ? 1 : 0);
