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
  const blank = () => ({ v: 1, savedAt: 0, bills: [], pay: { sched: "biweekly", amount: "", next: "" }, cats: DEFAULT_CATS(), spend: [], subs: [],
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
    const bills = arr(o.bills).filter((x) => (x.type === "debt" || x.type === "fixed") && day(x.due) != null).map((x) => ({ ...x, due: day(x.due), name: String(x.name ?? "") }));
    const cats = arr(o.cats).map((x) => ({ ...x, name: String(x.name ?? ""), food: x.food === true }));
    const catIds = new Set(cats.map((c) => c.id));
    const spend = arr(o.spend).filter((x) => L.parseYmd(x.date)).map((x) => ({ ...x, cat: catIds.has(x.cat) ? x.cat : "", note: String(x.note ?? "") }));
    const subs = arr(o.subs).filter((x) => day(x.day) != null).map((x) => ({ ...x, day: day(x.day), name: String(x.name ?? ""), mark: x.mark === "keep" || x.mark === "cancel" ? x.mark : "" }));
    const billIds = new Set(bills.map((x) => x.id));
    const targets = {}; if (o.targets && typeof o.targets === "object") for (const [k, v] of Object.entries(o.targets)) if (billIds.has(k) && L.parseYm(v) != null) targets[k] = v;
    const paid = {}; if (o.paid && typeof o.paid === "object") for (const [k, v] of Object.entries(o.paid)) if (/^\d{4}-\d{2}$/.test(k) && Array.isArray(v)) paid[k] = v.filter((x) => billIds.has(x));
    const pay = { ...b.pay, ...(o.pay && typeof o.pay === "object" ? o.pay : {}) }; if (!L.PER_YEAR[pay.sched]) pay.sched = "biweekly"; if (!L.parseYmd(pay.next)) pay.next = "";
    return { ...b, bills, cats, spend, subs, pay, targets, paid,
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
  const debts = () => S.bills.filter((b) => b.type === "debt");
  const nowYm = () => L.ym(todayCT());
  const goalYm = () => L.parseYm(S.goal) ?? (2027 * 12 + 11);
  const subTotal = () => S.subs.reduce((t, x) => t + (L.num(x.amt) || 0), 0);
  const cancelTotal = () => S.subs.filter((x) => x.mark === "cancel").reduce((t, x) => t + (L.num(x.amt) || 0), 0);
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

  // ---------- tabs ----------
  $("tabs").addEventListener("click", (e) => {
    const t = e.target.dataset.t; if (!t) return;
    document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.t === t));
    document.querySelectorAll("main > section").forEach((s) => s.classList.toggle("on", s.id === t));
  });

  // ---------- bills ----------
  let editId = null;
  const bf = $("billForm");
  function showDebtFields() { const d = bf.type.value === "debt"; document.querySelectorAll(".debtOnly").forEach((x) => x.hidden = !d); $("amtLbl").textContent = d ? "Minimum payment $" : "Amount $"; }
  bf.type.addEventListener("change", showDebtFields);
  function resetBillForm() { editId = null; bf.reset(); $("billFormTitle").textContent = "Add a bill"; $("billSubmit").textContent = "Add bill"; $("billCancel").hidden = true; showDebtFields(); }
  $("billCancel").addEventListener("click", () => { resetBillForm(); msg("billMsg", ""); });
  bf.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = bf.name.value.trim(), type = bf.type.value, amount = pos(bf.amount.value), due = Number(bf.due.value);
    if (!name) return msg("billMsg", "Type a name.", true);
    if (!Number.isFinite(amount)) return msg("billMsg", "Amount must be a number, 0 or more.", true);
    if (!Number.isInteger(due) || due < 1 || due > 31) return msg("billMsg", "Due day must be 1 to 31.", true);
    let balance = "", apr = "";
    if (type === "debt") {
      balance = pos(bf.balance.value); apr = pos(bf.apr.value);
      if (!Number.isFinite(balance)) return msg("billMsg", "Balance must be a number, 0 or more.", true);
      if (!Number.isFinite(apr) || apr > 100) return msg("billMsg", "APR must be 0 to 100.", true);
    }
    if (editId) {
      const b = S.bills.find((x) => x.id === editId); if (!b) return resetBillForm();
      Object.assign(b, { name, type, amount, due, balance, apr }); if (type === "debt") b.orig = Math.max(L.num(b.orig) || 0, balance);
      msg("billMsg", "Saved " + name + ".");
    } else {
      S.bills.push({ id: uid(), name, type, amount, due, balance, apr, orig: type === "debt" ? balance : "" });
      msg("billMsg", "Added " + name + ".");
    }
    resetBillForm(); save(); renderAll();
  });
  $("billList").addEventListener("click", (e) => {
    const id = e.target.dataset.edit || e.target.dataset.del; if (!id) return;
    const b = S.bills.find((x) => x.id === id); if (!b) return;
    if (e.target.dataset.edit) {
      editId = id; bf.name.value = b.name; bf.type.value = b.type; bf.amount.value = b.amount; bf.due.value = b.due; bf.balance.value = b.balance ?? ""; bf.apr.value = b.apr ?? "";
      $("billFormTitle").textContent = "Edit " + b.name; $("billSubmit").textContent = "Save changes"; $("billCancel").hidden = false; showDebtFields(); bf.name.focus();
    } else twoClick(e.target, () => {
      S.bills = S.bills.filter((x) => x.id !== id); delete S.targets[id]; if (S.pin === id) S.pin = "";
      if (editId === id) resetBillForm(); save(); renderAll(); msg("billMsg", "Removed " + b.name + ".");
    });
  });
  function renderBills() {
    const bs = [...S.bills].sort((a, b) => a.due - b.due);
    if (!bs.length) { $("billList").innerHTML = '<p class="empty">No bills yet. Add your first one below.</p>'; return; }
    const ds = debts();
    $("billList").innerHTML = "<table><tr><th>Bill</th><th>Type</th><th class=num>Amount</th><th class=num>Due day</th><th class=num>Balance</th><th class=num>APR</th><th></th></tr>" +
      bs.map((b) => `<tr><td>${esc(b.name)}</td><td><span class="tag ${b.type}">${b.type === "debt" ? "Debt" : "Fixed bill"}</span></td>
        <td class=num>${money2(L.num(b.amount))}${b.type === "debt" ? ' <span class=muted>min</span>' : ""}</td><td class=num>${b.due}</td>
        <td class=num>${b.type === "debt" ? money(L.num(b.balance)) : "–"}</td><td class=num>${b.type === "debt" ? L.num(b.apr) + "%" : "–"}</td>
        <td><button type="button" class="btn ghost small" data-edit="${b.id}">Edit</button> <button type="button" class="btn danger small" data-del="${b.id}">Delete</button></td></tr>`).join("") +
      `<tr><td><b>Total each month</b></td><td></td><td class=num><b>${money2(bs.reduce((t, b) => t + L.num(b.amount), 0))}</b></td><td></td><td class=num><b>${ds.length ? money(ds.reduce((t, b) => t + L.num(b.balance), 0)) : ""}</b></td><td></td><td></td></tr></table>`;
  }

  // ---------- paychecks ----------
  function readPay() {
    const amt = $("payAmt").value.trim(), a = pos(amt);
    if (amt && !Number.isFinite(a)) return msg("payMsg", "Paycheck must be a number.", true);
    S.pay = { sched: $("paySched").value, amount: amt ? a : "", next: $("payNext").value }; msg("payMsg", ""); save(); renderAll();
  }
  ["paySched", "payNext"].forEach((id) => $(id).addEventListener("change", readPay));
  $("payAmt").addEventListener("change", readPay);
  function renderPay() {
    $("paySched").value = S.pay.sched; if (document.activeElement !== $("payAmt")) $("payAmt").value = S.pay.amount; $("payNext").value = S.pay.next;
    const start = L.parseYmd(S.pay.next);
    if (!start || !(L.num(S.pay.amount) > 0)) { $("payList").innerHTML = '<p class="empty">Type your usual paycheck and your next payday above.</p>'; return; }
    const ds = L.payDates(S.pay, new Date(start.getFullYear(), start.getMonth() + 3, start.getDate()));
    $("payList").innerHTML = "<table><tr><th>Payday</th><th class=num>Estimated pay</th></tr>" + ds.map((d) => `<tr><td>${fmt(d)}</td><td class=num>${money2(L.num(S.pay.amount))}</td></tr>`).join("") + "</table>";
  }

  // ---------- bill calendar ----------
  function spendPerCheck() { const month = S.cats.reduce((t, c) => t + (L.num(c.limit) || 0), 0) + subTotal() - cancelTotal(); return month * 12 / (L.PER_YEAR[S.pay.sched] || 26); }
  function renderCal() {
    const w = L.paycheckWindows(S.pay, S.bills, 4);
    if (!w.length) { $("calList").innerHTML = '<p class="empty">Add your paycheck on the Paychecks tab first.</p>'; return; }
    const sp = spendPerCheck();
    $("calList").innerHTML = w.map((p) => {
      const extra = p.left - sp, budget = Math.max(0, Math.min(p.left, sp));
      const split = p.left > 0 ? `<div>Spending budget: <b>${money(budget)}</b> · Extra to debt: <b class="${extra >= 0 ? "green" : "red"}">${extra >= 0 ? money(extra) : "short " + money(-extra)}</b></div>
        <div class="split"><i style="width:${Math.min(100, budget / p.left * 100).toFixed(0)}%;background:var(--blue)"></i><i style="width:${Math.max(0, extra / p.left * 100).toFixed(0)}%;background:var(--green)"></i></div>` : "";
      return `<div class="card inner"><div class="row" style="justify-content:space-between"><h3 style="margin:0">Payday ${fmt(p.date)} · ${money(p.amount)}</h3>
        <b class="${p.left >= 0 ? "green" : "red"}">Left after bills: ${money(p.left)}</b></div>${split}
        <div class="scroll"><table>${p.due.length ? p.due.map((x) => `<tr><td>${fmt(x.date)}</td><td>${esc(x.bill.name)} <span class="tag ${x.bill.type}">${x.bill.type === "debt" ? "Debt" : "Fixed"}</span></td><td class=num>${money2(L.num(x.bill.amount))}</td></tr>`).join("")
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
      (st ? `<tr><td>Subscriptions <span class="muted">(from list)</span></td><td class=num>${money2(st)}</td><td class=num>${money2(st)}</td><td class="num muted">–</td><td class=num>${money2(st)}</td><td class="muted">–</td></tr>` : "") +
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

  // ---------- subscriptions ----------
  const subf = $("subForm");
  subf.addEventListener("submit", (e) => {
    e.preventDefault(); const name = subf.name.value.trim(), amt = pos(subf.amt.value), day = Number(subf.day.value);
    if (!name) return msg("subMsg", "Type a name.", true);
    if (!(amt > 0)) return msg("subMsg", "$ per month must be more than 0.", true);
    if (!Number.isInteger(day) || day < 1 || day > 31) return msg("subMsg", "Renew day must be 1 to 31.", true);
    S.subs.push({ id: uid(), name, amt, day, mark: "" }); subf.reset(); msg("subMsg", "Added " + name + "."); save(); renderAll();
  });
  $("subList").addEventListener("click", (e) => {
    const d = e.target.dataset;
    if (d.mark) { const x = S.subs.find((y) => y.id === d.mark); x.mark = x.mark === d.v ? "" : d.v; save(); renderAll(); }
    if (d.subdel) twoClick(e.target, () => { S.subs = S.subs.filter((y) => y.id !== d.subdel); save(); renderAll(); });
  });
  function renderSubs() {
    const xs = [...S.subs].sort((a, b) => a.day - b.day);
    $("subList").innerHTML = xs.length ? "<table><tr><th>Subscription</th><th class=num>$/month</th><th class=num>$/year</th><th class=num>Renews</th><th>Mark</th><th></th></tr>" +
      xs.map((x) => `<tr><td>${esc(x.name)}</td><td class=num>${money2(L.num(x.amt))}</td><td class=num>${money2(L.num(x.amt) * 12)}</td><td class=num>day ${x.day}</td>
        <td><button type="button" class="pill keep${x.mark === "keep" ? " on" : ""}" data-mark="${x.id}" data-v="keep" aria-pressed="${x.mark === "keep"}">Keep</button> <button type="button" class="pill cancel${x.mark === "cancel" ? " on" : ""}" data-mark="${x.id}" data-v="cancel" aria-pressed="${x.mark === "cancel"}">Cancel</button></td>
        <td><button type="button" class="btn danger small" data-subdel="${x.id}">Remove</button></td></tr>`).join("") + "</table>"
      : '<p class="empty">No subscriptions yet. Add them below.</p>';
    const t = subTotal(), c = cancelTotal();
    $("subStats").innerHTML = xs.length ? `<div class="stat"><div class="muted">All subscriptions</div><div class="big">${money2(t)}/mo</div><div class="muted">${money2(t * 12)}/year</div></div>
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
    if (!ds.some((d) => L.num(d.balance) > 0)) { $("compare").innerHTML = '<p class="empty">Add your debts on the Bills tab (type: Debt, with balance and APR) to compare.</p>'; return; }
    const desc = { snowball: "Smallest balance first", avalanche: "Highest APR first" };
    $("compare").innerHTML = ["snowball", "avalanche"].map((k) => {
      const p = L.simulate(ds, k, x, nowYm(), S.pin), on = S.plan === k;
      return `<div class="card inner" style="${on ? "border-color:var(--blue)" : ""}"><h3>${k === "snowball" ? "Snowball" : "Avalanche"}</h3><div class="muted">${desc[k]}${S.pin ? " (your pinned debt first)" : ""}</div>
        <div class="scroll"><table><tr><th>#</th><th>Debt</th><th class=num>Paid off</th></tr>${p.order.map((o, i) => `<tr><td>${i + 1}</td><td>${esc(o.name)}</td><td class=num>${fmtYm(o.paidOffYm)}</td></tr>`).join("")}</table></div>
        <p>${p.stuck ? '<b class="red">Payments don\'t cover the interest; add extra or raise minimums.</b>' : `Debt-free: <b>${fmtYm(p.endYm)}</b><br>Total interest: <b>${money(p.interest)}</b>`}</p>
        <button type="button" class="btn${on ? "" : " ghost"}" data-pick="${k}">${on ? "Picked" : "Pick " + k}</button></div>`;
    }).join("");
  }

  // ---------- debt-free date ----------
  function setExtra(v) { const n = pos(v); S.extra = Number.isFinite(n) ? Math.min(n, 100000) : 0; save(); renderAll(); }
  $("extra").addEventListener("input", (e) => setExtra(e.target.value));
  $("extraNum").addEventListener("change", (e) => setExtra(e.target.value));
  $("goal").addEventListener("change", (e) => { if (L.parseYm(e.target.value) != null) { S.goal = e.target.value; save(); renderAll(); } });
  $("targetTable").addEventListener("change", (e) => {
    const id = e.target.dataset.tgt; if (!id) return;
    if (e.target.value && L.parseYm(e.target.value) != null) S.targets[id] = e.target.value; else delete S.targets[id];
    save(); renderAll();
  });
  $("targetTable").addEventListener("click", (e) => { const id = e.target.dataset.pinme; if (id) { S.pin = S.pin === id ? "" : id; save(); renderAll(); } });
  function renderDate() {
    $("goal").value = S.goal; if (document.activeElement !== $("extraNum")) $("extraNum").value = S.extra || ""; $("extra").value = Math.min(2000, S.extra || 0);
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
    $("targetTable").innerHTML = "<table><tr><th>Debt</th><th class=num>Balance</th><th>Paid off by</th><th class=num>Needs per month</th><th class=num>Your plan pays it off</th><th>Hits it?</th><th></th></tr>" +
      ds.filter((d) => L.num(d.balance) > 0).map((d) => {
        const t = S.targets[d.id] || "", tk = L.parseYm(t), months = tk == null ? null : tk - n + 1;
        const need = months == null ? null : L.paymentFor(d.balance, d.apr, months);
        const planYm = p ? (p.order.find((o) => o.id === d.id) || {}).paidOffYm : null;
        const hits = tk == null || !p ? "" : planYm != null && planYm <= tk ? '<span class="tag ok">Yes</span>' : '<span class="tag over">No</span>';
        return `<tr><td>${esc(d.name)}</td><td class=num>${money(L.num(d.balance))}</td><td><input type="month" data-tgt="${d.id}" value="${esc(t)}" aria-label="Paid off by for ${esc(d.name)}" style="width:150px"></td>
          <td class=num>${need == null ? "–" : need === Infinity ? '<span class="red">month passed</span>' : money(need)}</td><td class=num>${p ? fmtYm(planYm) : '<span class="muted">pick a plan</span>'}</td><td>${hits}</td>
          <td><button type="button" class="btn ${S.pin === d.id ? "" : "ghost "}small" data-pinme="${d.id}">${S.pin === d.id ? "Pinned first" : "Pin first"}</button></td></tr>`;
      }).join("") + "</table>";
  }

  // ---------- progress ----------
  $("checkList").addEventListener("change", (e) => {
    const id = e.target.dataset.paid; if (!id) return; const k = L.toYm(nowYm()); const set = new Set(S.paid[k] || []);
    e.target.checked ? set.add(id) : set.delete(id); S.paid[k] = [...set]; save(); renderAll();
  });
  function renderProg() {
    const ds = debts(), left = ds.reduce((t, d) => t + (L.num(d.balance) || 0), 0), start = ds.reduce((t, d) => t + Math.max(L.num(d.orig) || 0, L.num(d.balance) || 0), 0), paid = start - left;
    $("progStats").innerHTML = `<div class="stat"><div class="muted">Total debt left</div><div class="big">${money(left)}</div></div><div class="stat"><div class="muted">Paid off since you started</div><div class="big green">${money(paid)}</div></div>`;
    $("progBar").style.width = start > 0 ? (paid / start * 100).toFixed(1) + "%" : "0";
    const n = nowYm();
    $("hereLine").innerHTML = `<span class="yellow"><b>▶ You are here:</b></span> ${fmtYm(n)}` + (S.planStart != null ? ` · month ${n - S.planStart + 1} of your plan` : "") + ` · goal ${fmtYm(goalYm())}.`;
    const k = L.toYm(n), done = new Set(S.paid[k] || []), bs = [...S.bills].sort((a, b) => a.due - b.due), d0 = L.fromYm(n);
    $("checkTitle").textContent = "Check off payments: " + d0.toLocaleDateString("en-US", { month: "long", year: "numeric" });
    $("checkList").innerHTML = bs.length ? "<table><tr><th>Paid</th><th>Bill</th><th class=num>Due</th><th class=num>Amount</th></tr>" + bs.map((b) => `<tr><td><input type="checkbox" data-paid="${b.id}" ${done.has(b.id) ? "checked" : ""} aria-label="Mark ${esc(b.name)} paid"></td><td>${esc(b.name)}</td><td class=num>${fmt(L.dueDate(d0.getFullYear(), d0.getMonth(), b.due))}</td><td class=num>${money2(L.num(b.amount))}</td></tr>`).join("") +
      `<tr><td></td><td><b>Paid ${done.size} of ${bs.length}</b></td><td></td><td class=num><b>${money2(bs.filter((b) => done.has(b.id)).reduce((t, b) => t + L.num(b.amount), 0))}</b></td></tr></table>` : '<p class="empty">Add bills on the Bills tab.</p>';
    $("balBars").innerHTML = ds.length ? ds.map((d) => { const st = Math.max(L.num(d.orig) || 0, L.num(d.balance) || 0), b = L.num(d.balance) || 0;
      return `<div style="margin-bottom:10px"><div class="row" style="justify-content:space-between"><span>${esc(d.name)}</span><span class="muted">${money(b)} left of ${money(st)}</span></div><div class="bar"><i style="width:${st > 0 ? ((st - b) / st * 100).toFixed(0) : 0}%"></i></div></div>`; }).join("")
      : '<p class="empty">No debts yet.</p>';
  }

  function renderAll() { renderBills(); renderPay(); renderCal(); renderSpend(); renderSubs(); renderFirst(); renderDate(); renderProg(); }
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

  showDebtFields(); renderAll();
  if (PC) checkBackup(); else say(hasData(S) ? "Saved on this phone. Tap Sync to share with your PC." : "Nothing saved yet. Your numbers stay on this phone; Sync shares them with your PC.");
})();
