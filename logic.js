// Debt Planner: shared math (used by the page and by the tests). No web loads, no storage here.
(function (root) {
  "use strict";
  const DAY = 864e5;
  const num = (v) => { const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/[$,\s]/g, "")); return Number.isFinite(n) ? n : NaN; };
  const ym = (d) => d.getFullYear() * 12 + d.getMonth();                    // month index
  const fromYm = (k) => new Date(Math.floor(k / 12), k % 12, 1);
  const parseYmd = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || "")); if (!m) return null; const d = new Date(+m[1], +m[2] - 1, +m[3]); return d.getMonth() === +m[2] - 1 ? d : null; };
  const parseYm = (s) => { const m = /^(\d{4})-(\d{2})$/.exec(String(s || "")); return m && +m[2] >= 1 && +m[2] <= 12 ? (+m[1]) * 12 + (+m[2] - 1) : null; };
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

  // Each paycheck covers bills due from its payday up to the day before the next payday.
  function paycheckWindows(pay, bills, count) {
    const start = parseYmd(pay && pay.next); if (!start) return [];
    const far = new Date(start.getFullYear() + 1, start.getMonth() + 2, 1);
    const ds = payDates(pay, far).slice(0, count + 1); const amt = num(pay.amount);
    const out = [];
    for (let i = 0; i < Math.min(count, ds.length - 1); i++) {
      const a = ds[i], b = ds[i + 1], due = [];
      for (let k = ym(a); k <= ym(b); k++) {
        const m = fromYm(k);
        for (const bill of bills) { const d = dueDate(m.getFullYear(), m.getMonth(), bill.due); if (d >= a && d < b) due.push({ bill, date: d }); }
      }
      due.sort((x, y) => x.date - y.date);
      const total = due.reduce((t, x) => t + num(x.bill.amount), 0);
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

  const api = { num, ym, fromYm, parseYmd, parseYm, toYmd, toYm, dueDate, PER_YEAR, payDates, paycheckWindows, simulate, extraNeeded, paymentFor, DAY };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.DPL = api;
})(typeof self !== "undefined" ? self : this);
