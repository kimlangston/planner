// Debt planner sync: PC + phone, newer wins per row/setting, merge when both changed.
// No network, no logins: this only stamps and merges two saved copies. Works in the page (window.DPS) and in Node.
(function (root, f) { if (typeof module === "object" && module.exports) module.exports = f(); else root.DPS = f(); })(this, function () {
  const LISTS = ["bills", "cats", "spend", "subs", "pays", "reads", "habits", "hdone", "plan27", "payouts", "taxset", "gticks"];   // pays = debt payments checked off (records, one id each)
  const FIELDS = ["pay", "goal", "extra", "plan", "pin", "foodTarget", "planStart"];
  const KEEP_GONE_MS = 400 * 864e5;   // remember deletes ~13 months so an old phone copy can't bring a row back
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const body = (r) => { const { u, ...rest } = r; return rest; };   // a row without its stamp
  const fieldKeys = (d) => [...FIELDS, ...Object.keys(d.targets || {}).map((k) => "t:" + k), ...Object.keys(d.paid || {}).map((k) => "p:" + k)];
  const getF = (d, k) => k.startsWith("t:") ? (d.targets || {})[k.slice(2)] : k.startsWith("p:") ? (d.paid || {})[k.slice(2)] : d[k];
  const setF = (d, k, v) => { if (k.startsWith("t:")) { if (v === undefined) delete d.targets[k.slice(2)]; else d.targets[k.slice(2)] = v; }
    else if (k.startsWith("p:")) { if (v === undefined) delete d.paid[k.slice(2)]; else d.paid[k.slice(2)] = v; } else d[k] = v; };

  // Split parts ("id#2" paid marks): a new copy writes pv = a fingerprint of its whole paid map. An older copy can't keep it
  // true: it drops part marks when it merges, and any check-off it makes changes the map, so its pv stops matching.
  function partSig(paid) {
    const txt = Object.keys(paid || {}).sort().map((m) => m + ":" + [...new Set(Array.isArray(paid[m]) ? paid[m].map(String) : [])].sort().join(",")).join(";");
    let h = 0x811c9dc5; for (let i = 0; i < txt.length; i++) { h ^= txt.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }   // FNV-1a
    return "s" + h.toString(36) + "." + txt.length;
  }
  const knows = (d) => !!d && typeof d.pv === "string" && d.pv === partSig(d.paid);

  // Called on every save: compares with the last saved copy and stamps what changed with `now`.
  // rows: r.u = when the row last changed; doc.gone[id] = when it was deleted; doc.fu[key] = when a setting last changed.
  function stamp(prev, next, now) {
    const out = JSON.parse(JSON.stringify(next)); out.gone = { ...(prev && prev.gone || {}), ...(next.gone || {}) }; out.fu = { ...(prev && prev.fu || {}), ...(next.fu || {}) };
    out.targets = out.targets || {}; out.paid = out.paid || {};
    const base = prev && prev.savedAt || 0;
    for (const L of LISTS) {
      const old = new Map(((prev && prev[L]) || []).map((r) => [r.id, r]));
      out[L] = (out[L] || []).map((r) => { const o = old.get(r.id); return { ...r, u: o && same(body(o), body(r)) ? (o.u || base) : now }; });
      const ids = new Set(out[L].map((r) => r.id));
      for (const id of old.keys()) if (!ids.has(id)) out.gone[id] = now;
      for (const id of ids) delete out.gone[id];   // re-added (e.g. undo) = alive again
    }
    const keys = new Set([...fieldKeys(prev || {}), ...fieldKeys(out)]);
    for (const k of keys) if (!same(getF(prev || {}, k), getF(out, k))) out.fu[k] = now; else if (out.fu[k] == null) out.fu[k] = base;
    for (const [id, t] of Object.entries(out.gone)) if (now - t > KEEP_GONE_MS) delete out.gone[id];
    out.pv = partSig(out.paid);   // this copy knows split parts
    return out;
  }

  // Merge two copies (PC's and phone's). Each row / setting: the newer change wins. A delete beats an older edit; an edit
  // made after the delete brings the row back. Copies with no stamps (saved before sync existed) count as their savedAt.
  function merge(a, b) {
    if (!a || !b) return { doc: a || b, report: { fromA: 0, fromB: 0, both: 0 } };
    const A = a.savedAt || 0, B = b.savedAt || 0, ts = (r, base) => (r.u != null ? r.u : base);
    const out = { ...(B > A ? b : a), gone: {}, fu: {}, targets: {}, paid: {} };
    for (const [id, t] of [...Object.entries(a.gone || {}), ...Object.entries(b.gone || {})]) out.gone[id] = Math.max(out.gone[id] || 0, t);
    const report = { fromA: 0, fromB: 0, both: 0 };
    for (const L of LISTS) {
      const ma = new Map((a[L] || []).map((r) => [r.id, r])), mb = new Map((b[L] || []).map((r) => [r.id, r]));
      const order = [...ma.keys(), ...[...mb.keys()].filter((id) => !ma.has(id))];
      out[L] = [];
      for (const id of order) {
        const ra = ma.get(id), rb = mb.get(id);
        let win = ra && rb ? (ts(rb, B) > ts(ra, A) ? rb : ra) : (ra || rb);
        if (ra && rb && !same(body(ra), body(rb))) report.both++; else if (!rb) report.fromA++; else if (!ra) report.fromB++;
        if (out.gone[id] != null && out.gone[id] >= ts(win, win === rb ? B : A)) continue;   // deleted after its last edit (only if a delete note exists)
        delete out.gone[id]; out[L].push(win);
      }
    }
    const keys = new Set([...fieldKeys(a), ...fieldKeys(b), ...Object.keys(a.fu || {}), ...Object.keys(b.fu || {})]);
    for (const k of keys) {
      // no stamp AND no value = that copy never had it (time 0), so it can't wipe the other side's
      const ta = (a.fu || {})[k] != null ? a.fu[k] : getF(a, k) === undefined ? 0 : A,
            tb = (b.fu || {})[k] != null ? b.fu[k] : getF(b, k) === undefined ? 0 : B;
      const useB = tb > ta;
      setF(out, k, getF(useB ? b : a, k)); out.fu[k] = Math.max(ta, tb);
    }
    // same category name on both devices (e.g. defaults made separately): keep one, move its spending over
    const byName = new Map(), remap = {};
    out.cats = out.cats.filter((c) => { const k = String(c.name || "").trim().toLowerCase(); if (!k) return true; const keepC = byName.get(k); if (keepC) { remap[c.id] = keepC.id; return false; } byName.set(k, c); return true; });
    if (Object.keys(remap).length) out.spend = out.spend.map((x) => (remap[x.cat] ? { ...x, cat: remap[x.cat] } : x));
    // split parts: an older copy (no pv) can't show or tick parts, so it never means to un-tick one. When only one side knows parts,
    // the part marks ("id#n") come from that side, whatever the newer month list says (both merge orders give the same result).
    const isPart = (x) => /#[1-3]$/.test(String(x));
    const ka = knows(a), kb = knows(b);
    if (ka !== kb) {
      const pvSide = ka ? a : b;
      for (const m of new Set([...Object.keys(out.paid), ...Object.keys(pvSide.paid || {})])) {
        const own = Array.isArray(out.paid[m]) ? out.paid[m].filter((x) => !isPart(x)) : [], parts = (Array.isArray((pvSide.paid || {})[m]) ? pvSide.paid[m] : []).filter(isPart);
        if (own.length || parts.length || out.paid[m] !== undefined) out.paid[m] = [...own, ...parts];
      }
    }
    // a target / pin / paid mark for a bill that no longer exists goes
    const bills = new Set(out.bills.map((x) => x.id));
    for (const id of Object.keys(out.targets)) if (!bills.has(id)) delete out.targets[id];
    for (const [m, ids] of Object.entries(out.paid)) out.paid[m] = Array.isArray(ids) ? ids.filter((x) => bills.has(String(x).replace(/#[1-3]$/, ""))) : [];   // "id#2" = part 2 of a split bill
    out.pays = out.pays.filter((p) => bills.has(p.bill));
    if (out.pin && !bills.has(out.pin)) out.pin = "";
    const cats = new Set(out.cats.map((c) => c.id));
    out.spend = out.spend.map((x) => (x.cat && !cats.has(x.cat) ? { ...x, cat: "" } : x));
    out.savedAt = Math.max(A, B); if (ka || kb) out.pv = partSig(out.paid); else delete out.pv;
    return { doc: out, report };
  }

  return { stamp, merge, LISTS, FIELDS, partSig };
});
