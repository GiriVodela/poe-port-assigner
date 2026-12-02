/* PoE Port Assigner — runs entirely in the browser. No data leaves the page. */
(() => {
  'use strict';

  /* ------------------------------------------------------------------ *
   * PoE standards. Level 0 = not PoE. "pse" is the power the switch
   * sources per port (and reserves when budgeting by class); "pd" is
   * the most a device of that type may draw.
   * ------------------------------------------------------------------ */
  const STD = {
    0: { label: 'None', short: 'None', pse: 0, pd: 0 },
    1: { label: '802.3af (PoE, Type 1)', short: 'af / PoE', pse: 15.4, pd: 12.95 },
    2: { label: '802.3at (PoE+, Type 2)', short: 'at / PoE+', pse: 30, pd: 25.5 },
    3: { label: '802.3bt Type 3 (PoE++)', short: 'bt T3', pse: 60, pd: 51 },
    4: { label: '802.3bt Type 4 (PoE++)', short: 'bt T4', pse: 90, pd: 71.3 }
  };
  function parseStd(v, watts) {
    const s = String(v ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (s) {
      if (/^(none|n\/a|no|non[- ]?poe)$/.test(s)) return 0;
      if (/type ?4|class ?[78]\b|\b90 ?w?\b|upoe\+?|4ppoe/.test(s)) return 4;
      if (/type ?3|class ?[56]\b|\+\+|\bbt\b|802\.3bt|\b60 ?w?\b|upoe/.test(s)) return 3;
      if (/poe\+|\bat\b|802\.3at|type ?2|class ?4\b|\b30 ?w?\b/.test(s)) return 2;
      if (/poe|\baf\b|802\.3af|type ?1|class ?[0-3]\b|\b15(\.4)? ?w?\b/.test(s)) return 1;
    }
    if (watts > 0) return watts <= 12.95 ? 1 : watts <= 25.5 ? 2 : watts <= 51 ? 3 : 4;
    return s ? 1 : 0;
  }

  /* ------------------------------------------------------------------ *
   * Column aliases. Headers are matched case- and punctuation-
   * insensitively, in alias order. Edit these lists to match your CSVs.
   * ------------------------------------------------------------------ */
  const FIELDS = {
    pse: [
      { k: 'id', label: 'PSE ID / name', req: true, alias: ['pseid', 'psename', 'switchid', 'switchname', 'switch', 'pse', 'componentid', 'name', 'id', 'device'] },
      { k: 'location', label: 'Location', alias: ['location', 'room', 'site', 'area', 'floor'] },
      { k: 'rack', label: 'Rack / IDF', alias: ['rack', 'idf', 'mdf', 'closet', 'rackidf', 'cabinet'] },
      { k: 'vlan', label: 'VLAN', alias: ['vlan', 'vlanid', 'network'] },
      { k: 'ports', label: 'Total PoE ports', req: true, alias: ['totalpoeports', 'poeports', 'ports', 'portcount', 'numberofports', 'availableports'] },
      { k: 'budget', label: 'Max power budget (W)', req: true, alias: ['maxpowerbudgetw', 'maxpowerbudget', 'powerbudgetw', 'powerbudget', 'poebudget', 'budgetw', 'budget'] },
      { k: 'perport', label: 'Max W per port', alias: ['maxwattsperport', 'maxwperport', 'wattsperport', 'perportw', 'portmaxw', 'maxportpower'] },
      { k: 'std', label: 'Supported PoE standard', alias: ['supportedpoestandard', 'poestandard', 'standard', 'poetype', 'poeclass', 'portstandard'] },
      { k: 'prefix', label: 'Port label prefix', alias: ['portlabelprefix', 'portprefix', 'terminalprefix'] },
      { k: 'first', label: 'First port ID', alias: ['firstportid', 'portidstart', 'firstport'] },
      { k: 'reserved', label: 'Ports already used', alias: ['usedports', 'reservedports', 'portsinuse'] }
    ],
    pd: [
      { k: 'id', label: 'PD ID / name', req: true, alias: ['pdid', 'pdname', 'deviceid', 'devicename', 'device', 'componentid', 'tag', 'id', 'name'] },
      { k: 'type', label: 'Device type', alias: ['devicetype', 'type', 'model', 'category', 'description', 'name'] },
      { k: 'location', label: 'Location', alias: ['location', 'room', 'site', 'area', 'floor'] },
      { k: 'rack', label: 'Rack / IDF', alias: ['rack', 'idf', 'mdf', 'closet', 'rackidf', 'cabinet'] },
      { k: 'vlan', label: 'VLAN', alias: ['vlan', 'vlanid', 'network'] },
      { k: 'power', label: 'Required power (W)', req: true, alias: ['requiredpowerw', 'requiredpower', 'powerw', 'maxpowerw', 'power', 'watts', 'wattage', 'w'] },
      { k: 'std', label: 'Required PoE standard', alias: ['requiredpoestandard', 'poestandard', 'minpoeclass', 'poeclass', 'standard', 'class', 'poetype'] },
      { k: 'fixpse', label: 'Fixed PSE (optional)', alias: ['fixedpseid', 'fixedpse', 'assignedpse', 'pse', 'switch'] },
      { k: 'fixport', label: 'Fixed port (optional)', alias: ['fixedport', 'assignedport', 'port', 'portnumber'] }
    ]
  };
  const norm = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  function autoMap(kind, headers) {
    const nh = headers.map(norm), used = new Set(), map = {};
    for (const f of FIELDS[kind]) {
      map[f.k] = -1;
      for (const a of f.alias) {
        const i = nh.findIndex((h, j) => h === a && !used.has(j));
        if (i >= 0) { map[f.k] = i; used.add(i); break; }
      }
    }
    return map;
  }
  const num = v => { const n = parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : NaN; };

  /* ------------------------------------------------------------------ *
   * Sample data (same as samples/*.csv) so the tool works offline.
   * ------------------------------------------------------------------ */
  const SAMPLE_PSE = `PSE_ID,Location,Rack,Total_PoE_Ports,Max_Power_Budget_W,Max_Watts_Per_Port,Supported_PoE_Standard,Port_Label_Prefix,First_Port_ID
SW-MDF-01,Basement,MDF,24,370,30,802.3at,POE-,1
SW-IDF-GF,Ground Floor,IDF-GF,16,240,30,802.3at,POE-,1
SW-IDF-FF,First Floor,IDF-FF,8,124,30,802.3at,POE-,1
SW-BT-01,Basement,MDF,8,480,90,802.3bt Type 4,POE-,1`;
  const SAMPLE_PD = `PD_ID,Device_Type,Location,Rack,Required_Power_W,Required_PoE_Standard,Fixed_PSE_ID,Fixed_Port
AP-GF-01,Wi-Fi 6 access point,Ground Floor,IDF-GF,18,802.3at,SW-IDF-GF,1
AP-GF-02,Wi-Fi 6 access point,Ground Floor,IDF-GF,18,802.3at,,
AP-GF-03,Wi-Fi 6 access point,Ground Floor,IDF-GF,18,802.3at,,
AP-GF-04,Wi-Fi 6 access point,Ground Floor,IDF-GF,18,802.3at,,
CAM-GF-01,4 MP bullet camera,Ground Floor,IDF-GF,6.5,802.3af,,
CAM-GF-02,4 MP bullet camera,Ground Floor,IDF-GF,6.5,802.3af,,
CAM-GF-03,4 MP bullet camera,Ground Floor,IDF-GF,6.5,802.3af,,
CAM-GF-04,4 MP bullet camera,Ground Floor,IDF-GF,6.5,802.3af,,
CAM-GF-05,4 MP eyeball camera,Ground Floor,IDF-GF,5,802.3af,,
CAM-GF-06,4 MP eyeball camera,Ground Floor,IDF-GF,5,802.3af,,
CAM-GF-07,4 MP bullet camera,Ground Floor,IDF-GF,6.5,802.3af,,
CAM-GF-08,4 MP bullet camera,Ground Floor,IDF-GF,6.5,802.3af,,
PTZ-GF-01,PTZ camera,Ground Floor,IDF-GF,45,802.3bt Type 3,,
ENC-GF-01,AVoIP encoder,Ground Floor,IDF-GF,9,802.3af,,
ENC-GF-02,AVoIP encoder,Ground Floor,IDF-GF,9,802.3af,,
TP-FF-01,10-inch touchpanel,First Floor,IDF-FF,12,802.3at,,
TP-FF-02,10-inch touchpanel,First Floor,IDF-FF,12,802.3at,,
TP-FF-03,7-inch touchpanel,First Floor,IDF-FF,9,802.3af,,
AP-FF-01,Wi-Fi 6 access point,First Floor,IDF-FF,20,802.3at,,
AP-FF-02,Wi-Fi 6 access point,First Floor,IDF-FF,20,802.3at,,
AP-FF-03,Wi-Fi 6 access point,First Floor,IDF-FF,20,802.3at,,
CAM-FF-01,4 MP eyeball camera,First Floor,IDF-FF,5,802.3af,,
CAM-FF-02,4 MP eyeball camera,First Floor,IDF-FF,5,802.3af,,
CAM-FF-03,4 MP eyeball camera,First Floor,IDF-FF,5,802.3af,,
CAM-FF-04,4 MP eyeball camera,First Floor,IDF-FF,5,802.3af,,
CAM-B-01,4 MP bullet camera,Basement,MDF,7,802.3af,,
CAM-B-02,4 MP bullet camera,Basement,MDF,7,802.3af,,
CAM-B-03,4 MP bullet camera,Basement,MDF,7,802.3af,,
CAM-B-04,4 MP bullet camera,Basement,MDF,7,802.3af,,
KNX-IP-01,KNX IP router,Basement,MDF,3,802.3af,,
DISP-B-01,PoE-powered display,Basement,MDF,71,802.3bt Type 4,,
LED-B-01,LED video panel,Basement,MDF,95,802.3bt Type 4,,`;

  /* ------------------------------------------------------------------ *
   * State
   * ------------------------------------------------------------------ */
  const S = {
    files: { pse: null, pd: null },     // {name, headers, rows, map, dtools}
    pse: [], pd: [],                    // normalised records
    notes: [],                          // load warnings
    overrides: {},                      // pd uid -> pse id or '' (unassigned)
    result: null,
    settings: { useLimit: true, limit: 80, basis: 'actual', strategy: 'pack', group: true },
    filter: { q: '', status: 'all' }
  };

  /* ------------------------------------------------------------------ *
   * Parsing
   * ------------------------------------------------------------------ */
  function parseCsv(text) {
    const r = window.Papa.parse(String(text).replace(/^﻿/, ''), { skipEmptyLines: 'greedy' });
    const rows = r.data.map(row => row.map(c => String(c ?? '').trim()));
    if (!rows.length) return { headers: [], rows: [] };
    return { headers: rows[0], rows: rows.slice(1).filter(x => x.some(c => c !== '')) };
  }

  // A D-Tools "PoE Associations" export has PSE and PD rows in one sheet.
  function isDtools(headers, rows) {
    const nh = headers.map(norm), t = nh.indexOf('type');
    return t >= 0 && nh.includes('powerbudget') && nh.includes('watts') &&
      rows.some(r => /^pse$/i.test(r[t])) && rows.some(r => /^pd$/i.test(r[t]));
  }
  function fromDtools(headers, rows) {
    const nh = headers.map(norm), c = n => nh.indexOf(n), g = (r, n) => (c(n) >= 0 ? r[c(n)] || '' : '');
    const pse = [], pd = [];
    let last = null;
    rows.forEach((r, i) => {
      const ty = g(r, 'type').toUpperCase();
      if (ty === 'PSE') {
        last = { id: g(r, 'componentid') || g(r, 'name') || 'PSE ' + (pse.length + 1), name: g(r, 'name'), location: g(r, 'location'), rack: '', vlan: '',
          ports: num(g(r, 'availableports')), budget: num(g(r, 'powerbudget')), perport: NaN, std: null, prefix: '', first: NaN, reserved: 0, _assoc: 0 };
        pse.push(last);
      } else if (ty === 'PD') {
        const term = g(r, 'pseterminal'), w = num(g(r, 'watts')), m = term.match(/^(.*?)(\d+)(.*)$/);
        const d = { id: g(r, 'componentid') || g(r, 'name') || 'PD ' + (i + 1), type: g(r, 'name'), location: g(r, 'location'), rack: '', vlan: '',
          power: w, std: parseStd(g(r, 'minpoeclass'), w), fixpse: '', fixport: NaN };
        if (term && last) {
          d.fixpse = last.id; last._assoc++;
          if (m) {
            d.fixport = +m[2];
            if (!last.prefix) last.prefix = m[1];
            const pid = num(g(r, 'portid'));
            if (isFinite(pid) && !isFinite(last.first)) last.first = pid - (+m[2]) + 1;
            const sufStd = parseStd(m[3], 0);
            if (sufStd > 0 && !last.std) last.std = sufStd;
          }
        }
        pd.push(d);
      }
    });
    const notes = [];
    // Switches of the same model share terminal naming, port-ID offset and standard
    pse.forEach(p => {
      const twin = pse.find(q => q !== p && q.name && q.name === p.name && (q.prefix || q.std));
      if (!twin) return;
      if (!p.prefix) p.prefix = twin.prefix;
      if (!isFinite(p.first)) p.first = twin.first;
      if (!p.std && twin.std) p.std = twin.std;
    });
    pse.forEach(p => {
      if (isFinite(p.ports)) p.ports += p._assoc;       // D-Tools shows free ports; add back what is already associated
      if (!p.std) { p.std = 2; notes.push(`${p.id}: PoE standard not in the export; assumed 802.3at (PoE+).`); }
      delete p._assoc;
    });
    return { pse, pd, notes };
  }

  function buildRecords() {
    const notes = [];
    let pse = [], pd = [];
    for (const kind of ['pse', 'pd']) {
      const f = S.files[kind];
      if (!f) continue;
      if (f.dtools) { const d = fromDtools(f.headers, f.rows); pse = pse.concat(d.pse); pd = pd.concat(d.pd); notes.push(...d.notes); continue; }
      const m = f.map, g = (r, k) => (m[k] >= 0 ? r[m[k]] || '' : '');
      f.rows.forEach((r, i) => {
        if (kind === 'pse') {
          pse.push({ id: g(r, 'id') || 'PSE ' + (i + 1), location: g(r, 'location'), rack: g(r, 'rack'), vlan: g(r, 'vlan'),
            ports: num(g(r, 'ports')), budget: num(g(r, 'budget')), perport: num(g(r, 'perport')), std: parseStd(g(r, 'std'), num(g(r, 'perport'))) || 2,
            prefix: g(r, 'prefix'), first: num(g(r, 'first')), reserved: num(g(r, 'reserved')) || 0 });
        } else {
          const w = num(g(r, 'power'));
          pd.push({ id: g(r, 'id') || 'PD ' + (i + 1), type: g(r, 'type'), location: g(r, 'location'), rack: g(r, 'rack'), vlan: g(r, 'vlan'),
            power: w, std: parseStd(g(r, 'std'), w), fixpse: g(r, 'fixpse'), fixport: num(g(r, 'fixport')) });
        }
      });
    }
    // Defaults and validation
    const seen = {};
    pse.forEach(p => {
      if (!isFinite(p.perport) || p.perport <= 0) p.perport = STD[p.std].pse;
      if (!isFinite(p.ports) || p.ports < 0) { notes.push(`${p.id}: no port count; treated as 0 ports.`); p.ports = 0; }
      if (!isFinite(p.budget) || p.budget < 0) { notes.push(`${p.id}: no power budget; treated as 0 W.`); p.budget = 0; }
      if (seen[p.id]) { let k = 2; while (seen[p.id + ' #' + k]) k++; notes.push(`Duplicate PSE ID ${p.id} renamed ${p.id} #${k}.`); p.id += ' #' + k; }
      seen[p.id] = 1;
    });
    pd.forEach((d, i) => {
      d.uid = 'd' + i;
      if (!isFinite(d.power) || d.power <= 0) {
        d.power = d.std ? STD[d.std].pd : 0; d.powerAssumed = true;
        if (d.std) notes.push(`${d.id}: no power value; using the ${STD[d.std].short} maximum of ${d.power} W.`);
      }
    });
    S.pse = pse; S.pd = pd; S.notes = notes;
  }

  /* ------------------------------------------------------------------ *
   * Assignment engine
   * ------------------------------------------------------------------ */
  const seg = s => String(s || '').toLowerCase().split(/[\\/>|,-]/)[0].trim();
  function affinity(d, p) {
    let s = 0;
    if (d.rack && p.rack && norm(d.rack) === norm(p.rack)) s += 8;
    if (d.location && p.location && norm(d.location) === norm(p.location)) s += 4;
    if (d.vlan && p.vlan && norm(d.vlan) === norm(p.vlan)) s += 2;
    if (d.location && p.location && seg(d.location) && seg(d.location) === seg(p.location)) s += 1;
    return s;
  }
  const r2 = n => Math.round(n * 100) / 100;

  function assign() {
    const st = S.settings, lim = st.useLimit ? Math.min(100, Math.max(1, st.limit)) / 100 : 1;
    const cost = d => (st.basis === 'class' ? Math.max(STD[d.std].pse, d.power) : d.power);
    const P = S.pse.map(p => ({ p, used: new Set(), load: 0, items: [], cap: p.budget * lim, total: Math.max(0, Math.floor(p.ports)) }));
    const byId = Object.fromEntries(P.map(x => [norm(x.p.id), x]));
    // Ports listed as already used in the PSE CSV are blocked first.
    P.forEach(x => { for (let n = 1; n <= Math.min(x.p.reserved, x.total); n++) x.used.add(n); });
    const res = {};
    const free = x => x.total - [...x.used].filter(n => n <= x.total).length;
    const nextPort = (x, want) => {
      if (isFinite(want) && want >= 1 && !x.used.has(want)) return want;
      let n = 1; while (x.used.has(n)) n++; return n;
    };
    const place = (d, x, mode, want) => {
      const port = nextPort(x, want), c = cost(d);
      x.used.add(port); x.load += c; x.items.push(d.uid);
      res[d.uid] = { pse: x.p.id, port, cost: c, mode, issues: [] };
    };
    const fits = (d, x) => x.p.std >= d.std && d.power <= x.p.perport + 1e-9 && free(x) > 0 && x.load + cost(d) <= x.cap + 1e-9;

    // 1. Manual overrides and fixed assignments from the CSV
    const auto = [];
    S.pd.forEach(d => {
      if (Object.prototype.hasOwnProperty.call(S.overrides, d.uid)) {
        const t = S.overrides[d.uid];
        if (!t) { res[d.uid] = { pse: null, mode: 'manual', reason: 'Set to unassigned manually.' }; return; }
        const x = byId[norm(t)];
        if (x) { place(d, x, 'manual', NaN); return; }
      }
      if (d.std === 0) { res[d.uid] = { pse: null, mode: 'auto', reason: 'Not a PoE device (standard is None).' }; return; }
      if (d.fixpse) {
        const x = byId[norm(d.fixpse)];
        if (x) { place(d, x, 'fixed', d.fixport); return; }
        S.notes.push(`${d.id}: fixed PSE "${d.fixpse}" is not in the PSE list; assigned automatically instead.`);
      }
      auto.push(d);
    });

    // 2. Automatic: hardest devices first (highest standard, then power), then by location so neighbours stay together
    auto.sort((a, b) => b.std - a.std || cost(b) - cost(a) || String(a.rack + a.location).localeCompare(String(b.rack + b.location), undefined, { numeric: true }) || String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));
    auto.forEach(d => {
      const ok = P.filter(x => fits(d, x));
      if (!ok.length) { res[d.uid] = { pse: null, mode: 'auto', reason: whyNot(d, P, cost(d)) }; return; }
      ok.sort((a, b) => {
        if (st.group) { const s = affinity(d, b.p) - affinity(d, a.p); if (s) return s; }
        if (st.strategy === 'balance') return (a.load + cost(d)) / (a.p.budget || 1) - (b.load + cost(d)) / (b.p.budget || 1);
        return P.indexOf(a) - P.indexOf(b);
      });
      place(d, ok[0], 'auto', NaN);
    });

    // 3. Check every placement against the rules (overrides and fixed rows can break them)
    P.forEach(x => {
      const over = x.load > x.p.budget + 1e-9, overSafe = !over && x.load > x.cap + 1e-9, overPorts = x.items.length + Math.min(x.p.reserved, x.total) > x.total;
      x.items.forEach(uid => {
        const d = S.pd.find(q => q.uid === uid), r = res[uid];
        if (x.p.std < d.std) r.issues.push(`port supports ${STD[x.p.std].short}, device needs ${STD[d.std].short}`);
        if (d.power > x.p.perport + 1e-9) r.issues.push(`needs ${d.power} W, port max ${x.p.perport} W`);
        if (r.port > x.total) r.issues.push(`no free PoE port (port ${r.port} of ${x.total})`);
        if (over) r.issues.push(`${x.p.id} is over its ${x.p.budget} W budget`);
        else if (overSafe) r.issues.push(`${x.p.id} is above the ${Math.round(lim * 100)}% safety limit`);
        if (overPorts && r.port <= x.total && x.items.length > x.total) r.issues.push(`${x.p.id} has more devices than ports`);
      });
    });

    // 4. Rows
    const stats = P.map(x => ({ id: x.p.id, p: x.p, load: r2(x.load), cap: r2(x.cap), remaining: r2(x.p.budget - x.load), headroom: r2(x.cap - x.load),
      usedPorts: x.items.length + Math.min(x.p.reserved, x.total), total: x.total, count: x.items.length }));
    const statById = Object.fromEntries(stats.map(s => [s.id, s]));
    const rows = S.pd.map(d => {
      const r = res[d.uid], s = r.pse ? statById[r.pse] : null, p = s ? s.p : null;
      let status, kind;
      if (!r.pse) { status = 'Unassigned'; kind = 'bad'; }
      else if (r.issues.length) { status = 'Warning'; kind = 'warn'; }
      else { status = r.mode === 'manual' ? 'Assigned (manual)' : r.mode === 'fixed' ? 'Assigned (fixed)' : 'Assigned'; kind = 'ok'; }
      return {
        uid: d.uid, d, pse: r.pse, port: r.pse ? r.port : null,
        portLabel: r.pse ? (p.prefix ? p.prefix + r.port : String(r.port)) : '',
        portId: r.pse && isFinite(p.first) ? p.first + r.port - 1 : '',
        consumed: r.pse ? r2(r.cost) : 0, remaining: s ? s.remaining : null,
        status, kind, mode: r.mode, note: r.pse ? r.issues.join('; ') : r.reason
      };
    });
    S.result = { rows, stats, lim };
  }

  // Explain why a device could not be placed, most fundamental reason first.
  function whyNot(d, P, c) {
    const need = STD[d.std].short;
    if (!P.length) return 'No PSEs loaded.';
    const stdOk = P.filter(x => x.p.std >= d.std);
    if (!stdOk.length) return `Standard mismatch: needs ${need}; no PSE supports it (best: ${STD[Math.max(...P.map(x => x.p.std))].short}).`;
    const wOk = stdOk.filter(x => d.power <= x.p.perport + 1e-9);
    if (!wOk.length) return `Per-port power: needs ${d.power} W; highest port limit on a ${need} PSE is ${Math.max(...stdOk.map(x => x.p.perport))} W.`;
    const portOk = wOk.filter(x => x.total - x.used.size > 0);
    if (!portOk.length) return `No free ports on compatible PSEs (${wOk.map(x => x.p.id).join(', ')}).`;
    const best = portOk.reduce((a, b) => (b.cap - b.load > a.cap - a.load ? b : a));
    return `Insufficient power budget: needs ${r2(c)} W; most headroom is ${r2(Math.max(0, best.cap - best.load))} W on ${best.p.id}${S.settings.useLimit ? ` (at ${S.settings.limit}% limit)` : ''}.`;
  }

  /* ------------------------------------------------------------------ *
   * Rendering
   * ------------------------------------------------------------------ */
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n, d = 1) => (n == null || !isFinite(n) ? '' : (Math.round(n * 10 ** d) / 10 ** d).toLocaleString(undefined, { maximumFractionDigits: d }));

  function renderFiles() {
    for (const kind of ['pse', 'pd']) {
      const f = S.files[kind], box = $(kind + 'Map'), st = $(kind + 'Status');
      if (!f && kind === 'pd' && S.files.pse && S.files.pse.dtools) { st.textContent = `${S.files.pse.name}: PD rows read from the D-Tools export`; box.innerHTML = ''; $('pdDrop').classList.add('loaded'); continue; }
      if (!f) { st.textContent = kind === 'pse' ? 'No PSE file yet' : 'No PD file yet'; box.innerHTML = ''; $(kind + 'Drop').classList.remove('loaded'); continue; }
      $(kind + 'Drop').classList.add('loaded');
      if (f.dtools) { st.textContent = `${f.name}: D-Tools PoE Associations export (PSE and PD rows read from this file)`; box.innerHTML = ''; continue; }
      st.textContent = `${f.name}: ${f.rows.length} row${f.rows.length === 1 ? '' : 's'}`;
      const missing = FIELDS[kind].filter(x => x.req && f.map[x.k] < 0).map(x => x.label);
      box.innerHTML = `<details${missing.length ? ' open' : ''}><summary>Column mapping${missing.length ? ` <b class="bad-t">(missing: ${esc(missing.join(', '))})</b>` : ''}</summary><div class="mapgrid">` +
        FIELDS[kind].map(x => `<label>${esc(x.label)}${x.req ? ' *' : ''}<select data-kind="${kind}" data-field="${x.k}"><option value="-1">(not in file)</option>${f.headers.map((h, i) => `<option value="${i}"${f.map[x.k] === i ? ' selected' : ''}>${esc(h || 'Column ' + (i + 1))}</option>`).join('')}</select></label>`).join('') +
        '</div></details>';
    }
  }

  function render() {
    renderFiles();
    const has = S.pse.length && S.pd.length;
    $('results').hidden = !has;
    $('empty').hidden = !!has;
    $('notes').innerHTML = S.notes.length ? '<ul>' + S.notes.map(n => `<li>${esc(n)}</li>`).join('') + '</ul>' : '';
    $('notes').hidden = !S.notes.length;
    if (!has) return;
    const { rows, stats } = S.result;
    const assigned = rows.filter(r => r.pse).length, un = rows.length - assigned, warn = rows.filter(r => r.kind === 'warn').length;
    const load = stats.reduce((a, s) => a + s.load, 0), budget = stats.reduce((a, s) => a + s.p.budget, 0);
    $('tiles').innerHTML = [
      ['PDs', rows.length, ''], ['Assigned', assigned, 'ok'], ['Unassigned', un, un ? 'bad' : 'ok'], ['Warnings', warn, warn ? 'warn' : 'ok'],
      ['Load / budget', `${fmt(load)} / ${fmt(budget, 0)} W`, ''], ['Ports used', `${stats.reduce((a, s) => a + s.usedPorts, 0)} / ${stats.reduce((a, s) => a + s.total, 0)}`, '']
    ].map(([l, v, k]) => `<div class="tile ${k}"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('');

    $('pseCards').innerHTML = stats.map(s => {
      const pct = s.p.budget ? s.load / s.p.budget * 100 : 0, capPct = s.p.budget ? s.cap / s.p.budget * 100 : 100;
      const k = s.load > s.p.budget + 1e-9 || s.usedPorts > s.total ? 'bad' : s.load > s.cap + 1e-9 ? 'warn' : 'ok';
      return `<article class="card ${k}"><header><h3>${esc(s.id)}</h3><span class="tag">${esc(STD[s.p.std].short)} · ${fmt(s.p.perport)} W/port</span></header>
        <p class="sub">${esc([s.p.location, s.p.rack].filter(Boolean).join(' · ') || 'No location')}</p>
        <div class="meter" role="img" aria-label="${fmt(pct, 0)}% of power budget used"><i style="width:${Math.min(100, pct)}%"></i>${S.settings.useLimit ? `<em style="left:${capPct}%" title="Safety limit"></em>` : ''}</div>
        <dl><div><dt>Load</dt><dd>${fmt(s.load)} / ${fmt(s.p.budget, 0)} W</dd></div><div><dt>Used</dt><dd>${fmt(pct, 1)}%</dd></div>
        <div><dt>Remaining</dt><dd>${fmt(s.remaining)} W</dd></div><div><dt>Ports</dt><dd>${s.usedPorts} / ${s.total}</dd></div></dl></article>`;
    }).join('');

    const unRows = rows.filter(r => !r.pse);
    $('unassigned').hidden = !unRows.length;
    $('unList').innerHTML = unRows.map(r => `<li><b>${esc(r.d.id)}</b> <span class="sub">${esc(r.d.type)} · ${fmt(r.d.power)} W · ${esc(STD[r.d.std].short)}</span><br>${esc(r.note)}</li>`).join('');

    const q = S.filter.q.toLowerCase(), fs = S.filter.status;
    const shown = rows.filter(r => (fs === 'all' || (fs === 'assigned' && r.kind === 'ok') || (fs === 'warn' && r.kind === 'warn') || (fs === 'unassigned' && !r.pse) || (fs === 'manual' && r.mode === 'manual')) &&
      (!q || [r.d.id, r.d.type, r.d.location, r.pse, r.portLabel].join(' ').toLowerCase().includes(q)));
    const opts = stats.map(s => ({ id: s.id, t: `${s.id} (${fmt(s.headroom)} W, ${Math.max(0, s.total - s.usedPorts)} free port${Math.max(0, s.total - s.usedPorts) === 1 ? "" : "s"})` }));
    $('tbody').innerHTML = shown.map(r => `<tr class="${r.kind}">
      <td data-l="PD_ID"><b>${esc(r.d.id)}</b><span class="sub">${esc(r.d.type)}</span></td>
      <td data-l="Location">${esc([r.d.location, r.d.rack].filter(Boolean).join(' · '))}</td>
      <td data-l="Needs" class="nw">${esc(STD[r.d.std].short)} · ${fmt(r.d.power)} W</td>
      <td data-l="Assigned_PSE_ID"><select data-uid="${r.uid}" aria-label="Assign ${esc(r.d.id)}"><option value=""${r.pse ? '' : ' selected'}>Unassigned</option>${opts.map(o => `<option value="${esc(o.id)}"${o.id === r.pse ? ' selected' : ''}>${esc(o.id === r.pse ? o.id : o.t)}</option>`).join('')}</select>${r.mode === 'manual' ? '<button class="link" data-reset="' + r.uid + '">auto</button>' : ''}</td>
      <td data-l="Port" class="n">${esc(r.portLabel)}${r.portId !== '' && String(r.portId) !== String(r.port) ? `<span class="sub">ID ${esc(r.portId)}</span>` : ''}</td>
      <td data-l="Power_Consumed_W" class="n">${r.pse ? fmt(r.consumed) : ''}</td>
      <td data-l="Remaining_PSE_Budget_W" class="n">${r.pse ? fmt(r.remaining) : ''}</td>
      <td data-l="Status"><span class="pill ${r.kind}">${esc(r.status)}</span>${r.note ? `<span class="sub">${esc(r.note)}</span>` : ''}</td></tr>`).join('') ||
      '<tr><td colspan="8" class="none">No rows match this filter.</td></tr>';
    $('count').textContent = `${shown.length} of ${rows.length} PDs`;
    $('dlUn').disabled = !unRows.length;
    $('clearOv').disabled = !Object.keys(S.overrides).length;
  }

  function recompute() { if (S.pse.length && S.pd.length) assign(); render(); }
  function reload() { buildRecords(); S.overrides = {}; recompute(); }

  /* ------------------------------------------------------------------ *
   * Exports
   * ------------------------------------------------------------------ */
  function download(name, text) {
    const blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  const stamp = () => new Date().toISOString().slice(0, 10);
  function exportAssignments() {
    const data = S.result.rows.map(r => ({
      PD_ID: r.d.id, Device_Type: r.d.type, PD_Location: r.d.location, PD_Rack: r.d.rack,
      Required_PoE_Standard: STD[r.d.std].label, Required_Power_W: r.d.power,
      Assigned_PSE_ID: r.pse || '', Assigned_Port_Number: r.port ?? '', Port_Label: r.portLabel, Port_ID: r.portId,
      Power_Consumed_W: r.pse ? r.consumed : '', Remaining_PSE_Budget_W: r.pse ? r.remaining : '', Status: r.status, Notes: r.note || ''
    }));
    download(`poe_assignments_${stamp()}.csv`, window.Papa.unparse(data));
  }
  function exportUnassigned() {
    const data = S.result.rows.filter(r => !r.pse).map(r => ({ PD_ID: r.d.id, Device_Type: r.d.type, Location: r.d.location, Rack: r.d.rack,
      Required_Power_W: r.d.power, Required_PoE_Standard: STD[r.d.std].label, Reason: r.note }));
    download(`poe_unassigned_${stamp()}.csv`, window.Papa.unparse(data));
  }
  function exportSummary() {
    const data = S.result.stats.map(s => ({ PSE_ID: s.id, Location: s.p.location, Supported_PoE_Standard: STD[s.p.std].label, Max_Watts_Per_Port: s.p.perport,
      Max_Power_Budget_W: s.p.budget, Safety_Limit_W: s.cap, Load_W: s.load, Utilization_Pct: s.p.budget ? r2(s.load / s.p.budget * 100) : '',
      Remaining_W: s.remaining, Ports_Used: s.usedPorts, Total_PoE_Ports: s.total }));
    download(`poe_pse_summary_${stamp()}.csv`, window.Papa.unparse(data));
  }

  /* ------------------------------------------------------------------ *
   * Loading files
   * ------------------------------------------------------------------ */
  function loadText(kind, name, text) {
    const { headers, rows } = parseCsv(text);
    if (!headers.length) { toast(`${name} has no rows.`); return; }
    if (isDtools(headers, rows)) {
      // One D-Tools PoE Associations export holds both lists
      S.files = { pse: { name, headers, rows, dtools: true }, pd: null };
    } else {
      if (S.files.pse && S.files.pse.dtools) S.files.pse = null;
      S.files[kind] = { name, headers, rows, map: autoMap(kind, headers) };
    }
    reload();
    toast(`Loaded ${name}`);
  }
  function readFile(kind, file) {
    if (!file) return;
    if (/\.xlsx?$/i.test(file.name)) { toast('Save the sheet as CSV (File › Save As › CSV UTF-8) and load that.'); return; }
    file.text().then(t => loadText(kind, file.name, t)).catch(() => toast(`Couldn't read ${file.name}`));
  }

  let toastT;
  function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2600); }

  function bind() {
    for (const kind of ['pse', 'pd']) {
      const drop = $(kind + 'Drop'), input = $(kind + 'File');
      input.addEventListener('change', e => { readFile(kind, e.target.files[0]); e.target.value = ''; });
      drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); readFile(kind, e.dataTransfer.files[0]); });
    }
    document.addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.field) { S.files[t.dataset.kind].map[t.dataset.field] = +t.value; reload(); return; }
      if (t.dataset.uid) { S.overrides[t.dataset.uid] = t.value; recompute(); toast(t.value ? `Moved to ${t.value}` : 'Set to unassigned'); }
    });
    document.addEventListener('click', e => {
      const b = e.target.closest('[data-reset]');
      if (b) { delete S.overrides[b.dataset.reset]; recompute(); }
    });
    $('sample').addEventListener('click', () => {
      S.files = { pse: null, pd: null };
      S.files.pse = { name: 'pse_list.csv (sample)', ...parseCsv(SAMPLE_PSE) }; S.files.pse.map = autoMap('pse', S.files.pse.headers);
      S.files.pd = { name: 'pd_list.csv (sample)', ...parseCsv(SAMPLE_PD) }; S.files.pd.map = autoMap('pd', S.files.pd.headers);
      reload(); toast('Sample CSVs loaded');
    });
    $('clear').addEventListener('click', () => { S.files = { pse: null, pd: null }; S.overrides = {}; buildRecords(); S.result = null; render(); });
    $('useLimit').addEventListener('change', e => { S.settings.useLimit = e.target.checked; $('limit').disabled = !e.target.checked; recompute(); });
    $('limit').addEventListener('input', e => { const v = num(e.target.value); if (v >= 1 && v <= 100) { S.settings.limit = v; recompute(); } });
    $('basis').addEventListener('change', e => { S.settings.basis = e.target.value; recompute(); });
    $('strategy').addEventListener('change', e => { S.settings.strategy = e.target.value; recompute(); });
    $('group').addEventListener('change', e => { S.settings.group = e.target.checked; recompute(); });
    $('rerun').addEventListener('click', () => { recompute(); toast('Re-assigned (manual choices kept)'); });
    $('clearOv').addEventListener('click', () => { S.overrides = {}; recompute(); toast('Manual choices cleared'); });
    $('q').addEventListener('input', e => { S.filter.q = e.target.value; render(); });
    $('fstatus').addEventListener('change', e => { S.filter.status = e.target.value; render(); });
    $('dlAll').addEventListener('click', exportAssignments);
    $('dlUn').addEventListener('click', exportUnassigned);
    $('dlSum').addEventListener('click', exportSummary);
  }

  if (!window.Papa) {
    document.addEventListener('DOMContentLoaded', () => { $('empty').innerHTML = '<p class="bad-t">The CSV parser (PapaParse) did not load. Check your internet connection, or see the README to bundle it locally.</p>'; });
    return;
  }
  bind();
  render();
  // Expose for testing in the console
  window.PoEAssigner = { S, assign, parseStd, STD, recompute };
})();
