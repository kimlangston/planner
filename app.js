// Debt Planner page. Your numbers live in this browser (localStorage); on the PC also in a backup file (via server.mjs); the phone app syncs by file.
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
  const blank = () => ({ v: 1, savedAt: 0, bills: [], pay: { sched: "biweekly", amount: "", next: "" }, cats: DEFAULT_CATS(), spend: [], subs: [], pays: [], reads: [],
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
    const targets = {}; if (o.targets && typeof o.targets === "object") for (const [k, v] of Object.entries(o.targets)) if (billIds.has(k) && L.parseYm(v) != null) targets[k] = v;
    const paid = {}; if (o.paid && typeof o.paid === "object") for (const [k, v] of Object.entries(o.paid)) if (/^\d{4}-\d{2}$/.test(k) && Array.isArray(v)) paid[k] = v.filter((x) => billIds.has(x));
    const pay = { ...b.pay, ...(o.pay && typeof o.pay === "object" ? o.pay : {}) }; if (!L.PER_YEAR[pay.sched]) pay.sched = "biweekly"; if (!L.parseYmd(pay.next)) pay.next = "";
    return { ...b, bills, cats, spend, subs, pays, reads, pay, targets, paid,
      foodTarget: Number.isFinite(L.num(o.foodTarget)) ? L.num(o.foodTarget) : "", extra: Math.max(0, L.num(o.extra) || 0),
      plan: o.plan === "snowball" || o.plan === "avalanche" ? o.plan : "", pin: billIds.has(o.pin) ? o.pin : "",
      goal: L.parseYm(o.goal) != null ? o.goal : b.goal, planStart: Number.isInteger(o.planStart) ? o.planStart : null, savedAt: Number(o.savedAt) || 0,
      gone: times(o.gone, okId), fu: times(o.fu, (k) => FU.test(k)) };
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
    S = clean(DPS.stamp(last, S, S.savedAt)); last = snap(S);
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { say("Not saved in this browser (storage full or blocked).", true); return; }
    if (PC) { clearTimeout(bkTimer); bkTimer = setTimeout(backup, 500); } else say("Saved on this phone " + ctTime(S.savedAt) + ". Tap Sync to share with your PC.");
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
    } catch { say("Backup not saved (open it with the Debt Planner icon). Your numbers are still in this browser.", true); }
  }
  async function checkBackup() {
    try {
      const r = await fetch("/api/data"); const j = await r.json(); const b = j.saved ? clean(j.saved) : null;
      if (b && hasData(b) && b.savedAt > S.savedAt) { const was = !hasData(S); keep(b); renderAll(); say((was ? "Put back from the backup on this PC" : "Showing the newer copy from this PC") + " (saved " + ctTime(b.savedAt) + ")." + syncedText(j.synced)); }
      else if (hasData(S) && (!b || S.savedAt > b.savedAt)) backup();
      else if (b) say("Backed up on this PC " + ctTime(b.savedAt) + ".");
      else say("Nothing saved yet. Your numbers save here and on this PC as you type.");
      syncWarn(j);
    } catch { say("Backup not checked (open it with the Debt Planner icon). Your numbers are still in this browser.", true); }
  }

  // ---------- helpers ----------
  // debts for the payoff math: debts (APR typed or estimated from interest; average amount if it changes by month)
  // + installment plans still running (0%, balance = payments left × amount, monthly cost = their payments per month)
  const debts = () => [
    ...S.bills.filter((b) => b.type === "debt").map((b) => ({ ...b, balance: L.effBalance(b, S.pays), apr: L.aprOf(b).apr, amount: L.avgAmount(b) })),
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
    document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.t === t));
    document.querySelectorAll("main > section").forEach((s) => s.classList.toggle("on", s.id === t));
    $("tabMenu").value = t;
  }
  $("tabMenu").innerHTML = [...document.querySelectorAll("#tabs button")].map((b) => `<option value="${b.dataset.t}">${esc(b.textContent)}</option>`).join("");
  $("tabs").addEventListener("click", (e) => { const t = e.target.dataset.t; if (t) showTab(t); });
  $("tabMenu").addEventListener("change", (e) => { showTab(e.target.value); window.scrollTo(0, 0); });

  // ---------- phones: every table reads as stacked cards (no sideways scrolling) ----------
  // Each cell gets its column name (data-label); the first text column is the card title, the first number column its key number,
  // cells that only hold buttons are the actions line. CSS (<=600 px) does the rest; on the PC the tables are unchanged.
  function cardify(root) {
    for (const tbl of root.querySelectorAll("table:not(.checkT)")) {
      const head = tbl.querySelector("tr th") ? [...tbl.querySelector("tr").children].map((th) => th.textContent.trim()) : null;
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
    const t = bf.type.value, plan = t === "plan", alt = !plan && bf.alt.checked;
    document.querySelectorAll(".debtOnly").forEach((x) => x.hidden = t !== "debt");
    document.querySelectorAll(".planOnly").forEach((x) => x.hidden = !plan);
    document.querySelectorAll(".notPlan").forEach((x) => x.hidden = plan);
    document.querySelectorAll(".altOnly").forEach((x) => x.hidden = !alt);
    bf.amount.closest("label").hidden = alt;
    $("amtLbl").textContent = plan ? "Each payment $" : t === "debt" ? "Minimum payment $" : "Amount $";
    $("billSubmit").textContent = editId ? "Save changes" : plan ? "Add plan" : "Add bill";
  }
  bf.type.addEventListener("change", showDebtFields); bf.alt.addEventListener("change", showDebtFields);
  function resetBillForm() { editId = null; bf.reset(); patPick(""); $("billFormTitle").textContent = "Add a bill"; $("billCancel").hidden = true; showDebtFields(); }
  $("billCancel").addEventListener("click", () => { resetBillForm(); msg("billMsg", ""); });
  bf.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = bf.name.value.trim(), type = bf.type.value;
    if (!name) return msg("billMsg", "Type a name.", true);
    let rec;
    if (type === "plan") {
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
    }
    if (editId) {
      const b = S.bills.find((x) => x.id === editId); if (!b) return resetBillForm();
      for (const k of ["pattern", "patStart", "intAmt", "provider", "total", "made", "sched", "next", "day0"]) delete b[k];
      if (type === "debt") { if (b.type === "debt" && editBal != null && Math.abs(rec.balance - editBal) < 0.005) rec.balance = b.balance; else rec.balAt = L.balTime(b, S.pays, Date.now()); }
      else delete b.balAt;
      Object.assign(b, rec); if (type === "debt") b.orig = Math.max(L.num(b.orig) || 0, rec.balance); else if (type === "plan") b.orig = rec.total * rec.amount;
      msg("billMsg", "Saved " + name + ".");
    } else {
      S.bills.push({ id: uid(), ...rec, ...(type === "debt" ? { balAt: Date.now() } : {}), orig: type === "debt" ? rec.balance : type === "plan" ? rec.total * rec.amount : "" });
      msg("billMsg", "Added " + name + ".");
    }
    resetBillForm(); save(); renderAll();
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
      editId = id; bf.reset(); patPick(""); bf.name.value = b.name; bf.type.value = b.type;
      if (b.type === "plan") { bf.provider.value = b.provider || "Other"; bf.amount.value = b.amount; bf.total.value = b.total; bf.made.value = b.made; bf.psched.value = b.sched; bf.next.value = b.next || ""; }
      else {
        bf.due.value = b.due; editBal = b.type === "debt" ? L.effBalance(b, S.pays) : null; bf.balance.value = b.type === "debt" ? editBal ?? "" : b.balance ?? ""; bf.apr.value = b.apr ?? ""; bf.intAmt.value = b.intAmt ?? "";
        if (L.okPattern(b.pattern)) { bf.alt.checked = true; bf.pattern.value = b.pattern.join(", "); patPick(b.patStart || ""); } else bf.amount.value = b.amount;
      }
      $("billFormTitle").textContent = "Edit " + b.name; $("billCancel").hidden = false; showDebtFields(); bf.name.focus();
    } else twoClick(e.target, () => {
      S.bills = S.bills.filter((x) => x.id !== id); delete S.targets[id]; if (S.pin === id) S.pin = "";
      if (editId === id) resetBillForm(); save(); renderAll(); msg("billMsg", "Removed " + b.name + ".");
    });
  });
  $("donePlans").addEventListener("click", (e) => { const id = e.target.dataset.del; if (!id) return; const b = S.bills.find((x) => x.id === id);
    if (b) twoClick(e.target, () => { S.bills = S.bills.filter((x) => x.id !== id); delete S.targets[id]; if (S.pin === id) S.pin = ""; save(); renderAll(); msg("billMsg", "Removed " + b.name + "."); }); });
  // what a bill costs in month k (plans: their payments that month)
  const billIn = (b, k) => b.type === "plan" ? L.planDates(b).filter((d) => L.ym(d) === k).length * (L.num(b.amount) || 0) : L.amountFor(b, k);
  function amountCell(b) {
    if (b.type === "plan") return `${money2(L.num(b.amount))} <span class=muted>${b.sched === "monthly" ? "monthly" : "every 2 wks"}</span>`;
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
  function renderBills() {
    const bs = S.bills.filter((b) => b.type !== "plan" || isActivePlan(b)).sort((a, b) => a.due - b.due), done = S.bills.filter((b) => b.type === "plan" && !isActivePlan(b));
    $("donePlans").innerHTML = done.length ? '<p class="note">Finished plans: ' + done.map((b) => `${esc(b.name)} (${esc(b.provider || "")}, ${b.total} of ${b.total}) <button type="button" class="btn danger small" data-del="${b.id}">Remove</button>`).join(" · ") + "</p>" : "";
    if (!bs.length) { $("billList").innerHTML = '<p class="empty">No bills yet. Add your first one below.</p>'; return; }
    const ds = debts(), n = nowYm();
    const tag = (b) => b.type === "plan" ? `<span class="tag plan">Plan · ${esc(b.provider || "Other")}</span>` : `<span class="tag ${b.type}">${b.type === "debt" ? "Debt" : "Fixed bill"}</span>`;
    $("billList").innerHTML = "<table><tr><th>Bill</th><th>Type</th><th class=num>Amount</th><th class=num>Due</th><th class=num>Balance</th><th class=num>APR</th><th></th></tr>" +
      bs.map((b) => `<tr><td>${esc(b.name)}${b.type === "plan" ? `<div class="planline">${planLine(b)}</div>` : ""}</td><td>${tag(b)}</td>
        <td class=num>${amountCell(b)}</td><td class=num>${b.type === "plan" ? (L.planDates(b)[0] ? "next " + shortD(L.planDates(b)[0]) : "–") : "day " + b.due}</td>
        <td class=num>${b.type === "debt" ? money(L.effBalance(b, S.pays)) + (L.paidSince(b, S.pays) > 0 ? `<div class="muted" style="font-size:12px">${money2(L.paidSince(b, S.pays))} checked off</div>` : "") : b.type === "plan" ? money2(L.planLeft(b)) + " <span class=muted>left</span>" : "–"}</td><td class=num>${aprCell(b)}</td>
        <td>${b.type === "plan" ? `<button type="button" class="btn small" data-planpaid="${b.id}">Mark paid</button> ` : ""}<button type="button" class="btn ghost small" data-edit="${b.id}">Edit</button> <button type="button" class="btn danger small" data-del="${b.id}">Delete</button></td></tr>`).join("") +
      `<tr><td><b>Total this month</b></td><td></td><td class=num><b>${money2(bs.reduce((t, b) => t + billIn(b, n), 0))}</b></td><td></td><td class=num><b>${ds.length ? money(ds.reduce((t, b) => t + L.num(b.balance), 0)) : ""}</b></td><td></td><td></td></tr></table>`;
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
        <div class="scroll"><table>${p.due.length ? p.due.map((x) => `<tr><td>${fmt(x.date)}</td><td>${x.sub ? esc(x.sub.name) + ' <span class="tag yearly">Yearly renewal</span>' : esc(x.bill.name) + ` <span class="tag ${x.bill.type}">${x.bill.type === "debt" ? "Debt" : x.bill.type === "plan" ? "Plan · " + esc(x.bill.provider || "") : "Fixed"}</span>`}</td><td class=num>${money2(x.amt)}</td></tr>`).join("")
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
  $("checkList").addEventListener("change", (e) => {
    const id = e.target.dataset.paid; if (!id) return; const k = L.toYm(nowYm()); const set = new Set(S.paid[k] || []);
    let note = "";
    if (e.target.checked) set.add(id);
    else {   // unchecking takes back that month's balance payment (once)
      set.delete(id); declined.delete(id + k);
      const gone = S.pays.filter((p) => p.bill === id && p.ym === k);
      if (gone.length) { S.pays = S.pays.filter((p) => !gone.includes(p)); const b = S.bills.find((x) => x.id === id);
        note = `Unchecked: ${b ? b.name : "that debt"}'s balance is back to ${money2(L.effBalance(b, S.pays))}.`; }
    }
    S.paid[k] = [...set]; save(); renderAll(); msg("checkMsg", note);
  });
  $("checkList").addEventListener("click", (e) => {
    const t = e.target, k = L.toYm(nowYm());
    if (t.dataset.lower) {
      const id = t.dataset.lower, b = S.bills.find((x) => x.id === id), inp = $("checkList").querySelector(`[data-lowamt="${id}"]`), amt = pos(inp ? inp.value : "");
      if (!b || !(amt > 0)) return msg("checkMsg", "Type the amount you paid (more than 0).", true);
      if (S.pays.some((p) => p.bill === id && p.ym === k)) return renderAll();   // already lowered this month
      S.pays.push({ id: uid(), bill: id, ym: k, amt: Math.round(amt * 100) / 100, t: L.payTime(b, Date.now()) }); save(); renderAll();
      msg("checkMsg", `Lowered ${b.name}'s balance by ${money2(amt)}. It's now ${money2(L.effBalance(b, S.pays))}.`);
    } else if (t.dataset.undolow) {
      const id = t.dataset.undolow, b = S.bills.find((x) => x.id === id); S.pays = S.pays.filter((p) => !(p.bill === id && p.ym === k)); save(); renderAll();
      msg("checkMsg", `Undone: ${b ? b.name : "that debt"}'s balance is back to ${money2(L.effBalance(b, S.pays))}.`);
    } else if (t.dataset.notnow) { declined.add(t.dataset.notnow + k); renderAll(); msg("checkMsg", ""); }
  });
  // under a checked DEBT row: the one-tap offer, or what was taken off (fixed bills: nothing new)
  function lowerCell(b, k, checked, n) {
    if (b.type !== "debt") return "";
    const rec = S.pays.find((p) => p.bill === b.id && p.ym === k);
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
    const k = L.toYm(n), done = new Set(S.paid[k] || []), bs = S.bills.filter((b) => b.type !== "plan").sort((a, b) => a.due - b.due), d0 = L.fromYm(n);   // plans: Mark paid on Bills
    $("checkTitle").textContent = "Check off payments: " + d0.toLocaleDateString("en-US", { month: "long", year: "numeric" });
    $("checkList").innerHTML = bs.length ? "<table class=\"checkT\"><tr><th>Paid</th><th>Bill</th><th class=num>Due</th><th class=num>Amount</th></tr>" + bs.map((b) => `<tr><td class="c-chk"><input type="checkbox" data-paid="${b.id}" ${done.has(b.id) ? "checked" : ""} aria-label="Mark ${esc(b.name)} paid"></td><td class="c-name"><span class="nm">${esc(b.name)}</span>${lowerCell(b, k, done.has(b.id), n)}</td><td class="num c-due">${fmt(L.dueDate(d0.getFullYear(), d0.getMonth(), b.due))}</td><td class="num c-amt">${money2(L.amountFor(b, n))}</td></tr>`).join("") +
      `<tr><td></td><td><b>Paid ${done.size} of ${bs.length}</b></td><td></td><td class=num><b>${money2(bs.filter((b) => done.has(b.id)).reduce((t, b) => t + L.amountFor(b, n), 0))}</b></td></tr></table>` : '<p class="empty">Add bills on the Bills tab.</p>';
    $("balBars").innerHTML = ds.length ? ds.map((d) => { const st = Math.max(L.num(d.orig) || 0, L.num(d.balance) || 0), b = L.num(d.balance) || 0;
      return `<div style="margin-bottom:10px"><div class="row" style="justify-content:space-between"><span>${esc(d.name)}</span><span class="muted">${money(b)} left of ${money(st)}</span></div><div class="bar"><i style="width:${st > 0 ? ((st - b) / st * 100).toFixed(0) : 0}%"></i></div></div>`; }).join("")
      : '<p class="empty">No debts yet.</p>';
  }

  // ---------- 2027 Planner: Today (daily passage + streak); Dark/Light remembered on this device only ----------
  const THEME = "debtPlanner.theme27";
  function p27Theme(m) {
    m = m === "light" ? "light" : "dark"; $("p27").classList.toggle("light", m === "light");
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

  function renderAll() { renderBills(); renderPay(); renderCal(); renderSpend(); renderSubs(); renderFirst(); renderDate(); renderProg(); renderP27(); }
  // ---------- phone: Sync (1 = open the sync file from OneDrive, 2 = save it back) ----------
  async function syncOpen(file) {
    try {
      if (!file || file.size > 2 * 1024 * 1024) throw new Error("not a sync file");
      const o = JSON.parse(await file.text());
      if (!o || o.v !== 1 || !["bills", "cats", "spend", "subs"].every((k) => Array.isArray(o[k]))) throw new Error("not a sync file");
      const m = DPS.merge(S, clean(o)); keep(m.doc); renderAll();
      msg("syncMsg", "Opened." + (syncedText(m.report) || " Nothing new.") + " Now tap 2 to save it back.");
    } catch { msg("syncMsg", "That isn't the planner's sync file (debt-planner-sync.json). Nothing changed."); }
  }
  async function syncSave() {
    const file = new File([JSON.stringify(S)], "debt-planner-sync.json", { type: "application/json" });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); msg("syncMsg", "Saved. On your PC it syncs by itself next time you open the planner."); return; }
    } catch (e) { if (e && e.name === "AbortError") { msg("syncMsg", "Not saved (cancelled)."); return; } }
    const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = file.name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000); msg("syncMsg", "Saved as debt-planner-sync.json. Move it into OneDrive > Debt planner.");
  }
  if (!PC) {
    $("syncBar").hidden = false;
    $("syncFile").addEventListener("change", (e) => { syncOpen(e.target.files[0]); e.target.value = ""; });
    $("syncSave").addEventListener("click", syncSave);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});   // works offline after the first visit
  }

  patPick(""); showDebtFields(); subFields(); renderAll();
  if (PC) checkBackup(); else say(hasData(S) ? "Saved on this phone. Tap Sync to share with your PC." : "Nothing saved yet. Your numbers stay on this phone; Sync shares them with your PC.");
})();
