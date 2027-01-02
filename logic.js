// Debt Planner: shared math (used by the page and by the tests). No web loads, no storage here.
(function (root) {
  "use strict";
  const DAY = 864e5;
  const num = (v) => { const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/[$,\s]/g, "")); return Number.isFinite(n) ? n : NaN; };
  const ym = (d) => d.getFullYear() * 12 + d.getMonth();                    // month index
  const fromYm = (k) => new Date(Math.floor(k / 12), k % 12, 1);
  // years 2000-2099 only: a half-typed year (Chrome gave "0002") is not a date
  const okYear = (y) => y >= 2000 && y <= 2099;
  const parseYmd = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || "")); if (!m || !okYear(+m[1])) return null; const d = new Date(+m[1], +m[2] - 1, +m[3]); return d.getMonth() === +m[2] - 1 ? d : null; };
  const parseYm = (s) => { const m = /^(\d{4})-(\d{2})$/.exec(String(s || "")); return m && okYear(+m[1]) && +m[2] >= 1 && +m[2] <= 12 ? (+m[1]) * 12 + (+m[2] - 1) : null; };
  const toYmd = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const toYm = (k) => { const d = fromYm(k); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); };
  const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
  const dueDate = (y, m, day) => new Date(y, m, Math.min(day, daysIn(y, m)));   // day 31 in a 30-day month = the 30th

  // Pay dates from the next payday, by schedule, until `until` (exclusive).
  const PER_YEAR = { weekly: 52, biweekly: 26, semimonthly: 24, monthly: 12 };
  function payDates(pay, until) {
    const out = []; const start = parseYmd(pay && pay.next); if (!start || !PER_YEAR[pay.sched]) return out;
    if (pay.sched === "semimonthly") {                       // the 1st and the 15th
      for (let k = ym(start); out.length < 400; k++) {
        const d = fromYm(k); for (const day of [1, 15]) { const x = new Date(d.getFullYear(), d.getMonth(), day); if (x >= start && x < until) out.push(x); }
        if (fromYm(k + 1) >= until) break;
      }
      return out;
    }
    if (pay.sched === "monthly") {
      for (let i = 0; out.length < 400; i++) { const k = ym(start) + i, d = fromYm(k); const x = dueDate(d.getFullYear(), d.getMonth(), start.getDate()); if (x >= until) break; out.push(x); }
      return out;
    }
    const step = pay.sched === "weekly" ? 7 : 14;
    for (let x = new Date(start); x < until && out.length < 400; x = new Date(x.getFullYear(), x.getMonth(), x.getDate() + step)) out.push(x);
    return out;
  }

  // ---------- amounts that change by month (e.g. $200 one month, $400 the next, repeat) ----------
  const okPattern = (p) => Array.isArray(p) && p.length >= 2 && p.length <= 12 && p.every((v) => typeof v === "number" && Number.isFinite(v) && v >= 0);
  const mod = (a, n) => ((a % n) + n) % n;
  // amount of a bill in month k (month index). A pattern starts at patStart (its 1st amount); months before it count backwards.
  function amountFor(bill, k) {
    if (bill && bill.once) { const d = parseYmd(bill.once); return d && ym(d) === k ? Math.max(0, num(bill.amount) || 0) : 0; }   // one-time: only its own month
    if (bill && okPattern(bill.pattern)) { const s = parseYm(bill.patStart); return s == null ? bill.pattern.reduce((x, y) => x + y, 0) / bill.pattern.length : bill.pattern[mod(k - s, bill.pattern.length)]; }   // no start month = the average
    return Math.max(0, num(bill && bill.amount) || 0);
  }
  const avgAmount = (bill) => bill && bill.once ? 0 : okPattern(bill && bill.pattern) ? bill.pattern.reduce((a, b) => a + b, 0) / bill.pattern.length : Math.max(0, num(bill && bill.amount) || 0);
  // "200, 400" -> [200, 400]; null if not 2-12 amounts of 0 or more
  function parsePattern(str) {
    const parts = String(str || "").split(/[,/;]|\s+then\s+/i).map((x) => x.trim()).filter(Boolean);
    const vals = parts.map(num); return parts.length >= 2 && parts.length <= 12 && vals.every((v) => Number.isFinite(v) && v >= 0) ? vals.map((v) => Math.round(v * 100) / 100) : null;
  }

  // ---------- split payments + one-time bills ----------
  // Paydays inside month k by the pay schedule, before or after pay.next (the schedule repeats both ways).
  function payDaysIn(pay, k) {
    const start = parseYmd(pay && pay.next); if (!start || !PER_YEAR[pay.sched]) return [];
    const m = fromYm(k), y = m.getFullYear(), mo = m.getMonth();
    if (pay.sched === "semimonthly") return [new Date(y, mo, 1), new Date(y, mo, 15)];
    if (pay.sched === "monthly") return [dueDate(y, mo, start.getDate())];
    const step = pay.sched === "weekly" ? 7 : 14, first = new Date(y, mo, 1), days = Math.round((first - start) / DAY);
    let x = new Date(start.getFullYear(), start.getMonth(), start.getDate() + Math.ceil(days / step) * step); const out = [];
    while (ym(x) === k) { out.push(x); x = new Date(x.getFullYear(), x.getMonth(), x.getDate() + step); }
    return out;
  }
  // split = { n: 2 | 3 } (even, one part per paycheck of the month) or { n, parts: [{ amt, day }] } (amounts + days typed in the form)
  const okSplit = (sp) => !!sp && (sp.n === 2 || sp.n === 3) && (sp.parts === undefined || (Array.isArray(sp.parts) && sp.parts.length === sp.n &&
    sp.parts.every((p) => p && Number.isFinite(p.amt) && p.amt >= 0 && Number.isInteger(p.day) && p.day >= 1 && p.day <= 31)));
  const cents = (v) => Math.round(v * 100) / 100;
  // the payments of a fixed bill / debt in month k: [{ i, n, date, amt }] (i = 0 when not split). Plans are not handled here.
  // Even split: equal parts (odd cents on the last), on the month's paydays in order; no paycheck set (or fewer paydays
  // than parts) = the rest go every 14 days from the due day, inside the month.
  function partsFor(bill, k, pay) {
    const m = fromYm(k), y = m.getFullYear(), mo = m.getMonth(), total = amountFor(bill, k);
    if (bill.once) { const d = parseYmd(bill.once); return d && ym(d) === k ? [{ i: 0, n: 1, date: d, amt: total }] : []; }
    const sp = bill.split; if (!okSplit(sp)) return [{ i: 0, n: 1, date: dueDate(y, mo, bill.due), amt: total }];
    if (sp.parts) return sp.parts.map((p, j) => ({ i: j + 1, n: sp.n, date: dueDate(y, mo, p.day), amt: cents(p.amt) })).sort((a, b) => a.date - b.date || a.i - b.i);
    const pd = payDaysIn(pay, k), each = Math.floor(total / sp.n * 100) / 100, out = [];
    for (let j = 0; j < sp.n; j++) out.push({ i: j + 1, n: sp.n, date: pd[j] || dueDate(y, mo, Math.min(31, (Number(bill.due) || 1) + 14 * j)), amt: j === sp.n - 1 ? cents(total - each * (sp.n - 1)) : each });
    return out.sort((a, b) => a.date - b.date || a.i - b.i);
  }
  const splitTotal = (sp) => sp && sp.parts ? cents(sp.parts.reduce((t, p) => t + p.amt, 0)) : null;

  // ---------- APR from last month's interest ----------
  // APR typed = used. No APR but interest $ + balance = estimate: interest ÷ balance × 12. Neither = 0 (missing).
  function aprOf(bill) {
    const a = num(bill && bill.apr); if (Number.isFinite(a) && a >= 0) return { apr: a, est: false };
    const i = num(bill && bill.intAmt), b = num(bill && bill.balance);
    if (i > 0 && b > 0) return { apr: Math.round(i / b * 1200 * 100) / 100, est: true };
    return { apr: 0, est: false, missing: true };
  }

  // ---------- yearly subscriptions ----------
  const subMonthly = (s) => { const a = Math.max(0, num(s && s.amt) || 0); return s && s.bill === "yearly" ? a / 12 : a; };
  // yearly renewal dates in [a, b): same month + day every year (Feb 29 -> Feb 28)
  function renewalsBetween(s, a, b) {
    const r = parseYmd(s && s.renew); if (!r || !(s.bill === "yearly")) return [];
    const out = []; for (let y = a.getFullYear(); y <= b.getFullYear(); y++) { const d = dueDate(y, r.getMonth(), r.getDate()); if (d >= a && d < b) out.push(d); } return out;
  }
  const nextRenewal = (s, from) => { const x = renewalsBetween(s, from, new Date(from.getFullYear() + 1, from.getMonth(), from.getDate() + 1)); return x[0] || null; };

  // ---------- installment plans (Klarna / Afterpay / Affirm …) ----------
  const PLAN_PER_YEAR = { biweekly: 26, monthly: 12 };
  const planLeftN = (p) => Math.max(0, (parseInt(p && p.total, 10) || 0) - (parseInt(p && p.made, 10) || 0));
  const planLeft = (p) => planLeftN(p) * Math.max(0, num(p && p.amount) || 0);
  // the remaining payment dates, starting at p.next. Monthly keeps the first due day (31 -> 30 in short months).
  function planDates(p) {
    const start = parseYmd(p && p.next), n = planLeftN(p); if (!start || !n) return [];
    const out = [], d0 = parseInt(p.day0, 10) || start.getDate();
    for (let i = 0; i < n && i < 400; i++) out.push(p.sched === "monthly" ? dueDate(start.getFullYear(), start.getMonth() + i, d0) : new Date(start.getFullYear(), start.getMonth(), start.getDate() + 14 * i));
    return out;
  }
  // Mark paid: one more payment made, next date moves on; "" when finished.
  function planPaid(p) {
    const made = Math.min((parseInt(p.made, 10) || 0) + 1, parseInt(p.total, 10) || 0), ds = planDates(p);
    return { made, next: made >= (parseInt(p.total, 10) || 0) ? "" : (ds[1] ? toYmd(ds[1]) : ""), done: made >= (parseInt(p.total, 10) || 0) };
  }
  // what a plan costs per month on average (for the debt-free math)
  const planMonthly = (p) => Math.max(0, num(p && p.amount) || 0) * (PLAN_PER_YEAR[p && p.sched] || 12) / 12;

  // Each paycheck covers bills due from its payday up to the day before the next payday.
  // Fixed bills + debts: their amount for that month. Installment plans: each payment on its real date.
  // yearly (optional): yearly subscriptions; the full charge lands on the paycheck covering its renewal date.
  function paycheckWindows(pay, bills, count, yearly) {
    const start = parseYmd(pay && pay.next); if (!start) return [];
    const far = new Date(start.getFullYear() + 1, start.getMonth() + 2, 1);
    const ds = payDates(pay, far).slice(0, count + 1); const amt = num(pay.amount);
    const out = [];
    for (let i = 0; i < Math.min(count, ds.length - 1); i++) {
      const a = ds[i], b = ds[i + 1], due = [];
      for (let k = ym(a); k <= ym(b); k++) {
        const m = fromYm(k);
        for (const bill of bills) { if (bill.type === "plan") continue; for (const p of partsFor(bill, k, pay)) if (p.date >= a && p.date < b) due.push({ bill, date: p.date, amt: p.amt, part: p.n > 1 ? p : null }); }
      }
      for (const bill of bills) if (bill.type === "plan") for (const d of planDates(bill)) if (d >= a && d < b) due.push({ bill, date: d, amt: Math.max(0, num(bill.amount) || 0) });
      for (const s of yearly || []) for (const d of renewalsBetween(s, a, b)) due.push({ sub: s, date: d, amt: Math.max(0, num(s.amt) || 0) });
      due.sort((x, y) => x.date - y.date);
      const total = due.reduce((t, x) => t + x.amt, 0);
      out.push({ date: a, amount: amt, due, total, left: amt - total });
    }
    return out;
  }

  // Monthly payoff. order: "snowball" (smallest balance first) | "avalanche" (highest APR first).
  // pin: a debt id that goes first, the rest follow the plan. Minimums of paid-off debts roll to the next.
  function simulate(debts, order, extra, startYm, pin) {
    const ds = debts.filter((d) => num(d.balance) > 0).map((d) => ({ id: d.id, name: d.name, bal: num(d.balance), apr: Math.max(0, num(d.apr) || 0), min: Math.max(0, num(d.amount) || 0), paidOff: null }));
    const sorted = order === "snowball" ? [...ds].sort((a, b) => a.bal - b.bal || b.apr - a.apr) : [...ds].sort((a, b) => b.apr - a.apr || a.bal - b.bal);
    const p = pin ? sorted.findIndex((d) => d.id === pin) : -1; if (p > 0) sorted.unshift(sorted.splice(p, 1)[0]);
    let interest = 0, m = 0; extra = Math.max(0, num(extra) || 0);
    while (ds.some((d) => d.bal > 0.005) && m < 600) {
      m++; let pool = extra;
      for (const d of ds) if (d.bal > 0.005) { const i = d.bal * d.apr / 1200; d.bal += i; interest += i; }
      for (const d of ds) { if (d.bal > 0.005) { const x = Math.min(d.min, d.bal); d.bal -= x; pool += d.min - x; } else pool += d.min; }
      for (const d of sorted) { if (pool <= 0.005) break; if (d.bal > 0.005) { const x = Math.min(pool, d.bal); d.bal -= x; pool -= x; } }
      for (const d of ds) if (d.bal <= 0.005 && d.paidOff == null) { d.bal = 0; d.paidOff = m; }
    }
    const stuck = ds.some((d) => d.bal > 0.005);           // payments never beat the interest
    return { order: sorted.map((d) => ({ id: d.id, name: d.name, paidOffYm: d.paidOff == null ? null : startYm + d.paidOff - 1 })),
             months: stuck ? null : m, endYm: stuck ? null : startYm + m - 1, interest, stuck };
  }

  // Extra $/month (on top of minimums) needed to be debt-free by goalYm. null = no debts; Infinity = not possible in 50 years.
  // Debt payments checked off on Progress ("Lower the balance?") are saved as payment RECORDS, never as a balance edit:
  // balance shown = the typed balance − payments recorded AFTER it was typed (a newly typed balance already includes them).
  // One per debt per month counts (if PC + phone both recorded the same month before syncing, the newest one counts).
  // Split debts: one per PART per month. The part is in the record's id ("q" + yyyymm + part + bill id), so an older copy
  // that rebuilds records field by field still keeps it, and PC + phone checking the same part make the same record.
  const partPayId = (billId, ymStr, i) => ("q" + String(ymStr).replace("-", "") + i + billId).slice(0, 24);
  // Payouts: money taken out of a funded trading account, split by hand into to debt / to evals / other.
  // The debt part can lower one debt's balance: a normal payment record with id "pp" + the payout's id tail ("po" + tail).
  const payoutPay = (p) => /^pp[a-z0-9]{4,22}$/.test(String(p && p.id || ""));
  const payoutPayId = (payoutId) => "pp" + String(payoutId).slice(2);
  const pc2 = (x) => Math.round((num(x) || 0) * 100) / 100;
  function payoutOk(p) {   // amount > 0; each part 0 or more; the parts never add up to more than the amount
    if (!p) return false; const a = pc2(p.amt); if (!(a > 0)) return false;
    const parts = [p.debt, p.evals, p.me, p.other].map((x) => (x === "" || x == null ? 0 : num(x)));
    if (parts.some((x) => !Number.isFinite(x) || x < 0)) return false;
    return Math.round(parts.reduce((s, x) => s + x, 0) * 100) <= Math.round(a * 100);
  }
  // Taxes: the user types their own rate once (never suggested here). on = "all" (the whole payout) or "me" (only the Pay myself part).
  function payoutTax(p, tax) { const rate = num(tax && tax.rate); if (!p || !(rate > 0) || rate > 100) return 0; const base = tax.on === "me" ? pc2(p.me) : pc2(p.amt); return Math.round(base * rate) / 100; }
  function payoutTotals(list, from, to, tax) {   // tax = the user's own { rate, on } (optional); from / to = "YYYY-MM-DD" (inclusive); blank = no limit
    const t = { n: 0, amt: 0, debt: 0, evals: 0, me: 0, other: 0, left: 0, tax: 0 };
    for (const p of list || []) { if ((from && p.date < from) || (to && p.date > to)) continue;
      t.n++; t.amt += pc2(p.amt); t.debt += pc2(p.debt); t.evals += pc2(p.evals); t.me += pc2(p.me); t.other += pc2(p.other); t.tax += payoutTax(p, tax); }
    for (const k of ["amt", "debt", "evals", "me", "other", "tax"]) t[k] = Math.round(t[k] * 100) / 100;
    t.left = Math.round((t.amt - t.debt - t.evals - t.me - t.other) * 100) / 100; return t;
  }
  const payPart = (p) => { const m = /^q(\d{4})(\d{2})([1-3])/.exec(String(p && p.id || "")); return m && p.ym === m[1] + "-" + m[2] ? +m[3] : 0; };
  function payRecords(pays, billId) {   // a payout's debt part (id pp...) is its own payment, never merged with the month's check-off
    const best = new Map();
    for (const p of pays || []) if (p && p.bill === billId) { const key = payoutPay(p) ? "pp|" + p.id : p.ym + "|" + payPart(p), o = best.get(key); if (!o || p.t > o.t || (p.t === o.t && p.id > o.id)) best.set(key, p); }
    return [...best.values()];
  }
  function paidSince(bill, pays) { const at = Number(bill.balAt) || 0; return payRecords(pays, bill.id).filter((p) => p.t > at).reduce((s, p) => s + (num(p.amt) || 0), 0); }
  // clocks differ between devices: a payment always counts after the balance it lowers, and a retyped balance always comes after
  // every payment this device already knows about (e.g. a phone a few minutes behind or ahead of the PC)
  const payTime = (bill, now) => Math.max(now, (Number(bill.balAt) || 0) + 1);
  const balTime = (bill, pays, now) => Math.max(now, ...(pays || []).filter((p) => p.bill === bill.id).map((p) => (Number(p.t) || 0) + 1));
  function effBalance(bill, pays) { const b = num(bill.balance); if (!Number.isFinite(b)) return bill.balance; return Math.max(0, Math.round((b - paidSince(bill, pays)) * 100) / 100); }

  // Snowball vs Avalanche facts (same money in both). null = a plan is stuck. Facts only; the pick stays hers.
  function compareFacts(sb, av) {
    if (!sb || !av || sb.stuck || av.stuck || !sb.order.length) return null;
    if (sb.order.map((o) => o.id).join() === av.order.map((o) => o.id).join()) return { same: true };
    const first = (p) => Math.min(...p.order.map((o) => o.paidOffYm).filter((v) => v != null));
    return { same: false, interest: Math.round(sb.interest - av.interest), months: first(av) - first(sb) };
  }
  function extraNeeded(debts, order, startYm, goalYm, pin) {
    if (!debts.some((d) => num(d.balance) > 0)) return null;
    const ok = (x) => { const r = simulate(debts, order, x, startYm, pin); return !r.stuck && r.endYm <= goalYm; };
    if (ok(0)) return 0;
    let lo = 0, hi = 1000; while (!ok(hi)) { hi *= 2; if (hi > 1e7) return Infinity; }
    while (hi - lo > 1) { const mid = (lo + hi) / 2; if (ok(mid)) hi = mid; else lo = mid; }
    return Math.ceil(hi);
  }

  // $/month needed to pay ONE debt off by targetYm on its own (standard loan payment), counting the month it's in.
  function paymentFor(balance, apr, months) {
    balance = num(balance); apr = Math.max(0, num(apr) || 0); if (!(balance > 0)) return 0; if (!(months >= 1)) return Infinity;
    const r = apr / 1200; return r === 0 ? balance / months : balance * r / (1 - Math.pow(1 + r, -months));
  }

  // Red news (1/1): the shared red news list shaped to known fields only, short text, sorted by time. at = epoch ms.
  // Public calendar facts only; nothing personal.
  function shapeNews(j) {
    if (!j || typeof j !== "object" || j.v !== 1 || !Array.isArray(j.events)) return null;
    const s = (x, n) => (typeof x === "string" ? x.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n) : "");
    const ymd = (x) => (typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : "");
    const ms = (x) => { const t = typeof x === "number" ? x : Date.parse(typeof x === "string" ? x : ""); return Number.isFinite(t) ? t : null; };
    const events = j.events.slice(0, 80).filter((e) => e && typeof e === "object" && ms(e.at) != null && ymd(e.date) && s(e.title || e.event, 90))
      .map((e) => ({ at: ms(e.at), date: e.date, timeCT: s(e.timeCT, 12), title: s(e.title || e.event, 90), cur: s(e.cur || e.country, 5) || "USD", forecast: s(e.forecast, 16), previous: s(e.previous, 16) }))
      .sort((a, b) => a.at - b.at);
    return { v: 1, fetchedAt: ms(j.fetchedAt), weekOf: ymd(j.weekOf), note: s(j.note, 260), events };
  }
  const api = { num, shapeNews, ym, fromYm, parseYmd, parseYm, toYmd, toYm, dueDate, PER_YEAR, payDates, paycheckWindows, simulate, compareFacts, payRecords, paidSince, effBalance, payTime, balTime, extraNeeded, paymentFor, DAY,
    payDaysIn, okSplit, partsFor, splitTotal, partPayId, payPart, payoutPay, payoutPayId, payoutOk, payoutTotals, payoutTax,
    okPattern, amountFor, avgAmount, parsePattern, aprOf, subMonthly, renewalsBetween, nextRenewal, planLeftN, planLeft, planDates, planPaid, planMonthly, PLAN_PER_YEAR };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.DPL = api;
})(typeof self !== "undefined" ? self : this);
