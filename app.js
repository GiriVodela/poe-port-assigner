/* PoE Port Assigner: runs entirely in the browser. No data leaves the page. */
(() => {
  'use strict';

  /* ------------------------------------------------------------------ *
   * PoE standards. Level 0 = not PoE. "pse" is what the switch sources
   * per port (and reserves when budgeting by class); "pd" is the most a
   * device of that type may draw.
   * ------------------------------------------------------------------ */
  const STD = {
    0: { label: 'None', short: 'None', dt: '', pse: 0, pd: 0 },
    1: { label: '802.3af (PoE, Type 1)', short: 'af / PoE', dt: 'PoE', pse: 15.4, pd: 12.95 },
    2: { label: '802.3at (PoE+, Type 2)', short: 'at / PoE+', dt: 'PoE+', pse: 30, pd: 25.5 },
    3: { label: '802.3bt Type 3 (PoE++)', short: 'bt T3', dt: 'PoE++ Type 3', pse: 60, pd: 51 },
    4: { label: '802.3bt Type 4 (PoE++)', short: 'bt T4', dt: 'PoE++ Type 4', pse: 90, pd: 71.3 }
  };
  function parseStd(v, watts) {
    const s = String(v ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (s) {
      if (/^(none|n\/a|no|non[- ]?poe)$/.test(s)) return 0;
      if (/type ?4|class ?[78]\b|\b90 ?w?\b|upoe\+|4ppoe/.test(s)) return 4;
      if (/type ?3|class ?[56]\b|\+\+|\bbt\b|802\.3bt|\b60 ?w?\b|upoe/.test(s)) return 3;
      if (/poe\+|\bat\b|802\.3at|type ?2|class ?4\b|\b30 ?w?\b/.test(s)) return 2;
      if (/poe|\baf\b|802\.3af|type ?1|class ?[0-3]\b|\b15(\.4)? ?w?\b/.test(s)) return 1;
    }
    if (watts > 0) return watts <= 12.95 ? 1 : watts <= 25.5 ? 2 : watts <= 51 ? 3 : 4;
    return s ? 1 : 0;
  }

  /* ------------------------------------------------------------------ *
   * Columns of the single D-Tools list. Headers are matched ignoring
   * case, spaces and punctuation, in alias order. Add aliases here if
   * your exports use other names.
   * ------------------------------------------------------------------ */
  const FIELDS = [
    { k: 'role', label: 'PoE role (PSE / PD)', key: true, alias: ['type', 'poetype', 'poerole', 'role', 'psepd', 'devicerole'] },
    { k: 'id', label: 'Component ID', key: true, alias: ['componentid', 'deviceid', 'itemid', 'pseid', 'pdid', 'tag', 'id'] },
    { k: 'name', label: 'Name / model', alias: ['name', 'devicename', 'model', 'devicetype', 'description', 'itemname', 'product'] },
    { k: 'location', label: 'Location', alias: ['location', 'room', 'area', 'site', 'floor'] },
    { k: 'rack', label: 'Rack / IDF', alias: ['rack', 'idf', 'mdf', 'closet', 'rackidf', 'cabinet'] },
    { k: 'vlan', label: 'VLAN', alias: ['vlan', 'vlanid'] },
    { k: 'system', label: 'System', alias: ['system', 'systems'] },
    { k: 'budget', label: 'PSE power budget (W)', key: true, alias: ['powerbudget', 'powerbudgetw', 'maxpowerbudgetw', 'maxpowerbudget', 'poebudget', 'budget'] },
    { k: 'ports', label: 'PSE PoE ports', key: true, alias: ['availableports', 'totalpoeports', 'poeports', 'portcount', 'ports', 'numberofports'] },
    { k: 'perport', label: 'PSE max W per port', alias: ['maxwattsperport', 'maxwperport', 'wattsperport', 'perportw', 'portmaxw'] },
    { k: 'psestd', label: 'PSE PoE standard', alias: ['supportedpoestandard', 'psestandard', 'portstandard', 'switchstandard'] },
    { k: 'watts', label: 'PD watts', key: true, alias: ['watts', 'requiredpowerw', 'requiredpower', 'powerw', 'power', 'wattage', 'maxpowerw', 'w'] },
    { k: 'pdstd', label: 'PD PoE class / standard', alias: ['minpoeclass', 'requiredpoestandard', 'poeclass', 'poestandard', 'class', 'standard'] },
    { k: 'term', label: 'PSE terminal (existing)', alias: ['pseterminal', 'terminal'] },
    { k: 'portid', label: 'Port ID (existing)', alias: ['portid'] },
    { k: 'fixpse', label: 'Fixed PSE (optional)', alias: ['fixedpseid', 'fixedpse', 'assignedpse', 'pse', 'switch'] },
    { k: 'fixport', label: 'Fixed port (optional)', alias: ['fixedport', 'assignedport', 'portnumber'] }
  ];
  const norm = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const ALL_ALIASES = new Set(FIELDS.flatMap(f => f.alias));
  function autoMap(headers) {
    const nh = headers.map(norm), used = new Set(), map = {};
    for (const f of FIELDS) {
      map[f.k] = -1;
      for (const a of f.alias) {
        const i = nh.findIndex((h, j) => h === a && !used.has(j));
        if (i >= 0) { map[f.k] = i; used.add(i); break; }
      }
    }
    return map;
  }
  const num = v => { if (typeof v === 'number') return v; const n = parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : NaN; };

  /* ------------------------------------------------------------------ *
   * Sample: one list in D-Tools "PoE Associations" layout (same as
   * samples/poe_list_sample.csv), so the tool works without a file.
   * ------------------------------------------------------------------ */
  const SAMPLE = `Type,Component ID,Name,Location,Rack,Power Budget,Available Ports,Max Watts Per Port,Supported PoE Standard,Watts,Min. PoE Class,PSE Terminal,Port ID
PD,AP-GF-02,Ubiquiti : U6-Pro access point,Ground Floor,IDF-GF,,,,,18,PoE+,,
PD,AP-GF-03,Ubiquiti : U6-Pro access point,Ground Floor,IDF-GF,,,,,18,PoE+,,
PD,AP-GF-04,Ubiquiti : U6-Pro access point,Ground Floor,IDF-GF,,,,,18,PoE+,,
PD,CAM-GF-01,Uniview : 4 MP bullet camera,Ground Floor,IDF-GF,,,,,6.5,PoE,,
PD,CAM-GF-02,Uniview : 4 MP bullet camera,Ground Floor,IDF-GF,,,,,6.5,PoE,,
PD,CAM-GF-03,Uniview : 4 MP bullet camera,Ground Floor,IDF-GF,,,,,6.5,PoE,,
PD,CAM-GF-04,Uniview : 4 MP bullet camera,Ground Floor,IDF-GF,,,,,6.5,PoE,,
PD,CAM-GF-05,Uniview : 4 MP eyeball camera,Ground Floor,IDF-GF,,,,,5,PoE,,
PD,CAM-GF-06,Uniview : 4 MP eyeball camera,Ground Floor,IDF-GF,,,,,5,PoE,,
PD,PTZ-GF-01,Uniview : PTZ camera,Ground Floor,IDF-GF,,,,,45,PoE++ Type 3,,
PD,ENC-GF-01,AVoIP encoder,Ground Floor,IDF-GF,,,,,9,PoE,,
PD,ENC-GF-02,AVoIP encoder,Ground Floor,IDF-GF,,,,,9,PoE,,
PD,TP-FF-01,Crestron : 10-inch touchpanel,First Floor,IDF-FF,,,,,12,PoE+,,
PD,TP-FF-02,Crestron : 10-inch touchpanel,First Floor,IDF-FF,,,,,12,PoE+,,
PD,TP-FF-03,Crestron : 7-inch touchpanel,First Floor,IDF-FF,,,,,9,PoE,,
PD,AP-FF-01,Ubiquiti : U6-Pro access point,First Floor,IDF-FF,,,,,20,PoE+,,
PD,AP-FF-02,Ubiquiti : U6-Pro access point,First Floor,IDF-FF,,,,,20,PoE+,,
PD,AP-FF-03,Ubiquiti : U6-Pro access point,First Floor,IDF-FF,,,,,20,PoE+,,
PD,CAM-FF-01,Uniview : 4 MP eyeball camera,First Floor,IDF-FF,,,,,5,PoE,,
PD,CAM-FF-02,Uniview : 4 MP eyeball camera,First Floor,IDF-FF,,,,,5,PoE,,
PD,CAM-FF-03,Uniview : 4 MP eyeball camera,First Floor,IDF-FF,,,,,5,PoE,,
PD,CAM-B-01,Uniview : 4 MP bullet camera,Basement,MDF,,,,,7,PoE,,
PD,CAM-B-02,Uniview : 4 MP bullet camera,Basement,MDF,,,,,7,PoE,,
PD,CAM-B-03,Uniview : 4 MP bullet camera,Basement,MDF,,,,,7,PoE,,
PD,KNX-IP-01,KNX IP router,Basement,MDF,,,,,3,PoE,,
PD,DISP-B-01,PoE-powered display,Basement,MDF,,,,,71,PoE++ Type 4,,
PD,LED-B-01,LED video panel,Basement,MDF,,,,,95,PoE++ Type 4,,
PSE,SW-MDF-01,Netgear : 24-port PoE+ switch,Basement,MDF,370,24,30,802.3at,,,,
PSE,SW-IDF-GF,Netgear : 16-port PoE+ switch,Ground Floor,IDF-GF,240,15,30,802.3at,,,,
PD,AP-GF-01,Ubiquiti : U6-Pro access point,Ground Floor,IDF-GF,,,,,18,PoE+,POE-1 - PoE+,1
PSE,SW-IDF-FF,Netgear : 8-port PoE+ switch,First Floor,IDF-FF,124,8,30,802.3at,,,,
PSE,SW-BT-01,Netgear : 8-port PoE++ switch,Basement,MDF,480,8,90,802.3bt Type 4,,,,`;

  /* ------------------------------------------------------------------ *
   * State
   * ------------------------------------------------------------------ */
  const S = {
    book: null,            // { name, sheets: {name: rows[][]}, order: [], active }
    file: null,            // { name, sheet, headerRow, headers, rows, map }
    pse: [], pd: [], notes: [], counts: null,
    overrides: {},         // pd uid -> pse id or '' (unassigned)
    result: null,
    settings: { useLimit: true, limit: 80, basis: 'actual', strategy: 'pack', group: true },
    filter: { q: '', status: 'all' }
  };

  /* ------------------------------------------------------------------ *
   * Reading the workbook (SheetJS handles .xlsx, .xls and .csv)
   * ------------------------------------------------------------------ */
  function readWorkbook(name, data, isText) {
    const wb = isText ? XLSX.read(data, { type: 'string', raw: true }) : XLSX.read(data, { type: 'array' });
    const sheets = {};
    wb.SheetNames.forEach(n => {
      sheets[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: true, blankrows: false })
        .map(r => r.map(c => (c == null ? '' : typeof c === 'number' ? c : String(c).trim())));
    });
    const activeIdx = (wb.Workbook && wb.Workbook.Views && wb.Workbook.Views[0] && wb.Workbook.Views[0].activeTab) || 0;
    const order = wb.SheetNames.slice();
    // Prefer the active sheet, but if it doesn't look like a PoE list and another does, use that one
    let active = order[activeIdx] || order[0];
    if (score(sheets[active]).hits < 3) { const best = order.map(n => ({ n, s: score(sheets[n]).hits })).sort((a, b) => b.s - a.s)[0]; if (best && best.s >= 3) active = best.n; }
    S.book = { name, sheets, order, active };
    useSheet(active);
  }
  // Finds the header row (D-Tools exports sometimes start with title rows)
  function score(rows) {
    let best = { row: 0, hits: 0 };
    (rows || []).slice(0, 15).forEach((r, i) => {
      const hits = r.filter(c => ALL_ALIASES.has(norm(c))).length;
      if (hits > best.hits) best = { row: i, hits };
    });
    return best;
  }
  function useSheet(sheet) {
    const rows = S.book.sheets[sheet] || [], h = score(rows);
    const headers = (rows[h.row] || []).map(String);
    const body = rows.slice(h.row + 1).filter(r => r.some(c => c !== ''));
    S.book.active = sheet;
    S.file = { name: S.book.name, sheet, headerRow: h.row + 1, headers, rows: body, map: autoMap(headers) };
    reload();
  }

  /* ------------------------------------------------------------------ *
   * Splitting one list into PSEs and PDs
   * ------------------------------------------------------------------ */
  function buildRecords() {
    const notes = [], pse = [], pd = [];
    const counts = { pse: 0, pd: 0, skipped: 0, linked: 0 };
    S.notes = notes;
    if (!S.file) { S.pse = pse; S.pd = pd; S.counts = null; return; }
    const m = S.file.map, g = (r, k) => (m[k] >= 0 && r[m[k]] !== undefined ? String(r[m[k]]).trim() : '');
    const portsAreFree = m.ports >= 0 && /available|free|remaining/i.test(S.file.headers[m.ports]);
    const roleOf = r => {
      const v = g(r, 'role').toLowerCase();
      if (/^pse\b|power ?sourc|poe ?switch|injector|midspan/.test(v)) return 'pse';
      if (/^pd\b|powered/.test(v)) return 'pd';
      if (num(g(r, 'budget')) > 0) return 'pse';
      if (num(g(r, 'watts')) > 0 || parseStd(g(r, 'pdstd'), 0) > 0 && m.role < 0) return 'pd';
      return null;
    };
    let last = null;
    S.file.rows.forEach((r, i) => {
      const role = roleOf(r), rowNo = S.file.headerRow + i + 1;
      if (role === 'pse') {
        counts.pse++;
        last = { id: g(r, 'id') || g(r, 'name') || 'PSE ' + counts.pse, name: g(r, 'name'), location: g(r, 'location'), rack: g(r, 'rack'), vlan: g(r, 'vlan'), system: g(r, 'system'),
          ports: num(g(r, 'ports')), budget: num(g(r, 'budget')), perport: num(g(r, 'perport')), std: parseStd(g(r, 'psestd'), num(g(r, 'perport'))) || null,
          prefix: '', first: NaN, linked: 0, row: i };
        pse.push(last);
      } else if (role === 'pd') {
        counts.pd++;
        const w = num(g(r, 'watts')), term = g(r, 'term');
        const d = { id: g(r, 'id') || g(r, 'name') || 'Row ' + rowNo, type: g(r, 'name'), location: g(r, 'location'), rack: g(r, 'rack'), vlan: g(r, 'vlan'), system: g(r, 'system'),
          power: w, std: parseStd(g(r, 'pdstd'), w), cls: g(r, 'pdstd'), fixpse: g(r, 'fixpse'), fixport: num(g(r, 'fixport')), term: '', row: i };
        // D-Tools lists an associated PD directly under its PSE, with the PSE terminal filled in
        if (term) {
          const tgt = pse.find(p => p.id && term.toLowerCase().includes(p.id.toLowerCase())) || last;
          if (tgt) {
            const mm = term.match(/^(.*?)(\d+)(.*)$/);
            d.fixpse = tgt.id; d.term = term; d.locked = true; tgt.linked++; counts.linked++;
            if (mm) {
              d.fixport = +mm[2];
              if (!tgt.prefix) tgt.prefix = mm[1];
              const pid = num(g(r, 'portid'));
              if (isFinite(pid) && !isFinite(tgt.first)) tgt.first = pid - (+mm[2]) + 1;
              const suf = parseStd(mm[3], 0);
              if (suf > 0 && !tgt.std) { tgt.std = suf; tgt.stdFrom = 'terminal'; }
              if (!tgt.suffix) tgt.suffix = mm[3];
            }
          }
        }
        pd.push(d);
      } else counts.skipped++;
    });
    // Switches of the same model share terminal naming, port-ID offset and standard
    pse.forEach(p => {
      const twin = pse.find(q => q !== p && q.name && q.name === p.name && (q.prefix || q.std));
      if (!twin) return;
      if (!p.prefix) { p.prefix = twin.prefix; p.suffix = twin.suffix; }
      if (!isFinite(p.first)) p.first = twin.first;
      if (!p.std && twin.std) p.std = twin.std;
    });
    // Other models: borrow any learned terminal naming, and say so
    const anyPat = pse.find(q => q.prefix);
    if (anyPat) pse.forEach(p => {
      if (p.prefix) return;
      p.prefix = anyPat.prefix; p.suffix = anyPat.suffix;
      notes.push(`${p.id}: terminal names assumed to follow ${anyPat.id} (${anyPat.prefix}n${anyPat.suffix || ''}); Port IDs unknown.`);
    });
    else if (pse.length && counts.pd) notes.push('Port labels are plain port numbers. To get D-Tools terminal names (e.g. POE-1 – PoE+) and Port IDs, associate one PD per switch model in D-Tools and re-export.');
    const seen = {};
    pse.forEach(p => {
      if (isFinite(p.ports) && portsAreFree) p.ports += p.linked;   // "Available Ports" counts free ports only
      if (!p.std) { p.std = 2; notes.push(`${p.id}: PoE standard not in the file; assumed 802.3at (PoE+), 30 W per port.`); }
      if (!isFinite(p.perport) || p.perport <= 0) p.perport = STD[p.std].pse;
      if (!isFinite(p.ports) || p.ports < 0) { notes.push(`${p.id}: no port count; treated as 0 ports.`); p.ports = 0; }
      if (!isFinite(p.budget) || p.budget < 0) { notes.push(`${p.id}: no power budget; treated as 0 W.`); p.budget = 0; }
      if (seen[p.id]) { let k = 2; while (seen[p.id + ' #' + k]) k++; p.id += ' #' + k; }
      seen[p.id] = 1;
    });
    pd.forEach((d, i) => {
      d.uid = 'd' + i;
      if (!isFinite(d.power) || d.power <= 0) {
        d.power = d.std ? STD[d.std].pd : 0;
        if (d.std) notes.push(`${d.id}: no watts; using the ${STD[d.std].short} maximum of ${d.power} W.`);
      }
    });
    if (m.role < 0) notes.push('No PoE role column (Type: PSE / PD) found; rows were split by power budget (PSE) and watts (PD).');
    S.pse = pse; S.pd = pd; S.counts = counts;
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

    // 1. Existing D-Tools associations, then manual overrides and fixed rows
    const auto = [], later = [];
    S.pd.forEach(d => {
      const ov = Object.prototype.hasOwnProperty.call(S.overrides, d.uid);
      if (d.locked && !ov) { const x = byId[norm(d.fixpse)]; if (x) { place(d, x, 'existing', d.fixport); return; } }
      later.push(d);
    });
    later.forEach(d => {
      if (Object.prototype.hasOwnProperty.call(S.overrides, d.uid)) {
        const t = S.overrides[d.uid];
        if (!t) { res[d.uid] = { pse: null, mode: 'manual', reason: 'Set to unassigned manually.' }; return; }
        const x = byId[norm(t)];
        if (x) { place(d, x, 'manual', NaN); return; }
      }
      if (d.std === 0) { res[d.uid] = { pse: null, mode: 'auto', reason: 'Not a PoE device (standard is None).' }; return; }
      if (d.fixpse && !d.locked) {
        const x = byId[norm(d.fixpse)];
        if (x) { place(d, x, 'fixed', d.fixport); return; }
        S.notes.push(`${d.id}: fixed PSE "${d.fixpse}" is not in the list; assigned automatically instead.`);
      }
      auto.push(d);
    });

    // 2. Automatic: hardest first (standard, then power), then by location so neighbours stay together
    auto.sort((a, b) => b.std - a.std || cost(b) - cost(a) ||
      String(a.rack + a.location).localeCompare(String(b.rack + b.location), undefined, { numeric: true }) ||
      String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));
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

    // 3. Check every placement (existing, fixed and manual ones can break the rules)
    P.forEach(x => {
      const over = x.load > x.p.budget + 1e-9, overSafe = !over && x.load > x.cap + 1e-9;
      x.items.forEach(uid => {
        const d = S.pd.find(q => q.uid === uid), r = res[uid];
        if (x.p.std < d.std) r.issues.push(`port supports ${STD[x.p.std].short}, device needs ${STD[d.std].short}`);
        if (d.power > x.p.perport + 1e-9) r.issues.push(`needs ${d.power} W, port max ${x.p.perport} W`);
        if (r.port > x.total) r.issues.push(`no free PoE port (port ${r.port} of ${x.total})`);
        if (over) r.issues.push(`${x.p.id} is over its ${x.p.budget} W budget`);
        else if (overSafe) r.issues.push(`${x.p.id} is above the ${Math.round(lim * 100)}% safety limit`);
      });
    });

    // 4. Rows
    const stats = P.map(x => ({ id: x.p.id, p: x.p, load: r2(x.load), cap: r2(x.cap), remaining: r2(x.p.budget - x.load), headroom: r2(x.cap - x.load),
      classLoad: r2(x.items.reduce((a, uid) => { const d = S.pd.find(q => q.uid === uid); return a + Math.max(STD[d.std].pse, d.power); }, 0)),
      usedPorts: x.items.length, total: x.total }));
    const statById = Object.fromEntries(stats.map(s => [s.id, s]));
    const rows = S.pd.map(d => {
      const r = res[d.uid], s = r.pse ? statById[r.pse] : null, p = s ? s.p : null;
      let status, kind;
      if (!r.pse) { status = 'Unassigned'; kind = 'bad'; }
      else if (r.issues.length) { status = 'Warning'; kind = 'warn'; }
      else { status = { manual: 'Assigned (manual)', fixed: 'Assigned (fixed)', existing: 'Existing (D-Tools)' }[r.mode] || 'Assigned'; kind = 'ok'; }
      const label = !r.pse ? '' : r.mode === 'existing' && d.term ? d.term : p.prefix ? p.prefix + r.port + (p.suffix || '') : String(r.port);
      return {
        uid: d.uid, d, pse: r.pse, port: r.pse ? r.port : null, portLabel: label,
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
    if (!P.length) return 'No PSEs in the file.';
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
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  function renderFile() {
    const f = S.file, drop = $('drop');
    drop.classList.toggle('loaded', !!f);
    $('sheetWrap').hidden = !(S.book && S.book.order.length > 1);
    if (S.book) $('sheet').innerHTML = S.book.order.map(n => `<option${n === S.book.active ? ' selected' : ''}>${esc(n)}</option>`).join('');
    if (!f) { $('fileStatus').textContent = 'No file yet'; $('detect').hidden = true; $('mapBox').innerHTML = ''; return; }
    $('fileStatus').textContent = `${f.name}${S.book.order.length > 1 ? ' › ' + f.sheet : ''}: ${plural(f.rows.length, 'row')}`;
    const c = S.counts, missing = FIELDS.filter(x => x.key && f.map[x.k] < 0).map(x => x.label);
    $('detect').hidden = false;
    $('detect').className = 'detect ' + (c.pse && c.pd ? 'ok' : 'bad');
    $('detect').innerHTML = c.pse || c.pd
      ? `Detected <b>${plural(c.pse, 'PSE switch').replace('switchs', 'switches')}</b> and <b>${plural(c.pd, 'PD device')}</b>` +
        (c.linked ? ` · ${c.linked} already associated in D-Tools (kept)` : '') + (c.skipped ? ` · ${plural(c.skipped, 'row')} skipped (no PoE role, budget or watts)` : '') +
        (!c.pse ? '. <b>No PSE rows found</b>: check the role and power budget columns below.' : !c.pd ? '. <b>No PD rows found</b>: check the role and watts columns below.' : '.')
      : 'Could not find any PSE or PD rows. Check the column mapping below.';
    $('mapBox').innerHTML = `<details${missing.length || !c.pse || !c.pd ? ' open' : ''}><summary>Column mapping (header row ${f.headerRow})${missing.length ? ` <b class="bad-t">· not found: ${esc(missing.join(', '))}</b>` : ''}</summary><div class="mapgrid">` +
      FIELDS.map(x => `<label>${esc(x.label)}<select data-field="${x.k}"><option value="-1">(not in file)</option>${f.headers.map((h, i) => `<option value="${i}"${f.map[x.k] === i ? ' selected' : ''}>${esc(h || 'Column ' + (i + 1))}</option>`).join('')}</select></label>`).join('') +
      '</div></details>';
  }

  function render() {
    renderFile();
    const has = S.pse.length && S.pd.length && S.result;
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
        <p class="sub">${esc([s.p.name, s.p.location, s.p.rack].filter(Boolean).join(' · ') || 'No location')}</p>
        <div class="meter" role="img" aria-label="${fmt(pct, 0)}% of power budget used"><i style="width:${Math.min(100, pct)}%"></i>${S.settings.useLimit ? `<em style="left:${capPct}%" title="Safety limit"></em>` : ''}</div>
        <dl><div><dt>Load</dt><dd>${fmt(s.load)} / ${fmt(s.p.budget, 0)} W</dd></div><div><dt>Used</dt><dd>${fmt(pct, 1)}%</dd></div>
        <div><dt>Remaining</dt><dd>${fmt(s.remaining)} W</dd></div><div><dt>Ports</dt><dd>${s.usedPorts} / ${s.total}</dd></div></dl></article>`;
    }).join('');

    const unRows = rows.filter(r => !r.pse);
    $('unassigned').hidden = !unRows.length;
    $('unList').innerHTML = unRows.map(r => `<li><b>${esc(r.d.id)}</b> <span class="sub">${esc(r.d.type)} · ${fmt(r.d.power)} W · ${esc(STD[r.d.std].short)}</span><br>${esc(r.note)}</li>`).join('');

    const q = S.filter.q.toLowerCase(), fs = S.filter.status;
    const shown = rows.filter(r => (fs === 'all' || (fs === 'assigned' && r.kind === 'ok') || (fs === 'warn' && r.kind === 'warn') || (fs === 'unassigned' && !r.pse) || (fs === 'manual' && r.mode === 'manual')) &&
      (!q || [r.d.id, r.d.type, r.d.location, r.d.system, r.pse, r.portLabel].join(' ').toLowerCase().includes(q)));
    const opts = stats.map(s => { const fp = Math.max(0, s.total - s.usedPorts); return { id: s.id, t: `${s.id} (${fmt(s.headroom)} W, ${plural(fp, 'free port')})` }; });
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

  function recompute() { if (S.pse.length && S.pd.length) assign(); else S.result = null; render(); }
  function reload() { buildRecords(); S.overrides = {}; recompute(); }

  /* ------------------------------------------------------------------ *
   * Exports
   * ------------------------------------------------------------------ */
  const stamp = () => new Date().toISOString().slice(0, 10);
  const base = () => (S.file ? S.file.name.replace(/\.(xlsx|xls|csv|txt)$/i, '') : 'poe');
  function assignmentsData() {
    return S.result.rows.map(r => ({
      PD_ID: r.d.id, Device_Type: r.d.type, PD_Location: r.d.location, PD_Rack: r.d.rack, System: r.d.system,
      Required_PoE_Standard: STD[r.d.std].label, Required_Power_W: r.d.power,
      Assigned_PSE_ID: r.pse || '', Assigned_Port_Number: r.port ?? '', Port_Label: r.portLabel, Port_ID: r.portId,
      Power_Consumed_W: r.pse ? r.consumed : '', Remaining_PSE_Budget_W: r.pse ? r.remaining : '', Status: r.status, Notes: r.note || ''
    }));
  }
  function unassignedData() {
    return S.result.rows.filter(r => !r.pse).map(r => ({ PD_ID: r.d.id, Device_Type: r.d.type, Location: r.d.location, Rack: r.d.rack,
      Required_Power_W: r.d.power, Required_PoE_Standard: STD[r.d.std].label, Reason: r.note }));
  }
  function summaryData() {
    return S.result.stats.map(s => ({ PSE_ID: s.id, Name: s.p.name, Location: s.p.location, Supported_PoE_Standard: STD[s.p.std].label, Max_Watts_Per_Port: s.p.perport,
      Max_Power_Budget_W: s.p.budget, Safety_Limit_W: s.cap, Load_W: s.load, Utilization_Pct: s.p.budget ? r2(s.load / s.p.budget * 100) : '',
      Remaining_W: s.remaining, Ports_Used: s.usedPorts, Total_PoE_Ports: s.total }));
  }
  // The uploaded list rebuilt in D-Tools PoE Associations order: each PSE, then its PDs with terminal and port filled in.
  function dtoolsLayout() {
    const f = S.file, H = f.headers.slice(), m = f.map;
    const col = (k, name) => { if (m[k] >= 0) return m[k]; H.push(name); return H.length - 1; };
    const cTerm = col('term', 'PSE Terminal'), cPid = col('portid', 'Port ID');
    const hi = re => H.findIndex(h => re.test(norm(h)));
    const cPU = hi(/^portutilization/), cCU = hi(/^classutilization/), cAv = m.ports;
    const blank = () => H.map(() => '');
    const copy = i => { const a = blank(); f.rows[i].forEach((v, j) => { a[j] = v; }); return a; };
    const out = [H], byPse = {};
    S.result.rows.forEach(r => { (byPse[r.pse || ''] = byPse[r.pse || ''] || []).push(r); });
    (byPse[''] || []).forEach(r => { const a = copy(r.d.row); a[cTerm] = ''; a[cPid] = ''; out.push(a); });
    S.result.stats.forEach(s => {
      const a = copy(s.p.row);
      if (cPU >= 0) a[cPU] = s.p.budget ? r2(s.load / s.p.budget * 1e4) / 1e4 : '';
      if (cCU >= 0) a[cCU] = s.p.budget ? r2(s.classLoad / s.p.budget * 1e4) / 1e4 : '';
      if (cAv >= 0) a[cAv] = Math.max(0, s.total - s.usedPorts);
      out.push(a);
      (byPse[s.id] || []).slice().sort((x, y) => x.port - y.port).forEach(r => { const b = copy(r.d.row); b[cTerm] = r.portLabel; b[cPid] = r.portId; out.push(b); });
    });
    return { aoa: out, pct: [cPU, cCU].filter(c => c >= 0) };
  }
  function saveCsv(name, data) {
    const ws = XLSX.utils.json_to_sheet(data);
    const blob = new Blob(['﻿' + XLSX.utils.sheet_to_csv(ws)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function saveXlsx() {
    const wb = XLSX.utils.book_new();
    const add = (name, ws, widths) => { ws['!cols'] = widths; XLSX.utils.book_append_sheet(wb, ws, name); };
    const width = rows => Object.keys(rows[0] || {}).map(k => ({ wch: Math.min(48, Math.max(k.length, ...rows.map(r => String(r[k] ?? '').length)) + 2) }));
    const A = assignmentsData(), U = unassignedData(), Sm = summaryData();
    add('Assignments', XLSX.utils.json_to_sheet(A), width(A));
    if (U.length) add('Unassigned', XLSX.utils.json_to_sheet(U), width(U));
    add('Switch summary', XLSX.utils.json_to_sheet(Sm), width(Sm));
    const d = dtoolsLayout(), ws = XLSX.utils.aoa_to_sheet(d.aoa);
    d.aoa.forEach((row, ri) => d.pct.forEach(ci => { const ref = XLSX.utils.encode_cell({ r: ri, c: ci }); if (ri && ws[ref] && typeof ws[ref].v === 'number') ws[ref].z = '0.00%'; }));
    add('D-Tools layout', ws, d.aoa[0].map((h, i) => ({ wch: Math.min(48, Math.max(10, ...d.aoa.map(r => String(r[i] ?? '').length)) + 2) })));
    XLSX.writeFile(wb, `${base()}_PoE_Plan_${stamp()}.xlsx`);
  }

  /* ------------------------------------------------------------------ *
   * Input
   * ------------------------------------------------------------------ */
  let toastT;
  function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2800); }
  function readFile(file) {
    if (!file) return;
    if (!/\.(xlsx|xlsm|xls|csv|txt)$/i.test(file.name)) { toast('Use an .xlsx, .xls or .csv file.'); return; }
    const isText = /\.(csv|txt)$/i.test(file.name);
    (isText ? file.text() : file.arrayBuffer()).then(data => {
      try { readWorkbook(file.name, data, isText); toast(`Loaded ${file.name}`); }
      catch (e) { toast(`Couldn't read ${file.name}`); console.error(e); }
    }).catch(() => toast(`Couldn't read ${file.name}`));
  }

  function bind() {
    const drop = $('drop'), input = $('file');
    input.addEventListener('change', e => { readFile(e.target.files[0]); e.target.value = ''; });
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); readFile(e.dataTransfer.files[0]); });
    $('sheet').addEventListener('change', e => useSheet(e.target.value));
    document.addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.field) { S.file.map[t.dataset.field] = +t.value; reload(); return; }
      if (t.dataset.uid) { S.overrides[t.dataset.uid] = t.value; recompute(); toast(t.value ? `Moved to ${t.value}` : 'Set to unassigned'); }
    });
    document.addEventListener('click', e => { const b = e.target.closest('[data-reset]'); if (b) { delete S.overrides[b.dataset.reset]; recompute(); } });
    $('sample').addEventListener('click', () => { readWorkbook('poe_list_sample.csv', SAMPLE, true); toast('Sample list loaded'); });
    $('clear').addEventListener('click', () => { S.book = null; S.file = null; S.overrides = {}; buildRecords(); S.result = null; render(); });
    $('useLimit').addEventListener('change', e => { S.settings.useLimit = e.target.checked; $('limit').disabled = !e.target.checked; recompute(); });
    $('limit').addEventListener('input', e => { const v = num(e.target.value); if (v >= 1 && v <= 100) { S.settings.limit = v; recompute(); } });
    $('basis').addEventListener('change', e => { S.settings.basis = e.target.value; recompute(); });
    $('strategy').addEventListener('change', e => { S.settings.strategy = e.target.value; recompute(); });
    $('group').addEventListener('change', e => { S.settings.group = e.target.checked; recompute(); });
    $('rerun').addEventListener('click', () => { recompute(); toast('Re-assigned (manual choices kept)'); });
    $('clearOv').addEventListener('click', () => { S.overrides = {}; recompute(); toast('Manual choices cleared'); });
    $('q').addEventListener('input', e => { S.filter.q = e.target.value; render(); });
    $('fstatus').addEventListener('change', e => { S.filter.status = e.target.value; render(); });
    $('dlXlsx').addEventListener('click', saveXlsx);
    $('dlAll').addEventListener('click', () => saveCsv(`poe_assignments_${stamp()}.csv`, assignmentsData()));
    $('dlUn').addEventListener('click', () => saveCsv(`poe_unassigned_${stamp()}.csv`, unassignedData()));
    $('dlSum').addEventListener('click', () => saveCsv(`poe_pse_summary_${stamp()}.csv`, summaryData()));
  }

  if (!window.XLSX) {
    $('empty').innerHTML = '<p class="bad-t">The spreadsheet reader (SheetJS) did not load. Check your internet connection, or see the README to bundle it locally.</p>';
    return;
  }
  bind();
  render();
  window.PoEAssigner = { S, parseStd, STD, recompute };   // for testing in the console
})();
