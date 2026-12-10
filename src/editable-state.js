// Annotations « modifiables » (1.2.0) : état JSON versionné écrit dans le PDF à côté d'un flux de contenu DÉDIÉ (voir editable-pdf.js).
// Pur (ni DOM ni Electron). Le PDF reste lisible partout : les objets sont dessinés dans un flux ajouté à /Contents de chaque page
// (/OricalPDF BMC … EMC) ; l'état (objets, échelles, numérotation, empreinte SHA-256 de chaque flux) est un flux référencé par la clé
// /OricalPDF du catalogue. À la réouverture, le flux est retiré (la page redevient celle d'avant les annotations) et l'état restauré.
//
// Contenu de l'état (version 1) — UNIQUEMENT ce qui est écrit dans le PDF (jamais de mesure non incluse ni de zone de caviardage) :
//   { v: 1, app, pages: nombre de pages écrites, edits: [objets, page = indice de page écrite], nextId,
//     measure: { scales: { [indice]: mm/pt }, unit, precision }, numbering: [règles, ancres fromI / toI = indices de pages écrites],
//     streams: [{ i, hash, added: { Font: [clés], XObject: [clés], ExtGState: [clés] } }], images: { [imgId]: { mime, page, key } },
//     fields: [noms des champs de formulaire créés] }
// La liste de pages repart de l'identité à la réouverture : les opérations de pages faites avant l'enregistrement sont intégrées au PDF.
//
// Version 2 (contrat Orical PDF / ifcplans, docs/FORMAT_ECHANGE_ORICAL_IFCPLANS.md § 8) : mêmes champs + blocs (régions de dessin),
// retouches (null ou fichier de retouches embarqué). Pages des objets, des blocs et clés de measure.scales À PARTIR DE 1 ; streams[].i,
// images[].page et ancres de numérotation restent des indices (0). Cote (m-dim) : p1 / p2 + points, orientation, textOverride =
// lockedText, style (+ champs plats). EN MÉMOIRE (après parse), tout est ramené à la forme de travail : pages à partir de 0, cote =
// points + champs plats (voir src/dimension.js). Un état v1 est migré en mémoire (le fichier n'est réécrit qu'à l'enregistrement).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EditableState = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VERSION = 2;
  const KEY = 'OricalPDF'; // clé du catalogue → flux d'état
  const TYPE = 'OricalPDFState'; // /Type du flux d'état (dictionnaire de flux : jamais compressé dans un flux d'objets, donc repérable par octets)
  const TAG = 'OricalPDF'; // étiquette du contenu marqué (BMC) du flux dédié

  const clone = (o) => JSON.parse(JSON.stringify(o));
  const isMeasure = (e) => /^m-/.test(e.type);

  // Objets réellement écrits dans le PDF : ni zone de caviardage (jamais écrite), ni mesure si « inclure dans le PDF » est désactivé.
  function writable(edits, measure) {
    const noMeasures = !!(measure && measure.include === false);
    return (edits || []).filter((e) => e && e.type !== 'redact' && !(noMeasures && isMeasure(e)));
  }

  // Règles de numérotation : ancres par identifiant de page (fromU / toU) ↔ indices de pages écrites (fromI / toI).
  function numberingToIndex(rules, pages) {
    const idx = (u) => { if (u === null || u === undefined) return null; const i = pages.findIndex((p) => p.u === u); return i < 0 ? null : i; };
    return (rules || []).map((r) => { const o = clone(r); o.fromI = idx(r.fromU); o.toI = idx(r.toU); delete o.fromU; delete o.toU; return o; });
  }
  function numberingFromIndex(rules, pages) {
    const uid = (i) => (i === null || i === undefined || !pages[i] ? null : pages[i].u);
    return (rules || []).map((r) => { const o = clone(r); o.fromU = uid(r.fromI); o.toU = uid(r.toI); delete o.fromI; delete o.toI; return o; });
  }

  const num = (v, d) => (Number.isFinite(v) ? v : d);
  const isPt = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
  // Échelle écrite (contrat § 4) : source 'points' (avant le contrat) = 'calibration' ; unité toujours mm.
  function scaleOut(sc) {
    if (typeof sc === 'number') sc = { mmPerPt: sc, source: 'calibration' }; // très anciens états : mm/pt seul
    if (!sc || typeof sc !== 'object' || !(sc.mmPerPt > 0)) return null;
    const o = { mmPerPt: sc.mmPerPt, source: sc.source === 'points' ? 'calibration' : (['ratio', 'calibration', 'bloc', 'page'].includes(sc.source) ? sc.source : 'calibration'), unit: 'mm' };
    if (Number.isFinite(sc.ratio) && sc.ratio > 0) o.ratio = sc.ratio;
    return o;
  }
  // Texte forcé d'une cote : textOverride prime s'il est présent (null compris), sinon lockedText ; chaîne vide = aucun.
  function forcedOf(e) {
    const t = Object.prototype.hasOwnProperty.call(e, 'textOverride') ? e.textOverride : e.lockedText;
    return typeof t === 'string' && t.trim() !== '' ? t : null;
  }

  // Cote, mémoire → v2 : une cote jamais migrée (orientation absente : objet v1) garde son rendu (alignée, texte « au-dessus »).
  function dimOut(e) {
    const o = clone(e);
    if (!['horizontal', 'vertical', 'aligned'].includes(o.orientation)) { o.orientation = 'aligned'; o.textAnchor = 'above'; }
    o.offset = num(o.offset, 20);
    o.p1 = o.points[0].slice(); o.p2 = o.points[1].slice(); o.points = [o.p1.slice(), o.p2.slice()];
    const t = forcedOf(o); o.textOverride = t; o.lockedText = t;
    o.textOffset = isPt(o.textOffset) ? o.textOffset : [0, 0];
    o.size = num(o.size, 10); o.width = num(o.width, 1.2); o.color = Array.isArray(o.color) ? o.color : [0, 0.45, 0.8];
    o.style = { size: o.size, color: o.color, width: o.width, tick: ['arrow', 'tick', 'dot'].includes(o.tick) ? o.tick : 'arrow', extGap: num(o.extGap, 2), extOver: num(o.extOver, 4) };
    if (o.scale !== undefined) o.scale = scaleOut(o.scale);
    return o;
  }
  // Cote, v2 → mémoire : p1 / p2 et style.* priment ; textOverride prime sur lockedText.
  function dimIn(e) {
    const o = clone(e);
    if (isPt(o.p1) && isPt(o.p2)) o.points = [o.p1.slice(), o.p2.slice()];
    delete o.p1; delete o.p2;
    const st = o.style && typeof o.style === 'object' ? o.style : {};
    for (const k of ['size', 'color', 'width', 'tick', 'extGap', 'extOver']) if (st[k] !== undefined && st[k] !== null) o[k] = st[k];
    delete o.style;
    const t = forcedOf(o); o.lockedText = t; if (t === null) delete o.textOverride; else o.textOverride = t; // mémoire : textOverride seulement s'il y a un texte
    if (!isPt(o.textOffset)) o.textOffset = [0, 0];
    if (!['horizontal', 'vertical', 'aligned'].includes(o.orientation)) o.orientation = 'aligned';
    o.offset = num(o.offset, 12);
    return o;
  }
  // Cote v1 → mémoire (migration § 8) : rendu identique (alignée, ou horizontale / verticale si elle l'est exactement ; texte au-dessus de
  // la ligne pour le lecteur), texte figé recopié, échelle de la page.
  function dimFromV1(e) {
    const o = clone(e);
    const [a, b] = o.points;
    o.orientation = Math.abs(a[1] - b[1]) < 1e-9 && Math.abs(a[0] - b[0]) > 1e-9 ? 'horizontal' : Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) > 1e-9 ? 'vertical' : 'aligned';
    o.textAnchor = 'above';
    o.offset = num(o.offset, 20);
    o.textOffset = [0, 0];
    const t = forcedOf(o); o.lockedText = t; if (t !== null) o.textOverride = t;
    return o;
  }
  // Échelle lue → mémoire : { mmPerPt, source, ratio } (unité implicite : mm).
  function scaleIn(sc) {
    const o = scaleOut(sc);
    return o ? { mmPerPt: o.mmPerPt, source: o.source, ratio: Number.isFinite(o.ratio) ? o.ratio : null } : null;
  }
  // Position verrouillée : `locked: true` seulement (toute autre valeur = absent, donc déverrouillé). Un ancien Orical l'ignore.
  const lockOut = (x) => { if (x.locked !== true) delete x.locked; return x; };
  const isDim = (e) => e && e.type === 'm-dim' && Array.isArray(e.points) && e.points.length >= 2 && isPt(e.points[0]) && isPt(e.points[1]);

  // État à écrire (v2) : edits = objets écrits (déjà filtrés, pages à partir de 0 en mémoire), pages = nombre de pages écrites,
  // blocs (pages à partir de 0 en mémoire), retouches (null ou objet du fichier de retouches).
  function build(o) {
    const m = o.measure || {};
    const scales = {};
    for (const [k, sc] of Object.entries(m.scales || {})) { const s2 = scaleOut(sc); if (s2 && Number.isInteger(+k)) scales[String(+k + 1)] = s2; }
    const edits = (o.edits || []).map((e) => { const x = lockOut(isDim(e) ? dimOut(e) : clone(e)); x.page = e.page + 1; return x; });
    const blocs = (o.blocs || []).map((b) => { const x = clone(b); x.page = b.page + 1; if (x.scale !== undefined) x.scale = scaleOut(x.scale); return x; });
    return {
      v: VERSION, app: 'Orical PDF', pages: o.pages, edits, blocs, nextId: o.nextId || 1 + Math.max(0, ...(o.edits || []).map((e) => e.id || 0)),
      measure: { scales, unit: m.unit || 'm', precision: m.precision === undefined ? 2 : m.precision },
      numbering: clone(o.numbering || []), streams: o.streams || [], images: o.images || {}, fields: o.fields || [],
      retouches: o.retouches ? clone(o.retouches) : null,
    };
  }
  const serialize = (state) => JSON.stringify(state);

  // Lecture : { ok: true, state } ou { ok: false, reason: 'version' | 'corrompu' }.
  function parse(text) {
    let s;
    try { s = JSON.parse(text); } catch { return { ok: false, reason: 'corrompu' }; }
    if (!s || typeof s !== 'object' || !Number.isInteger(s.v)) return { ok: false, reason: 'corrompu' };
    if (s.v > VERSION) return { ok: false, reason: 'version' };
    return migrate(s);
  }
  // Validation de la forme puis passage à la forme de travail (pages à partir de 0, cotes en points + champs plats) ; v1 migré (§ 8).
  function migrate(s) {
    if (s.v !== 1 && s.v !== 2) return { ok: false, reason: 'version' };
    const base = s.v === 2 ? 1 : 0; // première page des objets / blocs / échelles
    const okArr = (a) => Array.isArray(a);
    const pageOk = (p) => Number.isInteger(p) && p >= base && p < s.pages + base;
    if (!Number.isInteger(s.pages) || s.pages < 1 || !okArr(s.edits) || !okArr(s.streams) || !okArr(s.numbering) || !okArr(s.fields || [])
      || !s.measure || typeof s.measure !== 'object' || typeof (s.images || {}) !== 'object'
      || s.streams.some((r) => !Number.isInteger(r.i) || r.i < 0 || r.i >= s.pages || !/^[0-9a-f]{64}$/.test(r.hash || ''))
      || s.edits.some((e) => !e || typeof e.type !== 'string' || !pageOk(e.page))) return { ok: false, reason: 'corrompu' };
    const blocs = s.v === 2 ? s.blocs || [] : [];
    if (!okArr(blocs) || blocs.some((b) => !b || typeof b.id !== 'string' || !b.id || !pageOk(b.page) || !Array.isArray(b.bbox) || b.bbox.length !== 4 || !b.bbox.every(Number.isFinite))
      || new Set(blocs.map((b) => b.id)).size !== blocs.length) return { ok: false, reason: 'corrompu' };
    const out = Object.assign({}, s, { v: VERSION, from: s.v });
    const scales = {};
    for (const [k, sc] of Object.entries(s.measure.scales || {})) {
      const i = +k - base;
      if (!Number.isInteger(i) || i < 0 || i >= s.pages) continue; // clé hors des pages : ignorée
      const v = s.v === 2 ? scaleIn(sc) : (typeof sc === 'number' ? scaleIn(sc) : sc); // v1 : tel quel (source 'points' comprise)
      if (v) scales[i] = v;
    }
    out.measure = Object.assign({}, s.measure, { scales });
    out.edits = s.edits.map((e) => {
      let x = Object.assign({}, e, { page: e.page - base });
      if (isDim(x) || (s.v === 2 && x.type === 'm-dim' && isPt(x.p1) && isPt(x.p2))) x = s.v === 2 ? dimIn(x) : dimFromV1(x);
      return lockOut(x);
    });
    out.blocs = blocs.map((b) => { const x = Object.assign(clone(b), { page: b.page - base }); if (x.scale) x.scale = scaleIn(x.scale); return x; });
    out.retouches = s.v === 2 && s.retouches && typeof s.retouches === 'object' ? s.retouches : null;
    return { ok: true, state: out };
  }

  // Le fichier contient-il un état ? Recherche des octets « /OricalPDFState » (dictionnaire d'un flux : en clair, même chiffré ou avec flux
  // d'objets). Coût : une recherche d'octets ; un PDF ordinaire n'est pas analysé.
  const NEEDLE = '/' + TYPE;
  function detect(bytes) {
    if (!bytes || !bytes.length) return false;
    const n = NEEDLE.length, c0 = NEEDLE.charCodeAt(0);
    let i = bytes.indexOf(c0);
    while (i >= 0 && i <= bytes.length - n) {
      let k = 1;
      while (k < n && bytes[i + k] === NEEDLE.charCodeAt(k)) k++;
      if (k === n) return true;
      i = bytes.indexOf(c0, i + 1);
    }
    return false;
  }

  // Messages de repli (le fichier s'ouvre comme un PDF normal, annotations figées).
  const REASONS = {
    version: 'il a été enregistré par une version plus récente d’Orical PDF',
    corrompu: 'les informations de modification sont illisibles',
    pages: 'le nombre de pages a changé depuis l\'enregistrement (fichier modifié par un autre outil)',
    flux: 'le contenu des pages a été réécrit par un autre outil depuis l\'enregistrement',
    empreinte: 'les annotations ont été modifiées par un autre outil depuis l\'enregistrement',
    lecture: 'le fichier n\'a pas pu être analysé',
  };
  const message = (name, reason) => `« ${name} » s'ouvre avec ses annotations figées : ${REASONS[reason] || REASONS.lecture}.`;

  // SHA-256 en hexadécimal (Web Crypto : renderer, worker et Node ≥ 19).
  async function sha256(bytes) {
    const h = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));
    let s = ''; for (const b of h) s += b.toString(16).padStart(2, '0');
    return s;
  }

  return { VERSION, KEY, TYPE, TAG, writable, numberingToIndex, numberingFromIndex, build, serialize, parse, detect, REASONS, message, sha256, dimOut, dimIn, dimFromV1, scaleOut, scaleIn };
});
