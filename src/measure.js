// Mesures sur plan : échelle, calculs (longueur, surface, angle, cercle), formatage, primitives de dessin, lignes CSV.
// Pur (ni DOM ni Electron). Les primitives ont le même format que Shapes.primitives : aperçu et enregistrement les parcourent à l'identique.
//
// Types d'objets (champ `type`), tous à points PDF (y vers le haut) :
//   'm-dist'   points [A,B]                     showDelta (décomposition ΔX / ΔY)
//   'm-poly'   points [P0..Pn]                  showSegments (longueur de chaque segment)
//   'm-area'   points [P0..Pn] (polygone fermé) holes: [[P…], …] (zones soustraites)
//   'm-angle'  points [A,B,C]                   angle en B
//   'm-dim'    points [A,B], offset (pt)        cote : traits d'attache, flèches, valeur au-dessus du trait
//   'm-circle' points [P1,P2,P3]                rayon / diamètre du cercle passant par les 3 points
// Champs communs : color, width, size (texte), label (libellé libre), lockedText (valeur figée) | null.
// Contexte d'affichage ctx = { scales: { [pageIndex]: { mmPerPt, source, ratio } }, unit: 'mm'|'cm'|'m', precision: 0..3, blocs?: [{ id, scale }] }.
// Échelle d'un objet (contrat § 4) : o.scale, puis l'échelle du bloc o.blocId, puis celle de la page, sinon papier (« * »).
// Échelle PROPRE (o.scale) des mesures à longueur (SCALED : pas l'angle) : figée à la pose (scaleAtPose) et, pour les mesures qui
// suivaient la page ou le bloc, au changement d'échelle de la page (freezeForPages) ou du bloc (freezeForBloc) : un plan à plusieurs
// échelles garde ses valeurs. Les mesures sans aucune échelle (« * ») prennent la nouvelle.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./dimension.js'));
  else root.Measure = factory(root.Dimension);
})(typeof self !== 'undefined' ? self : this, function (Dimension) {
  'use strict';

  const MM_PER_PT = 25.4 / 72; // 1 pt = 1/72 pouce = 0,3528 mm
  const TYPES = ['m-dist', 'm-poly', 'm-area', 'm-angle', 'm-dim', 'm-circle'];
  const LABELS = { 'm-dist': 'Distance', 'm-poly': 'Polyligne', 'm-area': 'Surface', 'm-angle': 'Angle', 'm-dim': 'Cote', 'm-circle': 'Cercle' };
  const PRESETS = [5, 10, 20, 50, 100, 200, 500];
  const isMeasure = (o) => !!o && TYPES.includes(o.type);

  // ------------------------------------------------------------------ échelle et unités (toujours calculées depuis le millimètre : pas de dérive)
  const toMm = (v, unit) => (unit === 'mm' ? v : unit === 'cm' ? v * 10 : v * 1000);
  const fromMm = (mm, unit) => (unit === 'mm' ? mm : unit === 'cm' ? mm / 10 : mm / 1000);
  const areaDiv = (unit) => (unit === 'mm' ? 1 : unit === 'cm' ? 100 : 1e6); // mm² → unité²

  const scaleFromRatio = (n) => ({ mmPerPt: n * MM_PER_PT, source: 'ratio', ratio: n });
  function scaleFromTwoPoints(distPt, realLength, unit) {
    if (!(distPt > 0) || !(realLength > 0)) return null;
    return { mmPerPt: toMm(realLength, unit) / distPt, source: 'calibration', ratio: null }; // « calibration » (contrat ifcplans) ; anciens états : 'points', même sens
  }
  const ratioOf = (s) => s.mmPerPt / MM_PER_PT;

  function fmtNum(x, p) {
    const k = Math.pow(10, p);
    let r = Math.round(x * k) / k;
    if (Object.is(r, -0) || r === 0) r = 0;
    return r.toFixed(p).replace('.', ',');
  }
  function scaleLabel(s) {
    if (!s) return 'non définie';
    if (s.source === 'ratio') return '1:' + fmtNum(s.ratio, Number.isInteger(s.ratio) ? 0 : 1);
    return '≈ 1:' + fmtNum(ratioOf(s), 1);
  }
  const fmtLen = (mm, unit, p) => `${fmtNum(fromMm(mm, unit), p)} ${unit}`;
  const fmtArea = (mm2, unit, p) => `${fmtNum(mm2 / areaDiv(unit), p)} ${unit}²`;

  // ------------------------------------------------------------------ géométrie
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const polyLen = (pts) => { let s = 0; for (let i = 0; i < pts.length - 1; i++) s += dist(pts[i], pts[i + 1]); return s; };
  const perimeter = (pts) => (pts.length < 2 ? 0 : polyLen(pts) + dist(pts[pts.length - 1], pts[0]));
  function signedArea(pts) { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
  const area = (pts) => Math.abs(signedArea(pts));
  function centroid(pts) {
    const a = signedArea(pts);
    if (Math.abs(a) < 1e-9) return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
    let x = 0, y = 0;
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; const f = p[0] * q[1] - q[0] * p[1]; x += (p[0] + q[0]) * f; y += (p[1] + q[1]) * f; }
    return [x / (6 * a), y / (6 * a)];
  }
  // Angle en degrés (0..180) au sommet b entre les demi-droites b→a et b→c.
  function angleDeg(a, b, c) {
    const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]];
    const lu = Math.hypot(...u), lv = Math.hypot(...v);
    if (!lu || !lv) return 0;
    return (Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (lu * lv)))) * 180) / Math.PI;
  }
  // Cercle passant par 3 points : { cx, cy, r } ou null (points alignés).
  function circumcircle(a, b, c) {
    const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
    if (Math.abs(d) < 1e-9) return null;
    const a2 = a[0] * a[0] + a[1] * a[1], b2 = b[0] * b[0] + b[1] * b[1], c2 = c[0] * c[0] + c[1] * c[1];
    const cx = (a2 * (b[1] - c[1]) + b2 * (c[1] - a[1]) + c2 * (a[1] - b[1])) / d;
    const cy = (a2 * (c[0] - b[0]) + b2 * (a[0] - c[0]) + c2 * (b[0] - a[0])) / d;
    return { cx, cy, r: Math.hypot(a[0] - cx, a[1] - cy) };
  }
  // Surface nette d'un polygone avec zones soustraites (trous supposés à l'intérieur).
  const netArea = (o) => Math.max(0, area(o.points) - (o.holes || []).reduce((s, h) => s + area(h), 0));

  // ------------------------------------------------------------------ valeurs et libellés
  const dflt = (ctx) => ({ scales: (ctx && ctx.scales) || {}, unit: (ctx && ctx.unit) || 'm', precision: ctx && ctx.precision !== undefined ? ctx.precision : 2 });
  const validScale = (s) => (s && typeof s === 'object' && Number.isFinite(s.mmPerPt) && s.mmPerPt > 0 ? s : null);
  function scaleFor(o, ctx) {
    if (validScale(o.scale)) return o.scale;
    if (o.blocId && ctx && Array.isArray(ctx.blocs)) { const b = ctx.blocs.find((x) => x.id === o.blocId); if (b && validScale(b.scale)) return b.scale; }
    return dflt(ctx).scales[o.page] || null;
  }
  const SCALED = ['m-dist', 'm-poly', 'm-area', 'm-dim', 'm-circle'];
  const copyScale = (s) => JSON.parse(JSON.stringify(s));
  const blocScaleOf = (o, blocs) => { const b = o.blocId && Array.isArray(blocs) ? blocs.find((x) => x.id === o.blocId) : null; return b ? validScale(b.scale) : null; };
  // À la pose : copie de l'échelle effective (bloc, sinon page) de l'objet ; null sans échelle (la mesure reste « * »). L'objet n'a pas
  // encore d'échelle propre (o.scale ignoré).
  function scaleAtPose(o, ctx) {
    if (!SCALED.includes(o.type)) return null;
    const s = scaleFor(Object.assign({}, o, { scale: null }), ctx);
    return s ? copyScale(s) : null;
  }
  // Avant de changer l'échelle des pages `pages` (scale = nouvelle échelle, null = suppression) : mesures de ces pages qui suivaient la
  // page (ni échelle propre, ni bloc à échelle) alors qu'elle avait une échelle → [{ id, scale: copie de l'ancienne }].
  function freezeForPages(edits, ctx, pages, scale) {
    const scales = (ctx && ctx.scales) || {};
    const out = [];
    for (const e of edits || []) {
      if (!SCALED.includes(e.type) || !pages.includes(e.page) || validScale(e.scale) || blocScaleOf(e, ctx && ctx.blocs)) continue;
      const old = validScale(scales[e.page]);
      if (old && JSON.stringify(old) !== JSON.stringify(scale || null)) out.push({ id: e.id, scale: copyScale(old) });
    }
    return out;
  }
  // Avant de changer l'échelle du bloc `bloc` (scale = nouvelle échelle, null = suppression) : mesures rattachées sans échelle propre,
  // si le bloc AVAIT une échelle → [{ id, scale: copie de l'ancienne échelle du bloc }]. Bloc sans échelle : elles suivaient la page et
  // prennent la nouvelle échelle du bloc.
  function freezeForBloc(edits, bloc, scale) {
    const old = bloc && validScale(bloc.scale);
    if (!old || JSON.stringify(old) === JSON.stringify(scale || null)) return [];
    return (edits || []).filter((e) => SCALED.includes(e.type) && e.blocId === bloc.id && e.page === bloc.page && !validScale(e.scale)).map((e) => ({ id: e.id, scale: copyScale(old) }));
  }
  // Changement d'échelle sur l'état d = { edits, measure: { scales }, blocs }, EN PLACE : target { pages: [indices] } ou { blocId } ;
  // scale null = suppression. Les mesures à figer le sont d'abord (freezeForPages / freezeForBloc). Renvoie le nombre de mesures figées.
  // À appeler dans UNE étape d'historique (DocModel.commit) : Annuler rétablit l'échelle ET les mesures.
  function applyScaleChange(d, target, scale) {
    const sc = scale ? copyScale(scale) : null;
    const tb = target.blocId ? (d.blocs || []).find((b) => b.id === target.blocId) : null;
    if (target.blocId && !tb) return 0;
    const pages = target.pages || [];
    const frozen = tb ? freezeForBloc(d.edits, tb, sc) : freezeForPages(d.edits, Object.assign({}, d.measure, { blocs: d.blocs || [] }), pages, sc);
    const byId = new Map(frozen.map((f) => [f.id, f.scale]));
    for (const e of d.edits) if (byId.has(e.id)) e.scale = byId.get(e.id);
    if (tb) d.blocs = d.blocs.map((b) => { if (b.id !== tb.id) return b; const x = Object.assign({}, b); if (sc) x.scale = sc; else delete x.scale; return x; });
    else { const scales = Object.assign({}, d.measure.scales); for (const p of pages) { if (sc) scales[p] = copyScale(sc); else delete scales[p]; } d.measure.scales = scales; }
    return frozen.length;
  }

  // Texte forcé : textOverride (cote v2), sinon lockedText (v1) ; chaîne vide = valeur calculée.
  const forcedText = (o) => (typeof o.textOverride === 'string' && o.textOverride !== '' ? o.textOverride : o.lockedText || null);

  // Valeurs de l'objet en unités réelles (mm / mm² / degrés), avec l'échelle de sa page.
  function valuesOf(o, ctx) {
    const s = scaleFor(o, ctx);
    const k = s ? s.mmPerPt : MM_PER_PT;
    const pts = o.points || [];
    const v = { calibrated: !!s, k };
    if (o.type === 'm-dim') { v.length = Dimension.geometry(o).len * k; v.dx = Math.abs(pts[1][0] - pts[0][0]) * k; v.dy = Math.abs(pts[1][1] - pts[0][1]) * k; }
    else if (o.type === 'm-dist') { v.length = dist(pts[0], pts[1]) * k; v.dx = Math.abs(pts[1][0] - pts[0][0]) * k; v.dy = Math.abs(pts[1][1] - pts[0][1]) * k; }
    else if (o.type === 'm-poly') { v.length = polyLen(pts) * k; v.segments = pts.slice(1).map((p, i) => dist(pts[i], p) * k); }
    else if (o.type === 'm-area') {
      v.area = netArea(o) * k * k;
      v.perimeter = (perimeter(pts) + (o.holes || []).reduce((t, h) => t + perimeter(h), 0)) * k;
    } else if (o.type === 'm-angle') v.angle = angleDeg(pts[0], pts[1], pts[2]);
    else if (o.type === 'm-circle') { const c = circumcircle(pts[0], pts[1], pts[2]); v.radius = c ? c.r * k : 0; v.diameter = v.radius * 2; }
    return v;
  }

  // Texte principal affiché (« 5,00 m », « S = 40,00 m² · P = 28,00 m », « 90° »…).
  function describe(o, ctx) {
    const c = dflt(ctx);
    const v = valuesOf(o, ctx);
    let t;
    const locked = forcedText(o);
    if (locked) t = locked; // valeur verrouillée / texte forcé : ne suit plus l'échelle
    else if (o.type === 'm-dist' || o.type === 'm-poly' || o.type === 'm-dim') t = fmtLen(v.length, c.unit, c.precision);
    else if (o.type === 'm-area') t = `S = ${fmtArea(v.area, c.unit, c.precision)} · P = ${fmtLen(v.perimeter, c.unit, c.precision)}`;
    else if (o.type === 'm-angle') t = `${fmtNum(v.angle, Math.min(c.precision, 2))}°`;
    else if (o.type === 'm-circle') t = `Ø ${fmtLen(v.diameter, c.unit, c.precision)} · R ${fmtLen(v.radius, c.unit, c.precision)}`;
    else t = '';
    if (!v.calibrated && o.type !== 'm-angle' && !locked) t += ' *'; // * = échelle non définie (papier, 1:1)
    return o.label ? `${o.label} : ${t}` : t;
  }

  // Ligne de tableau / CSV : valeur numérique dans l'unité d'affichage.
  function rowOf(o, ctx) {
    const c = dflt(ctx);
    const v = valuesOf(o, ctx);
    let value = 0, unit = c.unit, kind = 'len';
    if (o.type === 'm-area') { value = v.area / areaDiv(c.unit); unit = c.unit + '²'; kind = 'area'; }
    else if (o.type === 'm-angle') { value = v.angle; unit = '°'; kind = 'angle'; }
    else if (o.type === 'm-circle') { value = v.diameter && fromMm(v.diameter, c.unit); }
    else value = fromMm(v.length, c.unit);
    const locked = forcedText(o);
    if (locked) { const m = /([\d.,]+)/.exec(locked.replace(/\s/g, '')); if (m) value = parseFloat(m[1].replace(',', '.')); }
    return { id: o.id, page: o.page + 1, type: LABELS[o.type], typeId: o.type, name: o.label || '', value, unit, kind, calibrated: v.calibrated, locked: !!locked };
  }

  function totalsByType(rows) {
    const t = {};
    for (const r of rows) { const e = t[r.typeId] || (t[r.typeId] = { type: r.type, count: 0, total: 0, unit: r.unit, kind: r.kind }); e.count++; e.total += r.value; }
    return Object.values(t);
  }

  // ------------------------------------------------------------------ CSV (Excel français : « ; », virgule décimale, UTF-8 avec BOM)
  const CSV_BOM = '﻿';
  const csvCell = (s) => { const x = String(s); return /[;"\r\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
  function toCsv(rows, precision) {
    const p = precision === undefined ? 2 : precision;
    const lines = [['Page', 'Type', 'Libellé', 'Valeur', 'Unité'].join(';')];
    for (const r of rows) lines.push([r.page, r.type, r.name, fmtNum(r.value, r.kind === 'angle' ? Math.min(p, 2) : p), r.unit].map(csvCell).join(';'));
    return lines.join('\r\n') + '\r\n';
  }

  // ------------------------------------------------------------------ primitives de dessin (aperçu = enregistrement)
  const poly = (pts, closed) => { const s = pts.map((p, i) => [i ? 'L' : 'M', p[0], p[1]]); if (closed) s.push(['Z']); return s; };
  const FONT = 'Helvetica';

  function arrowTri(tip, dir, L) {
    const nx = -dir[1], ny = dir[0], bx = tip[0] - dir[0] * L, by = tip[1] - dir[1] * L, w = L * 0.35;
    return poly([tip, [bx + nx * w, by + ny * w], [bx - nx * w, by - ny * w]], true);
  }

  // Angle de lecture (radians, repère PDF) d'un texte posé le long de la direction `ang` sur une page affichée avec la rotation `rot` (degrés,
  // sens horaire comme /Rotate : /Rotate du PDF + rotation de l'onglet Pages ; PAS la rotation de la vue seule, qui n'est pas écrite). Sur la page
  // affichée, l'angle vaut ang − rot ; il est ramené dans ]−90°, 90°] (comme dans AutoCAD) : jamais à l'envers, vertical = lu de bas en haut.
  function readableAngle(ang, rot) {
    const r = ((rot || 0) * Math.PI) / 180;
    let d = Math.atan2(Math.sin(ang - r), Math.cos(ang - r)); // ]−π, π]
    if (d > Math.PI / 2 + 1e-9) d -= Math.PI; else if (d <= -Math.PI / 2 + 1e-9) d += Math.PI;
    return d + r;
  }

  // Texte centré en `center` (puis décalé de opts.lift vers le HAUT du texte lisible), le long de `ang` (radians, repère PDF), lisible sur la page
  // affichée (opts.rot, voir readableAngle) ; fond blanc translucide sauf opts.bg === false.
  function labelPrims(out, center, ang, text, size, color, measure, opts) {
    if (!text) return;
    const a = readableAngle(ang, opts && opts.rot);
    const w = measure(FONT, text, size);
    const cs = Math.cos(a), sn = Math.sin(a);
    const lift = (opts && opts.lift) || 0;
    const c0 = [center[0] - sn * lift, center[1] + cs * lift];
    const R = (x, y) => [c0[0] + x * cs - y * sn, c0[1] + x * sn + y * cs];
    const hw = w / 2 + size * 0.3, hh = size * 0.62;
    if (!opts || opts.bg !== false) out.push({ kind: 'path', segs: poly([R(-hw, -hh), R(hw, -hh), R(hw, hh), R(-hw, hh)], true), fill: { color: [1, 1, 1], opacity: 0.85 }, stroke: null, blend: null });
    const p = R(-w / 2, -size * 0.36);
    out.push({ kind: 'text', text, x: p[0], y: p[1], size, fontName: FONT, color, rot: (a * 180) / Math.PI, opacity: 1 });
  }

  // Cote : géométrie (src/dimension.js) + position du texte (centre, angle de la ligne en radians, repère PDF). Position par défaut :
  // milieu de la ligne de cote, décalé de 0,85 × corps du côté opposé à p1-p2 (contrat § 5) ; cote v1 (sans orientation) ou v1 migrée
  // (textAnchor 'above') : au-dessus de la ligne dans le sens de lecture (rendu 1.0.2). textOffset s'ajoute dans les deux cas.
  function dimLayout(o, rot, size) {
    const g = Dimension.geometry(o);
    const sz = size || o.size || 10;
    const mid = [(g.A2[0] + g.B2[0]) / 2, (g.A2[1] + g.B2[1]) / 2];
    const angle = Math.atan2(g.d[1], g.d[0]);
    let c;
    if (!o.orientation || o.textAnchor === 'above') { const ra = readableAngle(angle, rot); c = [mid[0] - Math.sin(ra) * 0.85 * sz, mid[1] + Math.cos(ra) * 0.85 * sz]; }
    else { const s = g.off < 0 ? -1 : 1; c = [mid[0] + g.n[0] * s * 0.85 * sz, mid[1] + g.n[1] * s * 0.85 * sz]; }
    const t = Array.isArray(o.textOffset) ? o.textOffset : [0, 0];
    return { g, mid, angle, base: c.slice(), center: [c[0] + (+t[0] || 0), c[1] + (+t[1] || 0)] };
  }

  // rot : rotation de la page AFFICHÉE en degrés (/Rotate + onglet Pages, sens horaire) : textes lisibles et étiquettes « horizontales » droites
  // à l'écran comme dans le PDF écrit (aperçu et écriture passent la même valeur, voir Shapes.primitives et pdf-edit).
  function primitives(o, measure, ctx, rot) {
    const pts = o.points || [];
    const R0 = ((((rot || 0) % 360) + 360) % 360);
    const H = (R0 * Math.PI) / 180; // direction « horizontale à l'écran », en radians dans le repère PDF
    const label = (center, a, txt, sz, opts) => labelPrims(out, center, a, txt, sz, color, measure, Object.assign({ rot: R0 }, opts));
    const color = o.color || [0, 0.45, 0.8];
    const width = o.width || 1.2;
    const size = o.size || 10;
    const c = dflt(ctx);
    const stroke = (dash) => ({ color, width, opacity: 1, dash: dash || null });
    const line = (segs, dash) => ({ kind: 'path', segs, fill: null, stroke: stroke(dash), blend: null });
    const out = [];
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
    const text = describe(o, ctx);
    const v = valuesOf(o, ctx);

    if (o.type === 'm-dist') {
      if (pts.length < 2) return out;
      const [A, B] = pts;
      const a = ang(A, B), nx = -Math.sin(a), ny = Math.cos(a), t = 4;
      out.push(line(poly([A, B])));
      out.push(line(poly([[A[0] + nx * t, A[1] + ny * t], [A[0] - nx * t, A[1] - ny * t]])));
      out.push(line(poly([[B[0] + nx * t, B[1] + ny * t], [B[0] - nx * t, B[1] - ny * t]])));
      if (o.showDelta && Math.abs(B[0] - A[0]) > 1e-6 && Math.abs(B[1] - A[1]) > 1e-6) {
        // dX = horizontale, dY = verticale de la page AFFICHÉE (page pivotée de 90 / 270° : x et y du PDF échangés)
        const swap = R0 % 180 !== 0;
        const K = swap ? [A[0], B[1]] : [B[0], A[1]];
        out.push(line(poly([A, K, B]), [3, 2]));
        label(mid(A, K), H, 'dX ' + fmtLen(swap ? v.dy : v.dx, c.unit, c.precision), size * 0.85);
        label(mid(K, B), H + Math.PI / 2, 'dY ' + fmtLen(swap ? v.dx : v.dy, c.unit, c.precision), size * 0.85);
      }
      label(mid(A, B), a, text, size);
    } else if (o.type === 'm-poly') {
      if (pts.length < 2) return out;
      out.push(line(poly(pts)));
      for (const p of pts) out.push(line(poly([[p[0] - 2, p[1]], [p[0] + 2, p[1]]])));
      if (o.showSegments) pts.slice(1).forEach((p, i) => label(mid(pts[i], p), ang(pts[i], p), fmtLen(v.segments[i], c.unit, c.precision), size * 0.8));
      // valeur totale au milieu du plus long segment
      let bi = 0, bl = -1;
      pts.slice(1).forEach((p, i) => { const l = dist(pts[i], p); if (l > bl) { bl = l; bi = i; } });
      const c0 = mid(pts[bi], pts[bi + 1]);
      const a0 = ang(pts[bi], pts[bi + 1]);
      const off = o.showSegments ? size * 1.5 : 0;
      label(c0, a0, text, size, { lift: off }); // au-dessus des longueurs des segments (côté haut du texte lisible)
    } else if (o.type === 'm-area') {
      if (pts.length < 3) { if (pts.length === 2) out.push(line(poly(pts))); return out; }
      const rings = [pts, ...(o.holes || [])];
      const segs = [];
      rings.forEach((r, i) => {
        const outerCCW = signedArea(pts) > 0;
        const wantCCW = i === 0 ? outerCCW : !outerCCW; // trous en sens inverse : « troués » à la surface (règle non nulle)
        const rr = (signedArea(r) > 0) === wantCCW ? r : r.slice().reverse();
        segs.push(...poly(rr, true));
      });
      out.push({ kind: 'path', segs, fill: { color, opacity: 0.16 }, stroke: stroke(), blend: null });
      label(centroid(pts), H, text, size);
    } else if (o.type === 'm-angle') {
      if (pts.length < 3) { if (pts.length === 2) out.push(line(poly(pts))); return out; }
      const [A, B, C] = pts;
      out.push(line(poly([A, B, C])));
      const a1 = ang(B, A), a2 = ang(B, C);
      let d = a2 - a1;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      const r = Math.max(6, Math.min(28, 0.4 * Math.min(dist(B, A), dist(B, C))));
      const arc = [];
      for (let i = 0; i <= 24; i++) { const t = a1 + (d * i) / 24; arc.push([B[0] + r * Math.cos(t), B[1] + r * Math.sin(t)]); }
      out.push(line(poly(arc)));
      const tm = a1 + d / 2, rl = r + size * 1.6;
      label([B[0] + rl * Math.cos(tm), B[1] + rl * Math.sin(tm)], H, text, size);
    } else if (o.type === 'm-dim') {
      if (pts.length < 2) return out;
      const L0 = dimLayout(o, R0, size);
      const { g } = L0, { A2, B2, d: dd, n } = g;
      const sgn = g.off >= 0 ? 1 : -1;
      const fb = [n[0] * sgn, n[1] * sgn]; // décalage nul : attaches vers la normale
      const gap = Number.isFinite(o.extGap) ? o.extGap : 2, over = Number.isFinite(o.extOver) ? o.extOver : 4;
      for (const [P, Q] of [[g.p1, A2], [g.p2, B2]]) out.push(line(poly(Dimension.extLine(P, Q, gap, over, fb))));
      out.push(line(poly([A2, B2])));
      const L = Math.min(7, dist(A2, B2) / 3);
      const tick = o.tick === 'tick' || o.tick === 'dot' ? o.tick : 'arrow';
      for (const [T, s] of [[A2, -1], [B2, 1]]) {
        if (tick === 'arrow') out.push({ kind: 'path', segs: arrowTri(T, [dd[0] * s, dd[1] * s], L), fill: { color, opacity: 1 }, stroke: null, blend: null });
        else if (tick === 'tick') { // trait oblique à 45° (cote d'architecte)
          const u = [(dd[0] + n[0]) * Math.SQRT1_2, (dd[1] + n[1]) * Math.SQRT1_2], h = Math.max(2.5, L * 0.5);
          out.push({ kind: 'path', segs: poly([[T[0] - u[0] * h, T[1] - u[1] * h], [T[0] + u[0] * h, T[1] + u[1] * h]]), fill: null, stroke: { color, width: width * 1.6, opacity: 1, dash: null }, blend: null });
        } else { // point plein
          const r = Math.max(1, L * 0.22), K = 0.5522847498 * r, X = T[0], Y = T[1];
          out.push({ kind: 'path', segs: [['M', X + r, Y], ['C', X + r, Y + K, X + K, Y + r, X, Y + r], ['C', X - K, Y + r, X - r, Y + K, X - r, Y], ['C', X - r, Y - K, X - K, Y - r, X, Y - r], ['C', X + K, Y - r, X + r, Y - K, X + r, Y], ['Z']], fill: { color, opacity: 1 }, stroke: null, blend: null });
        }
      }
      label(L0.center, L0.angle, text, size, { bg: false });
    } else if (o.type === 'm-circle') {
      if (pts.length < 3) { for (const p of pts) out.push(line(poly([[p[0] - 3, p[1]], [p[0] + 3, p[1]]]))); return out; }
      const cc = circumcircle(pts[0], pts[1], pts[2]);
      if (!cc) { out.push(line(poly(pts))); return out; }
      const K = 0.5522847498 * cc.r, X = cc.cx, Y = cc.cy, r = cc.r;
      out.push(line([['M', X + r, Y], ['C', X + r, Y + K, X + K, Y + r, X, Y + r], ['C', X - K, Y + r, X - r, Y + K, X - r, Y], ['C', X - r, Y - K, X - K, Y - r, X, Y - r], ['C', X + K, Y - r, X + r, Y - K, X + r, Y], ['Z']]));
      out.push(line(poly([[X - 3, Y], [X + 3, Y]])));
      out.push(line(poly([[X, Y - 3], [X, Y + 3]])));
      out.push(line(poly([[X, Y], pts[0]]), [3, 2]));
      label([X + Math.sin(H) * size * 1.4, Y - Math.cos(H) * size * 1.4], H, text, size); // sous le centre, à l'écran
    }
    return out;
  }

  const defaultsFor = (type) => {
    const base = { color: [0, 0.45, 0.8], width: 1.2, size: 10, label: '', lockedText: null };
    if (type === 'm-dist') return Object.assign(base, { showDelta: false });
    if (type === 'm-poly') return Object.assign(base, { showSegments: false });
    if (type === 'm-dim') return Object.assign(base, { offset: Dimension.NEW_OFFSET, orientation: 'aligned', textOffset: [0, 0], tick: 'arrow', extGap: 2, extOver: 4 });
    if (type === 'm-area') return Object.assign(base, { holes: [] });
    return base;
  };

  return {
    MM_PER_PT, TYPES, LABELS, PRESETS, isMeasure, toMm, fromMm, scaleFromRatio, scaleFromTwoPoints, ratioOf, scaleLabel, fmtNum, fmtLen, fmtArea,
    dist, polyLen, perimeter, area, signedArea, centroid, angleDeg, circumcircle, netArea, valuesOf, describe, rowOf, totalsByType,
    CSV_BOM, toCsv, primitives, defaultsFor, readableAngle, scaleFor, forcedText, dimLayout,
    SCALED, validScale, scaleAtPose, freezeForPages, freezeForBloc, applyScaleChange,
  };
});
