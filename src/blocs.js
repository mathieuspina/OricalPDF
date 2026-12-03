// Blocs (contrat Orical PDF / ifcplans § 6, 7) : régions de dessin (détail, vue, coupe, cartouche, calepin) sélectionnables, avec
// les annotations qui leur sont liées (`blocId`). Pur (ni DOM ni Electron) : modèle, matrices, opérations sur l'état (déplacer, mettre à
// l'échelle, supprimer) ; le contenu PDF de la page est réécrit par src/bloc-pdf.js.
//
// Bloc en mémoire : { id, sourceId?, page (indice à partir de 0 ; 1 dans le fichier), bbox [x0, y0, x1, y1] (pt, repère de la page),
// label, kind, scale?, xobject? (nom de la Form XObject, sans « / »), origin? [x, y] (défaut : coin bas gauche de la bbox) }.
// Matrices au format PDF [a b c d e f] (point ligne : x' = a x + c y + e, y' = b x + d y + f).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./shapes.js'));
  else root.Blocs = factory(root.Shapes);
})(typeof self !== 'undefined' ? self : this, function (Shapes) {
  'use strict';

  const KINDS = ['detail', 'vue', 'coupe', 'cartouche', 'calepin', 'autre'];
  const KIND_LABELS = { detail: 'Détail', vue: 'Vue', coupe: 'Coupe', cartouche: 'Cartouche', calepin: 'Calepin', autre: 'Autre' };
  const clone = (o) => JSON.parse(JSON.stringify(o));

  // ------------------------------------------------------------------ matrices
  const I = [1, 0, 0, 1, 0, 0];
  const mul = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
  function inv(m) {
    const det = m[0] * m[3] - m[1] * m[2];
    if (Math.abs(det) < 1e-12) return null;
    return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
  }
  const apply = (m, p) => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
  const translate = (dx, dy) => [1, 0, 0, 1, dx, dy];
  const scaleAbout = (k, o) => [k, 0, 0, k, o[0] * (1 - k), o[1] * (1 - k)];

  // ------------------------------------------------------------------ modèle
  const originOf = (b) => (Array.isArray(b.origin) && b.origin.length === 2 ? b.origin : [b.bbox[0], b.bbox[1]]);
  const contains = (b, p, tol) => { const t = tol || 0; return p[0] >= b.bbox[0] - t && p[0] <= b.bbox[2] + t && p[1] >= b.bbox[1] - t && p[1] <= b.bbox[3] + t; };
  const areaOf = (b) => (b.bbox[2] - b.bbox[0]) * (b.bbox[3] - b.bbox[1]);
  // Bloc le plus petit qui contient le point (blocs imbriqués : le plus précis), ou null.
  function at(blocs, page, p) {
    let best = null;
    for (const b of blocs || []) if (b.page === page && contains(b, p) && (!best || areaOf(b) < areaOf(best))) best = b;
    return best;
  }
  // Identifiant court libre : B1, B2…
  function nextId(blocs) { const used = new Set((blocs || []).map((b) => b.id)); let n = 1; while (used.has('B' + n)) n++; return 'B' + n; }
  // bbox normalisée (x0 < x1, y0 < y1).
  const normBox = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];

  // Point d'ancrage d'un objet (rattachement automatique à un bloc à la création).
  function anchorOf(o, measure) {
    if (Array.isArray(o.points) && o.points.length) return o.points[0];
    if (Number.isFinite(o.cx)) return [o.cx, o.cy];
    if (Number.isFinite(o.x)) return [o.x, o.y];
    if (Array.isArray(o.rects) && o.rects.length) return [o.rects[0][0], o.rects[0][1]];
    try { return Shapes.center(o, measure); } catch { return null; }
  }

  // ------------------------------------------------------------------ transformation d'un bloc et de ses objets
  // T : translation ou homothétie (k) ; les échelles réelles sont gardées : une homothétie k divise mm/pt par k (les cotes du détail
  // gardent leur valeur réelle). Textes : la position suit, le corps et l'épaisseur des traits restent.
  function transformBloc(b, T, k) {
    const o = clone(b);
    const p0 = apply(T, [b.bbox[0], b.bbox[1]]), p1 = apply(T, [b.bbox[2], b.bbox[3]]);
    o.bbox = normBox(p0, p1);
    if (Array.isArray(b.origin)) o.origin = apply(T, b.origin);
    if (k !== 1 && o.scale && o.scale.mmPerPt > 0) {
      o.scale = Object.assign({}, o.scale, { mmPerPt: o.scale.mmPerPt / k });
      if (Number.isFinite(o.scale.ratio) && o.scale.ratio > 0) o.scale.ratio = o.scale.ratio / k;
    }
    return o;
  }
  function transformEdit(e, T, k) {
    const o = clone(e);
    const P = (p) => apply(T, p);
    const kind = Shapes.kindOf(o);
    if (k === 1) return Shapes.translate(o, T[4], T[5]); // déplacement : règles de chaque type (légende, champs…)
    if (kind === 'frame') { [o.cx, o.cy] = P([o.cx, o.cy]); o.w *= k; o.h *= k; }
    else if (kind === 'points') {
      o.points = o.points.map(P);
      if (o.holes) o.holes = o.holes.map((h) => h.map(P));
      if (o.type === 'm-dim') { if (Number.isFinite(o.offset)) o.offset *= k; if (Array.isArray(o.textOffset)) o.textOffset = o.textOffset.map((v) => v * k); }
    } else if (kind === 'markup') o.rects = o.rects.map((r) => { const q = P([r[0], r[1]]); return [q[0], q[1], r[2] * k, r[3] * k]; });
    else if (kind === 'text' || kind === 'replace') { [o.x, o.y] = P([o.x, o.y]); if (Array.isArray(o.tip)) o.tip = P(o.tip); }
    if (o.scale && o.scale.mmPerPt > 0) o.scale = Object.assign({}, o.scale, { mmPerPt: o.scale.mmPerPt / k });
    return o;
  }

  // Opération sur l'état { blocs, edits } (pages à partir de 0) → nouvel état + matrice appliquée au dessin.
  // op : { kind: 'move', dx, dy } | { kind: 'scale', k, about? } (autour de about, défaut : origine du bloc) | { kind: 'delete' }.
  function operate(state, blocId, op) {
    const b = (state.blocs || []).find((x) => x.id === blocId);
    if (!b) throw new Error('Bloc introuvable : ' + blocId);
    const child = (e) => e.blocId === blocId && e.page === b.page;
    if (op.kind === 'delete') {
      return { blocs: state.blocs.filter((x) => x !== b), edits: state.edits.filter((e) => !child(e)), T: null, bloc: b, removed: state.edits.filter(child).map((e) => e.id) };
    }
    let T, k = 1;
    if (op.kind === 'move') T = translate(op.dx, op.dy);
    else if (op.kind === 'scale') { k = op.k; if (!(k > 0)) throw new Error('Facteur d\'échelle invalide.'); T = scaleAbout(k, op.about || originOf(b)); }
    else throw new Error('Opération inconnue : ' + op.kind);
    return {
      blocs: state.blocs.map((x) => (x === b ? transformBloc(x, T, k) : x)),
      edits: state.edits.map((e) => (child(e) ? transformEdit(e, T, k) : e)),
      T, k, bloc: b, removed: [],
    };
  }

  // Validation d'un nouveau bloc (boîte de création) : message d'erreur ou ''.
  function validate(b, blocs) {
    if (!b.id || !/^[A-Za-z0-9_:.-]+$/.test(b.id)) return 'Identifiant : lettres, chiffres, « _ : . - » seulement, sans espace.';
    if ((blocs || []).some((x) => x.id === b.id)) return `L'identifiant « ${b.id} » existe déjà.`;
    if (!(b.bbox[2] - b.bbox[0] > 1 && b.bbox[3] - b.bbox[1] > 1)) return 'La région est trop petite.';
    if (!KINDS.includes(b.kind)) return 'Type de bloc inconnu.';
    return '';
  }

  return { KINDS, KIND_LABELS, I, mul, inv, apply, translate, scaleAbout, originOf, contains, at, nextId, normBox, anchorOf, transformBloc, transformEdit, operate, validate };
});
