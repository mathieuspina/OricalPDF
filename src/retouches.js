// Retouches pour ifcplans (contrat § 9, format « orical-ifcplans-retouches » v1). Pur (ni DOM ni Electron).
// diff(base, cur) : écarts entre l'état à l'ouverture et l'état courant ({ edits, blocs }, pages à partir de 0 en mémoire) →
// opérations (pages à partir de 1) : deleteBloc, moveBloc, scaleBloc, delete, move, edit, add. Un objet modifié donne au plus un
// « move » (champs de position) puis un « edit » (autres champs). build() produit le fichier complet ; merge() ajoute les opérations
// d'une nouvelle session à celles d'une session précédente (même fichier source).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./editable-state.js'));
  else root.Retouches = factory(root.EditableState);
})(typeof self !== 'undefined' ? self : this, function (ES) {
  'use strict';

  const FORMAT = 'orical-ifcplans-retouches';
  const VERSION = 1;
  const OPS = ['deleteBloc', 'moveBloc', 'scaleBloc', 'delete', 'move', 'edit', 'add'];
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const r2 = (v) => Math.round(v * 1000) / 1000;
  const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
  const EPS = 1e-3;
  const eq = (a, b) => Math.abs(a - b) <= EPS;
  // jamais exportés : zones de caviardage (jamais écrites) ; champs internes
  const SKIP_TYPES = new Set(['redact']);
  const IGNORED = new Set(['id', 'page', 'locked']); // locked : verrouillage de la position dans l'éditeur, pas une retouche du plan

  // Champs de position d'un objet (contrat : add → x, y, rot ; callout → x, y, tip ; m-dim → p1, p2, offset, textOffset ; autres :
  // ce qui place l'objet).
  function posKeys(e) {
    if (e.type === 'm-dim') return ['points', 'offset', 'textOffset'];
    if (e.type === 'callout') return ['x', 'y', 'tip'];
    const keys = [];
    for (const k of ['x', 'y', 'cx', 'cy', 'w', 'h', 'rot', 'points', 'holes', 'rects', 'tip']) if (e[k] !== undefined) keys.push(k);
    return keys;
  }
  // Vue « contrat » des champs de position (m-dim : p1 / p2 au lieu de points).
  function posView(e, keys) {
    const o = {};
    for (const k of keys) {
      if (k === 'points' && e.type === 'm-dim') { o.p1 = (e.points || [])[0] || null; o.p2 = (e.points || [])[1] || null; continue; }
      o[k] = e[k] === undefined ? null : clone(e[k]);
    }
    return o;
  }
  // Champs modifiés hors position (m-dim : lockedText reporté aussi en textOverride, comme dans l'état v2).
  function changes(a, b, pos) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    const out = {};
    for (const k of keys) {
      if (IGNORED.has(k) || pos.includes(k)) continue;
      if (!same(a[k], b[k])) out[k] = b[k] === undefined ? null : clone(b[k]);
    }
    if (b.type === 'm-dim' && ('lockedText' in out || 'textOverride' in out)) {
      const t = b.textOverride !== undefined ? b.textOverride : b.lockedText;
      out.textOverride = t === undefined || t === '' ? null : t;
      out.lockedText = out.textOverride;
    }
    return out;
  }
  // Objet « add » : forme de l'état v2 (cote : p1 / p2 / style ; page à partir de 1).
  function objectOut(e) {
    const x = e.type === 'm-dim' && Array.isArray(e.points) && e.points.length >= 2 ? ES.dimOut(e) : clone(e);
    x.page = e.page + 1;
    return x;
  }
  const ref = (e) => {
    const o = { kind: e.type, id: e.id, stableId: e.stableId || null, page: e.page + 1 };
    if (e.blocId) o.blocId = e.blocId;
    return o;
  };

  // Bloc : déplacement (taille gardée) ou mise à l'échelle (facteurs + point fixe).
  function blocOps(a, b) {
    const ops = [];
    const head = { id: b.id, page: b.page + 1 };
    if (a.sourceId || b.sourceId) head.sourceId = b.sourceId || a.sourceId;
    const A = a.bbox, B = b.bbox;
    if (A.every((v, i) => eq(v, B[i]))) return ops;
    const wa = A[2] - A[0], ha = A[3] - A[1], wb = B[2] - B[0], hb = B[3] - B[1];
    const fa = { bbox: A.map(r2) }, fb = { bbox: B.map(r2) };
    if (eq(wa, wb) && eq(ha, hb)) {
      const oa = a.origin || [A[0], A[1]], ob = b.origin || [B[0], B[1]];
      fa.origin = oa.map(r2); fb.origin = ob.map(r2);
      ops.push(Object.assign({ op: 'moveBloc' }, head, { from: fa, to: fb, delta: [r2(B[0] - A[0]), r2(B[1] - A[1])] }));
      return ops;
    }
    const kx = wb / wa, ky = hb / ha;
    // point fixe par axe : x' = a + k (x − a) ⇒ a = (x' − k x) / (1 − k) ; facteur 1 : le bord bas / gauche (déplacé éventuellement)
    const fix = (x0, x1, k) => (Math.abs(1 - k) < 1e-9 ? x0 : (x1 - k * x0) / (1 - k));
    ops.push(Object.assign({ op: 'scaleBloc' }, head, { from: fa, to: fb, factor: [r2(kx), r2(ky)], around: [r2(fix(A[0], B[0], kx)), r2(fix(A[1], B[1], ky))] }));
    return ops;
  }

  function diff(base, cur) {
    const ops = [];
    const bb = new Map((base.blocs || []).map((b) => [b.id, b]));
    const cb = new Map((cur.blocs || []).map((b) => [b.id, b]));
    for (const [id, a] of bb) {
      const b = cb.get(id);
      if (!b) { const o = { op: 'deleteBloc', id, page: a.page + 1 }; if (a.sourceId) o.sourceId = a.sourceId; ops.push(o); continue; }
      ops.push(...blocOps(a, b));
    }
    const be = new Map((base.edits || []).filter((e) => !SKIP_TYPES.has(e.type)).map((e) => [e.id, e]));
    const ce = (cur.edits || []).filter((e) => !SKIP_TYPES.has(e.type));
    const ids = new Set(ce.map((e) => e.id));
    for (const [id, a] of be) if (!ids.has(id)) ops.push(Object.assign({ op: 'delete' }, ref(a)));
    for (const b of ce) {
      const a = be.get(b.id);
      if (!a) { ops.push(Object.assign({ op: 'add' }, ref(b), { object: objectOut(b) })); continue; }
      const pos = posKeys(b);
      const pa = posView(a, pos), pb = posView(b, pos);
      if (!same(pa, pb)) ops.push(Object.assign({ op: 'move' }, ref(b), { from: pa, to: pb }));
      const ch = changes(a, b, pos);
      if (Object.keys(ch).length) ops.push(Object.assign({ op: 'edit' }, ref(b), { changes: ch }));
    }
    // ordre : blocs, puis suppressions, déplacements, modifications, ajouts (stable par page puis identifiant)
    const rank = (o) => OPS.indexOf(o.op);
    return ops.map((o, i) => [o, i]).sort((x, y) => rank(x[0]) - rank(y[0]) || x[0].page - y[0].page || x[1] - y[1]).map((x) => x[0]);
  }

  // Horodatage local avec décalage (« 2026-12-03T08:44:00+01:00 »).
  function isoLocal(d) {
    const p = (n) => String(Math.abs(Math.trunc(n))).padStart(2, '0');
    const off = -d.getTimezoneOffset();
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${off >= 0 ? '+' : '-'}${p(off / 60)}:${p(off % 60)}`;
  }
  // Fichier complet. o : { pdf (nom), hash (hex sans préfixe), pages, ops, affaire?, now? (Date) }.
  function build(o) {
    const source = { pdf: o.pdf, hash: 'sha256:' + o.hash, pages: o.pages, stateVersion: ES.VERSION };
    if (o.affaire) source.affaire = o.affaire;
    return { format: FORMAT, version: VERSION, app: 'Orical PDF', exportedAt: isoLocal(o.now || new Date()), source, ops: o.ops || [] };
  }
  // Session suivante d'un PDF déjà retouché : source d'origine gardée, opérations ajoutées à la suite (ordre chronologique).
  function merge(prev, next) {
    if (!prev || prev.format !== FORMAT || !Array.isArray(prev.ops)) return next;
    return Object.assign({}, next, { source: Object.assign({}, prev.source || {}, { pages: next.source.pages, stateVersion: next.source.stateVersion }), ops: prev.ops.concat(next.ops) });
  }
  // Validation légère (contrat § 12) : message ou ''.
  function check(f) {
    if (!f || f.format !== FORMAT) return 'format';
    if (f.version !== VERSION) return 'version';
    if (!Array.isArray(f.ops)) return 'ops';
    for (const o of f.ops) if (!OPS.includes(o.op)) return 'op inconnue : ' + o.op;
    if (!/^sha256:[0-9a-f]{64}$/.test((f.source || {}).hash || '')) return 'hash';
    return '';
  }
  // Nom proposé : <nom du pdf sans extension>_retouches.json
  const fileName = (pdfName) => String(pdfName || 'document.pdf').replace(/\.pdf$/i, '') + '_retouches.json';

  return { FORMAT, VERSION, OPS, diff, build, merge, check, fileName, isoLocal, posKeys };
});
