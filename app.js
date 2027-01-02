// Vibez HQ page. Your numbers live in this browser (localStorage); on the PC also in a backup file (via server.mjs); the phone app syncs by file.
// Newer copy wins on open. Nothing is loaded from or sent to the web.
(function () {
  "use strict";
  const L = window.DPL, $ = (id) => document.getElementById(id);
  const KEY = "debtPlanner.v1";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n) => (n < 0 ? "−$" : "$") + Math.round(Math.abs(n)).toLocaleString("en-US");
  const money2 = (n) => "$" + (Math.round(n * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmt = (d) => d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  const fmtYm = (k) => k == null ? "–" : L.fromYm(k).toLocaleDateString("en-US", { month: "short", year: "numeric" });
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pos = (v) => { const n = L.num(v); return Number.isFinite(n) && n >= 0 ? n : NaN; };

  // "Today" in Central time.
  function todayCT() { const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); return L.parseYmd(p); }
  const ctTime = (ms) => new Date(ms).toLocaleTimeString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" }) + " CT";

  // fixed ids so the PC and the phone start with the SAME default categories (no doubles after the first sync)
  const DEFAULT_CATS = () => [["defgroceries", "Groceries"], ["deffooddelivery", "Food delivery", true], ["defgas", "Gas"], ["defshopping", "Shopping"], ["deffun01", "Fun"]].map(([id, name, food]) => ({ id, name, limit: "", food: !!food }));
  const blank = () => ({ v: 1, savedAt: 0, bills: [], pay: { sched: "biweekly", amount: "", next: "" }, cats: DEFAULT_CATS(), spend: [], subs: [], pays: [], reads: [], habits: [], hdone: [], plan27: [], payouts: [], taxset: [], gticks: [],
    foodTarget: "", extra: 0, plan: "", pin: "", goal: "2027-12", targets: {}, paid: {}, planStart: null });
  // Accept a saved copy, filling anything missing (belt and braces; the CSP already blocks scripts): only known
  // types/marks, only ids shaped like uid(), whole-number days, so nothing odd from a file ever reaches innerHTML.
  const ID = /^[a-z0-9]{6,24}$/, okId = (x) => typeof x === "string" && ID.test(x);
  const day = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= 31 ? n : null; };
  // sync stamps: when each row/setting last changed, and when rows were deleted; numbers only, known keys only
  const FU = /^(pay|goal|extra|plan|pin|foodTarget|planStart|t:[a-z0-9]{6,24}|p:\d{4}-\d{2})$/;
  const times = (m, ok) => { const out = {}; if (m && typeof m === "object" && !Array.isArray(m)) for (const [k, v] of Object.entries(m)) if (ok(k) && Number.isFinite(v)) out[k] = v; return out; };
  function clean(o) {
    const b = blank(); if (!o || o.v !== 1) return b;
    const arr = (x) => Array.isArray(x) ? x.filter((y) => y && typeof y === "object" && !Array.isArray(y) && okId(y.id)).map((y) => { if (y.u !== undefined && !Number.isFinite(y.u)) { const { u, ...r } = y; return r; } return y; }) : [];
    const int = (v, lo, hi) => { const n = Number(v); return Number.isInteger(n) && n >= lo && n <= hi ? n : null; };
    const bills = arr(o.bills).filter((x) => (x.type === "debt" || x.type === "fixed" || x.type === "plan") && day(x.due) != null).map((x) => {
      const y = { ...x, due: day(x.due), name: String(x.name ?? "") };
      if (!L.okPattern(y.pattern)) { delete y.pattern; delete y.patStart; } else if (L.parseYm(y.patStart) == null) y.patStart = "";
      // one-time (a fixed bill with its date) and split payments; typed parts never mix with by-month amounts
      if (y.once !== undefined) { const od = y.type === "fixed" && L.parseYmd(y.once); if (od) { y.due = od.getDate(); delete y.split; delete y.pattern; delete y.patStart; } else delete y.once; }
      if (y.split !== undefined && (y.type === "plan" || !L.okSplit(y.split) || (y.split.parts && y.pattern))) delete y.split;
      else if (y.split) y.split = y.split.parts ? { n: y.split.n, parts: y.split.parts.map((p) => ({ amt: Math.round(p.amt * 100) / 100, day: p.day })) } : { n: y.split.n };
      if (y.intAmt !== undefined && !(Number.isFinite(y.intAmt) && y.intAmt >= 0)) y.intAmt = "";
      if (y.type === "plan") {
        y.provider = ["Klarna", "Afterpay", "Affirm", "Other"].includes(y.provider) ? y.provider : "Other";
        y.total = int(y.total, 1, 520) ?? 1; y.made = Math.min(int(y.made, 0, 520) ?? 0, y.total);
        y.sched = y.sched === "monthly" ? "monthly" : "biweekly"; y.next = L.parseYmd(y.next) ? y.next : ""; y.day0 = day(y.day0) ?? y.due;
      }
      return y; });
    const cats = arr(o.cats).map((x) => ({ ...x, name: String(x.name ?? ""), food: x.food === true }));
    const catIds = new Set(cats.map((c) => c.id));
    const spend = arr(o.spend).filter((x) => L.parseYmd(x.date)).map((x) => ({ ...x, cat: catIds.has(x.cat) ? x.cat : "", note: String(x.note ?? "") }));
    const subs = arr(o.subs).filter((x) => day(x.day) != null).map((x) => { const y = { ...x, day: day(x.day), name: String(x.name ?? ""), mark: x.mark === "keep" || x.mark === "cancel" ? x.mark : "" };
      if (y.bill === "yearly" && L.parseYmd(y.renew)) y.day = L.parseYmd(y.renew).getDate(); else { y.bill = "monthly"; delete y.renew; } return y; });
    for (const x of bills) if (!(Number.isFinite(x.balAt) && x.balAt > 0)) delete x.balAt;
    const billIds = new Set(bills.map((x) => x.id));
    const pays = arr(o.pays).filter((x) => billIds.has(x.bill) && L.parseYm(x.ym) != null && L.num(x.amt) > 0 && Number.isFinite(x.t))
      .map((x) => ({ id: x.id, ...(x.u !== undefined ? { u: x.u } : {}), bill: x.bill, ym: x.ym, amt: Math.round(L.num(x.amt) * 100) / 100, t: x.t }));
    // reads = days the 2027 Planner passage was marked read; one fixed id per day ("rd" + yyyymmdd), so PC + phone never double a day
    const reads = arr(o.reads).filter((x) => L.parseYmd(x.d) && x.id === "rd" + String(x.d).replace(/-/g, ""))
      .map((x) => ({ id: x.id, ...(x.u !== undefined ? { u: x.u } : {}), d: x.d }));
    // 2027 Planner, all typed by hand: habits (own picks), hdone = a habit marked on a day (fixed id per habit + day), plan27 = Top 3 / notes /
    // priorities / reviews, one fixed id per day (dy), week (wk + its Monday), month (mo), quarter (qt) and year (yr)
    const txt = (v, n) => String(v ?? "").slice(0, n), uk = (x) => (x.u !== undefined ? { u: x.u } : {});
    const habits = arr(o.habits).filter((x) => x.id.length <= 15).slice(0, 12).map((x) => ({ id: x.id, ...uk(x), name: txt(x.name, 60).trim() || "Habit", days: x.days === "weekdays" ? "weekdays" : "daily" }));
    const hIds = new Set(habits.map((h) => h.id));
    const hdone = arr(o.hdone).filter((x) => hIds.has(x.h) && L.parseYmd(x.d) && x.id === "x" + String(x.d).replace(/-/g, "") + x.h).map((x) => ({ id: x.id, ...uk(x), h: x.h, d: x.d }));
    const K27 = { day: [/^dy\d{8}$/, "top", 3, ["note"]], week: [/^wk\d{8}$/, "pri", 3, ["note"]], month: [/^mo\d{6}$/, "", 0, ["wins", "diff", "focus"]], qtr: [/^qt\d{4}q[1-4]$/, "pri", 5, []], book: [/^bkcurrent$/, "", 0, ["title", "page"]], year: [/^yr\d{4}$/, "goals", 5, ["why"]] };
    const sl = (a, n) => Array.from({ length: n }, (_, i) => { const x = Array.isArray(a) && a[i] && typeof a[i] === "object" ? a[i] : {}; return { t: txt(x.t, 140), done: x.done === true }; });
    const plan27 = arr(o.plan27).filter((x) => Object.hasOwn(K27, x.k) && K27[x.k][0].test(x.id)).map((x) => { const [, lk, n, tf] = K27[x.k], y = { id: x.id, ...uk(x), k: x.k };
      if (lk) y[lk] = sl(x[lk], n); for (const f of tf) y[f] = txt(x[f], 1500); return y; });
    // payouts (typed by hand): date, firm/account, amount, split to debt / evals / other; the debt part can lower one debt's balance.
    // That payment record ("pp" id) is rebuilt from the payout every time, so the payout is the one source of truth.
    const debtIds = new Set(bills.filter((x) => x.type === "debt").map((x) => x.id)), c2 = (v) => { const n = L.num(v); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
    const payouts = arr(o.payouts).filter((x) => /^po/.test(x.id) && L.parseYmd(x.date) && L.payoutOk(x)).map((x) => ({ id: x.id, ...uk(x), date: L.toYmd(L.parseYmd(x.date)),
      firm: txt(x.firm, 60).trim(), amt: c2(x.amt), debt: c2(x.debt), evals: c2(x.evals), me: c2(x.me), other: c2(x.other), bill: debtIds.has(x.bill) ? x.bill : "", lower: x.lower === true, pt: Number.isFinite(x.pt) && x.pt > 0 ? x.pt : 0 }));
    const pays2 = withPayoutPays(pays, payouts);
    // the user's own tax rate (one row, a list so an older copy can't drop it): rate 0-100 or "", on = "all" | "me"
    // guide step ticks: one row per ticked step, id made from game + step (PC and phone ticking the same step = the same row)
    const gticks = arr(o.gticks).filter((x) => /^gt[a-z0-9]{4,22}$/.test(x.id) && /^[a-z0-9-]{1,40}$/.test(String(x.g)) && /^[a-z0-9-]{1,40}$/.test(String(x.s)))
      .map((x) => ({ id: x.id, ...uk(x), g: x.g, s: x.s, t: Number.isFinite(x.t) ? x.t : 0 }));
    const taxset = arr(o.taxset).filter((x) => x.id === "taxset0001").slice(0, 1).map((x) => { const r = L.num(x.rate); return { id: x.id, ...uk(x), rate: Number.isFinite(r) && r > 0 && r <= 100 ? Math.round(r * 100) / 100 : "", on: x.on === "me" ? "me" : "all" }; });
    const targets = {}; if (o.targets && typeof o.targets === "object") for (const [k, v] of Object.entries(o.targets)) if (billIds.has(k) && L.parseYm(v) != null) targets[k] = v;
    const paid = {}; if (o.paid && typeof o.paid === "object") for (const [k, v] of Object.entries(o.paid)) if (/^\d{4}-\d{2}$/.test(k) && Array.isArray(v)) paid[k] = v.filter((x) => billIds.has(String(x).replace(/#[1-3]$/, "")));   // "id#2" = part 2 of a split bill
    const pay = { ...b.pay, ...(o.pay && typeof o.pay === "object" ? o.pay : {}) }; if (!L.PER_YEAR[pay.sched]) pay.sched = "biweekly"; if (!L.parseYmd(pay.next)) pay.next = "";
    return { ...b, ...(typeof o.pv === "string" && o.pv === DPS.partSig(o.paid) ? { pv: DPS.partSig(paid) } : {}), bills, cats, spend, subs, pays: pays2, reads, habits, hdone, plan27, payouts, taxset, gticks, pay, targets, paid,
      foodTarget: Number.isFinite(L.num(o.foodTarget)) ? L.num(o.foodTarget) : "", extra: Math.max(0, L.num(o.extra) || 0),
      plan: o.plan === "snowball" || o.plan === "avalanche" ? o.plan : "", pin: billIds.has(o.pin) ? o.pin : "",
      goal: L.parseYm(o.goal) != null ? o.goal : b.goal, planStart: Number.isInteger(o.planStart) ? o.planStart : null, savedAt: Number(o.savedAt) || 0,
      gone: times(o.gone, okId), fu: times(o.fu, (k) => FU.test(k)) };
  }
  function withPayoutPays(pays, payouts) {   // drop every "pp" record, then make one per payout that lowers a debt
    return [...pays.filter((p) => !L.payoutPay(p)), ...payouts.filter((p) => p.lower && p.bill && p.debt > 0 && p.pt > 0)
      .map((p) => ({ id: L.payoutPayId(p.id), ...(p.u !== undefined ? { u: p.u } : {}), bill: p.bill, ym: L.toYm(L.ym(L.parseYmd(p.date))), amt: p.debt, t: p.pt }))];
  }
  const hasData = (s) => s.bills.length || s.spend.length || s.subs.length || L.num(s.pay.amount) > 0 || s.cats.some((c) => L.num(c.limit) > 0) || s.cats.length !== 5;

  let S; try { S = clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch { S = blank(); }
  // PC = opened from the Desktop icon (local server, backup + sync automatic). Otherwise = the phone app (saved on the phone; Sync buttons).
  const PC = /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
  const snap = (o) => JSON.parse(JSON.stringify(o));
  let last = snap(S);   // the last saved copy: each save stamps only what changed since
  const keep = (o) => { S = clean(o); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} last = snap(S); };
  const syncedText = (r) => r && (r.fromB || r.both) ? " Synced from your other device: " + [r.fromB ? r.fromB + " new" : "", r.both ? r.both + " changed on both (newer kept)" : ""].filter(Boolean).join(", ") + "." : (r ? " Synced." : "");

  // ---------- saving ----------
  let bkTimer = null;
  const say = (t, bad) => { const b = $("backup"); b.textContent = t; b.classList.toggle("bad", !!bad); };
  function save() {
    S.savedAt = Math.max(Date.now(), S.savedAt + 1);
    S.pays = withPayoutPays(S.pays, S.payouts);
    S = clean(DPS.stamp(last, S, S.savedAt)); last = snap(S);
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { say("Not saved in this browser (storage full or blocked).", true); return; }
    if (PC) { clearTimeout(bkTimer); bkTimer = setTimeout(backup, 500); } else phoneSay();
  }
  const syncWarn = (j) => { if (j && j.syncError) say("Saved on this PC, but sync was skipped: " + (j.syncError === "SYNC_WOULD_EMPTY" ? "the sync file would have emptied your planner, so your numbers here were kept." : j.syncError === "SYNC_FILE_UNREADABLE" ? "the sync file couldn't be read (still downloading?), nothing changed. Try again in a minute." : j.syncError + "."), true); };
  async function backup() {
    try {
      const r = await fetch("/api/data", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(S) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok && j.saved) { keep(j.saved); renderAll(); say("Backed up on this PC " + ctTime(j.savedAt) + "." + syncedText(j.synced)); }
      else if (r.ok && j.ok) say("Backed up on this PC " + ctTime(j.savedAt) + ".");
      else if (r.status === 409 && j.saved) { keep(j.saved); renderAll(); say("A newer copy was on this PC, so it's shown now."); }
      else say("Backup not saved (" + (j.error || r.status) + "). Your numbers are still in this browser.", true);
      syncWarn(j);
    } catch { say("Backup not saved (open it with the Vibez HQ icon). Your numbers are still in this browser.", true); }
  }
  async function checkBackup() {
    try {
      const r = await fetch("/api/data"); const j = await r.json(); const b = j.saved ? clean(j.saved) : null;
      if (b && hasData(b) && b.savedAt > S.savedAt) { const was = !hasData(S); keep(b); renderAll(); say((was ? "Put back from the backup on this PC" : "Showing the newer copy from this PC") + " (saved " + ctTime(b.savedAt) + ")." + syncedText(j.synced)); }
      else if (hasData(S) && (!b || S.savedAt > b.savedAt)) backup();
      else if (b) say("Backed up on this PC " + ctTime(b.savedAt) + ".");
      else say("Nothing saved yet. Your numbers save here and on this PC as you type.");
      syncWarn(j);
    } catch { say("Backup not checked (open it with the Vibez HQ icon). Your numbers are still in this browser.", true); }
  }

  // ---------- helpers ----------
  // debts for the payoff math: debts (APR typed or estimated from interest; average amount if it changes by month)
  // + installment plans still running (0%, balance = payments left × amount, monthly cost = their payments per month)
  const debts = (pays = S.pays) => [
    ...S.bills.filter((b) => b.type === "debt").map((b) => ({ ...b, balance: L.effBalance(b, pays), apr: L.aprOf(b).apr, amount: L.avgAmount(b) })),
    ...S.bills.filter((b) => b.type === "plan" && L.planLeftN(b) > 0).map((b) => ({ ...b, balance: L.planLeft(b), apr: 0, amount: L.planMonthly(b), orig: (Number(b.total) || 0) * (L.num(b.amount) || 0) }))];
  const nowYm = () => L.ym(todayCT());
  const goalYm = () => L.parseYm(S.goal) ?? (2027 * 12 + 11);
  // per month: a yearly subscription counts as ÷12
  const subTotal = () => S.subs.reduce((t, x) => t + L.subMonthly(x), 0);
  const cancelTotal = () => S.subs.filter((x) => x.mark === "cancel").reduce((t, x) => t + L.subMonthly(x), 0);
  const monthKey = (d) => d.slice(0, 7);
  const spentIn = (catId, ymStr) => S.spend.filter((x) => (x.cat || "") === catId && monthKey(x.date) === ymStr).reduce((t, x) => t + (L.num(x.amount) || 0), 0);
  const foodCat = () => S.cats.find((c) => c.food);
  function foodAvg() {   // average of the last 3 full months that have food-delivery spending
    const c = foodCat(); if (!c) return 0; const n = nowYm(); const vals = [];
    for (let k = n - 1; k >= n - 3; k--) { const v = spentIn(c.id, L.toYm(k)); if (v > 0) vals.push(v); }
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  }
  const foodCut = () => { const t = pos(S.foodTarget); const a = foodAvg(); return Number.isFinite(t) && a > t ? a - t : 0; };
  const lvl = (spent, limit) => spent > limit ? "over" : spent >= 0.85 * limit ? "near" : "ok";
  function twoClick(btn, act) {   // no pop-up boxes: first click asks, second click does it
    if (btn.dataset.armed) { act(); return; }
    btn.dataset.armed = "1"; const t = btn.textContent; btn.textContent = "Sure?"; setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = t; } }, 3000);
  }
  const msg = (id, t, bad) => { const m = $(id); m.textContent = t || ""; m.classList.toggle("bad", !!bad); };

  // ---------- tabs (phones: the same tabs as one "Menu" picker) ----------
  function showTab(t) {
    $("tabs").classList.remove("open"); $("tabMore").setAttribute("aria-expanded", "false");
    document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.t === t));
    document.querySelectorAll("main > section").forEach((s) => s.classList.toggle("on", s.id === t));
    $("tabMenu").value = t;
    if (t === "guides") gdOpen(); else $("gdToast").hidden = true;
  }
  $("tabMenu").innerHTML = [...document.querySelectorAll("#tabs button[data-t]")].map((b) => `<option value="${b.dataset.t}">${esc(b.textContent)}</option>`).join("");
  $("tabs").addEventListener("click", (e) => { const t = e.target.dataset.t; if (t) { if (t !== "guides") window.scrollTo(0, 0); showTab(t); } });   // Guides scrolls itself to YOU ARE HERE
  $("tabMore").addEventListener("click", () => { const o = $("tabs").classList.toggle("open"); $("tabMore").setAttribute("aria-expanded", String(o)); });
  // PC: the menu sits under the header in the left column; keep it right under the header whatever the header holds
  { const fit = () => document.body.style.setProperty("--hh", document.querySelector("header").offsetHeight + "px"); new ResizeObserver(fit).observe(document.querySelector("header")); fit(); }
  $("tabMenu").addEventListener("change", (e) => { if (e.target.value !== "guides") window.scrollTo(0, 0); showTab(e.target.value); });

  // ---------- phones: every table reads as stacked cards (no sideways scrolling) ----------
  // Each cell gets its column name (data-label); the first text column is the card title, the first number column its key number,
  // cells that only hold buttons are the actions line. CSS (<=600 px) does the rest; on the PC the tables are unchanged.
  function cardify(root) {
    for (const tbl of root.querySelectorAll("table:not(.checkT):not(.gdrows)")) {   // guide step tables keep their 3 columns (fit at 390)
      const head = tbl.querySelector("tr th") ? [...tbl.querySelector("tr").children].map((th) => th.textContent.replace(/[▲▼]/g, "").trim()) : null;
      tbl.classList.add("cards");
      for (const tr of tbl.querySelectorAll("tr")) {
        if (tr.querySelector("th")) { tr.classList.add("head"); continue; }
        const tds = [...tr.children]; let title = -1, key = -1;
        tds.forEach((td, i) => {
          const h = head ? head[i] || "" : "", onlyBtns = td.querySelector("button") && !td.textContent.replace(/\s+/g, "").replace([...td.querySelectorAll("button")].map((b) => b.textContent.replace(/\s+/g, "")).join(""), "");
          td.classList.remove("c-title", "c-key", "c-act", "c-n");
          if (h && !onlyBtns) td.dataset.label = h; else delete td.dataset.label;
          if (onlyBtns) td.classList.add("c-act");
          else if (h === "#") td.classList.add("c-n");
          else if (title < 0 && !td.classList.contains("num") && (head || tds.length < 3 || i > 0)) { title = i; td.classList.add("c-title"); }
          else if (key < 0 && td.classList.contains("num")) { key = i; td.classList.add("c-key"); }
        });
        if (title < 0 && tds[0]) tds[0].classList.add("c-title");
      }
    }
  }
  new MutationObserver(() => cardify(document.querySelector("main"))).observe(document.querySelector("main"), { childList: true, subtree: true });

  // ---------- Month + Year dropdowns (Chrome's month box took a half-typed year: "December 0002") ----------
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function ymPick(attrs, value, y0, y1, label) {   // a saved year outside y0..y1 is still listed, so nothing is lost
    const k = L.parseYm(value), vy = k == null ? null : Math.floor(k / 12), vm = k == null ? null : (k % 12) + 1, ys = [];
    for (let y = Math.min(y0, vy ?? y0); y <= Math.max(y1, vy ?? y1); y++) ys.push(y);
    return `<span class="ymp" ${attrs}><select data-ymm aria-label="${esc(label)} month"><option value="">Month</option>${MON.map((n, i) => `<option value="${String(i + 1).padStart(2, "0")}"${vm === i + 1 ? " selected" : ""}>${n}</option>`).join("")}</select>` +
      `<select data-ymy aria-label="${esc(label)} year"><option value="">Year</option>${ys.map((y) => `<option${vy === y ? " selected" : ""}>${y}</option>`).join("")}</select></span>`;
  }
  // "YYYY-MM" when both are picked, "" when both are blank, null while only one is picked (wait for the other)
  const ymRead = (w) => { const m = w.querySelector("[data-ymm]").value, y = w.querySelector("[data-ymy]").value; return m && y ? y + "-" + m : m || y ? null : ""; };
  const thisYear = () => todayCT().getFullYear();
  const patPick = (v) => { $("patStartPick").innerHTML = ymPick('data-pat="1"', v, thisYear() - 1, thisYear() + 2, "First amount"); };

  // ---------- bills ----------
  // types: fixed | debt | plan (installment plan: Klarna, Afterpay, Affirm…). Fixed + debt may have amounts that change by month.
  let editId = null;
  const bf = $("billForm");
  const PROVIDERS = ["Klarna", "Afterpay", "Affirm", "Other"];
  const shortD = (d) => (d.getMonth() + 1) + "/" + d.getDate();
  const monName = (k) => L.fromYm(k).toLocaleDateString("en-US", { month: "short" });
  const isActivePlan = (b) => b.type === "plan" && L.planLeftN(b) > 0;
  function showDebtFields() {
    const t = bf.type.value, plan = t === "plan", once = t === "once", alt = !plan && !once && bf.alt.checked;
    document.querySelectorAll(".debtOnly").forEach((x) => x.hidden = t !== "debt");
    document.querySelectorAll(".planOnly").forEach((x) => x.hidden = !plan);
    document.querySelectorAll(".notPlan").forEach((x) => x.hidden = plan);
    document.querySelectorAll(".altOnly").forEach((x) => x.hidden = !alt);
    document.querySelectorAll(".notOnce").forEach((x) => { if (once) x.hidden = true; });
    document.querySelectorAll(".onceOnly").forEach((x) => x.hidden = !once);
    const sn = Number(bf.split.value) || 0;
    document.querySelectorAll(".splitOnly").forEach((x) => x.hidden = plan || once);
    document.querySelectorAll(".ownOnly").forEach((x) => x.hidden = plan || once || !sn || alt);   // own amounts don't mix with by-month amounts
    const own = !plan && !once && sn > 0 && !alt && bf.splitOwn.checked; $("partsBox").hidden = !own;
    $("partsBox").querySelectorAll(".prow").forEach((r) => r.hidden = Number(r.dataset.p) > sn);
    if (own) partsSum();
    bf.amount.closest("label").hidden = alt;
    $("amtLbl").textContent = plan ? "Each payment $" : t === "debt" ? "Minimum payment $" : "Amount $";
    if (once) bf.alt.checked = false;
    $("billSubmit").textContent = editId ? "Save changes" : plan ? "Add plan" : "Add bill";
  }
  bf.type.addEventListener("change", showDebtFields); bf.alt.addEventListener("change", showDebtFields);
  // split: "Set my own amounts + days" starts from the even split on this month's paydays (or the due day + 14)
  function partsFill() {
    const n = Number(bf.split.value) || 0, amt = pos(bf.amount.value), due = Number(bf.due.value); if (!n) return;
    const ps = L.partsFor({ type: "fixed", amount: Number.isFinite(amt) ? amt : 0, due: due >= 1 && due <= 31 ? due : 1, split: { n } }, nowYm(), S.pay);
    for (const p of ps) { if (!bf["p" + p.i + "amt"].value) bf["p" + p.i + "amt"].value = Number.isFinite(amt) ? p.amt.toFixed(2) : ""; if (!bf["p" + p.i + "day"].value) bf["p" + p.i + "day"].value = p.date.getDate(); }
  }
  function partsRead() { const n = Number(bf.split.value) || 0; return Array.from({ length: n }, (_, j) => ({ amt: pos(bf["p" + (j + 1) + "amt"].value), day: Number(bf["p" + (j + 1) + "day"].value) })); }
  function partsSum() {
    const ps = partsRead(), want = pos(bf.amount.value), got = Math.round(ps.reduce((t, p) => t + (Number.isFinite(p.amt) ? p.amt : 0), 0) * 100) / 100;
    $("partsSum").innerHTML = !Number.isFinite(want) ? "Type the amount above first." : Math.abs(got - want) < 0.005 ? `<span class="green">${money2(got)} of ${money2(want)} ✓</span>`
      : `<span class="yellow">Parts add up to ${money2(got)}. ${got < want ? money2(want - got) + " left to place." : money2(got - want) + " too much."}</span>`;
  }
  bf.split.addEventListener("change", () => { if (bf.splitOwn.checked) partsFill(); showDebtFields(); });
  bf.splitOwn.addEventListener("change", () => { if (bf.splitOwn.checked) partsFill(); showDebtFields(); });
  $("partsBox").addEventListener("input", partsSum); bf.amount.addEventListener("input", () => { if (!$("partsBox").hidden) partsSum(); });
  $("oNextPay").addEventListener("click", () => {   // the next payday from today, by the pay schedule
    const t = todayCT(), t0 = new Date(t.getFullYear(), t.getMonth(), t.getDate()), nx = [...L.payDaysIn(S.pay, L.ym(t0)), ...L.payDaysIn(S.pay, L.ym(t0) + 1)].filter((d) => d && d >= t0)[0];
    if (!nx) return msg("billMsg", "Add your paycheck on the Paychecks tab first, or pick a date.", true);
    bf.odate.value = L.toYmd(nx); msg("billMsg", "");
  });
  function resetBillForm() { editId = null; bf.reset(); patPick(""); $("billFormTitle").textContent = "Add a bill"; $("billCancel").hidden = true; showDebtFields(); }
  $("billCancel").addEventListener("click", () => { resetBillForm(); msg("billMsg", ""); });
  bf.addEventListener("submit", (e) => {
    e.preventDefault();
    let hidNote = null;   // the bill just added/saved, to say so if the Bills filter hides it
    const name = bf.name.value.trim(), type = bf.type.value;
    if (!name) return msg("billMsg", "Type a name.", true);
    let rec;
    if (type === "once") {
      const od = L.parseYmd(bf.odate.value), amount = pos(bf.amount.value);
      if (!od) return msg("billMsg", "Pick the date (or tap Next paycheck).", true);
      if (!(amount > 0)) return msg("billMsg", "Amount must be more than 0.", true);
      rec = { name, type: "fixed", once: L.toYmd(od), amount, due: od.getDate(), balance: "", apr: "" };
    } else if (type === "plan") {
      const amount = pos(bf.amount.value), total = Number(bf.total.value), made = bf.made.value.trim() === "" ? 0 : Number(bf.made.value), nx = L.parseYmd(bf.next.value);
      if (!(amount > 0)) return msg("billMsg", "Each payment must be more than 0.", true);
      if (!Number.isInteger(total) || total < 1 || total > 520) return msg("billMsg", "Total payments must be a whole number, 1 to 520.", true);
      if (!Number.isInteger(made) || made < 0 || made > total) return msg("billMsg", "Payments made must be 0 to " + total + ".", true);
      if (made < total && !nx) return msg("billMsg", "Pick the next payment date.", true);
      const provider = PROVIDERS.includes(bf.provider.value) ? bf.provider.value : "Other", sched = bf.psched.value === "monthly" ? "monthly" : "biweekly";
      rec = { name, type, provider, amount, total, made, sched, next: nx ? L.toYmd(nx) : "", day0: nx ? nx.getDate() : 1, due: nx ? nx.getDate() : 1, balance: "", apr: "" };
    } else {
      const due = Number(bf.due.value), alt = bf.alt.checked;
      if (!Number.isInteger(due) || due < 1 || due > 31) return msg("billMsg", "Due day must be 1 to 31.", true);
      let amount, pattern = null, patStart = "";
      if (alt) {
        pattern = L.parsePattern(bf.pattern.value); if (!pattern) return msg("billMsg", "Type 2 to 12 amounts in order, like 200, 400.", true);
        const ps = ymRead($("patStartPick").firstElementChild); if (ps === null) return msg("billMsg", "Pick both the month and the year for the first amount (or neither = this month).", true);
        patStart = ps && L.parseYm(ps) != null ? ps : L.toYm(nowYm());
        amount = Math.round(L.avgAmount({ pattern }) * 100) / 100;   // the average, for anything that needs one number
      } else { amount = pos(bf.amount.value); if (!Number.isFinite(amount)) return msg("billMsg", "Amount must be a number, 0 or more.", true); }
      let balance = "", apr = "", intAmt = "";
      if (type === "debt") {
        balance = pos(bf.balance.value); if (!Number.isFinite(balance)) return msg("billMsg", "Balance must be a number, 0 or more.", true);
        const at = bf.apr.value.trim(), it = bf.intAmt.value.trim();
        if (at) { apr = pos(at); if (!Number.isFinite(apr) || apr > 100) return msg("billMsg", "APR must be 0 to 100.", true); }
        if (it) { intAmt = pos(it); if (!Number.isFinite(intAmt)) return msg("billMsg", "Interest must be a number, 0 or more.", true); }
        if (!at && !it) return msg("billMsg", "Type the APR, or last month's interest charge $.", true);
        if (!at && !(balance > 0)) return msg("billMsg", "To estimate the APR from interest, type the balance too.", true);
      }
      rec = { name, type, amount, due, balance, apr, intAmt, pattern, patStart };
      if (!pattern) { delete rec.pattern; delete rec.patStart; }
      const sn = Number(bf.split.value) || 0;
      if (sn) {
        if (bf.splitOwn.checked && !alt) {
          const ps = partsRead();
          if (ps.some((p) => !Number.isFinite(p.amt))) return msg("billMsg", "Each part needs an amount, 0 or more.", true);
          if (ps.some((p) => !Number.isInteger(p.day) || p.day < 1 || p.day > 31)) return msg("billMsg", "Each part's day must be 1 to 31.", true);
          const got = Math.round(ps.reduce((t, p) => t + p.amt, 0) * 100) / 100;
          if (Math.abs(got - amount) >= 0.005) return msg("billMsg", `Parts add up to ${money2(got)}, the bill is ${money2(amount)}. ${got < amount ? money2(amount - got) + " left to place." : "Take off " + money2(got - amount) + "."}`, true);
          rec.split = { n: sn, parts: ps.map((p) => ({ amt: Math.round(p.amt * 100) / 100, day: p.day })) };
        } else rec.split = { n: sn };
      }
    }
    if (editId) {
      const b = S.bills.find((x) => x.id === editId); if (!b) return resetBillForm();
      for (const k of ["pattern", "patStart", "intAmt", "provider", "total", "made", "sched", "next", "day0", "once", "split"]) delete b[k];
      if (rec.type === "debt") { if (b.type === "debt" && editBal != null && Math.abs(rec.balance - editBal) < 0.005) rec.balance = b.balance; else rec.balAt = L.balTime(b, S.pays, Date.now()); }
      else delete b.balAt;
      Object.assign(b, rec); if (rec.type === "debt") b.orig = Math.max(L.num(b.orig) || 0, rec.balance); else if (type === "plan") b.orig = rec.total * rec.amount;
      msg("billMsg", "Saved " + name + "."); hidNote = b;
    } else {
      const nb = { id: uid(), ...rec, ...(type === "debt" ? { balAt: Date.now() } : {}), orig: type === "debt" ? rec.balance : type === "plan" ? rec.total * rec.amount : "" };
      S.bills.push(nb); msg("billMsg", "Added " + name + "."); hidNote = nb;
    }
    resetBillForm(); save(); renderAll();
    if (hidNote && bfOn() && !passBill(hidNote)) msg("billMsg", $("billMsg").textContent.replace(/\.$/, "") + " (hidden by your filter · tap Clear filters to see it).");
  });
  $("billList").addEventListener("click", (e) => {
    const d = e.target.dataset, id = d.edit || d.del || d.planpaid; if (!id) return;
    const b = S.bills.find((x) => x.id === id); if (!b) return;
    if (d.planpaid) {
      Object.assign(b, L.planPaid(b)); save(); renderAll();
      if (b.made >= b.total) msg("billMsg", "🎉 " + b.name + " is paid off! All " + b.total + " payments done.");
      else msg("billMsg", "Marked paid: " + b.name + " (" + b.made + " of " + b.total + ").");
      $("billMsg").classList.toggle("celebrate", b.made >= b.total);
    } else if (d.edit) {
      editId = id; bf.reset(); patPick(""); bf.name.value = b.name; bf.type.value = b.once ? "once" : b.type;
      if (b.type === "plan") { bf.provider.value = b.provider || "Other"; bf.amount.value = b.amount; bf.total.value = b.total; bf.made.value = b.made; bf.psched.value = b.sched; bf.next.value = b.next || ""; }
      else if (b.once) { bf.odate.value = b.once; bf.amount.value = b.amount; }
      else {
        if (isSplit(b)) { bf.split.value = String(b.split.n); if (b.split.parts) { bf.splitOwn.checked = true; b.split.parts.forEach((p, j) => { bf["p" + (j + 1) + "amt"].value = p.amt.toFixed(2); bf["p" + (j + 1) + "day"].value = p.day; }); } }
        bf.due.value = b.due; editBal = b.type === "debt" ? L.effBalance(b, S.pays) : null; bf.balance.value = b.type === "debt" ? editBal ?? "" : b.balance ?? ""; bf.apr.value = b.apr ?? ""; bf.intAmt.value = b.intAmt ?? "";
        if (L.okPattern(b.pattern)) { bf.alt.checked = true; bf.pattern.value = b.pattern.join(", "); patPick(b.patStart || ""); } else bf.amount.value = b.amount;
      }
      $("billFormTitle").textContent = "Edit " + b.name; $("billCancel").hidden = false; showDebtFields(); bf.name.focus();
    } else twoClick(e.target, () => {
      S.bills = S.bills.filter((x) => x.id !== id); delete S.targets[id]; if (S.pin === id) S.pin = "";
      if (editId === id) resetBillForm(); save(); renderAll(); msg("billMsg", "Removed " + b.name + ".");
    });
  });
  $("donePlans").addEventListener("change", (e) => { const id = e.target.dataset.bpaid; if (id) setPaid(id, Number(e.target.dataset.ym), e.target.checked); });
  $("donePlans").addEventListener("click", (e) => { const id = e.target.dataset.del; if (!id) return; const b = S.bills.find((x) => x.id === id);
    if (b) twoClick(e.target, () => { S.bills = S.bills.filter((x) => x.id !== id); delete S.targets[id]; if (S.pin === id) S.pin = ""; save(); renderAll(); msg("billMsg", "Removed " + b.name + "."); }); });
  // what a bill costs in month k (plans: their payments that month)
  const billIn = (b, k) => b.type === "plan" ? L.planDates(b).filter((d) => L.ym(d) === k).length * (L.num(b.amount) || 0) : L.amountFor(b, k);
  function amountCell(b) {
    if (b.type === "plan") return `${money2(L.num(b.amount))} <span class=muted>${b.sched === "monthly" ? "monthly" : "every 2 wks"}</span>`;
    if (b.once) return `${money2(L.num(b.amount))} <span class=muted>once</span>`;
    if (isSplit(b)) { const ps = partsNow(b, nowYm()); return `${money2(ps.reduce((t, p) => t + p.amt, 0))}${b.type === "debt" ? " <span class=muted>min</span>" : ""}<div class="planline">Split: ${ps.map((p) => money2(p.amt)).join(" + ")}</div>`; }
    if (!L.okPattern(b.pattern)) return `${money2(L.num(b.amount))}${b.type === "debt" ? " <span class=muted>min</span>" : ""}`;
    const n = nowYm(), today = todayCT(), dueNow = L.dueDate(today.getFullYear(), today.getMonth(), b.due), nk = dueNow >= today ? n : n + 1;
    return `${money2(L.amountFor(b, nk))} <span class=muted>next (${monName(nk)})</span><div class="planline">then ${money2(L.amountFor(b, nk + 1))} · avg ${money2(L.avgAmount(b))}</div>`;
  }
  function aprCell(b) {
    if (b.type === "plan") return "0%"; if (b.type !== "debt") return "–";
    const a = L.aprOf(b); if (a.missing) return '<span class="red">add APR</span>';
    return a.est ? `≈ ${a.apr}%<div class="planline">estimated from ${money2(L.num(b.intAmt))} interest</div>` : L.num(b.apr) + "%";
  }
  function planLine(b) {
    const ds = L.planDates(b), left = L.planLeft(b);
    return `Paid ${b.made} of ${b.total} · ${money2(L.num(b.amount))} each · ${money2(left)} left` + (ds.length ? ` · next ${shortD(ds[0])} · done ${shortD(ds[ds.length - 1])}` : "");
  }
  // ---------- Bills filter: search, type, due days, amount, sort
  // Saved on THIS device only (a view setting, not synced: PC and phone can each have their own). The add form is never filtered.
  const BF_KEY = "debtPlanner.billFilter", BF0 = () => ({ q: "", type: "", from: "", to: "", win: "", min: "", max: "", sort: "due", dir: 1 });
  let BF = BF0(); try { BF = { ...BF0(), ...JSON.parse(localStorage.getItem(BF_KEY) || "{}") }; } catch {}
  const BF_SORTS = ["name", "type", "amount", "due", "balance", "apr"];
  if (!BF_SORTS.includes(BF.sort)) BF.sort = "due"; BF.dir = BF.dir === -1 ? -1 : 1; if (!["", "week", "14"].includes(BF.win)) BF.win = ""; if (!["", "fixed", "debt", "plan"].includes(BF.type)) BF.type = "";
  const bfSave = () => { try { localStorage.setItem(BF_KEY, JSON.stringify(BF)); } catch {} };
  const bfOn = () => !!(BF.q.trim() || BF.type || BF.from !== "" || BF.to !== "" || BF.win || BF.min !== "" || BF.max !== "");
  function nextDue(b) {   // the next date this bill is due, from today (plans: their real next payment date)
    if (b.type === "plan") return L.planDates(b)[0] || null;
    if (b.once) return L.parseYmd(b.once);
    const t = todayCT(), d = L.dueDate(t.getFullYear(), t.getMonth(), b.due);
    return d >= t ? d : L.dueDate(t.getFullYear(), t.getMonth() + 1, b.due);
  }
  const billAmt = (b) => b.type === "plan" ? Math.max(0, L.num(b.amount) || 0) : L.amountFor(b, nowYm());
  function passBill(b) {
    const q = BF.q.trim().toLowerCase();
    if (q && !(String(b.name || "").toLowerCase().includes(q) || String(b.provider || "").toLowerCase().includes(q))) return false;
    if (BF.type && b.type !== BF.type) return false;
    const nd = nextDue(b), dd = nd ? nd.getDate() : null, from = parseInt(BF.from, 10), to = parseInt(BF.to, 10);
    if ((Number.isInteger(from) || Number.isInteger(to)) && (dd == null || (Number.isInteger(from) && dd < from) || (Number.isInteger(to) && dd > to))) return false;
    if (BF.win) { if (!nd) return false; const t = todayCT(), end = new Date(t.getFullYear(), t.getMonth(), t.getDate() + (BF.win === "week" ? 7 : 14)); if (nd < t || nd >= end) return false; }
    const a = billAmt(b), mn = pos(BF.min), mx = pos(BF.max);
    if (BF.min !== "" && Number.isFinite(mn) && a < mn) return false;
    if (BF.max !== "" && Number.isFinite(mx) && a > mx) return false;
    return true;
  }
  function bfSortKey(b) {
    switch (BF.sort) {
      case "name": return String(b.name || "").toLowerCase();
      case "type": return b.type;
      case "amount": return billAmt(b);
      case "balance": return b.type === "debt" ? L.num(L.effBalance(b, S.pays)) || 0 : b.type === "plan" ? L.planLeft(b) : -1;
      case "apr": { const r = L.aprOf(b); return Number.isFinite(r) ? r : -1; }
      default: { const d = nextDue(b); return d ? d.getTime() : Infinity; }
    }
  }
  const bfSort = (list) => [...list].sort((a, b) => { const x = bfSortKey(a), y = bfSortKey(b); return (x < y ? -1 : x > y ? 1 : 0) * BF.dir || String(a.name).localeCompare(String(b.name)); });
  function paintBF() {
    const f = $("bfBar"); if (!f) return;
    for (const [id, k] of [["bfQ", "q"], ["bfType", "type"], ["bfFrom", "from"], ["bfTo", "to"], ["bfMin", "min"], ["bfMax", "max"]]) if (document.activeElement !== $(id)) $(id).value = BF[k];
    f.querySelectorAll("[data-win]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.win === BF.win)));
    $("bfClear").hidden = !bfOn();
    { const n = ["type", "from", "to", "win", "min", "max"].filter((k) => BF[k]).length; $("bfToggle").textContent = $("bfBar").classList.contains("fopen") ? "Hide filters" : "Filters" + (n ? " (" + n + ")" : ""); }
    const sv = BF.sort + ":" + BF.dir; if (![...$("bfSort").options].some((o) => o.value === sv)) $("bfSort").add(new Option("(from the table)", sv)); $("bfSort").value = sv;
  }
  const bfIn = (e) => {
    if (e.target.id === "bfSort") { const [k, d] = e.target.value.split(":"); if (BF_SORTS.includes(k)) { BF.sort = k; BF.dir = d === "-1" ? -1 : 1; bfSave(); renderBills(); } return; }
    const map = { bfQ: "q", bfType: "type", bfFrom: "from", bfTo: "to", bfMin: "min", bfMax: "max" }, k = map[e.target.id]; if (!k) return;
    if (BF[k] === e.target.value.slice(0, 40)) return; BF[k] = e.target.value.slice(0, 40); bfSave(); renderBills();
  };
  $("bfBar").addEventListener("input", bfIn); $("bfBar").addEventListener("change", bfIn);
  $("bfBar").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "bfToggle") { const o = $("bfBar").classList.toggle("fopen"); b.setAttribute("aria-expanded", String(o)); paintBF(); return; }   // phones: the filters fold behind one button
    if (b.id === "bfClear") { const s = BF.sort, d = BF.dir; BF = { ...BF0(), sort: s, dir: d }; bfSave(); renderBills(); msg("billMsg", ""); return; }
    if (b.dataset.win !== undefined) { BF.win = BF.win === b.dataset.win ? "" : b.dataset.win; bfSave(); renderBills(); }
  });
  $("billList").addEventListener("click", (e) => {
    const th = e.target.closest("th[data-sort]"); if (!th) return;
    const k = th.dataset.sort; if (!BF_SORTS.includes(k)) return;
    if (BF.sort === k) BF.dir = -BF.dir; else { BF.sort = k; BF.dir = 1; } bfSave(); renderBills();
  });
  $("billList").addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches("th[data-sort]")) { e.preventDefault(); e.target.click(); } });

  // ---------- Bills views: By paycheck (default) · By type · By week · List (the sortable table). Remembered on this device. ----------
  const BV_KEY = "debtPlanner.billView", BVS = ["pay", "type", "week", "list"];
  let BV = (() => { try { const v = localStorage.getItem(BV_KEY); return BVS.includes(v) ? v : "pay"; } catch { return "pay"; } })();
  $("bvSwitch").addEventListener("click", (e) => { const v = e.target.closest("button")?.dataset.bv; if (!BVS.includes(v)) return; BV = v; try { localStorage.setItem(BV_KEY, v); } catch {} renderBills(); });
  $("billList").addEventListener("change", (e) => { const id = e.target.dataset.bpaid; if (id) setPaid(id, Number(e.target.dataset.ym), e.target.checked); });
  const isPaidIn = (b, d) => (S.paid[L.toYm(L.ym(d))] || []).includes(b.id);
  // split bills: each part has its own mark ("id#2"); the bill's own id is added once every part of that month is checked
  const partKey = (b, part) => part ? b.id + "#" + part.i : b.id;
  const paidKey = (b, d, part) => (S.paid[L.toYm(L.ym(d))] || []).includes(partKey(b, part));
  const isSplit = (b) => b.type !== "plan" && !b.once && L.okSplit(b.split);
  const partsNow = (b, k) => L.partsFor(b, k, S.pay).map((p) => ({ ...p, part: p.n > 1 ? p : null }));
  const ptag = (part) => part ? `<span class="tag part" title="Part ${part.i} of ${part.n}">${part.i} of ${part.n}</span>` : "";
  const btag = (b) => b.type === "debt" ? '<span class="tag debt">debt</span>' : b.type === "plan" ? `<span class="tag plan">${esc(b.provider || "plan")}</span>` : b.once ? '<span class="tag once">one-time</span>' : "";
  // one payment: paid box (plans: "Paid?" on their next payment), date, name (tap = Edit; Home: no edit), tag, amount
  // Home: a dot instead of the type badge, so the name keeps its room (title = the full word)
  const hdot = (b) => b.type === "debt" ? '<span class="hdot debt" title="debt"></span>' : b.type === "plan" ? `<span class="hdot plan" title="${esc(b.provider || "plan")}"></span>` : b.once ? '<span class="hdot once" title="one-time"></span>' : "";
  function brow(b, d, amt, sub, home, part) {
    const md = `<span class="d">${d.getMonth() + 1}/${d.getDate()}</span>`;
    if (sub) return `<div class="br"><span class="nochk"></span>${md}<span class="n" title="${esc(sub.name)}">${esc(sub.name)}</span><span class="tag yearly">yearly</span><span class="a">${money2(amt)}</span></div>`;
    const plan = b.type === "plan", nx = plan && L.planDates(b)[0], isNext = plan && nx && L.toYmd(nx) === L.toYmd(d), paid = !plan && paidKey(b, d, part);
    const box = plan ? (isNext && !home ? `<button type="button" class="btn small" data-planpaid="${b.id}" title="Mark this payment paid">Paid?</button>` : '<span class="nochk"></span>')
      : `<input type="checkbox" data-bpaid="${partKey(b, part)}" data-ym="${L.ym(d)}" ${paid ? "checked" : ""} aria-label="${esc(b.name)}${part ? " part " + part.i + " of " + part.n : ""} paid ${fmt(d)}">`;
    const nm = home ? `<span class="n" title="${esc(b.name)}">${esc(b.name)}</span>` : `<button type="button" class="n" data-edit="${b.id}" title="Edit ${esc(b.name)}">${esc(b.name)}</button>`;
    return `<div class="br${paid ? " paid" : ""}">${box}${md}${nm}${home ? (part ? `<span class="hpart" title="Part ${part.i} of ${part.n}">${part.i}/${part.n}</span>` : "") + hdot(b) : ptag(part) + btag(b)}<span class="a">${money2(amt)}</span></div>`;
  }
  // b's payment dates in month k (plans: their real dates; others: the due day, 31 -> last day)
  function billViews(bs, v) {
    const k = nowYm(), m0 = L.fromYm(k), mName = m0.toLocaleDateString("en-US", { month: "long" });
    const occ = (list) => list.flatMap((b) => b.type === "plan" ? L.planDates(b).filter((d) => L.ym(d) === k).map((d) => ({ b, d, amt: Math.max(0, L.num(b.amount) || 0) }))
      : partsNow(b, k).map((p) => ({ b, d: p.date, amt: p.amt, part: p.part }))).sort((x, y) => x.d - y.d || x.b.name.localeCompare(y.b.name));
    const sum = (xs) => xs.reduce((t, x) => t + x.amt, 0);
    const col = (head, xs, foot) => `<div class="bcol">${head}${xs.length ? xs.map((x) => brow(x.b, x.d, x.amt, x.sub, false, x.part)).join("") : '<p class="empty" style="padding:4px 0">Nothing here.</p>'}${foot || ""}</div>`;
    if (v === "type") {
      const G = [["Bills", "fixed"], ["Debts", "debt"], ["Installment plans", "plan"]].map(([l, t]) => [l, occ(bs.filter((b) => b.type === t))]);
      return `<p class="bnote">${mName}: every payment this month, by type.</p><div class="bcols" style="--n:3">` +
        G.map(([l, xs]) => col(`<div class="bcolh"><span>${l} · ${xs.length}</span><span>${money2(sum(xs))}</span></div>`, xs, `<div class="btot"><span>Total</span><span>${money2(sum(xs))}</span></div>`)).join("") + "</div>";
    }
    if (v === "week") {
      const last = new Date(m0.getFullYear(), m0.getMonth() + 1, 0).getDate(), W = [[1, 7], [8, 14], [15, 21], [22, last]], xs = occ(bs);
      const pays = L.parseYmd(S.pay.next) && L.num(S.pay.amount) > 0 ? L.payDates(S.pay, new Date(m0.getFullYear(), m0.getMonth() + 1, 1)).filter((d) => L.ym(d) === k) : [];
      return `<p class="bnote">${mName} by due week${pays.length ? ", paydays in their week" : ""}.</p><div class="bcols" style="--n:4">` + W.map(([a, z]) => {
        const w = xs.filter((x) => x.d.getDate() >= a && x.d.getDate() <= z), p = pays.filter((d) => d.getDate() >= a && d.getDate() <= z);
        return col(`<div class="bcolh"><span>${MON[m0.getMonth()]} ${a} – ${z}</span><span>${money2(sum(w))}</span></div>` +
          p.map((d) => `<div class="bpayh"><span>💵 Payday ${d.getMonth() + 1}/${d.getDate()}</span><span>+${money(L.num(S.pay.amount))}</span></div>`).join(""), w);
      }).join("") + "</div>";
    }
    // by paycheck: what each of the next 2 paychecks pays + what's left; bills before the next payday folded on one line
    const w = L.paycheckWindows(S.pay, bs, 2, bfOn() ? [] : S.subs.filter((x) => x.bill === "yearly" && x.mark !== "cancel"));
    if (!w.length) return '<p class="bnote">Add your paycheck on the Paychecks tab to see what each paycheck pays. Showing bills by type for now.</p>' + billViews(bs, "type").replace(/^<p class="bnote">[^<]*<\/p>/, "");
    const t0 = todayCT(), nx = L.parseYmd(S.pay.next), pre = [];
    for (let i = 0; i < 45; i++) { const d = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() + i); if (d >= nx) break; for (const x of dueOn(d)) if (bs.includes(x.b)) pre.push({ b: x.b, d, amt: x.amt, part: x.part }); }
    const preDone = pre.filter((x) => x.b.type !== "plan" && paidKey(x.b, x.d, x.part)).length;
    const foot = (p) => `<div class="btot"><span>${bfOn() ? "Shown bills" : "Bills on this check"} ${money2(p.total)}</span>${bfOn() ? "" : `<span class="${p.left >= 0 ? "green" : "red"}">Left ${money2(p.left)}</span>`}</div>`;
    return (pre.length ? `<details class="bcol" style="margin-bottom:10px"><summary><b>Before your next payday</b> <span class="muted">· ${pre.length} payment${pre.length === 1 ? "" : "s"} · ${money2(sum(pre))} · ${preDone} checked off</span></summary>${pre.map((x) => brow(x.b, x.d, x.amt, null, false, x.part)).join("")}</details>` : "") +
      '<div class="bcols" style="--n:2">' + w.map((p) => col(`<div class="bpayh"><span>💵 ${fmt(p.date)} paycheck</span><span>+${money(p.amount)}</span></div>`, p.due.map((x) => ({ b: x.bill, d: x.date, amt: x.amt, sub: x.sub, part: x.part })), foot(p))).join("") + "</div>";
  }

  // the Add / Edit panel can be hidden on the PC (more room for the bills); Edit or "+ Add bill" opens it again. Remembered on this device.
  const BP_KEY = "debtPlanner.billPanel";
  function billPanel(open, focus) {
    $("bGrid").classList.toggle("noside", !open); $("bpOpen").hidden = open; try { localStorage.setItem(BP_KEY, open ? "open" : "hidden"); } catch {}
    if (open && focus) bf.name.focus();
  }
  $("bpHide").addEventListener("click", () => billPanel(false));
  $("bpOpen").addEventListener("click", () => billPanel(true, true));
  $("billList").addEventListener("click", (e) => { if (e.target.dataset.edit) billPanel(true); }, true);   // capture: open before the Edit handler focuses the name box
  { let v = "open"; try { v = localStorage.getItem(BP_KEY) || "open"; } catch {} billPanel(v !== "hidden"); }

  function renderBills() {
    paintBF();
    $("bvSwitch").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.bv === BV)));
    const onceDone = (b) => b.once && (S.paid[b.once.slice(0, 7)] || []).includes(b.id), doneOnce = S.bills.filter(onceDone);
    const all = S.bills.filter((b) => (b.type !== "plan" || isActivePlan(b)) && !onceDone(b)), bs = bfSort(all.filter(passBill)), done = S.bills.filter((b) => b.type === "plan" && !isActivePlan(b));
    $("donePlans").innerHTML = done.length ? '<p class="note">Finished plans: ' + done.map((b) => `${esc(b.name)} (${esc(b.provider || "")}, ${b.total} of ${b.total}) <button type="button" class="btn danger small" data-del="${b.id}">Remove</button>`).join(" · ") + "</p>" : "";
    $("donePlans").innerHTML += doneOnce.length ? '<div class="note"><b>Done (one-time):</b> ' + doneOnce.map((b) => { const d = L.parseYmd(b.once);
      return `<label class="donechk"><input type="checkbox" checked data-bpaid="${b.id}" data-ym="${L.ym(d)}" aria-label="${esc(b.name)} paid (uncheck to bring it back)"> ${esc(b.name)} · ${money2(L.num(b.amount))} · ${shortD(d)}</label> <button type="button" class="btn danger small" data-del="${b.id}">Remove</button>`; }).join(" · ") + "</div>" : "";
    const n0 = nowYm();
    // a checked-off one-time bill (moved to Done) still counts in its month total
    $("bfInfo").textContent = all.length ? (bfOn() ? `Showing ${bs.length} of ${all.length}` : `${all.length} bill${all.length === 1 ? "" : "s"}`) + ` · total ${money2(bs.reduce((t, b) => t + billIn(b, n0), 0) + (bfOn() ? 0 : doneOnce.reduce((t, b) => t + billIn(b, n0), 0)))} this month` : "";
    if (!all.length) { $("billList").innerHTML = '<p class="empty">No bills yet. Add your first one below.</p>'; return; }
    if (!bs.length) { $("billList").innerHTML = '<p class="empty">No bills match your filter. Tap Clear filters to see them all.</p>'; return; }
    if (BV !== "list") { $("billList").innerHTML = billViews(bs, BV); return; }
    const ds = debts(), n = nowYm();
    const tag = (b) => b.type === "plan" ? `<span class="tag plan">Plan · ${esc(b.provider || "Other")}</span>` : `<span class="tag ${b.type}">${b.type === "debt" ? "Debt" : b.once ? "One-time" : "Fixed bill"}</span>`;
    const th = (k, t, num) => `<th${num ? " class=num" : ""} data-sort="${k}" tabindex="0" role="button" aria-sort="${BF.sort === k ? (BF.dir === 1 ? "ascending" : "descending") : "none"}" title="Sort">${t}${BF.sort === k ? (BF.dir === 1 ? " ▲" : " ▼") : ""}</th>`;
    $("billList").innerHTML = "<table><tr>" + th("name", "Bill") + th("type", "Type") + th("amount", "Amount", 1) + th("due", "Due", 1) + th("balance", "Balance", 1) + th("apr", "APR", 1) + "<th></th></tr>" +
      bs.map((b) => `<tr><td>${esc(b.name)}${b.type === "plan" ? `<div class="planline">${planLine(b)}</div>` : ""}</td><td>${tag(b)}</td>
        <td class=num>${amountCell(b)}</td><td class=num>${b.type === "plan" ? (L.planDates(b)[0] ? "next " + shortD(L.planDates(b)[0]) : "–") : b.once ? shortD(L.parseYmd(b.once)) : isSplit(b) ? partsNow(b, n).map((p) => shortD(p.date)).join(" + ") : "day " + b.due}</td>
        <td class=num>${b.type === "debt" ? money(L.effBalance(b, S.pays)) + (L.paidSince(b, S.pays) > 0 ? `<div class="muted" style="font-size:12px">${money2(L.paidSince(b, S.pays))} paid down</div>` : "") : b.type === "plan" ? money2(L.planLeft(b)) + " <span class=muted>left</span>" : "–"}</td><td class=num>${aprCell(b)}</td>
        <td>${b.type === "plan" ? `<button type="button" class="btn small" data-planpaid="${b.id}">Mark paid</button> ` : ""}<button type="button" class="btn ghost small" data-edit="${b.id}">Edit</button> <button type="button" class="btn danger small" data-del="${b.id}">Delete</button></td></tr>`).join("") +
      `<tr><td><b>${bfOn() ? "Total shown, this month" : "Total this month"}</b></td><td></td><td class=num><b>${money2(bs.reduce((t, b) => t + billIn(b, n), 0))}</b></td><td></td><td class=num><b>${bfOn() ? "" : ds.length ? money(ds.reduce((t, b) => t + L.num(b.balance), 0)) : ""}</b></td><td></td><td></td></tr></table>`;
  }

  // ---------- paychecks ----------
  function readPay(e) {
    const amt = $("payAmt").value.trim(), a = pos(amt);
    if (amt && !Number.isFinite(a)) return msg("payMsg", "Paycheck must be a number.", true);
    const nx = $("payNext").value;
    // while typing: a half-filled box (badInput) or a half-typed year (Chrome sends 0002, 0020, 0202 on the way to 2027) = wait, save nothing
    const half = $("payNext").validity.badInput || (nx && !L.parseYmd(nx));
    if (half && e && e.target === $("payNext")) return;   // still typing the date: wait
    S.pay = { sched: $("paySched").value, amount: amt ? a : "", next: half ? S.pay.next : nx };
    msg("payMsg", half ? `Saved. Next payday wasn't a full date, so it stays ${S.pay.next ? L.parseYmd(S.pay.next).toLocaleDateString("en-US") : "blank"}.` : ""); save(); renderAll();
  }
  ["paySched", "payNext"].forEach((id) => $(id).addEventListener("change", readPay));
  $("payAmt").addEventListener("change", readPay);
  function renderPay() {
    $("paySched").value = S.pay.sched; if (document.activeElement !== $("payAmt")) $("payAmt").value = S.pay.amount; if (document.activeElement !== $("payNext")) $("payNext").value = S.pay.next;
    const start = L.parseYmd(S.pay.next);
    if (!start || !(L.num(S.pay.amount) > 0)) { $("payList").innerHTML = '<p class="empty">Type your usual paycheck and your next payday above.</p>'; return; }
    const ds = L.payDates(S.pay, new Date(start.getFullYear(), start.getMonth() + 3, start.getDate()));
    $("payList").innerHTML = "<table><tr><th>Payday</th><th class=num>Estimated pay</th></tr>" + ds.map((d) => `<tr><td>${fmt(d)}</td><td class=num>${money2(L.num(S.pay.amount))}</td></tr>`).join("") + "</table>";
  }

  // ---------- bill calendar ----------
  // monthly subscriptions are spread over paychecks; yearly ones land in full on the paycheck covering their renewal date
  function spendPerCheck() { const month = S.cats.reduce((t, c) => t + (L.num(c.limit) || 0), 0) + S.subs.filter((x) => x.bill !== "yearly" && x.mark !== "cancel").reduce((t, x) => t + (L.num(x.amt) || 0), 0); return month * 12 / (L.PER_YEAR[S.pay.sched] || 26); }
  function renderCal() {
    const w = L.paycheckWindows(S.pay, S.bills, 4, S.subs.filter((x) => x.bill === "yearly" && x.mark !== "cancel"));
    if (!w.length) { $("calList").innerHTML = '<p class="empty">Add your paycheck on the Paychecks tab first.</p>'; return; }
    const sp = spendPerCheck();
    $("calList").innerHTML = w.map((p) => {
      const extra = p.left - sp, budget = Math.max(0, Math.min(p.left, sp));
      const split = p.left > 0 ? `<div>Spending budget: <b>${money(budget)}</b> · Extra to debt: <b class="${extra >= 0 ? "green" : "red"}">${extra >= 0 ? money(extra) : "short " + money(-extra)}</b></div>
        <div class="split"><i style="width:${Math.min(100, budget / p.left * 100).toFixed(0)}%;background:var(--blue)"></i><i style="width:${Math.max(0, extra / p.left * 100).toFixed(0)}%;background:var(--green)"></i></div>` : "";
      return `<div class="card inner"><div class="row" style="justify-content:space-between"><h3 style="margin:0">Payday ${fmt(p.date)} · ${money(p.amount)}</h3>
        <b class="${p.left >= 0 ? "green" : "red"}">Left after bills: ${money(p.left)}</b></div>${split}
        <div class="scroll"><table>${p.due.length ? p.due.map((x) => `<tr><td>${fmt(x.date)}</td><td>${x.sub ? esc(x.sub.name) + ' <span class="tag yearly">Yearly renewal</span>' : esc(x.bill.name) + ptag(x.part) + (x.bill.once ? ' <span class="tag once">one-time</span>' : "") + ` <span class="tag ${x.bill.type}">${x.bill.type === "debt" ? "Debt" : x.bill.type === "plan" ? "Plan · " + esc(x.bill.provider || "") : "Fixed"}</span>`}</td><td class=num>${money2(x.amt)}</td></tr>`).join("")
          : '<tr><td class="muted">No bills due in this window</td></tr>'}</table></div></div>`;
    }).join("");
  }

  // ---------- spending + categories ----------
  const sf = $("spendForm");
  sf.addEventListener("submit", (e) => {
    e.preventDefault(); const a = pos(sf.amount.value);
    if (!(a > 0)) return msg("spendMsg", "Amount must be more than 0.", true);
    if (!L.parseYmd(sf.date.value)) return msg("spendMsg", "Pick a date.", true);
    S.spend.push({ id: uid(), amount: a, cat: sf.cat.value, date: sf.date.value, note: sf.note.value.trim().slice(0, 80) });
    const c = S.cats.find((x) => x.id === sf.cat.value);
    msg("spendMsg", "Added " + money2(a) + " to " + (c ? c.name : "Other") + "."); sf.amount.value = ""; sf.note.value = ""; sf.amount.focus(); save(); renderAll();
  });
  $("catForm").addEventListener("submit", (e) => {
    e.preventDefault(); const v = e.target.name.value.trim();
    if (!v) return msg("catMsg", "Type a name.", true);
    if (S.cats.some((c) => c.name.toLowerCase() === v.toLowerCase())) return msg("catMsg", "You already have " + v + ".", true);
    S.cats.push({ id: uid(), name: v.slice(0, 40), limit: "", food: false }); e.target.name.value = ""; msg("catMsg", "Added " + v + "."); save(); renderAll();
  });
  $("catChips").addEventListener("click", (e) => {
    const d = e.target.dataset;
    if (d.del) { const c = S.cats.find((x) => x.id === d.del); twoClick(e.target, () => { S.cats = S.cats.filter((x) => x.id !== d.del); S.spend.forEach((x) => { if (x.cat === d.del) x.cat = ""; }); msg("catMsg", "Removed " + c.name + "."); save(); renderAll(); }); }
    else if (d.ren) {
      const c = S.cats.find((x) => x.id === d.ren); const inp = document.createElement("input"); inp.value = c.name; inp.maxLength = 40; inp.setAttribute("aria-label", "Rename " + c.name); inp.style.width = "130px";
      e.target.replaceWith(inp); inp.focus(); inp.select(); let done = false;
      const finish = () => { if (done) return; done = true; const v = inp.value.trim(); if (v && v !== c.name) { c.name = v; msg("catMsg", "Renamed to " + v + "."); save(); } renderAll(); };
      inp.addEventListener("blur", finish); inp.addEventListener("keydown", (k) => { if (k.key === "Enter") finish(); if (k.key === "Escape") { inp.value = c.name; finish(); } });
    }
  });
  $("whereTable").addEventListener("change", (e) => {
    const id = e.target.dataset.limit; if (!id) return; const c = S.cats.find((x) => x.id === id); const v = e.target.value.trim(), n = pos(v);
    if (v && !Number.isFinite(n)) { e.target.value = c.limit; return; }
    c.limit = v ? n : ""; save(); renderAll();
  });
  $("spendList").addEventListener("click", (e) => { const id = e.target.dataset.sdel; if (id) twoClick(e.target, () => { S.spend = S.spend.filter((x) => x.id !== id); save(); renderAll(); }); });
  $("foodTarget").addEventListener("change", (e) => { const v = e.target.value.trim(), n = pos(v); S.foodTarget = v && Number.isFinite(n) ? n : ""; save(); renderAll(); });
  function renderSpend() {
    const n = nowYm(), cur = L.toYm(n), prev = L.toYm(n - 1), cn = L.fromYm(n).toLocaleDateString("en-US", { month: "long" }), pn = L.fromYm(n - 1).toLocaleDateString("en-US", { month: "long" });
    const sel = sf.cat.value;
    sf.cat.innerHTML = S.cats.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("") + '<option value="">Other</option>';
    if (sel && [...sf.cat.options].some((o) => o.value === sel)) sf.cat.value = sel; else if (S.cats.length) sf.cat.value = S.cats[0].id;   // new or removed pick = first category
    if (!sf.date.value) sf.date.value = L.toYmd(todayCT());
    $("catChips").innerHTML = S.cats.map((c) => `<span class="chip"><span class="nm" data-ren="${c.id}" title="Rename">${esc(c.name)}</span><button type="button" data-del="${c.id}" aria-label="Remove ${esc(c.name)}">×</button></span>`).join("") || '<span class="muted">No categories.</span>';
    $("whereTitle").textContent = "Where it goes: " + cn + " vs " + pn;
    const rows = S.cats.map((c) => ({ c, now: spentIn(c.id, cur), last: spentIn(c.id, prev) }));
    const other = { c: null, now: spentIn("", cur), last: spentIn("", prev) };
    if (other.now || other.last) rows.push(other);
    const st = subTotal();
    let tn = 0, tl = 0, tb = 0;
    $("whereTable").innerHTML = `<table><tr><th>Category</th><th class=num>${cn}</th><th class=num>${pn}</th><th class=num>Change</th><th class=num>Budget</th><th>Status</th></tr>` +
      rows.map((r) => { const d = r.now - r.last, lim = r.c ? L.num(r.c.limit) : NaN; tn += r.now; tl += r.last; if (lim > 0) tb += lim;
        const status = lim > 0 ? (() => { const l = lvl(r.now, lim); return `<span class="tag ${l}">${l === "over" ? "Over by " + money(r.now - lim) : l === "near" ? "Near budget" : "Under"}</span>`; })() : '<span class="muted">no budget</span>';
        return `<tr><td>${r.c ? esc(r.c.name) : "Other"}</td><td class=num>${money2(r.now)}</td><td class=num>${money2(r.last)}</td><td class="num ${d > 0 ? "red" : d < 0 ? "green" : "muted"}">${d > 0 ? "+" : d < 0 ? "−" : ""}${money2(Math.abs(d))}</td>
          <td class=num>${r.c ? `<input data-limit="${r.c.id}" value="${esc(r.c.limit)}" inputmode="decimal" aria-label="Budget for ${esc(r.c.name)}" placeholder="$">` : ""}</td><td>${status}</td></tr>`; }).join("") +
      (st ? `<tr><td>Subscriptions &amp; monthly <span class="muted">(from list; yearly ÷12)</span></td><td class=num>${money2(st)}</td><td class=num>${money2(st)}</td><td class="num muted">–</td><td class=num>${money2(st)}</td><td class="muted">–</td></tr>` : "") +
      `<tr><td><b>Total</b></td><td class=num><b>${money2(tn + st)}</b></td><td class=num><b>${money2(tl + st)}</b></td><td></td><td class=num><b>${money2(tb + st)}</b></td><td></td></tr></table>`;
    const fc = foodCat();
    $("foodCard").hidden = !fc;
    if (fc) {
      const now = spentIn(fc.id, cur), avg = foodAvg(), t = pos(S.foodTarget);
      if (document.activeElement !== $("foodTarget")) $("foodTarget").value = S.foodTarget;
      $("foodStats").innerHTML = `<div class="stat"><div class="muted">This month</div><div class="big">${money2(now)}</div></div>
        <div class="stat"><div class="muted">Monthly average (last 3 months)</div><div class="big">${avg ? money2(avg) : "–"}</div></div>
        <div class="stat"><div class="muted">Average vs your target</div><div class="big ${Number.isFinite(t) && avg > t ? "red" : "green"}">${!Number.isFinite(t) || S.foodTarget === "" ? '<span class="muted">set a target</span>' : !avg ? "–" : avg > t ? money2(avg - t) + " over" : "on target"}</div></div>`;
      $("foodCard").querySelector("h2").textContent = fc.name;
    }
    const mine = S.spend.filter((x) => monthKey(x.date) === cur).sort((a, b) => b.date.localeCompare(a.date));
    $("spendListTitle").textContent = "Spending in " + cn;
    $("spendList").innerHTML = mine.length ? "<table><tr><th>Date</th><th>Category</th><th class=num>Amount</th><th>Note</th><th></th></tr>" + mine.map((x) => { const c = S.cats.find((y) => y.id === x.cat);
      return `<tr><td>${fmt(L.parseYmd(x.date))}</td><td>${c ? esc(c.name) : "Other"}</td><td class=num>${money2(L.num(x.amount))}</td><td>${esc(x.note)}</td><td><button type="button" class="btn danger small" data-sdel="${x.id}">Delete</button></td></tr>`; }).join("") + "</table>"
      : '<p class="empty">Nothing added this month yet.</p>';
  }

  // ---------- subscriptions & monthly payments ----------
  // Can cancel = here (monthly or yearly). Owe a balance = Bills (debt). A name that matches a bill gets a gentle warning (no double counting).
  const subf = $("subForm");
  const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const inBills = (name) => { const n = norm(name); return n ? S.bills.find((b) => norm(b.name) === n) : null; };
  function subFields() { const y = subf.bill.value === "yearly"; subf.querySelector(".subYearly").hidden = !y; subf.querySelector(".subMonthly").hidden = y; $("subAmtLbl").textContent = y ? "$ per year" : "$ per month"; }
  function subWarn() { const b = inBills(subf.name.value); msg("subWarn", b ? "Already in Bills? \"" + b.name + "\" is there too; adding it here would count it twice in your monthly totals." : ""); }
  subf.bill.addEventListener("change", subFields); subf.name.addEventListener("input", subWarn);
  subf.addEventListener("submit", (e) => {
    e.preventDefault(); const name = subf.name.value.trim(), amt = pos(subf.amt.value), yearly = subf.bill.value === "yearly";
    if (!name) return msg("subMsg", "Type a name.", true);
    if (!(amt > 0)) return msg("subMsg", (yearly ? "$ per year" : "$ per month") + " must be more than 0.", true);
    let rec;
    if (yearly) { const r = L.parseYmd(subf.renew.value); if (!r) return msg("subMsg", "Pick the next renewal date.", true); rec = { id: uid(), name, amt, bill: "yearly", renew: L.toYmd(r), day: r.getDate(), mark: "" }; }
    else { const day = Number(subf.day.value); if (!Number.isInteger(day) || day < 1 || day > 31) return msg("subMsg", "Renew day must be 1 to 31.", true); rec = { id: uid(), name, amt, bill: "monthly", day, mark: "" }; }
    const dup = inBills(name);
    S.subs.push(rec); subf.reset(); subFields(); msg("subWarn", "");
    msg("subMsg", "Added " + name + "." + (dup ? " Note: \"" + dup.name + "\" is also in Bills; delete one so it isn't counted twice." : "")); save(); renderAll();
  });
  $("subList").addEventListener("click", (e) => {
    const d = e.target.dataset;
    if (d.mark) { const x = S.subs.find((y) => y.id === d.mark); x.mark = x.mark === d.v ? "" : d.v; save(); renderAll(); }
    if (d.subdel) twoClick(e.target, () => { S.subs = S.subs.filter((y) => y.id !== d.subdel); save(); renderAll(); });
  });
  const renewOn = (x) => { const r = L.parseYmd(x.renew); return r ? r.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""; };
  function renderSubs() {
    const xs = [...S.subs].sort((a, b) => (a.bill === "yearly") - (b.bill === "yearly") || a.day - b.day);
    $("subList").innerHTML = xs.length ? "<table><tr><th>Name</th><th>Billing</th><th class=num>$/month</th><th class=num>$/year</th><th class=num>Renews</th><th>Mark</th><th></th></tr>" +
      xs.map((x) => { const y = x.bill === "yearly", a = L.num(x.amt), dup = inBills(x.name);
        return `<tr><td>${esc(x.name)}${dup ? '<div class="planline yellow">Already in Bills? Counted twice.</div>' : ""}</td><td>${y ? '<span class="tag yearly">Yearly</span>' : "Monthly"}</td>
        <td class=num>${y ? "≈ " + money2(a / 12) : money2(a)}</td><td class=num>${money2(y ? a : a * 12)}</td><td class=num>${y ? renewOn(x) + " each year" : "day " + x.day}</td>
        <td><button type="button" class="pill keep${x.mark === "keep" ? " on" : ""}" data-mark="${x.id}" data-v="keep" aria-pressed="${x.mark === "keep"}">Keep</button> <button type="button" class="pill cancel${x.mark === "cancel" ? " on" : ""}" data-mark="${x.id}" data-v="cancel" aria-pressed="${x.mark === "cancel"}">Cancel</button></td>
        <td><button type="button" class="btn danger small" data-subdel="${x.id}">Remove</button></td></tr>`; }).join("") + "</table>"
      : '<p class="empty">Nothing here yet. Add subscriptions and other monthly payments you could cancel below.</p>';
    // reminder: yearly renewals this month
    const n = nowYm(), m0 = L.fromYm(n), m1 = L.fromYm(n + 1);
    const due = S.subs.filter((x) => x.bill === "yearly" && x.mark !== "cancel").flatMap((x) => L.renewalsBetween(x, m0, m1).map((d) => ({ x, d })));
    $("subRenew").hidden = !due.length;
    $("subRenew").innerHTML = due.length ? "<b>Renews this month:</b> " + due.map(({ x, d }) => `${esc(x.name)} ${money2(L.num(x.amt))} on ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`).join(" · ") + " (full yearly charge)." : "";
    const t = subTotal(), c = cancelTotal();
    $("subStats").innerHTML = xs.length ? `<div class="stat"><div class="muted">All (yearly counted ÷12)</div><div class="big">${money2(t)}/mo</div><div class="muted">${money2(t * 12)}/year</div></div>
      <div class="stat"><div class="muted">Marked Cancel</div><div class="big red">${money2(c)}/mo</div><div class="muted">${money2(c * 12)}/year</div></div>
      <div class="stat"><div class="muted">Left if you cancel those</div><div class="big">${money2(t - c)}/mo</div><div class="muted">${money2((t - c) * 12)}/year</div></div>` : "";
  }

  // ---------- which debt first ----------
  $("pinSel").addEventListener("change", (e) => { S.pin = e.target.value; save(); renderAll(); });
  $("compare").addEventListener("click", (e) => { const k = e.target.dataset.pick; if (k) { S.plan = k; if (S.planStart == null) S.planStart = nowYm(); save(); renderAll(); } });
  function renderFirst() {
    const ds = debts(), x = L.num(S.extra) || 0;
    $("extraLbl1").textContent = money(x);
    $("pinSel").innerHTML = '<option value="">None (follow the plan)</option>' + ds.map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join("");
    $("pinSel").value = ds.some((d) => d.id === S.pin) ? S.pin : "";
    if (!ds.some((d) => L.num(d.balance) > 0)) { $("compareFacts").textContent = ""; $("compare").innerHTML = '<p class="empty">Add your debts on the Bills tab (type: Debt, with balance and APR) to compare.</p>'; return; }
    const desc = { snowball: "Smallest balance first", avalanche: "Highest APR first" };
    const f = L.compareFacts(L.simulate(ds, "snowball", x, nowYm(), S.pin), L.simulate(ds, "avalanche", x, nowYm(), S.pin)), mo = (n) => n + (n === 1 ? " month" : " months");
    $("compareFacts").textContent = !f ? "" : f.same ? "Both plans pay your debts in the same order here, so the dates and interest are the same."
      : [f.interest > 0 ? `Avalanche saves ${money(f.interest)} more interest` : f.interest < 0 ? `Snowball saves ${money(-f.interest)} more interest` : "Both plans cost the same interest",
         f.months > 0 ? `Snowball pays off your first debt ${mo(f.months)} sooner` : f.months < 0 ? `Avalanche pays off your first debt ${mo(-f.months)} sooner` : "Both pay off a first debt in the same month"].join(" · ");
    $("compare").innerHTML = ["snowball", "avalanche"].map((k) => {
      const p = L.simulate(ds, k, x, nowYm(), S.pin), on = S.plan === k;
      return `<div class="card inner" style="${on ? "border-color:var(--blue)" : ""}"><h3>${k === "snowball" ? "Snowball" : "Avalanche"}</h3><div class="muted">${desc[k]}${S.pin ? " (your pinned debt first)" : ""}</div>
        <div class="scroll"><table><tr><th>#</th><th>Debt</th><th class=num>Paid off</th></tr>${p.order.map((o, i) => `<tr><td>${i + 1}</td><td>${esc(o.name)}</td><td class=num>${fmtYm(o.paidOffYm)}</td></tr>`).join("")}</table></div>
        <p>${p.stuck ? '<b class="red">Payments don\'t cover the interest; add extra or raise minimums.</b>' : `Debt-free: <b>${fmtYm(p.endYm)}</b><br>Total interest: <b>${money(p.interest)}</b>`}</p>
        <button type="button" class="btn${on ? "" : " ghost"}" data-pick="${k}">${on ? "Picked" : "Pick " + k}</button></div>`;
    }).join("");
  }

  // TOTAL row under "Target a specific debt"
  let tot = null;
  function totalRow(p) {
    if (!tot || !tot.rows) return "";
    const needTxt = !tot.targeted ? "–" : money(tot.need) + (tot.targeted < tot.rows ? ` <span class="muted">for ${tot.targeted} of ${tot.rows}</span>` : "") + (tot.passed ? ` <span class="red">+ ${tot.passed} passed</span>` : "");
    const hit = !tot.targeted || !p ? "" : tot.allHit ? '<span class="tag ok">Yes</span>' : '<span class="tag over">No</span>';
    return `<tr class="total"><td>TOTAL</td><td class=num>${money(tot.bal)}</td><td></td><td class=num>${needTxt}</td><td class=num>${p ? (tot.latest === Infinity ? "–" : fmtYm(tot.latest)) : ""}</td><td>${hit}</td><td></td></tr>`;
  }

  // ---------- debt-free date ----------
  function setExtra(v) { const n = pos(v); S.extra = Number.isFinite(n) ? Math.min(n, 100000) : 0; save(); renderAll(); }
  $("extra").addEventListener("input", (e) => setExtra(e.target.value));
  $("extraNum").addEventListener("change", (e) => setExtra(e.target.value));
  $("goal").addEventListener("change", () => { const v = ymRead($("goal").firstElementChild);
    if (v && L.parseYm(v) != null) { S.goal = v; msg("goalMsg", ""); save(); renderAll(); }
    else if (v === "") { msg("goalMsg", `Goal kept: ${fmtYm(L.parseYm(S.goal))}. Pick a month and a year to change it.`); $("goal").innerHTML = ymPick("", S.goal, thisYear(), thisYear() + 10, "Goal"); } });
  $("targetTable").addEventListener("change", (e) => {
    const w = e.target.closest("[data-tgt]"); if (!w) return; const id = w.dataset.tgt, v = ymRead(w);
    if (v === null) return;   // only month or only year picked so far: wait for the other
    if (v && L.parseYm(v) != null) S.targets[id] = v; else delete S.targets[id];
    save(); renderAll();
  });
  $("targetTable").addEventListener("click", (e) => { const id = e.target.dataset.pinme; if (id) { S.pin = S.pin === id ? "" : id; save(); renderAll(); } });
  function renderDate() {
    if (!$("goal").contains(document.activeElement) || !$("goal").firstElementChild) $("goal").innerHTML = ymPick("", S.goal, thisYear(), thisYear() + 10, "Goal"); if (document.activeElement !== $("extraNum")) $("extraNum").value = S.extra || ""; $("extra").value = Math.min(2000, S.extra || 0);
    const ds = debts(), has = ds.some((d) => L.num(d.balance) > 0), g = goalYm(), x = L.num(S.extra) || 0, n = nowYm();
    if (!has) { $("dateStats").innerHTML = '<p class="empty">Add your debts on the Bills tab first.</p>'; $("cutBox").innerHTML = ""; $("targetTable").innerHTML = ""; return; }
    if (!S.plan) { $("dateStats").innerHTML = '<p class="empty">Pick Snowball or Avalanche on "Which debt first" to see your dates.</p>'; $("cutBox").innerHTML = ""; }
    const mins = ds.reduce((t, d) => t + (L.num(d.balance) > 0 ? L.num(d.amount) || 0 : 0), 0);
    if (S.plan) {
      const p = L.simulate(ds, S.plan, x, n, S.pin), need = L.extraNeeded(ds, S.plan, n, g, S.pin);
      const diff = p.endYm == null ? null : g - p.endYm;
      $("dateStats").innerHTML = `<div class="row">
        <div class="stat"><div class="muted">Realistic debt-free date</div><div class="big">${p.stuck ? '<span class="red">never at this rate</span>' : fmtYm(p.endYm)}</div></div>
        <div class="stat"><div class="muted">Your goal: ${fmtYm(g)}</div><div class="big ${diff != null && diff >= 0 ? "green" : "red"}">${diff == null ? "–" : diff >= 0 ? "On track" + (diff ? " · " + diff + " mo early" : "") : -diff + " mo late"}</div></div>
        <div class="stat"><div class="muted">Total interest</div><div class="big">${p.stuck ? "–" : money(p.interest)}</div></div></div>
        <div class="row" style="margin-top:10px"><div class="stat"><div class="muted">Needed per month to hit your goal date</div><div class="big">${need === Infinity || g < n ? '<span class="red">not possible by then</span>' : money(mins + need) + '<span class="muted" style="font-size:15px;font-weight:400"> = minimums ' + money(mins) + " + extra " + money(need) + "</span>"}</div></div></div>
        <p class="note">Plan: ${S.plan === "snowball" ? "Snowball" : "Avalanche"}${S.pin ? " with " + esc((ds.find((d) => d.id === S.pin) || {}).name || "") + " first" : ""}. Change it on "Which debt first".</p>`;
      const cut = cancelTotal() + foodCut();
      if (cut > 0) {
        const b = L.simulate(ds, S.plan, x + cut, n, S.pin), sooner = p.months != null && b.months != null ? p.months - b.months : null;
        $("cutBox").innerHTML = `<h3>Cut spending → put it on debt</h3><div class="row"><div class="stat"><div class="muted">Subscriptions marked Cancel</div><div class="big">${money2(cancelTotal())}/mo</div></div>
          <div class="stat"><div class="muted">Food delivery: average down to your target</div><div class="big">${money(foodCut())}/mo</div></div>
          <div class="stat"><div class="muted">Cut ${money(cut)}/mo → debt-free</div><div class="big green">${b.stuck ? "–" : fmtYm(b.endYm) + (sooner != null ? " · " + sooner + " mo sooner" : "")}</div><div class="${!b.stuck && b.endYm <= g ? "green" : "red"}">${!b.stuck && b.endYm <= g ? "Meets your goal" : "Still after your goal"}</div></div></div>`;
      } else $("cutBox").innerHTML = '<h3>Cut spending → put it on debt</h3><p class="muted" style="margin:0">Mark subscriptions Cancel or set a food delivery target to see how much sooner.</p>';
    }
    const p = S.plan ? L.simulate(ds, S.plan, x, n, S.pin) : null;
    tot = { bal: 0, need: 0, targeted: 0, passed: 0, rows: 0, latest: null, allHit: true };
    $("targetTable").innerHTML = "<table><tr><th>Debt</th><th class=num>Balance</th><th>Paid off by</th><th class=num>Needs per month</th><th class=num>Your plan pays it off</th><th>Hits it?</th><th></th></tr>" +
      ds.filter((d) => L.num(d.balance) > 0).map((d) => {
        const t = S.targets[d.id] || "", tk = L.parseYm(t), months = tk == null ? null : tk - n + 1;
        const need = months == null ? null : L.paymentFor(d.balance, d.apr, months);
        const planYm = p ? (p.order.find((o) => o.id === d.id) || {}).paidOffYm : null;
        const hits = tk == null || !p ? "" : planYm != null && planYm <= tk ? '<span class="tag ok">Yes</span>' : '<span class="tag over">No</span>';
        tot.bal += L.num(d.balance); tot.rows++;
        if (tk != null) { tot.targeted++; if (need === Infinity) tot.passed++; else tot.need += need; if (!(p && planYm != null && planYm <= tk)) tot.allHit = false; }
        if (p) tot.latest = planYm == null || tot.latest === Infinity ? Infinity : Math.max(tot.latest ?? planYm, planYm);
        return `<tr><td>${esc(d.name)}</td><td class=num>${money(L.num(d.balance))}</td><td>${ymPick(`data-tgt="${d.id}"`, t, thisYear(), thisYear() + 10, "Paid off by for " + d.name)}</td>
          <td class=num>${need == null ? "–" : need === Infinity ? '<span class="red">that month has passed; pick a later one</span>' : money(need)}</td><td class=num>${p ? fmtYm(planYm) : '<span class="muted">pick a plan</span>'}</td><td>${hits}</td>
          <td><button type="button" class="btn ${S.pin === d.id ? "" : "ghost "}small" data-pinme="${d.id}">${S.pin === d.id ? "Pinned first" : "Pin first"}</button></td></tr>`;
      }).join("") + totalRow(p) + "</table>";
  }

  // ---------- progress ----------
  let editBal = null;   // the balance shown when the Edit form opened
  const declined = new Set();   // "Not now" on the offer (this visit only)
  $("checkList").addEventListener("change", (e) => { const id = e.target.dataset.paid; if (id) setPaid(id, nowYm(), e.target.checked); });
  function setPaid(key, n, on) {   // n = month index; same marks as the Bill calendar. key = a bill id, or "id#2" = part 2 of a split bill
    const id = String(key).replace(/#[1-3]$/, ""), bill = S.bills.find((b) => b.id === id); if (!bill) return;
    const k = L.toYm(n), before = new Set(S.paid[k] || []), set = new Set(before);
    const parts = isSplit(bill) ? partsNow(bill, n).filter((p) => p.part).map((p) => partKey(bill, p.part)) : [];
    if (parts.length) {   // a part = just that part; the whole bill (Progress) = every part. The bill counts as paid once all parts are.
      for (const x of key !== id ? [key] : parts) on ? set.add(x) : set.delete(x);
      if (parts.every((x) => set.has(x))) set.add(id); else set.delete(id);
    } else if (on) set.add(id); else set.delete(id);
    let note = "";
    if (parts.length && bill.type === "debt") {   // split debt: each checked part lowers the balance by that part (one record per part)
      const now = Date.now(), msgs = [];
      for (const p of partsNow(bill, n).filter((x) => x.part)) {
        const pk = partKey(bill, p.part), pid = L.partPayId(bill.id, k, p.i), had = S.pays.some((r) => r.id === pid);
        if (set.has(pk) && !before.has(pk) && !had) { const amt = Math.round(Math.min(p.amt, L.effBalance(bill, S.pays)) * 100) / 100;
          if (amt > 0) { S.pays.push({ id: pid, bill: bill.id, ym: k, amt, t: L.payTime(bill, now) }); msgs.push("part " + p.i + " −" + money2(amt)); } }
        else if (!set.has(pk) && before.has(pk) && had) { S.pays = S.pays.filter((r) => r.id !== pid); msgs.push("part " + p.i + " taken back"); }
      }
      if (msgs.length) note = `${bill.name}: ${msgs.join(", ")}. Balance now ${money2(L.effBalance(bill, S.pays))}.`;
    } else if (before.has(id) && !set.has(id)) {   // unchecking takes back that month's balance payment (once)
      declined.delete(id + k);
      const gone = S.pays.filter((p) => p.bill === id && p.ym === k && !L.payoutPay(p));
      if (gone.length) { S.pays = S.pays.filter((p) => !gone.includes(p)); const b = S.bills.find((x) => x.id === id);
        note = `Unchecked: ${b ? b.name : "that debt"}'s balance is back to ${money2(L.effBalance(b, S.pays))}.`; }
    }
    S.paid[k] = [...set]; save(); renderAll(); msg("checkMsg", note);
  }
  $("checkList").addEventListener("click", (e) => {
    const t = e.target, k = L.toYm(nowYm());
    if (t.dataset.lower) {
      const id = t.dataset.lower, b = S.bills.find((x) => x.id === id), inp = $("checkList").querySelector(`[data-lowamt="${id}"]`), amt = pos(inp ? inp.value : "");
      if (!b || !(amt > 0)) return msg("checkMsg", "Type the amount you paid (more than 0).", true);
      if (S.pays.some((p) => p.bill === id && p.ym === k && !L.payoutPay(p))) return renderAll();   // already lowered this month
      S.pays.push({ id: uid(), bill: id, ym: k, amt: Math.round(amt * 100) / 100, t: L.payTime(b, Date.now()) }); save(); renderAll();
      msg("checkMsg", `Lowered ${b.name}'s balance by ${money2(amt)}. It's now ${money2(L.effBalance(b, S.pays))}.`);
    } else if (t.dataset.undolow) {
      const id = t.dataset.undolow, b = S.bills.find((x) => x.id === id); S.pays = S.pays.filter((p) => !(p.bill === id && p.ym === k && !L.payoutPay(p))); save(); renderAll();
      msg("checkMsg", `Undone: ${b ? b.name : "that debt"}'s balance is back to ${money2(L.effBalance(b, S.pays))}.`);
    } else if (t.dataset.notnow) { declined.add(t.dataset.notnow + k); renderAll(); msg("checkMsg", ""); }
  });
  // under a checked DEBT row: the one-tap offer, or what was taken off (fixed bills: nothing new)
  function lowerCell(b, k, checked, n) {
    if (b.type !== "debt") return "";
    if (isSplit(b)) { const rs = S.pays.filter((p) => p.bill === b.id && p.ym === k && L.payPart(p));
      return rs.length ? `<div class="lowered">✓ Balance lowered by ${money2(rs.reduce((t, p) => t + p.amt, 0))} (${rs.map((p) => "part " + L.payPart(p)).sort().join(" + ")}) <span class="muted">(uncheck a part to undo)</span></div>` : ""; }
    const rec = S.pays.find((p) => p.bill === b.id && p.ym === k && !L.payoutPay(p));
    if (rec && !checked) return `<div class="lowered">Balance lowered by ${money2(rec.amt)} this month, but not checked off. <button type="button" class="btn ghost small" data-undolow="${b.id}">Undo</button></div>`;
    if (!checked) return "";
    if (rec) return `<div class="lowered">✓ Balance lowered by ${money2(rec.amt)} <span class="muted">(uncheck to undo)</span></div>`;
    if (declined.has(b.id + k) || !(L.effBalance(b, S.pays) > 0)) return "";
    const amt = Math.min(L.amountFor(b, n), L.effBalance(b, S.pays));
    return `<div class="lowerAsk">Lower ${esc(b.name)}'s balance by $<input data-lowamt="${b.id}" inputmode="decimal" value="${amt.toFixed(2)}" aria-label="Amount paid on ${esc(b.name)}">?
      <button type="button" class="btn small" data-lower="${b.id}">Lower it</button> <button type="button" class="btn ghost small" data-notnow="${b.id}">Not now</button></div>`;
  }
  function renderProg() {
    const ds = debts(), left = ds.reduce((t, d) => t + (L.num(d.balance) || 0), 0), start = ds.reduce((t, d) => t + Math.max(L.num(d.orig) || 0, L.num(d.balance) || 0), 0), paid = start - left;
    $("progStats").innerHTML = `<div class="stat"><div class="muted">Total debt left</div><div class="big">${money(left)}</div></div><div class="stat"><div class="muted">Paid off since you started</div><div class="big green">${money(paid)}</div></div>`;
    $("progBar").style.width = start > 0 ? (paid / start * 100).toFixed(1) + "%" : "0";
    const n = nowYm();
    $("hereLine").innerHTML = `<span class="yellow"><b>▶ You are here:</b></span> ${fmtYm(n)}` + (S.planStart != null ? ` · month ${n - S.planStart + 1} of your plan` : "") + ` · goal ${fmtYm(goalYm())}.`;
    const k = L.toYm(n), done = new Set(S.paid[k] || []), bs = S.bills.filter((b) => b.type !== "plan" && (!b.once || L.amountFor(b, n) > 0 || done.has(b.id))).sort((a, b) => a.due - b.due), d0 = L.fromYm(n);   // plans: Mark paid on Bills
    $("checkTitle").textContent = "Check off payments: " + d0.toLocaleDateString("en-US", { month: "long", year: "numeric" });
    $("checkList").innerHTML = bs.length ? "<table class=\"checkT\"><tr><th>Paid</th><th>Bill</th><th class=num>Due</th><th class=num>Amount</th></tr>" + bs.map((b) => `<tr><td class="c-chk"><input type="checkbox" data-paid="${b.id}" ${done.has(b.id) ? "checked" : ""} aria-label="Mark ${esc(b.name)} paid"></td><td class="c-name"><span class="nm">${esc(b.name)}</span>${lowerCell(b, k, done.has(b.id), n)}</td><td class="num c-due">${partsNow(b, n).map((p) => fmt(p.date)).join(" + ") || fmt(L.dueDate(d0.getFullYear(), d0.getMonth(), b.due))}</td><td class="num c-amt">${money2(L.amountFor(b, n))}</td></tr>`).join("") +
      `<tr><td></td><td><b>Paid ${bs.filter((b) => done.has(b.id)).length} of ${bs.length}</b></td><td></td><td class=num><b>${money2(bs.filter((b) => done.has(b.id)).reduce((t, b) => t + L.amountFor(b, n), 0))}</b></td></tr></table>` : '<p class="empty">Add bills on the Bills tab.</p>';
    $("balBars").innerHTML = ds.length ? ds.map((d) => { const st = Math.max(L.num(d.orig) || 0, L.num(d.balance) || 0), b = L.num(d.balance) || 0;
      return `<div style="margin-bottom:10px"><div class="row" style="justify-content:space-between"><span>${esc(d.name)}</span><span class="muted">${money(b)} left of ${money(st)}</span></div><div class="bar"><i style="width:${st > 0 ? ((st - b) / st * 100).toFixed(0) : 0}%"></i></div></div>`; }).join("")
      : '<p class="empty">No debts yet.</p>';
  }

  // ---------- 2027 Planner: Today (daily passage + streak); Dark/Light remembered on this device only ----------
  const THEME = "debtPlanner.theme27";
  function p27Theme(m) {
    m = m === "light" ? "light" : "dark"; $("p27").classList.toggle("light", m === "light"); document.body.classList.toggle("light", m === "light");
    document.querySelector("meta[name=theme-color]")?.setAttribute("content", m === "light" ? "#faf7ff" : "#120f1a");
    document.querySelectorAll("#p27Theme button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.m === m)));
    try { localStorage.setItem(THEME, m); } catch {}
  }
  const readSet = () => new Set(S.reads.map((x) => x.d));
  function streak(set, today) {   // days in a row ending today, or ending yesterday if today isn't marked yet
    const d = new Date(today); if (!set.has(L.toYmd(d))) d.setDate(d.getDate() - 1);
    let n = 0; while (set.has(L.toYmd(d))) { n++; d.setDate(d.getDate() - 1); } return n;
  }
  function renderP27() {
    const now = todayCT(), y = now.getFullYear(), early = y < 2027;
    const day = early ? new Date(2027, 0, 1) : now, key = L.toYmd(day);
    const md = key.slice(5) === "02-29" ? "02-28" : key.slice(5), p = (window.DPP && DPP.days[md]) || null;
    const doy = Math.round((Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) - Date.UTC(day.getFullYear(), 0, 1)) / 864e5) + 1;
    const set = readSet(), done = set.has(key), st = early ? 0 : streak(set, now);
    const yr = [...set].filter((d) => d.startsWith(day.getFullYear() + "-")).length;
    $("p27Date").textContent = early ? "Starts Fri · Jan 1 2027" : day.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }).replace(/,/g, " ·");
    $("p27Day").textContent = "DAY " + String(doy).padStart(2, "0");
    $("p27Streak").textContent = st;
    $("p27Ref").textContent = p ? (early ? "Jan 1 passage · " : "Today's passage · ") + p.ref + " (KJV)" : "Today's passage";
    $("p27Text").textContent = p ? p.text : "Passage not found.";
    $("p27Theme2").textContent = p ? DPP_MONTH(day) + " theme: " + p.theme : "";
    const b = $("p27Read"); b.disabled = early; b.setAttribute("aria-pressed", String(done));
    b.textContent = early ? "Opens Jan 1" : done ? "✓ Read today (tap to undo)" : "📖 Mark today read";
    $("p27Count").textContent = early ? "365 passages, one a day." : yr + " of 365 read this year.";
    renderP27v();
  }
  const DPP_MONTH = (d) => d.toLocaleDateString("en-US", { month: "long" });
  $("p27Read").addEventListener("click", () => {
    const now = todayCT(); if (now.getFullYear() < 2027) return;
    const d = L.toYmd(now), id = "rd" + d.replace(/-/g, "");
    if (S.reads.some((x) => x.id === id)) S.reads = S.reads.filter((x) => x.id !== id); else S.reads = [...S.reads, { id, d }];
    save(); renderP27();
  });
  $("p27Theme").addEventListener("click", (e) => { const m = e.target.closest("button")?.dataset.m; if (m) p27Theme(m); });
  { let m = "dark"; try { m = localStorage.getItem(THEME) || "dark"; } catch {} p27Theme(m); }

  // ---------- 2027 Planner, the rest of the tab: Today (Top 3, Due today, Habits, note), This week, Habits, Month review,
  // Quarters, Year. All typed by hand; synced like everything else (lists habits / hdone / plan27, fixed ids per day/week/month). ----------
  const SUB = "debtPlanner.p27sub", SUBS27 = ["today", "week", "habits", "month", "quarters", "year"];
  const LK = { day: "top", week: "pri", qtr: "pri", year: "goals" }, NSL = { day: 3, week: 3, qtr: 5, year: 5 };
  const slots = (n) => Array.from({ length: n }, () => ({ t: "", done: false }));
  const FRESH27 = { day: () => ({ top: slots(3), note: "" }), week: () => ({ pri: slots(3), note: "" }), month: () => ({ wins: "", diff: "", focus: "" }),
    qtr: () => ({ pri: slots(5) }), year: () => ({ why: "", goals: slots(5) }), book: () => ({ title: "", page: "" }) };
  // reading, kept small: one book + a daily tick
  const READ10 = "hbread10min", READ10_NAME = "Read 10 min";
  function bookCard() {
    const real = todayCT().getFullYear() >= 2027, d = L.toYmd(p27Today()), b = get27("bkcurrent", "book");
    const set = new Set(S.hdone.filter((x) => x.h === READ10).map((x) => x.d)), done = set.has(d), st = real ? streak(set, todayCT()) : 0;
    return `<h3>📚 Currently reading <span class="p27tag">${READ10_NAME}</span></h3>` +
      `<div class="p27book"><input type="text" maxlength="120" data-txt="bkcurrent|book|title" value="${esc(b.title)}" placeholder="Book title" aria-label="Book title">` +
      `<label class="p27pg">Page <input type="text" inputmode="numeric" maxlength="5" data-txt="bkcurrent|book|page" value="${esc(b.page)}" placeholder="–" aria-label="Page (optional)"></label></div>` +
      `<div class="p27bookrow"><button type="button" class="p27btn" id="p27Book" aria-pressed="${done}" ${real ? "" : "disabled"}>${!real ? "Opens Jan 1" : done ? "✓ Read today (tap to undo)" : "📖 I read 10 min today"}</button>` +
      `<span class="p27bst">🔥 <b>${st}</b> day${st === 1 ? "" : "s"} in a row</span></div>` +
      `<div class="p27tm"><div class="p27tmn p27num" id="p27Tm" role="timer" aria-live="off">${tmText()}</div><div class="p27tmb">` +
      `<button type="button" class="p27btn" data-tm="go">${TM.end ? "Pause" : TM.left < TM0 && TM.left > 0 ? "Resume" : "Start"}</button><button type="button" class="p27ghost" data-tm="reset">Reset</button></div>` +
      `<div class="p27soon" id="p27TmMsg" role="status">${TM.msg}</div></div>`;
  }
  // 10-minute reading timer: counts from the clock, so it keeps going on other tabs; at 0 a soft chime
  // (made in the page, no sound file, works offline) and "Read 10 min" is ticked for today. Not kept after a reload.
  const TM0 = 10 * 60 * 1000, TM = { end: 0, left: TM0, msg: "" };
  let tmTick = null;
  const tmLeft = () => (TM.end ? Math.max(0, TM.end - Date.now()) : TM.left);
  const tmText = () => { const s = Math.ceil(tmLeft() / 1000); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
  function chime() {
    try { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const c = new A(), t = c.currentTime;
      [[659.25, 0], [880, 0.35], [1318.5, 0.7]].forEach(([f, at]) => { const o = c.createOscillator(), g = c.createGain(); o.type = "sine"; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(0.25, t + at + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 1.2);
        o.connect(g).connect(c.destination); o.start(t + at); o.stop(t + at + 1.3); });
      setTimeout(() => c.close().catch(() => {}), 2500); } catch {}
  }
  function tmPaint() { const n = $("p27Tm"); if (n) n.textContent = tmText(); }
  function tmLoop() {
    clearInterval(tmTick); tmTick = setInterval(() => {
      tmPaint(); if (!TM.end || tmLeft() > 0) return;
      clearInterval(tmTick); TM.end = 0; TM.left = TM0; chime();
      const d = L.toYmd(todayCT()), had = S.hdone.some((x) => x.h === READ10 && x.d === d);
      if (!had && todayCT().getFullYear() >= 2027) { tickBook(); TM.msg = "10 minutes done! Read 10 min is ticked for today. 🔥"; }
      else TM.msg = "10 minutes done!";
      renderP27v();
    }, 250);
  }
  function tmGo() {
    if (TM.end) { TM.left = tmLeft(); TM.end = 0; clearInterval(tmTick); }
    else { if (TM.left <= 0) TM.left = TM0; TM.end = Date.now() + TM.left; TM.msg = ""; tmLoop(); }
    renderP27v();
  }
  function tmReset() { clearInterval(tmTick); TM.end = 0; TM.left = TM0; TM.msg = ""; renderP27v(); }
  function tickBook() {
    if (todayCT().getFullYear() < 2027) return;
    if (!S.habits.some((h) => h.id === READ10)) S.habits = [...S.habits, { id: READ10, name: READ10_NAME, days: "daily" }];
    toggleHabit(READ10, L.toYmd(todayCT()));
  }
  const ymdId = (d) => L.toYmd(d).replace(/-/g, "");
  const addD = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const monday = (d) => addD(d, -((d.getDay() + 6) % 7));
  const p27Today = () => { const n = todayCT(); return n.getFullYear() < 2027 ? new Date(2027, 0, 1) : n; };   // the day the planner shows
  const P27Y = () => p27Today().getFullYear();
  const get27 = (id, k) => S.plan27.find((r) => r.id === id) || { id, k, ...FRESH27[k]() };
  function put27(id, k, fn) { const r = JSON.parse(JSON.stringify(get27(id, k))); fn(r); S.plan27 = [...S.plan27.filter((x) => x.id !== id), r]; save(); }
  const SUGGEST = ["Read 10 min", "No Uber Eats", "Traded only on signals (or no trades)", "No new subscriptions", "Cooked at home", "Moved my body"];
  const allHabits = () => [{ id: "read", name: "Read today's passage", days: "daily" }, ...S.habits];
  const counts = (h, d) => h.days !== "weekdays" || (d.getDay() > 0 && d.getDay() < 6);   // weekdays = market days (Mon to Fri)
  function doneSets() { const hs = new Set(S.hdone.map((x) => x.h + "|" + x.d)); const rs = readSet(); return (h, ymd) => h === "read" ? rs.has(ymd) : hs.has(h + "|" + ymd); }
  function toggleHabit(h, ymd) {
    if (ymd > L.toYmd(todayCT())) return;   // days that haven't come yet can't be marked
    if (h === "read") { const id = "rd" + ymd.replace(/-/g, ""); S.reads = S.reads.some((x) => x.id === id) ? S.reads.filter((x) => x.id !== id) : [...S.reads, { id, d: ymd }]; }
    else { if (!S.habits.some((x) => x.id === h)) return; const id = "x" + ymd.replace(/-/g, "") + h;
      S.hdone = S.hdone.some((x) => x.id === id) ? S.hdone.filter((x) => x.id !== id) : [...S.hdone, { id, h, d: ymd }]; }
    save();
  }
  function score(h, from, to, isDone) {   // days done / days that count, from..to (to = today at most)
    const end = new Date(Math.min(to, todayCT())); let done = 0, n = 0;
    for (let d = new Date(from); d <= end; d = addD(d, 1)) if (counts(h, d)) { n++; if (isDone(h.id, L.toYmd(d))) done++; }
    return { done, n, pct: n ? Math.round(done / n * 100) : null };
  }
  const pctWord = (p) => p == null ? "" : p >= 80 ? "strong" : p >= 50 ? "building" : "starting";
  // bills due on day d: regular bills by due day, buy-now-pay-later plans by their payment dates
  function dueOn(d) {
    const key = L.toYmd(d), out = [];
    for (const b of S.bills) {
      if (b.type === "plan") { if (L.planDates(b).some((x) => L.toYmd(x) === key)) out.push({ b, plan: true, amt: Math.max(0, L.num(b.amount) || 0) }); }
      else for (const p of partsNow(b, L.ym(d))) if (L.toYmd(p.date) === key) out.push({ b, amt: p.amt, part: p.part });
    }
    return out;
  }
  function dueRows(d, withDay) {
    return dueOn(d).map(({ b, plan, amt, part }) => `<tr>${withDay ? `<td>${fmt(d)}</td>` : ""}<td>${esc(b.name)}${ptag(part)}${plan ? ' <span class="muted">(mark paid on Bills)</span>' : ""}</td><td class=num>${money2(amt)}</td>` +
      `<td>${plan ? "" : `<label class="p27chk"><input type="checkbox" data-wpaid="${partKey(b, part)}" data-ym="${L.ym(d)}" ${paidKey(b, d, part) ? "checked" : ""}> Paid</label>`}</td></tr>`).join("");
  }
  const slotHtml = (id, k, r, ph, list) => r[LK[k]].map((s, i) => `<div class="p27slot"><input type="checkbox" data-sdone="${id}|${k}|${i}" ${s.done ? "checked" : ""} aria-label="Done ${i + 1}">` +
    `<input type="text" maxlength="140" data-stext="${id}|${k}|${i}" value="${esc(s.t)}" placeholder="${esc(ph(i))}"${list ? ` list="${list}"` : ""}></div>`).join("");
  const area = (id, k, f, label, ph) => `<label class="p27lab">${label}<textarea rows="3" maxlength="1500" data-txt="${id}|${k}|${f}" placeholder="${esc(ph)}">${esc(get27(id, k)[f])}</textarea></label>`;
  const qOf = (d) => Math.floor(d.getMonth() / 3) + 1;
  const qId = (y, q) => "qt" + y + "q" + q;
  function qList(d) {   // this quarter's priorities, offered when typing the week's 3 (a <datalist>)
    const q = get27(qId(d.getFullYear(), qOf(d)), "qtr").pri.filter((s) => s.t.trim() && !s.done);
    return `<datalist id="p27q">${q.map((s) => `<option value="${esc(s.t)}"></option>`).join("")}</datalist>`;
  }
  function habitBoxes(days, isDone) {   // one row per habit; boxes = the given days
    const today = L.toYmd(todayCT());
    return allHabits().map((h) => `<div class="p27hab"><div class="nm">${esc(h.name)}${h.days === "weekdays" ? ' <span class="muted">· Mon to Fri</span>' : ""}</div><div class="bx">` +
      days.map((d) => { const k = L.toYmd(d), on = counts(h, d), fut = k > today;
        return `<label class="p27box${fut ? " fut" : ""}${on ? "" : " off"}" title="${fmt(d)}"><span>${"SMTWTFS"[d.getDay()]}<br>${d.getDate()}</span>` +
          `<input type="checkbox" data-hab="${h.id}|${k}" ${isDone(h.id, k) ? "checked" : ""} ${fut || !on ? "disabled" : ""} aria-label="${esc(h.name)} ${fmt(d)}"></label>`; }).join("") + "</div></div>").join("");
  }

  // "Trading today" on the Today page, from the Options Helper on this PC (via this planner's server, GET /api/helper).
  // Shown only: kept in this variable, never in S, localStorage or the sync file. Phone = "PC only".
  let HF = null, hfAt = 0, hfBusy = false;
  const sgn = (n) => (n > 0 ? "+" : n < 0 ? "−" : "") + money2(Math.abs(n));
  function tradeCard() {
    const h = "<h3>Trading today</h3>";
    if (!PC) return h + '<p class="p27soon">PC only: your trades, day P&amp;L and funded account show on the PC planner.</p>';
    if (!HF) return h + '<p class="p27soon">Checking the helper…</p>';
    if (!HF.ok) return h + '<p class="p27soon">Helper not running. Open the Options Helper to see today\'s trades here.</p>';
    const o = HF.options || {}, y = String(P27Y());
    const pl = o.total != null ? o.total : o.closedPl;
    let out = h + `<div class="p27stats"><div><small>Options trades</small><b>${o.trades == null ? "–" : o.trades}</b><span>logged in the helper today</span></div>` +
      `<div><small>Day P&amp;L</small><b class="${pl > 0 ? "p27up" : pl < 0 ? "p27dn" : ""}">${pl == null ? "–" : sgn(pl)}</b><span>${o.openPl ? "open " + sgn(o.openPl) : "closed trades"}</span></div></div>`;
    const acc = HF.accounts;
    if (acc && acc.length) {
      const paidY = acc.flatMap((a) => a.payouts || []).filter((p) => p.date.startsWith(y));
      out += '<div class="p27acc">' + acc.map((a) => {
        if (a.err) return `<div><b>${esc(a.name)}</b> <span class="muted">${esc(a.err)}</span></div>`;
        const bits = [a.phase === "funded" ? "Funded" : "Eval", a.status === "passed" ? "passed" : a.status === "failed" ? "failed" : "",
          a.balance != null ? "balance " + money2(a.balance) : "", a.phase !== "funded" && a.left != null ? money2(a.left) + " to target" : "",
          a.phase === "funded" && a.cushion != null ? "cushion " + money2(a.cushion) : "", a.pct != null ? "consistency " + Math.round(a.pct) + "%" + (a.consOk ? " ✓" : "") : "",
          a.days != null ? a.days + " payout days" + (a.minDays != null ? " (" + a.minDays + " needed)" + (a.days >= a.minDays ? " ✓" : "") : "") : ""].filter(Boolean);
        return `<div><b>${esc(a.name)}</b> <span class="muted">${esc(bits.join(" · "))}</span></div>`; }).join("") + "</div>" +
        `<p class="p27soon">Payouts in ${y}: ${paidY.length ? money2(paidY.reduce((s, p) => s + p.amt, 0)) + " (" + paidY.length + ")" : "none yet"}.${HF.stale ? " Futures numbers are over a day old: open the Futures tab in the helper to refresh." : ""}</p>`;
    } else if (acc) out += '<p class="p27soon">No futures accounts in the helper.</p>';
    else out += '<p class="p27soon">Futures: open the Futures tab in the helper once so it can share its summary.</p>';
    return out;
  }
  async function loadHF(force) {
    if (!PC || hfBusy || (!force && HF && Date.now() - hfAt < 60000)) return;
    hfBusy = true;
    try { const r = await fetch("/api/helper", { signal: AbortSignal.timeout(4000) }); HF = await r.json(); } catch { HF = { ok: false }; }
    hfAt = Date.now(); hfBusy = false;
    const c = $("p27Trade"); if (c) c.innerHTML = tradeCard(); if ($("hTradeIn")) { $("hTradeIn").innerHTML = tradeCard(); $("hTrade").classList.toggle("hoff", !(HF && HF.ok)); }
  }
  if (PC) setInterval(() => { if (((p27Sub === "today" && $("p27").classList.contains("on")) || $("home").classList.contains("on")) && !document.hidden) loadHF(true); }, 120000);
  const VIEWS27 = {
    today() {
      const d = p27Today(), id = "dy" + ymdId(d), r = get27(id, "day"), isDone = doneSets(), real = todayCT().getFullYear() >= 2027;
      const due = dueRows(d, false);
      return `<div class="p27card"><h3>Top 3 for today</h3>${slotHtml(id, "day", r, (i) => ["Most important thing", "Second", "Third"][i])}</div>` +
        `<div class="p27card" id="p27BookCard">${bookCard()}</div>` +
        `<div class="p27card"><h3>Due today${real ? "" : " (Jan 1)"}</h3>${due ? `<table><tr><th>Bill</th><th class=num>Amount</th><th></th></tr>${due}</table><p class="p27soon">Same check-offs as the Debt-free date tab: checking here checks there too.</p>` : (() => { const next = [1, 2, 3, 4, 5, 6, 7].map((i) => dueRows(addD(d, i), true)).join("");   // nothing today: the next 7 days fill the card
          return '<p class="p27soon">Nothing due today. 🎉</p>' + (next ? `<h3 class="p27next">Next 7 days</h3><table><tr><th>Day</th><th>Bill</th><th class=num>Amount</th><th></th></tr>${next}</table>` : '<p class="p27soon">Nothing in the next 7 days either.</p>'); })()}</div>` +
        `<div class="p27card"><h3>Today's habits</h3>${habitBoxes([d], isDone)}${S.habits.length ? "" : '<p class="p27soon">Pick your habits on the Habits page.</p>'}</div>` +
        `<div class="p27card" id="p27Trade">${tradeCard()}</div>` +
        `<div class="p27card">${area(id, "day", "note", "<h3>Note for today</h3>", "Anything on your mind")}</div>`;
    },
    week() {
      const d = p27Today(), m0 = monday(d), days = [0, 1, 2, 3, 4, 5, 6].map((i) => addD(m0, i)), id = "wk" + ymdId(m0), r = get27(id, "week"), isDone = doneSets();
      const items = days.flatMap((x) => dueOn(x).map((o) => ({ ...o, d: x }))), total = items.reduce((t, o) => t + o.amt, 0);
      const pd = L.payDates(S.pay, addD(m0, 7)).filter((x) => x >= m0), pay = L.num(S.pay.amount) || 0;
      const rows = days.map((x) => dueRows(x, true)).join("");
      return `<div class="p27card"><h3>Week of ${fmt(m0)} to ${fmt(days[6])}</h3><div class="p27stats">` +
        `<div><small>Bills due</small><b>${money2(total)}</b><span>${items.length} bill${items.length === 1 ? "" : "s"}</span></div>` +
        `<div><small>Payday</small><b>${pd.length ? pd.map(fmt).join(", ") : "none this week"}</b><span>${pd.length && pay ? money2(pay * pd.length) : ""}</span></div>` +
        (pd.length && pay ? `<div><small>Left after bills</small><b>${money2(pay * pd.length - total)}</b><span>pay minus bills due</span></div>` : "") + `</div></div>` +
        `<div class="p27card"><h3>This week's 3 priorities</h3>${slotHtml(id, "week", r, (i) => i ? "Priority " + (i + 1) : "Tap to pick from this quarter, or type", "p27q")}${qList(d)}` +
        `<p class="p27soon">Suggestions come from this quarter's list on the Quarters page.</p></div>` +
        `<div class="p27card"><h3>Habits this week</h3>${habitBoxes(days, isDone)}</div>` +
        `<div class="p27card"><h3>Bills due this week</h3>${rows ? `<table><tr><th>Day</th><th>Bill</th><th class=num>Amount</th><th></th></tr>${rows}</table>` : '<p class="p27soon">Nothing due this week.</p>'}</div>` +
        `<div class="p27card">${area(id, "week", "note", "<h3>Note for the week</h3>", "Plans, wins, reminders")}</div>`;
    },
    habits() {
      const d = p27Today(), y = d.getFullYear(), m = d.getMonth(), first = new Date(y, m, 1), last = new Date(y, m + 1, 0), isDone = doneSets();
      const pad = (first.getDay() + 6) % 7;
      const grid = (h) => { const out = []; for (let i = 0; i < pad; i++) out.push('<span class="p27box blank"></span>');
        const today = L.toYmd(todayCT());
        for (let x = new Date(first); x <= last; x = addD(x, 1)) { const k = L.toYmd(x), on = counts(h, x), fut = k > today;
          out.push(`<label class="p27box${fut ? " fut" : ""}${on ? "" : " off"}" title="${fmt(x)}"><span>${x.getDate()}</span><input type="checkbox" data-hab="${h.id}|${k}" ${isDone(h.id, k) ? "checked" : ""} ${fut || !on ? "disabled" : ""} aria-label="${esc(h.name)} ${fmt(x)}"></label>`); }
        return out.join(""); };
      const have = new Set(S.habits.map((h) => h.name.toLowerCase()));
      return `<div class="p27card"><h3>Habit tracker · ${first.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</h3><p class="p27soon">Tap a box to mark a day. Days that haven't come yet are faded.</p>` +
        allHabits().map((h) => { const s = score(h, first, last, isDone);
          return `<div class="p27mon"><div class="nm">${esc(h.name)} <span class="muted">${s.n ? `${s.done} / ${s.n} · ${s.pct}% ${pctWord(s.pct)}` : ""}</span></div><div class="wk"><i>M</i><i>T</i><i>W</i><i>T</i><i>F</i><i>S</i><i>S</i></div><div class="cal">${grid(h)}</div></div>`; }).join("") + "</div>" +
        `<div class="p27card"><h3>Your habits</h3><p class="p27soon">You pick these. "Read today's passage" is always on and follows the Today button.</p>` +
        (S.habits.length ? S.habits.map((h) => `<div class="p27hrow"><input type="text" maxlength="60" data-hname="${h.id}" value="${esc(h.name)}" aria-label="Habit name">` +
          `<select data-hdays="${h.id}" aria-label="Which days"><option value="daily"${h.days === "daily" ? " selected" : ""}>Every day</option><option value="weekdays"${h.days === "weekdays" ? " selected" : ""}>Mon to Fri</option></select>` +
          `<button type="button" class="p27ghost" data-hdel="${h.id}">Remove</button></div>`).join("") : '<p class="p27soon">No habits yet. Tap an idea below or type your own.</p>') +
        `<form id="p27HAdd" class="p27hrow"><input type="text" name="h" maxlength="60" placeholder="New habit" aria-label="New habit"><select name="days" aria-label="Which days"><option value="daily">Every day</option><option value="weekdays">Mon to Fri</option></select><button type="submit" class="p27btn small">+ Add</button></form>` +
        `<div class="p27ideas">${SUGGEST.filter((s) => !have.has(s.toLowerCase())).map((s) => `<button type="button" class="p27ghost" data-hsug="${esc(s)}">+ ${esc(s)}</button>`).join("")}</div><div class="p27soon" id="p27HMsg" role="status"></div></div>`;
    },
    month() {
      const t = p27Today(), n = p27Mon == null ? L.ym(t) : p27Mon, d0 = L.fromYm(n), y = d0.getFullYear(), m = d0.getMonth(), last = new Date(y, m + 1, 0), k = L.toYm(n), isDone = doneSets();
      const id = "mo" + k.replace("-", ""), fc = foodCat(), food = fc ? spentIn(fc.id, k) : 0, foodPrev = fc ? spentIn(fc.id, L.toYm(n - 1)) : 0;
      const debt = S.pays.filter((p) => p.ym === k).reduce((s, p) => s + p.amt, 0);
      const bs = S.bills.filter((b) => b.type !== "plan"), paid = (S.paid[k] || []).length;
      const rs = readSet(); let read = 0, best = 0, run = 0;
      for (let x = new Date(y, m, 1); x <= last; x = addD(x, 1)) { if (rs.has(L.toYmd(x))) { read++; run++; best = Math.max(best, run); } else run = 0; }
      const cut = S.subs.filter((s) => s.mark === "cancel").length;
      const hab = allHabits().map((h) => { const s = score(h, new Date(y, m, 1), last, isDone); return `<tr><td>${esc(h.name)}</td><td class=num>${s.n ? s.done + " / " + s.n : "–"}</td><td class=num>${s.pct == null ? "–" : s.pct + "% " + pctWord(s.pct)}</td></tr>`; }).join("");
      const first = L.ym(new Date(2027, 0, 1));
      return `<div class="p27card"><div class="p27mnav"><button type="button" class="p27ghost" data-mo="${n - 1}" ${n <= first ? "disabled" : ""} aria-label="Previous month">◀</button><h3>Month review · ${d0.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</h3><button type="button" class="p27ghost" data-mo="${n + 1}" ${n >= L.ym(t) ? "disabled" : ""} aria-label="Next month">▶</button></div>` +
        `<div class="p27stats"><div><small>Debt paid</small><b>${money2(debt)}</b><span>from balance updates you checked off</span></div>` +
        `<div><small>Bills checked off</small><b>${paid} of ${bs.length}</b><span>Debt-free date tab</span></div>` +
        `<div><small>${fc ? esc(fc.name) : "Food delivery"}</small><b>${money2(food)}</b><span>last month: ${money2(foodPrev)}</span></div>` +
        `<div><small>Subscriptions</small><b>${money2(subTotal())}/mo</b><span>${cut} marked Cancel</span></div>` +
        `<div><small>Passages read</small><b>${read} of ${last.getDate()}</b><span>longest streak: ${best} day${best === 1 ? "" : "s"}</span></div>` +
        (() => { const t = L.payoutTotals(S.payouts, k + "-01", k + "-31"); return `<div><small>Payouts</small><b>${money2(t.amt)}</b><span>${t.n ? money2(t.debt) + " to debt · " + money2(t.evals) + " to evals" : "none logged"}</span></div>`; })() + `</div></div>` +
        `<div class="p27card"><h3>Habits this month</h3><table><tr><th>Habit</th><th class=num>Days</th><th class=num>Score</th></tr>${hab}</table></div>` +
        `<div class="p27card">${area(id, "month", "wins", "<h3>Wins</h3>", "What went well")}${area(id, "month", "diff", "<h3>What I'll do differently</h3>", "One change for next month")}${area(id, "month", "focus", "<h3>Next month's focus</h3>", "The one thing")}</div>`;
    },
    quarters() {
      const t = p27Today(), y = t.getFullYear(), cur = qOf(t), M = ["Jan to Mar", "Apr to Jun", "Jul to Sep", "Oct to Dec"];
      return [1, 2, 3, 4].map((q) => { const id = qId(y, q), r = get27(id, "qtr"), used = r.pri.filter((s) => s.t.trim()), dn = used.filter((s) => s.done).length;
        return `<div class="p27card${q === cur ? " now" : ""}"><h3>Q${q} · ${M[q - 1]}${q === cur ? ' <span class="p27tag">now</span>' : ""}</h3>${slotHtml(id, "qtr", r, (i) => i ? "Priority " + (i + 1) : "Biggest goal for Q" + q)}<p class="p27soon">${used.length ? dn + " of " + used.length + " done" : "Up to 5 priorities."}</p></div>`; }).join("") +
        `<p class="p27soon">Each week's 3 priorities can come from the quarter you're in.</p>`;
    },
    year() {
      const y = P27Y(), id = "yr" + y, r = get27(id, "year"), isDone = doneSets(), fc = foodCat(), rs = readSet(), now = L.ym(todayCT());
      const debts = S.bills.filter((b) => b.type === "debt"), left = debts.reduce((s, b) => s + (L.num(L.effBalance(b, S.pays)) || 0), 0);
      const readY = [...rs].filter((x) => x.startsWith(y + "-")).length;
      const rows = Array.from({ length: 12 }, (_, m) => { const n = L.ym(new Date(y, m, 1)), k = L.toYm(n), last = new Date(y, m + 1, 0);
        if (n > now) return `<tr><td>${MON[m]}</td><td class=num>–</td><td class=num>–</td><td class=num>–</td><td class=num>–</td><td class=num>–</td></tr>`;
        const sc = allHabits().map((h) => score(h, new Date(y, m, 1), last, isDone)).filter((s) => s.n), hp = sc.length ? Math.round(sc.reduce((a, s) => a + s.pct, 0) / sc.length) : null;
        let rd = 0; for (let x = new Date(y, m, 1); x <= last; x = addD(x, 1)) if (rs.has(L.toYmd(x))) rd++;
        return `<tr><td>${MON[m]}</td><td class=num>${money2(S.pays.filter((p) => p.ym === k).reduce((s, p) => s + p.amt, 0))}</td><td class=num>${fc ? money2(spentIn(fc.id, k)) : "–"}</td><td class=num>${hp == null ? "–" : hp + "%"}</td><td class=num>${rd}</td><td class=num>${money2(L.payoutTotals(S.payouts, k + "-01", k + "-31").amt)}</td></tr>`; }).join("");
      return `<div class="p27card"><h3>${y} · Debt-free year</h3>${area(id, "year", "why", "<b>My why</b>", "Why being debt-free matters to you")}</div>` +
        `<div class="p27card"><div class="p27stats"><div><small>Debt left</small><b>${money2(left)}</b><span>${debts.length} debt${debts.length === 1 ? "" : "s"} · Bills tab</span></div>` +
        `<div><small>Passages read</small><b>${readY} of 365</b><span>this year</span></div></div><p class="p27soon">Your debt-free date is on the Debt-free date tab. It updates when you check off payments.</p></div>` +
        `<div class="p27card"><h3>Goals for ${y}</h3>${slotHtml(id, "year", r, (i) => i ? "Goal " + (i + 1) : "Debt-free by December")}</div>` +
        `<div class="p27card"><h3>Month by month</h3><table><tr><th>Month</th><th class=num>Debt paid</th><th class=num>${fc ? esc(fc.name) : "Food delivery"}</th><th class=num>Habits</th><th class=num>Read</th><th class=num>Payouts</th></tr>${rows}</table></div>`;
    },
  };
  let p27Sub = "today", p27Mon = null;
  try { const v = localStorage.getItem(SUB); if (SUBS27.includes(v)) p27Sub = v; } catch {}
  function renderP27v() {
    const v = $("p27v"), a = document.activeElement;
    if (v.contains(a) && (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && a.type === "text") || a.tagName === "SELECT")) return;   // don't wipe what is being typed
    document.querySelectorAll("#p27Sub button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.s === p27Sub)));
    $("p27Hero").hidden = p27Sub !== "today";
    v.dataset.v = p27Sub;   // the PC grid layout per page (style only)
    v.innerHTML = VIEWS27[p27Sub]();
    if (p27Sub === "today") loadHF(false);
  }
  $("p27Sub").addEventListener("click", (e) => { const s = e.target.closest("button")?.dataset.s; if (!SUBS27.includes(s)) return; p27Sub = s; try { localStorage.setItem(SUB, s); } catch {} renderP27v(); });
  const parts = (v) => v.split("|");
  $("p27v").addEventListener("change", (e) => {
    const x = e.target, ds = x.dataset;
    if (ds.sdone || ds.stext) { const [id, k, i] = parts(ds.sdone || ds.stext); if (!LK[k]) return;
      put27(id, k, (r) => { const s = r[LK[k]][+i]; if (!s) return; if (ds.sdone) s.done = x.checked; else s.t = x.value.slice(0, 140); }); if (ds.stext) return; }
    else if (ds.txt) { const [id, k, f] = parts(ds.txt); put27(id, k, (r) => { if (f in r) r[f] = x.value.slice(0, 1500); }); return; }
    else if (ds.hab) { const [h, d] = parts(ds.hab); toggleHabit(h, d); renderP27(); return; }
    else if (ds.wpaid) { setPaid(ds.wpaid, +ds.ym, x.checked); return; }
    else if (ds.hname) { const v = x.value.trim().slice(0, 60); if (!v) { x.value = (S.habits.find((h) => h.id === ds.hname) || {}).name || ""; return; }
      S.habits = S.habits.map((h) => (h.id === ds.hname ? { ...h, name: v } : h)); save(); return; }
    else if (ds.hdays) { S.habits = S.habits.map((h) => (h.id === ds.hdays ? { ...h, days: x.value === "weekdays" ? "weekdays" : "daily" } : h)); save(); }
    else return;
    x.blur(); renderP27v();
  });
  function addHabit(name, days) {
    name = String(name || "").trim().slice(0, 60); if (!name) return "Type a habit first.";
    if (S.habits.some((h) => h.name.toLowerCase() === name.toLowerCase())) return name + " is already on your list.";
    if (S.habits.length >= 12) return "12 habits is the most. Remove one first.";
    S.habits = [...S.habits, { id: name.toLowerCase() === READ10_NAME.toLowerCase() ? READ10 : "h" + uid(), name, days: days === "weekdays" ? "weekdays" : "daily" }]; save(); return "Added " + name + ".";
  }
  $("p27v").addEventListener("submit", (e) => { if (e.target.id !== "p27HAdd") return; e.preventDefault(); const f = e.target, t = addHabit(f.h.value, f.days.value); f.h.blur(); renderP27v(); msg("p27HMsg", t); });
  $("p27v").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.hsug) { const t = addHabit(b.dataset.hsug, /signals/i.test(b.dataset.hsug) ? "weekdays" : "daily"); renderP27v(); msg("p27HMsg", t); }
    else if (b.dataset.hdel) { const h = S.habits.find((x) => x.id === b.dataset.hdel); if (!h) return;
      twoClick(b, () => { S.habits = S.habits.filter((x) => x.id !== h.id); S.hdone = S.hdone.filter((x) => x.h !== h.id); save(); renderP27v(); msg("p27HMsg", "Removed " + h.name + " and its check marks."); }); }
    else if (b.dataset.mo) { p27Mon = +b.dataset.mo; renderP27v(); }
    else if (b.id === "p27Book") { tickBook(); renderP27v(); }
    else if (b.dataset.tm === "go") tmGo();
    else if (b.dataset.tm === "reset") tmReset();
  });

  // ---------- Home: red news (1/1). Shown only: never in S or the saved numbers. PC = /api/news (the shared red news list).
  // Phone = the copy the PC put in the sync file, kept from the last Sync (this device only).
  const NEWS_KEY = "vhq.news";
  let NW = null; if (!PC) { try { NW = L.shapeNews(JSON.parse(localStorage.getItem(NEWS_KEY) || "null")); } catch {} }
  async function loadNews() { if (!PC) return; try { const j = await (await fetch("/api/news", { cache: "no-store" })).json(); NW = j && j.ok ? L.shapeNews(j) : null; } catch { NW = null; } renderNews(); }
  let nwOpen = false;   // PC: the week list folds under the one-row bar (phone: always open)
  function renderNews() {
    const els = [$("hNews"), $("navNews")].filter(Boolean); if (!els.length) return; const el = { set innerHTML(h) { els.forEach((x) => { x.innerHTML = h; }); } };
    const now = Date.now(), today = L.toYmd(todayCT()), dl = (ymd) => { const d = L.parseYmd(ymd); return d.toLocaleDateString("en-US", { weekday: "short" }) + " " + (d.getMonth() + 1) + "/" + d.getDate(); };
    const head = '<h3>🔴 Red news <span class="muted">· USD · CT</span></h3>';
    if (!NW) { el.innerHTML = '<div class="hnbar">' + head + `<span class="hsub">${PC ? "The red news list didn't load. It comes back by itself once the list is there." : "Tap Sync on Home to bring this week's red news from your PC."}</span></div>`; return; }
    const gone = (e) => e.at < now - 5 * 6e4, ev = NW.events.filter((e) => e.date >= today), nx = ev.find((e) => !gone(e)), fcs = (e) => [e.forecast && "f " + e.forecast, e.previous && "p " + e.previous].filter(Boolean).join(" · ");
    const cd = (e) => { const m = Math.round((e.at - now) / 6e4); if (m <= 0) return "Now"; if (m < 60) return "in " + m + "m"; if (m < 1440) return "in " + Math.floor(m / 60) + "h " + (m % 60) + "m"; return "in " + Math.floor(m / 1440) + "d " + Math.floor((m % 1440) / 60) + "h"; };
    const row = (e, d) => `<div class="hnr${gone(e) ? " out" : ""}"><span class="d">${esc(d)}</span><span class="n" title="${esc(e.title)}">${esc(e.title)}</span><span class="a">${esc(fcs(e))}</span></div>`;
    const tday = ev.filter((e) => e.date === today), rest = ev.filter((e) => e.date > today);
    const next = nx ? `<span class="hncd">${cd(nx)}</span><span class="hnt">${esc(nx.title)}</span><span class="hsub">${esc(dl(nx.date))} · ${esc(nx.timeCT)} CT${fcs(nx) ? " · " + esc(fcs(nx)) : ""}</span>`
      : '<span class="hnt">No red news left this week</span><span class="hsub">' + (PC ? "Next week's list comes Sunday evening." : "Next week's list comes with your next Sync after Sunday evening.") + "</span>";
    const chips = tday.filter((e) => e !== nx).map((e) => `<span class="hnchip${gone(e) ? " out" : ""}">${esc(e.timeCT)} ${esc(e.title)}</span>`).join("");
    el.innerHTML = '<div class="hnbar">' + head + '<span class="hnnext">' + next + "</span>" +
      (chips ? '<span class="hntoday"><span class="muted">Today</span>' + chips + "</span>" : "") +
      `<button type="button" class="hnx" aria-expanded="${nwOpen}">${nwOpen ? "Hide the list ▴" : "Today " + tday.length + " · rest of week " + rest.length + " ▾"}</button></div>` +
      `<div class="hnmore${nwOpen ? " open" : ""}"><div><h4>Today · ${esc(dl(today))}</h4>${tday.length ? tday.map((e) => row(e, e.timeCT)).join("") : '<p class="hsub" style="margin:0">None today.</p>'}</div>` +
      `<div><h4>Rest of the week</h4>${rest.length ? rest.map((e) => row(e, dl(e.date).split(" ")[0] + " " + e.timeCT)).join("") : '<p class="hsub" style="margin:0">None left this week.</p>'}</div>` +
      `<p class="hnfoot">${NW.note ? esc(NW.note) + " · " : ""}List updated ${NW.fetchedAt ? esc(new Date(NW.fetchedAt).toLocaleDateString("en-US", { timeZone: "America/Chicago", weekday: "short", month: "numeric", day: "numeric" }) + " " + ctTime(NW.fetchedAt)) : "(time unknown)"}${PC ? "" : " · from your last Sync"}.</p></div>`;
  }
  document.addEventListener("click", (e) => { if (e.target.closest(".hnx")) { nwOpen = !nwOpen; renderNews(); } });
  setInterval(() => { if (!document.hidden) renderNews(); }, 30000);   // the countdown (PC: the menu box shows on every tab)
  if (PC) setInterval(() => { if (!document.hidden) loadNews(); }, 600000);   // the shared list changes a few times a day at most

  // ---------- Home: this month, next paycheck, debt-free date, progress, today's passage, due next 7 days, Top 3 + habits ----------
  function renderHome() {
    renderNews();
    const n = nowYm(), done = new Set(S.paid[L.toYm(n)] || []), act = S.bills.filter((b) => b.type !== "plan" || isActivePlan(b)), fixed = act.filter((b) => b.type !== "plan" && (!b.once || billIn(b, n) > 0));
    const total = act.reduce((t, b) => t + billIn(b, n), 0), paidAmt = fixed.reduce((t, b) => t + partsNow(b, n).filter((p) => done.has(partKey(b, p.part)) || done.has(b.id)).reduce((s, p) => s + p.amt, 0), 0);   // split: each checked part counts
    const mName = L.fromYm(n).toLocaleDateString("en-US", { month: "long" }), pct = (a, b) => b > 0 ? Math.min(100, Math.max(0, a / b * 100)).toFixed(0) : 0;
    $("hMonth").innerHTML = `<div class="lbl">${mName} bills</div><div class="hbig">${money2(total)}</div><div class="hbar"><i style="width:${pct(paidAmt, total)}%"></i></div>` +
      `<div class="hsub">${money2(paidAmt)} checked off · <b class="yellow">${money2(Math.max(0, total - paidAmt))}</b> left · ${fixed.filter((b) => !done.has(b.id)).length} of ${fixed.length} bills to go</div>`;
    const w = L.paycheckWindows(S.pay, S.bills, 1, S.subs.filter((x) => x.bill === "yearly" && x.mark !== "cancel"))[0];
    $("hPay").innerHTML = '<div class="lbl">Next paycheck</div>' + (w ? `<div class="hbig">${fmt(w.date)}</div><div class="hsub">${money(w.amount)} in · ${money2(w.total)} of bills on it · <b class="${w.left >= 0 ? "green" : "red"}">${money2(w.left)} left</b></div>`
      : '<div class="hsub">Type your paycheck on the Paychecks tab.</div><button type="button" class="hlink" data-go="pay">Open Paychecks ›</button>');
    const ds = debts(), has = ds.some((d) => L.num(d.balance) > 0);
    let free = '<div class="hsub">Add your debts on Bills to see your date.</div>';
    if (has && !S.plan) free = '<div class="hsub">Pick Snowball or Avalanche to see your date.</div><button type="button" class="hlink" data-go="first">Which debt first ›</button>';
    else if (has) {
      const p = L.simulate(ds, S.plan, L.num(S.extra) || 0, n, S.pin), g = goalYm(), diff = p.endYm == null ? null : g - p.endYm;
      free = p.stuck ? '<div class="hbig red">Not yet</div><div class="hsub">Payments don\'t cover the interest yet.</div>'
        : `<div class="hbig">${esc(fmtYm(p.endYm))}</div><div class="hsub">${S.plan === "snowball" ? "Snowball" : "Avalanche"} · goal ${esc(fmtYm(g))} · ${diff >= 0 ? '<b class="green">on track</b>' : `<b class="red">${-diff} mo late</b>`}</div>`;
    }
    $("hFree").innerHTML = '<div class="lbl">Debt-free date</div>' + free;
    const dl = ds.reduce((t, d) => t + (L.num(d.balance) || 0), 0), st = ds.reduce((t, d) => t + Math.max(L.num(d.orig) || 0, L.num(d.balance) || 0), 0), pd = st - dl;
    $("hProg").innerHTML = `<div class="lbl">Debt paid off</div><div class="hbig">${money(pd)}</div><div class="hbar"><i style="width:${pct(pd, st)}%"></i></div><div class="hsub">${money(dl)} left${st > 0 ? " · " + pct(pd, st) + "% done" : ""}</div>` +
      (S.payouts.length ? (() => { const y = poYear(), m = poMonth(), ty = L.payoutTotals(S.payouts, y + "-01-01", y + "-12-31"), tm = L.payoutTotals(S.payouts, m + "-01", m + "-31");   // small payouts line (only once there are payouts)
        return `<div class="hsub hpo">💸 Paid out ${money(tm.amt)} this month · ${money(ty.amt)} in ${y}</div>`; })() : "");
    const rb = $("p27Read");   // the passage = the same as the 2027 Planner's Today (one source)
    $("hPass").innerHTML = `<div class="top"><div><small>${esc($("p27Date").textContent)}</small><span class="dn">${esc($("p27Day").textContent)}</span></div><span class="st">🔥 <b style="font-size:20px">${esc($("p27Streak").textContent)}</b> day streak</span></div>` +
      `<div class="ref">${esc($("p27Ref").textContent)}</div><p>${esc($("p27Text").textContent)}</p><button type="button" class="p27btn" id="hRead" aria-pressed="${rb.getAttribute("aria-pressed")}"${rb.disabled ? " disabled" : ""}>${esc(rb.textContent)}</button>`;
    const t0 = todayCT(), rows = [];
    for (let i = 0; i < 7; i++) { const d = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() + i); for (const x of dueOn(d)) rows.push(brow(x.b, d, x.amt, null, true, x.part)); }
    $("hDue").innerHTML = `<h3>Due next 7 days</h3>${rows.length ? rows.slice(0, 6).join("") : '<p class="empty">Nothing due. 🎉</p>'}<button type="button" class="hlink" data-go="bills">${rows.length > 6 ? "+ " + (rows.length - 6) + " more · " : ""}All bills ›</button>`;   // 6 rows keep Home on one screen
    const d = p27Today(), ymd = L.toYmd(d), r = get27("dy" + ymdId(d), "day"), isDone = doneSets(), real = todayCT().getFullYear() >= 2027, top = r.top.filter((x) => x.t.trim());
    $("hToday").innerHTML = `<h3>Top 3 today</h3>${top.length ? top.map((x) => `<div class="br${x.done ? " paid" : ""}"><span class="nochk">${x.done ? "✓" : "○"}</span><span class="n">${esc(x.t)}</span></div>`).join("") : '<p class="empty">Nothing typed yet.</p>'}` +
      `<h3 style="margin-top:10px">Habits today</h3><div class="hchips">${allHabits().filter((h) => counts(h, d)).map((h) => `<button type="button" class="hchip" data-hh="${h.id}" aria-pressed="${isDone(h.id, ymd)}"${real ? "" : " disabled"}>${isDone(h.id, ymd) ? "✓ " : ""}${esc(h.name)}</button>`).join("")}</div>` +
      '<button type="button" class="hlink" data-go="p27">Open 2027 Planner ›</button>';
    // row 3 (no dead space): this month's calendar, debts in payoff order, spending vs limits + subscriptions, trading today (PC)
    { const m0 = L.fromYm(n), y = m0.getFullYear(), mo = m0.getMonth(), last = new Date(y, mo + 1, 0).getDate(), lead = (m0.getDay() + 6) % 7, today = L.toYmd(todayCT());
      const pays = L.parseYmd(S.pay.next) && L.num(S.pay.amount) > 0 ? new Set(L.payDates(S.pay, new Date(y, mo + 1, 1)).filter((d) => L.ym(d) === n).map((d) => d.getDate())) : new Set();
      let nDue = 0, nPaid = 0;
      let cells = "M T W T F S S".split(" ").map((x) => `<span class="hcw">${x}</span>`).join("") + "<span></span>".repeat(lead);
      for (let dd = 1; dd <= last; dd++) { const d = new Date(y, mo, dd), due = dueOn(d), open = due.filter((x) => x.b.type === "plan" || !paidKey(x.b, d, x.part));
        if (due.length) { if (open.length) nDue++; else nPaid++; }
        const cls = [L.toYmd(d) === today ? "now" : "", pays.has(dd) ? "pay" : "", due.length ? (open.length ? "due" : "done") : ""].filter(Boolean).join(" ");
        cells += `<span class="hcd ${cls}" title="${esc(fmt(d) + (pays.has(dd) ? " · payday" : "") + (due.length ? " · " + due.map((x) => x.b.name).join(", ") : ""))}">${dd}</span>`; }
      $("hCal").innerHTML = `<h3>${esc(m0.toLocaleDateString("en-US", { month: "long", year: "numeric" }))}</h3><div class="hcal">${cells}</div><div class="hleg"><span class="hcd due"></span>due <span class="hcd done"></span>paid <span class="hcd pay"></span>payday</div><p class="hsub">This month: ${nDue} day${nDue === 1 ? "" : "s"} with bills due · ${nPaid} all paid · ${pays.size} payday${pays.size === 1 ? "" : "s"}</p>`; }
    { const order = S.plan && has ? L.simulate(ds, S.plan, L.num(S.extra) || 0, n, S.pin).order : ds.filter((d) => L.num(d.balance) > 0).map((d) => ({ id: d.id, name: d.name, paidOffYm: null }));
      $("hDebts").innerHTML = `<h3>Debts${S.plan ? " · " + (S.plan === "snowball" ? "snowball" : "avalanche") + " order" : ""}</h3>` + (order.length ? order.slice(0, 7).map((o, i) => {
        const d = ds.find((x) => x.id === o.id) || {}, b = L.num(d.balance) || 0, s0 = Math.max(L.num(d.orig) || 0, b);
        return `<div class="hdebt"><div class="hdr"><span>${i + 1}. ${esc(o.name)}</span><span class="muted">${money(b)}${o.paidOffYm != null ? " · " + esc(fmtYm(o.paidOffYm)) : ""}</span></div><div class="hbar"><i style="width:${pct(s0 - b, s0)}%"></i></div></div>`; }).join("") +
        (order.length > 7 ? `<p class="hsub">+ ${order.length - 7} more on Progress</p>` : "") : '<p class="empty">No debts yet.</p>') + '<button type="button" class="hlink" data-go="prog">Progress ›</button>'; }
    { const cur = L.toYm(n), lim = S.cats.filter((c) => L.num(c.limit) > 0).map((c) => ({ c, s: spentIn(c.id, cur), l: L.num(c.limit) })).sort((a, b) => (b.c.food ? 1 : 0) - (a.c.food ? 1 : 0) || b.s / b.l - a.s / a.l).slice(0, 4);
      const subsOn = S.subs.filter((x) => x.mark !== "cancel"), t0 = todayCT(), t0d = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate()),
        nextSub = (x) => { if (x.bill === "yearly") return L.nextRenewal(x, t0d); const dy = Number(x.day); if (!(dy >= 1 && dy <= 31)) return null; let d = L.dueDate(t0d.getFullYear(), t0d.getMonth(), dy); if (d < t0d) d = L.dueDate(t0d.getFullYear(), t0d.getMonth() + 1, dy); return d; },   // monthly: this month's day, or next month's if it passed
        next = subsOn.map((x) => ({ x, d: nextSub(x) })).filter((r) => r.d).sort((a, b) => a.d - b.d).slice(0, 3);
      $("hSpend").innerHTML = '<h3>Spending vs limits</h3>' + (lim.length ? lim.map(({ c, s, l }) => `<div class="hdebt"><div class="hdr"><span>${c.food ? "🍔 " : ""}${esc(c.name)}</span><span class="${s > l ? "red" : s >= 0.85 * l ? "yellow" : "muted"}">${money(s)} of ${money(l)}</span></div><div class="hbar ${s > l ? "over" : ""}"><i style="width:${pct(s, l)}%"></i></div></div>`).join("")
        : '<p class="hsub">Set limits on the Spending tab to track them here.</p>') +
        `<h3 style="margin-top:10px">Subscriptions · ${money2(subTotal())}/mo</h3>` + (next.length ? next.map((r) => `<div class="br"><span class="d">${r.d.getMonth() + 1}/${r.d.getDate()}</span><span class="n">${esc(r.x.name)}</span><span class="a">${money2(L.num(r.x.amt) || 0)}</span></div>`).join("") : '<p class="hsub">None yet.</p>'); }
    { const t0 = todayCT(), s0 = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate()), wk = []; let tot = 0;
      for (let i = 0; i < 7; i++) { const d = new Date(s0.getFullYear(), s0.getMonth(), s0.getDate() + i); for (const x of dueOn(d)) if (x.b.type === "plan" || !paidKey(x.b, d, x.part)) { wk.push(x); tot += L.num(x.amt) || 0; } }
      const pw = L.parseYmd(S.pay.next) && L.num(S.pay.amount) > 0 ? L.paycheckWindows(S.pay, S.bills, 2, S.subs.filter((x) => x.bill === "yearly" && x.mark !== "cancel")) : [];
      $("hTrade").innerHTML = '<div id="hTradeIn">' + tradeCard() + '</div><div class="hweek"><h3>This week</h3>' +
        `<div class="br"><span class="n">Bills still to pay (7 days)</span><span class="a">${wk.length} · ${money2(tot)}</span></div>` +
        pw.map((w) => `<div class="br"><span class="n">${esc(fmt(w.date))} paycheck</span><span class="a ${w.left < 0 ? "red" : "green"}">left ${money2(w.left)}</span></div>`).join("") + "</div>"; }
    $("hTrade").classList.toggle("hoff", !(PC && HF && HF.ok));   // helper off: This week goes first, no gap
    if (PC && $("home").classList.contains("on")) loadHF(false);
  }
  $("home").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.go) { showTab(b.dataset.go); window.scrollTo(0, 0); }
    else if (b.id === "hRead") { $("p27Read").click(); renderHome(); }
    else if (b.dataset.hh) { toggleHabit(b.dataset.hh, L.toYmd(p27Today())); renderAll(); }
  });
  $("home").addEventListener("change", (e) => { const id = e.target.dataset.bpaid; if (id) setPaid(id, Number(e.target.dataset.ym), e.target.checked); });

  // ---------- Payouts ----------
  const poYear = () => String(todayCT().getFullYear());
  const poMonth = () => L.toYm(nowYm());
  let poEdit = null;
  const TAX = () => S.taxset[0] || { rate: "", on: "all" };
  const taxBase = (p) => (TAX().on === "me" ? p.me || 0 : p.amt || 0);
  const poAmt = (v) => { const n = L.num(String(v ?? "").replace(/[$,\s]/g, "")); return v === "" || v == null ? 0 : n; };
  function poLeftLine() {
    const f = $("poForm"), a = poAmt(f.amt.value), parts = [f.debt.value, f.evals.value, f.me.value, f.other.value].map(poAmt);
    const bad = !(a > 0) || parts.some((x) => !Number.isFinite(x) || x < 0), left = Math.round((a - parts.reduce((s, x) => s + (x || 0), 0)) * 100) / 100;
    $("poForm").querySelectorAll(".poDebtOnly").forEach((x) => (x.hidden = !(poAmt(f.debt.value) > 0)));
    $("poSplitSum").textContent = parts.some((x) => x > 0) ? "· " + [["debt", parts[0]], ["evals", parts[1]], ["pay myself", parts[2]], ["other", parts[3]]].filter(([, x]) => x > 0).map(([k, x]) => money2(x) + " " + k).join(" · ") : "";
    $("poLeft").textContent = bad ? "" : left < 0 ? "The split is " + money2(-left) + " more than the amount." : left > 0 ? money2(left) + " not split yet (fine; you can split it later)." : "All of it is split.";
    $("poLeft").classList.toggle("bad", !bad && left < 0);
    const tx = TAX(), cand = { amt: a > 0 ? a : 0, me: parts[2] > 0 ? parts[2] : 0 }, base = taxBase(cand), take = L.payoutTax(cand, tx);
    $("poTax").innerHTML = !(a > 0) ? "" : !(tx.rate > 0) ? '<p class="muted">Type your tax rate under Taxes to see what to take out.</p>'
      : tx.on === "me" && !(base > 0) ? '<p class="muted">Taxes are set to the Pay myself part: type it under "Split it".</p>'
      : `<div><div class="muted">Take out for taxes</div><div class="big">${money2(take)}</div></div><div><div class="muted">Left after taxes</div><div class="big green">${money2(Math.round((base - take) * 100) / 100)}</div></div>` +
        `<p class="muted">${tx.rate}% of ${tx.on === "me" ? "the Pay myself part" : "the whole payout"} (${money2(base)}).</p>`;
  }
  function poFill(p) {
    const f = $("poForm"); poEdit = p ? p.id : null;
    f.amt.value = p ? p.amt : ""; f.firm.value = p ? p.firm : ""; f.date.value = p ? p.date : L.toYmd(todayCT());
    f.debt.value = p && p.debt ? p.debt : ""; f.evals.value = p && p.evals ? p.evals : ""; f.me.value = p && p.me ? p.me : ""; f.other.value = p && p.other ? p.other : "";
    f.bill.value = p && p.bill ? p.bill : (f.bill.options[0] ? f.bill.options[0].value : ""); f.lower.checked = p ? p.lower : true;
    if (p && (p.debt || p.evals || p.me || p.other)) $("poSplit").open = true;
    $("poTitle").textContent = p ? "Edit payout" : "Add a payout"; $("poSubmit").textContent = p ? "Save changes" : "Add payout"; $("poCancel").hidden = !p;
    poLeftLine();
  }
  function renderPayouts() {
    const f = $("poForm"), ds = S.bills.filter((b) => b.type === "debt"), keepBill = f.bill.value;
    f.bill.innerHTML = ds.length ? ds.map((d) => `<option value="${d.id}">${esc(d.name)} (${money(L.num(L.effBalance(d, S.pays)) || 0)} left)</option>`).join("") : '<option value="">No debts on Bills yet</option>';
    if (ds.some((d) => d.id === keepBill)) f.bill.value = keepBill;
    if (!f.date.value) f.date.value = L.toYmd(todayCT());
    $("poFirms").innerHTML = [...new Set(S.payouts.map((p) => p.firm).filter(Boolean))].map((x) => `<option value="${esc(x)}"></option>`).join("");
    const y = poYear(), m = poMonth(), ty = L.payoutTotals(S.payouts, y + "-01-01", y + "-12-31", TAX()), tm = L.payoutTotals(S.payouts, m + "-01", m + "-31", TAX());
    if (document.activeElement !== $("poRate")) $("poRate").value = TAX().rate; $("poOn").value = TAX().on;
    const txOn = TAX().rate > 0, txTile = (lbl, v) => `<div class="stat vdash"><div class="muted">${lbl}</div><div class="big">${txOn ? money2(v) : "–"}</div>${txOn ? "" : '<div class="muted">set your rate</div>'}</div>`;
    $("poWhen").textContent = todayCT().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }).replace(/,/g, "").replace(/ /g, " · ");
    $("poStats").innerHTML = `<div class="stat vbadge"><div class="muted">Paid out in ${y}</div><div class="big">${money2(ty.amt)}</div><div class="muted">${ty.n} payout${ty.n === 1 ? "" : "s"}</div></div>` +
      `<div class="stat"><div class="muted">To debt</div><div class="big green">${money2(ty.debt)}</div></div><div class="stat"><div class="muted">To evals</div><div class="big">${money2(ty.evals)}</div></div>` +
      `<div class="stat"><div class="muted">Pay myself</div><div class="big">${money2(ty.me)}</div></div>` +
      `<div class="stat"><div class="muted">Other</div><div class="big">${money2(ty.other)}</div>${ty.left > 0 ? `<div class="muted">${money2(ty.left)} not split</div>` : ""}</div>` +
      `<div class="stat vdash"><div class="muted">This month</div><div class="big">${money2(tm.amt)}</div><div class="muted">${tm.n} payout${tm.n === 1 ? "" : "s"}</div></div>` + txTile("Tax set aside " + y, ty.tax) + txTile("Tax this month", tm.tax);
    const xs = [...S.payouts].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)), bn = (id) => (S.bills.find((b) => b.id === id) || {}).name || "";
    $("poList").innerHTML = xs.length ? "<table><tr><th>Date</th><th>Firm / account</th><th class=num>Amount</th><th>Split</th><th class=num>Taxes</th><th></th></tr>" +
      xs.map((p) => { const left = Math.round((p.amt - p.debt - p.evals - (p.me || 0) - p.other) * 100) / 100;
        return `<tr><td class="po-d">${fmt(L.parseYmd(p.date))}</td><td>${esc(p.firm || "–")}${left > 0 && left < p.amt ? `<br><span class="potag">${money2(left)} not split</span>` : ""}</td><td class="num po-n"><b>${money2(p.amt)}</b></td>` +
          `<td class="posp">${[["debt", "To debt", "--poD"], ["evals", "To evals", "--poE"], ["me", "Pay myself", "--poM"], ["other", "Other", "--poO"]].filter(([k]) => p[k] > 0)
            .map(([k, l, c]) => `<span><i style="background:var(${c})"></i>${l} ${money2(p[k])}${k === "debt" && p.bill ? ` <span class="muted">(${esc(bn(p.bill))}${p.lower ? ", lowered" : ""})</span>` : ""}</span>`).join(" ") || '<span class="muted">not split</span>'}</td>` +
          (() => { const tk = L.payoutTax(p, TAX()), b = taxBase(p); return `<td class="num potx">${tk > 0 ? `<b>Take out ${money2(tk)}</b><div class="muted">left ${money2(Math.round((b - tk) * 100) / 100)}</div>` : "–"}</td>`; })() +
          `<td><button type="button" class="btn ghost small" data-poedit="${p.id}">Edit</button> <button type="button" class="btn danger small" data-podel="${p.id}">Delete</button></td></tr>`; }).join("") + "</table>"
      : '<p class="empty">No payouts yet. Add one on the right (below on the phone) when money comes out of a funded account.</p>';
    const months = [...new Set(S.payouts.map((p) => p.date.slice(0, 7)))].sort().reverse();
    $("poMonths").innerHTML = months.length ? "<table><tr><th>Month</th><th class=num>Paid out</th><th class=num>To debt</th><th class=num>To evals</th><th class=num>Pay myself</th><th class=num>Other</th><th class=num>Taxes</th></tr>" +
      months.map((k) => { const t = L.payoutTotals(S.payouts, k + "-01", k + "-31", TAX()); return `<tr><td>${MON[+k.slice(5) - 1]} ${k.slice(0, 4)}</td><td class=num><b>${money2(t.amt)}</b></td><td class=num>${money2(t.debt)}</td><td class=num>${money2(t.evals)}</td><td class=num>${money2(t.me)}</td><td class=num>${money2(t.other)}</td><td class=num>${TAX().rate > 0 ? money2(t.tax) : "–"}</td></tr>`; }).join("") + "</table>"
      : '<p class="empty">Totals show here by month.</p>';
    renderPoDate(); renderPoFirms(); renderPoChart();
    poLeftLine();
  }
  // Debt-free date with vs without the payout money that lowered a balance (facts only: same plan, same extra)
  function renderPoDate() {
    const ds = debts(), n = nowYm(), x = L.num(S.extra) || 0, low = S.payouts.filter((p) => p.lower && p.bill && p.debt > 0);
    if (!ds.some((d) => L.num(d.balance) > 0)) { $("poDate").innerHTML = '<p class="empty">Add your debts on the Bills tab to see how payouts move your debt-free date.</p>'; return; }
    if (!S.plan) { $("poDate").innerHTML = '<p class="empty">Pick Snowball or Avalanche on "Which debt first" to see how payouts move your debt-free date.</p>'; return; }
    const p1 = L.simulate(ds, S.plan, x, n, S.pin), p0 = L.simulate(debts(S.pays.filter((p) => !L.payoutPay(p))), S.plan, x, n, S.pin);
    const sooner = p0.months != null && p1.months != null ? p0.months - p1.months : null, saved = p0.stuck || p1.stuck ? null : p0.interest - p1.interest;
    const per = {}; for (const p of low) per[p.bill] = (per[p.bill] || 0) + p.debt;
    $("poDate").innerHTML = `<div class="stat"><div class="muted">With your payouts</div><div class="big">${p1.stuck ? "–" : fmtYm(p1.endYm)}</div></div>` +
      `<div class="stat"><div class="muted">Without them</div><div class="big muted">${p0.stuck ? "–" : fmtYm(p0.endYm)}</div></div>` +
      `<div class="stat"><div class="muted">Moved by</div><div class="big ${sooner > 0 ? "green" : ""}">${sooner == null ? "–" : sooner > 0 ? sooner + " mo sooner" : "not moved yet"}</div>${saved > 0.5 ? `<div class="muted">${money(saved)} less interest</div>` : ""}</div>` +
      (Object.keys(per).length ? "<table>" + Object.entries(per).sort((a, b) => b[1] - a[1]).map(([id, a]) => { const b = S.bills.find((x) => x.id === id); return b ? `<tr><td>${esc(b.name)}</td><td class=num>${money2(a)} from payouts</td><td class="num muted">${money(L.effBalance(b, S.pays))} left</td></tr>` : ""; }).join("") + "</table>"
        : '<p class="note">Only the "To debt" part with "Lower that debt\'s balance" ticked moves this date.</p>') +
      `<p class="note" style="margin-bottom:0">Same plan (${S.plan === "snowball" ? "Snowball" : "Avalanche"}) and extra either way.</p>`;
  }
  function renderPoFirms() {
    const by = {}; for (const p of S.payouts) { const k = p.firm || "(no name)", r = by[k] || (by[k] = { n: 0, amt: 0, debt: 0, evals: 0, last: "" }); r.n++; r.amt += p.amt; r.debt += p.debt; r.evals += p.evals; if (p.date > r.last) r.last = p.date; }
    const rows = Object.entries(by).sort((a, b) => b[1].amt - a[1].amt);
    $("poFirm").innerHTML = rows.length ? "<table><tr><th>Firm / account</th><th class=num>Paid out</th><th>Last</th></tr>" +
      rows.map(([k, r]) => `<tr><td>${esc(k)}<div class="muted">${money2(r.debt)} to debt · ${money2(r.evals)} to evals</div></td><td class=num><b>${money2(r.amt)}</b><div class="muted">${r.n} payout${r.n === 1 ? "" : "s"}</div></td><td class=po-d>${fmt(L.parseYmd(r.last))}</td></tr>`).join("") + "</table>" +
      (rows.length > 1 ? `<p class="note">Biggest: ${esc(rows[0][0])}, ${Math.round(rows[0][1].amt / rows.reduce((s, [, r]) => s + r.amt, 0) * 100)}% of all payouts.</p>` : "")
      : '<p class="empty">Each firm or account gets a row here: how many payouts, how much, and where it went.</p>';
  }
  function renderPoChart() {
    const y = poYear(), cur = todayCT().getMonth(), ms = Array.from({ length: 12 }, (_, m) => { const k = y + "-" + String(m + 1).padStart(2, "0"); return L.payoutTotals(S.payouts, k + "-01", k + "-31"); });
    const mx = Math.max(0, ...ms.map((t) => t.amt)); $("poChartT").textContent = y + " by month";
    const seg = [["debt", "To debt", "--poD"], ["evals", "To evals", "--poE"], ["me", "Pay myself", "--poM"], ["other", "Other", "--poO"], ["left", "Not split", "--poN"]];
    if (!mx) { $("poChart").innerHTML = '<p class="empty">Bars show up here as you add payouts: each month split into to debt, to evals and other.</p>'; return; }
    $("poChart").innerHTML = `<div class="pol">${seg.map(([, l, c]) => `<span><i style="background:var(${c})"></i>${l}</span>`).join("")}<span class="potop">top = ${money(mx)}</span></div>` +
      `<div class="pobars">${ms.map((t, m) => `<div class="pobar" tabindex="0" data-m="${m}" aria-label="${MON[m]}: ${money2(t.amt)} paid out">${
        seg.map(([k, , c]) => t[k] > 0 ? `<b style="background:var(${c});height:${(t[k] / mx * 100).toFixed(2)}%"></b>` : "").join("")}</div>`).join("")}</div>` +
      `<div class="pomx">${MON.map((x, m) => `<span class="${m === cur ? "now" : ""}">${x.slice(0, 1)}</span>`).join("")}</div>`;
    const box = $("poChart"), tip = document.createElement("div"); tip.className = "potip"; tip.hidden = true; box.appendChild(tip);
    const show = (el) => { const t = ms[+el.dataset.m]; tip.innerHTML = `<b>${MON[+el.dataset.m]} ${y}</b> · ${money2(t.amt)} (${t.n})<br>` + seg.filter(([k]) => t[k] > 0).map(([k, l, c]) => `<i style="background:var(${c})"></i>${l} ${money2(t[k])}`).join("<br>");
      tip.hidden = false; const r = el.getBoundingClientRect(), b = box.getBoundingClientRect(); tip.style.left = Math.max(0, Math.min(b.width - tip.offsetWidth, r.left - b.left + r.width / 2 - tip.offsetWidth / 2)) + "px"; tip.style.top = Math.max(0, r.top - b.top + 10) + "px"; };
    box.querySelectorAll(".pobar").forEach((el) => { el.addEventListener("mouseenter", () => show(el)); el.addEventListener("focus", () => show(el)); el.addEventListener("mouseleave", () => (tip.hidden = true)); el.addEventListener("blur", () => (tip.hidden = true)); });
  }
  $("poForm").addEventListener("input", poLeftLine);
  function setTax() {
    const r = L.num(String($("poRate").value).replace(/[%\s]/g, "")), blank = String($("poRate").value).trim() === "";
    if (!blank && !(Number.isFinite(r) && r > 0 && r <= 100)) return msg("poMsg", "Tax rate: a number from 0 to 100 (e.g. 24).", true);
    const row = { id: "taxset0001", rate: blank ? "" : Math.round(r * 100) / 100, on: $("poOn").value === "me" ? "me" : "all" };
    S.taxset = [row]; save(); renderAll(); msg("poMsg", blank ? "Tax rate cleared." : "Tax rate saved: " + row.rate + "% of " + (row.on === "me" ? "the Pay myself part." : "each whole payout."));
  }
  $("poRate").addEventListener("change", setTax); $("poOn").addEventListener("change", setTax);
  $("poCancel").addEventListener("click", () => { poFill(null); msg("poMsg", ""); });
  $("poForm").addEventListener("submit", (e) => {
    e.preventDefault(); const f = e.target, amt = poAmt(f.amt.value), debt = poAmt(f.debt.value), evals = poAmt(f.evals.value), me = poAmt(f.me.value), other = poAmt(f.other.value);
    if (!(amt > 0)) return msg("poMsg", "Type the payout amount (more than 0).", true);
    if (![debt, evals, me, other].every((x) => Number.isFinite(x) && x >= 0)) return msg("poMsg", "Split amounts must be numbers (0 or more).", true);
    if (!L.parseYmd(f.date.value)) return msg("poMsg", "Pick the payout date.", true);
    if (!L.payoutOk({ amt, debt, evals, me, other })) return msg("poMsg", "The split adds up to more than the payout. Lower one of the parts.", true);
    const bill = debt > 0 && S.bills.some((b) => b.id === f.bill.value && b.type === "debt") ? f.bill.value : "", lower = !!bill && f.lower.checked;
    const old = poEdit && S.payouts.find((p) => p.id === poEdit), b = bill && S.bills.find((x) => x.id === bill);
    const pt = lower ? (old && old.lower && old.bill === bill && old.pt ? old.pt : L.payTime(b, Date.now())) : 0;   // same debt: the payment keeps its time
    const rec = { id: old ? old.id : "po" + uid(), date: f.date.value, firm: f.firm.value.trim().slice(0, 60), amt: Math.round(amt * 100) / 100, debt: Math.round(debt * 100) / 100,
      evals: Math.round(evals * 100) / 100, me: Math.round(me * 100) / 100, other: Math.round(other * 100) / 100, bill, lower, pt };
    S.payouts = old ? S.payouts.map((p) => (p.id === old.id ? rec : p)) : [...S.payouts, rec];
    save(); renderAll(); poFill(null);
    msg("poMsg", (old ? "Saved " : "Added ") + money2(rec.amt) + (rec.firm ? " from " + rec.firm : "") + "." + (lower ? ` ${b.name}'s balance is now ${money2(L.effBalance(b, S.pays))}.` : "") +
      (L.payoutTax(rec, TAX()) > 0 ? ` Take out ${money2(L.payoutTax(rec, TAX()))} for taxes.` : ""));
  });
  $("poList").addEventListener("click", (e) => {
    const t = e.target.closest("button"); if (!t) return;
    if (t.dataset.poedit) { const p = S.payouts.find((x) => x.id === t.dataset.poedit); if (p) { poFill(p); msg("poMsg", ""); $("poForm").amt.focus(); } }
    else if (t.dataset.podel) { const p = S.payouts.find((x) => x.id === t.dataset.podel); if (!p) return;
      twoClick(t, () => { S.payouts = S.payouts.filter((x) => x.id !== p.id); if (poEdit === p.id) poFill(null); save(); renderAll();
        msg("poMsg", "Deleted the " + money2(p.amt) + " payout." + (p.lower && p.bill ? " Its debt payment is taken back too." : "")); }); }
  });
  { const mq = matchMedia("(min-width:761px)"); if (mq.matches) $("poSplit").open = true; }

  // ---------- Guides (game walkthroughs; content = one JSON per game, read only) ----------
  // 1/2: more than one game. The switch at the top remembers the last game on this device; each game keeps its own ticks (g = game id).
  const GUIDES = [{ game: "harmony", file: "guides/harmony.json", short: "HARMONY" }, { game: "swansong", file: "guides/swansong.json", short: "SWANSONG" }];
  const gdLastGame = (() => { try { return localStorage.getItem("vhq.guide.game"); } catch { return null; } })();
  const GD = { game: GUIDES.some((x) => x.game === gdLastGame) ? gdLastGame : GUIDES[0].game, data: null, err: "", loading: null, part: null, flat: [], stream: -1, cache: {} };
  // third column of the step tables: the guide's own tracker (trackLabel, e.g. "Crystals"); no label = Hunger (Swansong)
  const gdTrack = () => (GD.data && typeof GD.data.trackLabel === "string" && GD.data.trackLabel.trim() ? GD.data.trackLabel.trim().slice(0, 20) : "Hunger");
  const gdTrackIcon = () => (gdTrack() === "Hunger" ? "🩸 " : "");
  const gdGames = () => GUIDES.length > 1 ? `<div class="gdgames" role="group" aria-label="Game">${GUIDES.map((x) => `<button type="button" class="btn small${x.game === GD.game ? "" : " ghost"}" data-gdgame="${esc(x.game)}" aria-pressed="${x.game === GD.game}">${esc(x.short)}</button>`).join("")}</div>` : "";
  function gdSwitch(g) {
    if (g === GD.game || !GUIDES.some((x) => x.game === g)) return;
    if (GD.stream >= 0) gdStreamClose(); gdZoomClose();
    GD.game = g; try { localStorage.setItem("vhq.guide.game", g); } catch {}
    const c = GD.cache[g]; GD.data = c ? c.data : null; GD.flat = c ? c.flat : []; GD.err = ""; GD.part = null; GD.start = null; GD.confirm = false; GD.toast = null;
    gdOpen(); if (GD.data) gdStartLoad();
  }
  const gdId = (g, s) => { const x = g + "|" + s; let h = 0x811c9dc5, h2 = 5381; for (let i = 0; i < x.length; i++) { h ^= x.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; h2 = (Math.imul(h2, 33) + x.charCodeAt(i)) >>> 0; }
    return ("gt" + h.toString(36) + h2.toString(36)).slice(0, 24); };
  const gdInl = (t) => esc(String(t ?? "")).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  const gdTicks = () => new Set(S.gticks.filter((x) => x.g === GD.game).map((x) => x.s));
  const gdLocal = (k, v) => { try { if (v === undefined) return localStorage.getItem("vhq.guide." + GD.game + "." + k); localStorage.setItem("vhq.guide." + GD.game + "." + k, v); } catch { return null; } };   // this device only: last open part
  function gdOpen() {
    if (GD.data) { renderGuides(); return gdJumpHere(); }
    if (GD.loading === GD.game) return renderGuides();
    const g = GD.game; GD.loading = g;   // a switch while loading: the answer is kept for its own game and never shown in the other
    fetch(GUIDES.find((x) => x.game === g).file, { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((d) => { const flat = []; for (const p of d.parts || []) for (const s of p.steps || []) flat.push({ p, s }); GD.cache[g] = { data: d, flat }; gdSplitTicks(g, d); if (GD.game === g) { GD.data = d; GD.flat = flat; GD.err = ""; } })
      .catch((e) => { if (GD.game === g) GD.err = "The guide didn't load (" + e.message + "). Reload the page to try again."; })
      .finally(() => { if (GD.loading === g) GD.loading = null; if (GD.game !== g) return; renderGuides(); if (!gdHash()) gdJumpHere(); gdStartLoad(); });
    renderGuides();
  }
  // 1/2: the app stays open in memory on the phone, so a guide loaded once never reloaded (she tapped away and back, still h1.8).
  // Each time the app comes back to the screen (max once a minute), fetch the open guides again; a new version swaps in quietly
  // and keeps her open part. Ticks are her own data, never touched. No signal = keep what's shown.
  // 1/2 her ask "I like the individual ticks not the one single one": Harmony h1.24 made every row its own step. Each chapter's
  // old single step id (<part>-1) is now only its FIRST row, so a chapter she ticked as a whole would show just row 1.
  // One time per device: a chapter whose row 1 was ticked BEFORE the split (tick time < GD_SPLIT_AT) and whose other rows
  // are all unticked gets every row ticked, stamped with that chapter's old tick time (Devon 1/2: YOU ARE HERE follows the
  // newest tick, so new times would pull her out of her replay). Only adds ticks, never removes one; later ticks are hers.
  const GD_SPLIT = { harmony: 1 }, GD_SPLIT_SKIP = new Set(["h-a2-c1"]), GD_SPLIT_AT = 1798901040000;   // 1/2 8:44 AM CT: the split guide (h1.26) went live on the PC; ticks before this are whole-chapter ticks
  function gdSplitTicks(g, d) {
    if (!GD_SPLIT[g] || !d || !Array.isArray(d.parts)) return;
    const key = "vhq.guide." + g + ".split" + GD_SPLIT[g]; try { if (localStorage.getItem(key)) return; } catch { return; }
    const mine = new Map(S.gticks.filter((x) => x.g === g).map((x) => [x.s, x])); const add = [];
    if (!mine.size) return;   // no ticks for this game yet (or this device's copy isn't loaded): try again next load, don't mark done
    for (const p of d.parts) {
      const st = p.steps || []; if (st.length < 2 || st[0].id !== p.id + "-1" || GD_SPLIT_SKIP.has(p.id)) continue;   // Act 2 Ch.1 = her restart route (replaying it): never auto-ticked
      const first = mine.get(st[0].id); if (!first || !(first.t < GD_SPLIT_AT)) continue;
      if (st.slice(1).some((x) => mine.has(x.id))) continue;
      st.slice(1).forEach((x, i) => add.push({ sid: x.id, t: first.t + i + 1 }));   // the chapter's OLD time: stays older than the split and than her later ticks, so YOU ARE HERE doesn't jump
    }
    add.forEach((a) => S.gticks.push({ id: gdId(g, a.sid), g, s: a.sid, t: a.t }));
    try { localStorage.setItem(key, "1"); } catch {}
    if (add.length) save();
  }
  let gdLastFresh = 0;
  function gdFreshen() {
    const games = Object.keys(GD.cache); if (!games.length || Date.now() - gdLastFresh < 60000) return; gdLastFresh = Date.now();   // nothing loaded yet = nothing to refresh (and no wait started)
    for (const g of games) {
      const gi = GUIDES.find((x) => x.game === g); if (!gi) continue;
      fetch(gi.file, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => {
        const old = GD.cache[g]; if (!d || !Array.isArray(d.parts) || !d.parts.length || (old && old.data.guideVersion === d.guideVersion)) return;
        const flat = []; for (const p of d.parts) for (const s of p.steps || []) flat.push({ p, s }); GD.cache[g] = { data: d, flat }; gdSplitTicks(g, d);
        if (GD.game === g) { GD.data = d; GD.flat = flat; GD.err = ""; renderGuides(); }
      }).catch(() => {});
    }
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) gdFreshen(); });
  addEventListener("pageshow", (e) => { if (e.persisted) gdFreshen(); });
  // "Start where I am" (PC only): one tap ticks the steps the local progress file marks as played, with a confirm
  // line first and an Undo that takes back exactly those ticks. The phone has no server, so it never sees this.
  GD.start = null; GD.confirm = false;
  function gdStartLoad() {
    if (!PC || !GD.data) return; const g = GD.game;
    fetch("/api/guide-start?g=" + g, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((p) => {
      if (!p || GD.game !== g) return; const parts = new Set(p.doneParts || []), steps = new Set(p.doneSteps || []);
      const ids = GD.flat.filter((f) => parts.has(f.p.id) || steps.has(f.s.id)).map((f) => f.s.id), here = GD.data.parts.find((x) => x.id === p.youAreHere);
      GD.start = ids.length ? { ids, here } : null; renderGuides();
    }).catch(() => {});
  }
  const gdUndoList = () => { try { return JSON.parse(gdLocal("startAdded") || "[]"); } catch { return []; } };
  function gdStartApply() {
    const tk = gdTicks(), add = GD.start.ids.filter((s) => !tk.has(s)), t0 = Date.now() - add.length;
    add.forEach((s, i) => S.gticks.push({ id: gdId(GD.game, s), g: GD.game, s, t: t0 + i }));
    gdLocal("startAdded", JSON.stringify(add.map((s, i) => [s, t0 + i]))); GD.confirm = false; save();   // [step, t]: Undo only takes back ticks still stamped by this batch
    if (GD.start.here) { GD.part = GD.start.here.id; gdLocal("part", GD.part); }
    renderGuides(); msg("gdMsg", "Ticked " + add.length + " played step" + (add.length === 1 ? "" : "s") + ". You're at " + (GD.start.here ? GD.start.here.title : "the next step") + ".");
  }
  function gdStartUndo() {
    const back = new Map(gdUndoList().filter((x) => Array.isArray(x)).map(([s, t]) => [s, t])), n0 = S.gticks.length;
    S.gticks = S.gticks.filter((x) => !(x.g === GD.game && back.has(x.s) && back.get(x.s) === x.t)); const n = n0 - S.gticks.length;
    gdLocal("startAdded", "[]"); save(); renderGuides(); msg("gdMsg", "Undone: took back " + n + " tick" + (n === 1 ? "" : "s") + ".");
  }
  function gdHere() {   // the step after the one ticked most recently; nothing ticked = the first step; all ticked = null
    const tk = gdTicks(); if (!GD.flat.length) return null;
    const last = S.gticks.filter((x) => x.g === GD.game).reduce((a, x) => (!a || x.t > a.t ? x : a), null);
    const i = last ? GD.flat.findIndex((f) => f.s.id === last.s) : -1;
    for (let j = i + 1; j < GD.flat.length; j++) if (!tk.has(GD.flat[j].s.id)) return GD.flat[j];
    return GD.flat.find((f) => !tk.has(f.s.id)) || null;
  }
  // v13.87: video links (only a YouTube watch link, opened in a new tab; the guide check allows only the walkthrough video)
  const GD_VID = /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}(&t=\d{1,6}s)?$/;
  const gdVid = (v) => v && GD_VID.test(String(v.url)) ? `<a class="gdwatch" href="${esc(v.url)}" target="_blank" rel="noopener noreferrer">${gdInl(v.label || "▶ Watch it")}</a>` : "";
  function gdItem(it, n, rows) {
    const chk = it.check ? '<span class="gchk" title="Not confirmed in sources: read it on screen">CHECK</span>' : "", src = Array.isArray(it.src) && it.src.length ? `<span class="gsrc">(${it.src.map(esc).join(", ")})</span>` : "";
    const T = (x) => gdInl(x), tail = chk + src;
    switch (it.type) {
      case "do": return `<div class="gi gi-do">${rows ? "" : `<span class="gin">${n}.</span>`}${T(it.text)}${tail}</div>`;
      case "image": return GD_IMG.test(String(it.src)) ? `<figure class="gi gi-img"><button type="button" class="gdimgbtn" data-gdimg="${esc(it.src)}" data-gdalt="${esc(it.alt || "")}" aria-label="Enlarge: ${esc(it.alt || "image")}"><img src="guides/${esc(it.src)}" alt="${esc(it.alt || "")}" loading="lazy" decoding="async"></button><figcaption>${it.caption ? T(it.caption) + " · " : ""}<span class="muted">Tap to enlarge</span></figcaption></figure>` : "";
      case "watch": return `<div class="gi gi-watch">${gdVid(it)}${it.text ? ` <span class="muted">· ${T(it.text)}</span>` : ""}</div>`;
      case "pick": return `<div class="gi gi-pick">✅ <b>PICK</b> ${T(it.text)}${it.why ? ` <span class="muted">· ${T(it.why)}</span>` : ""}${tail}</div>`;
      case "skip": return `<div class="gi gi-skip">⏭ <b>SKIP</b> ${T(it.text)}${it.why ? `<div class="muted">Why: ${T(it.why)}</div>` : ""}${it.cost ? ` <span class="muted">(${T(it.cost)})</span>` : ""}${tail}</div>`;
      case "stop": return `<div class="gi gi-stop">⛔ ${T(it.text)}${tail}</div>`;
      case "warn": return `<div class="gi gi-warn">⚠ ${T(it.text)}${tail}</div>`;
      case "feed": return `<div class="gi gi-feed">🩸 <b>FEED HERE</b> ${T(it.text)}${it.delta != null ? ` <span class="muted">(${T(it.delta)})</span>` : ""}${tail}</div>`;
      case "safe": return `<div class="gi gi-safe">🛡 <b>SAFE ZONE</b> ${T(it.text)}${tail}</div>`;
      case "coin": return `<div class="gi gi-coin">🪙 ${T(it.text)}${tail}</div>`;
      case "ifsee": return `<div class="gi gi-ifsee">If you see <b>${T(it.see)}</b> → ${T(it.do)}${tail}</div>`;
      case "xp": return `<div class="gi gi-xp"><b>+${T(it.amount)} XP</b> ${T(it.text)}${tail}</div>`;
      case "note": return `<div class="gi gi-note">${T(it.text)}${tail}</div>`;
      case "talk": if (rows) return `<div class="gi gi-do gi-talkrow">${it.text ? T(it.text) : `${it.who && it.who !== "Talk" ? `<b>${T(it.who)}:</b> ` : ""}${(it.lines || []).map(T).join(" → ")}`}${tail}</div>`;   // table parts: a talk is a plain row ("PICK, in order: …")
        return `<div class="gi gi-talk ${it.tag === "pick" || it.tag === "skip" ? it.tag : ""}">💬 ${it.text ? T(it.text) : `${it.who && it.who !== "Talk" ? `<span class="gwho">${T(it.who)}:</span>` : ""}${(it.lines || []).map(T).join(" → ")}`}${it.cost ? ` <span class="muted">(${T(it.cost)})</span>` : ""}${tail}</div>`;
      case "code": return `<div class="gi gi-code"><span class="muted">${T(it.label)}</span><span class="gcv">${T(it.value)}</span><button type="button" class="btn ghost small" data-gdcopy="${esc(String(it.value))}">Copy</button></div>`;
      case "puzzle": return `<div class="gi gi-puzzle"><b>🧩 ${T(it.title)}</b>${it.kind ? ` <span class="muted">· ${T(it.kind)}</span>` : ""}${tail}${(it.clues || []).length ? "<ul>" + it.clues.map((c) => `<li>${T(c)}</li>`).join("") + "</ul>" : ""}${it.hint ? `<details><summary>Hint</summary>${T(it.hint)}</details>` : ""}${it.watch ? `<div style="margin:4px 0">${gdVid(it.watch)}</div>` : ""}<details><summary>Show the answer</summary><div class="gans">${T(it.answer)}</div>${it.detail ? `<div class="muted">${T(it.detail)}</div>` : ""}</details></div>`;
      case "spoiler": return `<div class="gi gi-spoiler"><details><summary>${T(it.title)} (spoiler)</summary>${T(it.text)}</details></div>`;
      case "table": return `<div class="gi gdtbl scroll"><table><tr>${(it.head || []).map((h) => `<th>${T(h)}</th>`).join("")}</tr>${(it.rows || []).map((r) => "<tr>" + r.map((c) => `<td>${T(c)}</td>`).join("") + "</tr>").join("")}</table>${tail}</div>`;
      case "upgrade": return `<div class="gi gdbox">${gdUpgrade(it)}</div>`;
      default: return "";
    }
  }
  function gdUpgrade(u) {
    return `<h4>${gdInl(u.title || "⚡ Upgrade")}${u.final ? ' <span class="gchk">FINAL</span>' : ""}${u.check ? ' <span class="gchk">CHECK</span>' : ""}</h4>` +
      (u.from != null ? `<div class="muted">From ${gdInl(u.from)} XP${u.fromNote ? " · " + gdInl(u.fromNote) : ""}</div>` : "") +
      ((u.rows || []).length ? "<table><tr><th>Buy</th><th class=num>Cost</th><th class=num>XP left</th></tr>" + u.rows.map((r) => `<tr><td>${gdInl(r.buy)}${r.tag ? ` <span class="gchk">${gdInl(r.tag)}</span>` : ""}</td><td class=num>${gdInl(r.cost)}</td><td class=num>${gdInl(r.left)}</td></tr>`).join("") + "</table>" : "") +
      (u.bank != null ? `<div>Bank: <b>${gdInl(u.bank)}</b></div>` : "") + ((u.skip || []).length ? u.skip.map((x) => `<div class="gi gi-skip">⏭ ${gdInl(x.text)}${x.why ? " · " + gdInl(x.why) : ""}</div>`).join("") : "") +
      (u.note ? `<p class="gi-note" style="margin:6px 0 0">${gdInl(u.note)}</p>` : "");
  }
  const gdItems = (list) => { let n = 0; return (list || []).map((it) => gdItem(it, it.type === "do" ? ++n : n) + (it.hunger ? `<div class="ghun">${gdTrackIcon()}${esc(gdTrack())}: ${gdInl(it.hunger)}</div>` : "")).join(""); };
  // step-table layout for rewritten parts (part.hungerStart set): one table per step, # | Do this | Hunger
  const gdRowsMode = (p) => p && p.hungerStart != null;
  const gdRows = (list) => `<table class="gdrows"><colgroup><col class="c1"><col><col class="c3"></colgroup><tr><th>#</th><th>Do this</th><th>${esc(gdTrack())}</th></tr>${(list || []).map((it, i) => it.type === "image" ? `<tr><td class="num">${i + 1}</td><td colspan="2">${gdItem(it, i + 1, true)}</td></tr>` : `<tr><td class="num">${i + 1}</td><td>${gdItem(it, i + 1, true)}</td><td class="gh">${it.hunger ? gdInl(it.hunger) : ""}</td></tr>`).join("")}</table>`;
  function gdStep(s, tk, here, p) {
    const on = tk.has(s.id), h = here && here.s.id === s.id;
    return `<div class="gdstep${on ? " ticked" : ""}${h ? " here" : ""}" id="gd-${esc(s.id)}" data-step="${esc(s.id)}"><div class="gdsh">
      <button type="button" class="gdtick" data-gdtick="${esc(s.id)}" aria-pressed="${on}" title="${on ? "Untick this step" : "Tick this step off"}">${on ? "✓" : ""}</button>
      <div class="gdst"><b class="gdt">${s.n != null ? esc(String(s.n)) + " · " : ""}${gdInl(s.title)}</b>${h ? '<span class="gdhl">YOU ARE HERE</span>' : ""}<a class="gdlink" href="#guides/${GD.game}/${esc(s.id)}" title="Link to this step">#</a>
      ${s.where ? `<p class="gdwhere">📍 ${gdInl(s.where)}</p>` : ""}</div></div>
      <div class="gditems">${gdRowsMode(p) ? gdRows(s.items) : gdItems(s.items)}</div></div>`;
  }
  function renderGuides() {
    if (!$("guides").classList.contains("on") && !GD.data) return;
    if (GD.data) gdSplitTicks(GD.game, GD.data);   // her ticks can arrive after the guide (phone storage / PC backup): try again on each draw until done once
    if (GD.err) { $("gdHead").innerHTML = gdGames() + `<p class="bad">${esc(GD.err)}</p>`; return; }
    if (!GD.data) { $("gdHead").innerHTML = gdGames() + '<p class="muted">Loading the guide…</p>'; return; }
    const d = GD.data, tk = gdTicks(), here = gdHere(), done = GD.flat.filter((f) => tk.has(f.s.id)).length, all = GD.flat.length;
    if (!GD.part || !d.parts.some((p) => p.id === GD.part)) { const saved = gdLocal("part"); GD.part = d.parts.some((p) => p.id === saved) ? saved : here ? here.p.id : d.parts[0].id; }
    const gi = GUIDES.find((x) => x.game === GD.game);
    $("gdHead").innerHTML = gdGames() + `<div class="vhead"><small>Game guide${d.platform ? " · " + esc(d.platform) : ""}${d.guideVersion ? " · " + esc(d.guideVersion) : ""}</small><span class="vdn">${esc(gi.short)}</span></div>
      <p class="gdfull">${gdInl(d.title)}</p><p class="gdgoal">${gdInl(d.goal || "")}</p>
      <div class="vbadge"><div class="gdprog"><span class="big">${done}</span><span>of ${all} steps ticked</span></div><div class="gdbar"><i style="width:${all ? Math.round(done / all * 100) : 0}%"></i></div>
      <div style="font-size:12px">${here ? "Next: " + gdInl(here.p.title) : all ? "All done 🎉" : ""}</div></div>
      <div class="gdbtns">${here ? '<button type="button" class="btn" id="gdGoHere">▶ You are here</button>' : ""}<button type="button" class="btn ghost" id="gdStreamBtn">📺 Stream mode</button></div>
      ${GD.start && !done && !GD.confirm ? `<div class="gdstart"><button type="button" class="btn ghost" id="gdStart">⏩ Start where I am</button><div class="muted">Ticks the ${GD.start.ids.length} steps you've already played${GD.start.here ? ", then opens " + gdInl(GD.start.here.title) : ""}.</div></div>` : ""}
      ${GD.start && GD.confirm ? `<div class="gdstart gdconfirm"><b>Tick ${GD.start.ids.length} played steps${GD.start.here ? " and start at " + gdInl(GD.start.here.title) : ""}?</b> You can undo it.<div class="gdbtns"><button type="button" class="btn" id="gdStartYes">Yes, tick them</button><button type="button" class="btn ghost" id="gdStartNo">Cancel</button></div></div>` : ""}
      ${gdUndoList().length && done ? `<div class="gdstart"><button type="button" class="btn ghost small" id="gdStartUndo">↩ Undo "Start where I am" (${gdUndoList().length} ticks)</button></div>` : ""}
      <div class="msg" id="gdMsg"></div>
      <p class="muted" style="font-size:11px;margin:8px 0 0">Guide ${esc(d.guideVersion || "")}${d.updated ? " · updated " + esc(d.updated) : ""}. Ticks sync with your phone.</p>`;
    const groups = d.groups && d.groups.length ? d.groups : [{ id: "", title: "" }], cnt = (p) => [(p.steps || []).filter((s) => tk.has(s.id)).length, (p.steps || []).length];
    $("gdParts").innerHTML = groups.map((g) => { const ps = d.parts.filter((p) => (p.group || "") === g.id || (!g.id && !p.group)); if (!ps.length) return "";
      return (g.title ? `<div class="gdgroup">${gdInl(g.title)}</div>` : "") + ps.map((p) => { const [a, b] = cnt(p);
        return `<button type="button" class="gdp${p.id === GD.part ? " on" : ""}" data-gdpart="${esc(p.id)}"><span>${gdInl(p.title)}</span>${here && here.p.id === p.id ? '<span class="gdhere">HERE</span>' : ""}<span class="gdn${b && a === b ? " done" : ""}">${b ? (a === b ? "✓ " : "") + a + "/" + b : "read"}</span></button>`; }).join(""); }).join("");
    $("gdSel").innerHTML = d.parts.map((p) => { const [a, b] = cnt(p); return `<option value="${esc(p.id)}">${esc(p.title)}${b ? " (" + a + "/" + b + ")" : ""}</option>`; }).join(""); $("gdSel").value = GD.part;
    const p = d.parts.find((x) => x.id === GD.part), [a, b] = cnt(p), gnote = (d.groups || []).find((g) => g.id === p.group);
    const goals = (p.goals || []).length ? `<h4 style="margin:0 0 4px">Goals</h4><ul class="gdgoals">${p.goals.map((g) => { const ok = (g.steps || []).length && g.steps.every((s) => tk.has(s)); return `<li>${ok ? '<span class="gok">✓</span> ' : ""}${gdInl(g.text)}</li>`; }).join("")}</ul>${p.goalsNote ? `<p class="gi-note">${gdInl(p.goalsNote)}</p>` : ""}` : "";
    const hunger = p.hunger ? `<div class="gdbox"><h4>🩸 Hunger</h4><div class="muted">Start: ${gdInl(p.hunger.start)}</div><table><tr><th>Where</th><th class=num>±</th><th class=num>Hunger</th></tr>${(p.hunger.rows || []).map((r) => `<tr><td>${gdInl(r.text)}</td><td class=num>${gdInl(r.delta)}</td><td class=num><b>${gdInl(r.total)}</b></td></tr>`).join("")}</table>${p.hunger.note ? `<p class="gi-note">${gdInl(p.hunger.note)}</p>` : ""}</div>` : "";
    const aside = [p.upgrade ? `<div class="gdbox">${gdUpgrade(p.upgrade)}</div>` : "", hunger, goals ? `<div class="gdbox">${goals}</div>` : ""].filter(Boolean).join("");
    const [pv, nx] = gdNear(p.id), arrow = (q, dir) => q ? `<button type="button" class="btn ghost small gdarrow" data-gdgo="${esc(q.id)}" title="${dir < 0 ? "Previous" : "Next"}: ${esc(q.title)}" aria-label="${dir < 0 ? "Previous" : "Next"} part: ${esc(q.title)}">${dir < 0 ? "←" : "→"}</button>` : `<button type="button" class="btn ghost small gdarrow" disabled aria-hidden="true">${dir < 0 ? "←" : "→"}</button>`;
    $("gdPart").innerHTML = `<div class="gdptop"><h2 class="vkeep">${gdInl(p.title)}</h2><div class="gdtopbtns"><button type="button" class="btn gdherepill" id="gdHerePill" hidden title="Back to YOU ARE HERE">▶ HERE</button>${arrow(pv, -1)}${arrow(nx, 1)}</div></div>
      <div class="row gdpmeta"><div class="gdsub">${p.who ? esc(p.who) + " · " : ""}${b ? a + " of " + b + " steps ticked" : "Read-through (no steps)"}${gnote && gnote.note ? " · " + gdInl(gnote.note) : ""}</div>
      ${b ? `<button type="button" class="btn small${a === b ? " ghost" : ""}" id="gdPartAll" title="${a === b ? "Untick every step in this part" : "Tick every step in this part (each row keeps its own tick too)"}">${a === b ? "Untick all" : "✓ Tick all"}</button>` : ""}</div>
      ${p.hungerStart != null ? `<div class="gdhstart">${gdTrack() === "Hunger" ? `🩸 Starting Hunger: <b>${gdInl(p.hungerStart)}</b>` : gdInl(p.hungerStart)}</div>` : ""}${p.summary ? `<p>${gdInl(p.summary)}</p>` : ""}${p.noReturn && !gdRowsMode(p) ? `<div class="gdnoret">⛔ ${gdInl(p.noReturn.text)}${(p.noReturn.have || []).length ? "<br>Have first: " + p.noReturn.have.map(gdInl).join(" · ") : ""}</div>` : ""}
      <div class="gdbody${aside ? " side" : ""}"><div>${(p.intro || []).length ? `<div class="gditems" style="margin:0 0 12px">${gdItems(p.intro)}</div>` : ""}<div class="gdsteps">${(p.steps || []).map((s) => gdStep(s, tk, here, p)).join("")}</div>${p.noReturn && gdRowsMode(p) ? `<div class="gdnoret gdnoretlast">⛔ ${gdInl(p.noReturn.text)}${(p.noReturn.have || []).length ? "<br>Have first: " + p.noReturn.have.map(gdInl).join(" · ") : ""}</div>` : ""}</div>${aside ? `<div class="gdaside">${aside}</div>` : ""}</div>
      <div class="gdend">${b && a === b ? '<div class="gddone">✓ Part done</div>' : b ? `<div class="muted">${b - a} step${b - a === 1 ? "" : "s"} not ticked in this part</div>` : ""}
        ${nx ? `<button type="button" class="btn gdnext" data-gdgo="${esc(nx.id)}">NEXT: ${gdInl(nx.title)} →</button>` : '<div class="gddone">🎉 End of the guide</div>'}
        ${pv ? `<button type="button" class="btn ghost small gdprev" data-gdgo="${esc(pv.id)}">← ${gdInl(pv.title)}</button>` : ""}${here && here.p.id !== p.id ? `<button type="button" class="btn ghost small" data-gdhere="1">▶ Back to YOU ARE HERE (${gdInl(here.p.title)})</button>` : ""}</div>`;
    if (GD.stream >= 0) gdStreamDraw();
    gdToastDraw(); gdFabCheck();
  }
  // Part order for NEXT / ←: the list order, playable parts only (reference pages like builds stay in the list, not in the flow)
  function gdNear(pid) {
    const ps = GD.data.parts, i = ps.findIndex((x) => x.id === pid), play = (x) => (x.steps || []).length;
    let pv = null, nx = null; for (let j = i - 1; j >= 0; j--) if (play(ps[j])) { pv = ps[j]; break; }
    for (let j = i + 1; j < ps.length; j++) if (play(ps[j])) { nx = ps[j]; break; }
    return [pv, nx];
  }
  // "Part done ✓ · Next" prompt after the last tick of a part; floating "Back to YOU ARE HERE" when it's out of view
  GD.toast = null;
  function gdToastDraw() {
    const el = $("gdToast"), p = GD.toast && GD.data && GD.data.parts.find((x) => x.id === GD.toast);
    const end = GD.part === GD.toast && document.querySelector("#gdPart .gdend"), er = end && end.getBoundingClientRect();   // the part's own NEXT is on screen: no need to cover it
    if (!p || !$("guides").classList.contains("on") || GD.stream >= 0 || (er && er.top < innerHeight && er.bottom > 0)) { el.hidden = true; return; }
    const nx = gdNear(p.id)[1], k = p.id + "|" + (nx ? nx.id : "") + "|" + gdTicks().size;
    if (el.dataset.k !== k || el.hidden) { el.dataset.k = k; el.innerHTML = `<span class="gdtmsg"><b>✓ Part done</b> · ${gdInl(p.title)}</span>${nx ? `<button type="button" class="btn" data-gdgo="${esc(nx.id)}">NEXT: ${gdInl(nx.title)} →</button>` : "<span>🎉 End of the guide</span>"}<button type="button" class="btn ghost small" data-gdtx="1" aria-label="Close">✕</button>`; }   // rebuilt only when it changes (scroll calls this; taps stay safe)
    el.hidden = false;
  }
  // "▶ HERE" pill in the sticky part bar (covers no reading text): shows when YOU ARE HERE is off screen or in another part
  function gdFabCheck() {
    const fab = $("gdHerePill"), h = GD.data && gdHere(); let show = false; if (!fab) return;
    if (h && $("guides").classList.contains("on") && GD.stream < 0) {
      const el = GD.part === h.p.id && document.getElementById("gd-" + h.s.id), r = el && el.getBoundingClientRect();
      const end = document.querySelector("#gdPart .gdend"), er = end && end.getBoundingClientRect();
      show = !r || r.bottom < 0 || r.top > innerHeight;
    }
    fab.hidden = !show;
  }
  addEventListener("scroll", () => { if (GD.data && $("guides").classList.contains("on")) { if (GD.toast) gdToastDraw(); gdFabCheck(); } }, { passive: true });
  function gdGo(id) { GD.toast = null; gdShowPart(id); }
  // Opening the tab goes straight to YOU ARE HERE (its part, scrolled to the step), unless a link names a spot.
  function gdJumpHere() {
    if (!GD.data || /^#guides\/[a-z0-9-]{1,40}\/[a-z0-9-]{1,40}$/.test(location.hash)) return;
    const h = gdHere(); if (h) gdShowPart(h.p.id, h.s.id);
  }
  function gdShowPart(id, stepId) {
    if (id !== GD.toast) GD.toast = null;
    GD.part = id; gdLocal("part", id); renderGuides();
    const el = stepId && document.getElementById("gd-" + stepId);
    if (el) { el.scrollIntoView({ block: "start" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1700); } else $("gdPart").scrollIntoView({ block: "start" });
  }
  function gdTick(stepId, on) {
    const id = gdId(GD.game, stepId), p = GD.flat.find((f) => f.s.id === stepId), wasDone = p && p.p.steps.every((s) => gdTicks().has(s.id));
    S.gticks = S.gticks.filter((x) => !(x.g === GD.game && x.s === stepId));
    if (on) S.gticks.push({ id, g: GD.game, s: stepId, t: Date.now() });
    gdLocal("startAdded", "[]");   // a tick by hand after "Start where I am" ends its Undo (so Undo never takes back later ticks)
    if (on && p && !wasDone && p.p.steps.every((s) => gdTicks().has(s.id))) GD.toast = p.p.id; else if (!on && GD.toast === (p && p.p.id)) GD.toast = null;
    save(); renderGuides();
  }
  function gdHash() {   // #guides/<game>/<part or step id>: opens that exact spot (a link to one step)
    const m = /^#guides(?:\/([a-z0-9-]{1,40})(?:\/([a-z0-9-]{1,40}))?)?$/.exec(location.hash); if (!m) return;
    if (!$("guides").classList.contains("on")) showTab("guides");
    if (m[1] && m[1] !== GD.game) { if (!GUIDES.some((x) => x.game === m[1])) return false; gdSwitch(m[1]); }   // a link into the other game switches to it
    if (!GD.data) return false;
    const id = m[2]; if (!id) return false;
    const part = GD.data.parts.find((p) => p.id === id), hit = GD.flat.find((f) => f.s.id === id);
    if (part) gdShowPart(part.id); else if (hit) gdShowPart(hit.p.id, hit.s.id); else return false;
    history.replaceState(null, "", location.pathname + location.search + "#guides");   // link used once: later visits go to YOU ARE HERE again
    return true;
  }
  addEventListener("hashchange", gdHash);
  $("gdParts").addEventListener("click", (e) => { const b = e.target.closest("[data-gdpart]"); if (b) gdShowPart(b.dataset.gdpart); });
  $("gdSel").addEventListener("change", (e) => gdShowPart(e.target.value));
  $("gdHead").addEventListener("click", (e) => {
    { const gb = e.target.closest("[data-gdgame]"); if (gb) return gdSwitch(gb.dataset.gdgame); }
    if (e.target.id === "gdGoHere") { const h = gdHere(); if (h) gdShowPart(h.p.id, h.s.id); }
    if (e.target.id === "gdStreamBtn") gdStreamOpen();
    if (e.target.id === "gdStart") { GD.confirm = true; renderGuides(); }
    if (e.target.id === "gdStartNo") { GD.confirm = false; renderGuides(); }
    if (e.target.id === "gdStartYes") gdStartApply();
    if (e.target.id === "gdStartUndo") gdStartUndo();
  });
  $("gdPart").addEventListener("click", (e) => {
    const t = e.target.closest("button"); if (!t) return;
    if (t.dataset.gdgo) return gdGo(t.dataset.gdgo);
    if (t.dataset.gdhere || t.id === "gdHerePill") return gdBackHere();
    if (t.dataset.gdtick) gdTick(t.dataset.gdtick, t.getAttribute("aria-pressed") !== "true");
    else if (t.id === "gdPartAll") { const p = GD.data.parts.find((x) => x.id === GD.part), tk = gdTicks(), allOn = p.steps.every((s) => tk.has(s.id)); const now = Date.now();
      S.gticks = S.gticks.filter((x) => !(x.g === GD.game && p.steps.some((s) => s.id === x.s)));
      if (!allOn) p.steps.forEach((s, i) => S.gticks.push({ id: gdId(GD.game, s.id), g: GD.game, s: s.id, t: now + i }));
      GD.toast = allOn ? null : p.id; save(); renderGuides(); }
    else if (t.dataset.gdcopy != null) { navigator.clipboard && navigator.clipboard.writeText(t.dataset.gdcopy).then(() => { t.textContent = "Copied"; setTimeout(() => (t.textContent = "Copy"), 1200); }, () => {}); }
  });
  // stream mode: one step at a time, big text; Tick & next moves on
  // v16: tap an image → full screen (fit ↔ actual size; ✕, Esc or a tap outside closes)
  const GD_IMG = /^img\/[a-z0-9-]{1,40}\.(png|jpg|webp|svg)$/;
  function gdZoom(src, alt) {
    if (!GD_IMG.test(String(src))) return; const z = $("gdZoom");
    z.innerHTML = `<div class="gdzbar"><span>${esc(alt)}</span><button type="button" class="btn ghost small" data-gdz="size">🔍 Actual size</button><button type="button" class="btn small" data-gdz="x" aria-label="Close">✕ Close</button></div><div class="gdzimg"><img src="guides/${esc(src)}" alt="${esc(alt)}"></div>`;
    z.hidden = false; z.classList.remove("big"); document.body.style.overflow = "hidden"; z.querySelector('[data-gdz="x"]').focus();
  }
  function gdZoomClose() { const z = $("gdZoom"); if (z.hidden) return; z.hidden = true; z.innerHTML = ""; if (GD.stream < 0) document.body.style.overflow = ""; }
  $("gdZoom").addEventListener("click", (e) => { const b = e.target.closest("[data-gdz]"); const z = $("gdZoom");
    if (b && b.dataset.gdz === "size") { const big = z.classList.toggle("big"); b.textContent = big ? "↙ Fit to screen" : "🔍 Actual size"; return; }
    if ((b && b.dataset.gdz === "x") || e.target.classList.contains("gdzimg") || e.target === z) gdZoomClose(); });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("gdZoom").hidden) { e.stopImmediatePropagation(); gdZoomClose(); } }, true);
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-gdimg]"); if (b) { e.preventDefault(); gdZoom(b.dataset.gdimg, b.dataset.gdalt || ""); } });
  function gdStreamOpen() { const h = gdHere(); GD.stream = h ? GD.flat.indexOf(h) : 0; $("gdStream").hidden = false; document.body.style.overflow = "hidden"; gdStreamDraw(); }
  function gdStreamClose() { GD.stream = -1; $("gdStream").hidden = true; document.body.style.overflow = ""; gdToastDraw(); gdFabCheck(); }
  function gdStreamDraw() {
    const f = GD.flat[GD.stream]; if (!f) return gdStreamClose();
    const tk = gdTicks(), on = tk.has(f.s.id), prevF = GD.flat[GD.stream - 1], nextF = GD.flat[GD.stream + 1];
    const newPart = prevF && prevF.p.id !== f.p.id, lastOfPart = !nextF || nextF.p.id !== f.p.id;
    $("gdStream").innerHTML = `<div class="gdsbar">${newPart ? '<span class="gdsnew">▶ New part</span>' : ""}<b>${gdInl(f.p.title)}</b><span>Step ${GD.stream + 1} of ${GD.flat.length}</span><span>${on ? "✓ ticked" : ""}</span><button type="button" class="btn ghost small gdsx" data-gds="x">✕ Close</button></div>
      <div class="gdsstep"><h3>${f.s.n != null ? esc(String(f.s.n)) + " · " : ""}${gdInl(f.s.title)}</h3>${f.s.where ? `<p class="gdwhere" style="font-size:.8em">📍 ${gdInl(f.s.where)}</p>` : ""}<div class="gditems">${gdItems(f.s.items)}</div></div>
      <div class="gdsnav"><button type="button" class="btn ghost" data-gds="b"${GD.stream ? "" : " disabled"}>◀ Back</button><button type="button" class="btn" data-gds="n">${lastOfPart && nextF ? (on ? "Next part ▶ " : "✓ Tick & next part ▶ ") + gdInl(nextF.p.title) : on ? "Next ▶" : "✓ Tick & next ▶"}</button></div>`;
    $("gdStream").scrollTop = 0;
  }
  $("gdStream").addEventListener("click", (e) => { const b = e.target.closest("[data-gds]"); if (!b) return; const a = b.dataset.gds;
    if (a === "x") return gdStreamClose(); if (a === "b") { GD.stream = Math.max(0, GD.stream - 1); return gdStreamDraw(); }
    const f = GD.flat[GD.stream]; if (!gdTicks().has(f.s.id)) { S.gticks.push({ id: gdId(GD.game, f.s.id), g: GD.game, s: f.s.id, t: Date.now() }); gdLocal("startAdded", "[]"); save(); }
    if (GD.stream < GD.flat.length - 1) GD.stream++; renderGuides(); gdStreamDraw(); });
  $("gdToast").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.gdgo) return gdGo(b.dataset.gdgo); GD.toast = null; gdToastDraw(); gdFabCheck(); });
  function gdBackHere() { const h = gdHere(); if (h) { GD.toast = null; gdShowPart(h.p.id, h.s.id); } }
  addEventListener("keydown", (e) => { if (GD.stream < 0) return; if (e.key === "Escape") gdStreamClose(); else if (e.key === "ArrowRight") $("gdStream").querySelector('[data-gds="n"]').click(); else if (e.key === "ArrowLeft" && GD.stream) { GD.stream--; gdStreamDraw(); } });

  function renderAll() { renderBills(); renderPay(); renderCal(); renderSpend(); renderSubs(); renderFirst(); renderDate(); renderProg(); renderPayouts(); renderGuides(); renderP27(); renderHome(); }
  // ---------- phone: Sync (1 = open the sync file from OneDrive, 2 = save it back) ----------
  async function syncOpen(file) {
    try {
      if (!file || file.size > 2 * 1024 * 1024) throw new Error("not a sync file");
      const o = JSON.parse(await file.text());
      if (!o || o.v !== 1 || !["bills", "cats", "spend", "subs"].every((k) => Array.isArray(o[k]))) throw new Error("not a sync file");
      const nw = L.shapeNews(o.news); if (nw) { NW = nw; try { localStorage.setItem(NEWS_KEY, JSON.stringify(nw)); } catch {} }   // red news the PC put in the file (shown only)
      const m = DPS.merge(S, clean(o)); keep(m.doc); renderAll(); phoneSay();
      msg("syncMsg", "Opened." + (syncedText(m.report) || " Nothing new.") + " Now tap 2 to save it back.");
    } catch { msg("syncMsg", "That isn't the planner's sync file (debt-planner-sync.json). Nothing changed."); }
  }
  function phoneSay() { say(hasData(S) ? "Saved on this phone" + (S.savedAt ? " " + ctTime(S.savedAt) : "") + ". Sync on Home shares it with your PC." : "Nothing saved yet. Your numbers stay on this phone; Sync on Home shares them with your PC."); }
  async function syncSave() {
    const file = new File([JSON.stringify(S)], "debt-planner-sync.json", { type: "application/json" });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); msg("syncMsg", "Saved. On your PC it syncs by itself next time you open the planner."); return; }
    } catch (e) { if (e && e.name === "AbortError") { msg("syncMsg", "Not saved (cancelled)."); return; } }
    const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = file.name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000); msg("syncMsg", "Saved as debt-planner-sync.json. Move it into OneDrive > Debt planner.");
  }
  if (!PC) {
    $("hPass").after($("syncBar"));   // phone: on Home, right under the day + passage block (the first thing on open)
    $("syncBar").hidden = false;
    $("syncFile").addEventListener("change", (e) => { syncOpen(e.target.files[0]); e.target.value = ""; });
    $("syncSave").addEventListener("click", syncSave);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => {   // works offline after the first visit
      document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });   // 1/2: look for a new version every time the app comes back, not just on a cold start
    }).catch(() => {});
  }

  patPick(""); showDebtFields(); subFields(); renderAll();
  // the helper's "2027 Planner" button opens 127.0.0.1:8791/#p27: start on that tab (only names of real tabs count)
  if (/^#guides\//.test(location.hash)) { gdHash(); }
  { const h = location.hash.slice(1); if ([...document.querySelectorAll("#tabs button")].some((b) => b.dataset.t === h)) { showTab(h); if (h !== "guides") { const top = () => window.scrollTo(0, 0); top(); addEventListener("load", () => setTimeout(top, 0), { once: true }); } else addEventListener("load", () => setTimeout(gdJumpHere, 300), { once: true }); } }   // after the browser's own #guides jump   // the browser jumps to #section on load; start at the top (Guides scrolls itself to YOU ARE HERE)
  if (PC) { checkBackup(); loadNews(); } else phoneSay();
})();
