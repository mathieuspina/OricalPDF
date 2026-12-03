// Accroches objet (comme en CAO) : extrémité, milieu, intersection, perpendiculaire, le plus proche, centre, quadrant, parallèle,
// prolongement, et la contrainte Ortho. Pur (ni DOM ni Electron). Géométrie : SnapGeometry.extract (tracés de la page, cache par page)
// et SnapGeometry.fromPrims (objets Orical de la page). Tolérance donnée en unités PDF par l'appelant (= pixels écran / échelle d'affichage :
// visuellement constante quel que soit le zoom).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OSnap = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MODES = ['end', 'mid', 'int', 'perp', 'near', 'cen', 'quad', 'par', 'ext'];
  const LABELS = {
    end: 'Extrémité', mid: 'Milieu', int: 'Intersection', perp: 'Perpendiculaire', near: 'Le plus proche', cen: 'Centre', quad: 'Quadrant',
    par: 'Parallèle', ext: 'Prolongement', ortho: 'Ortho',
  };
  // Priorité quand plusieurs accroches sont dans la tolérance (plus petit = gagne) ; à égalité, la plus proche du curseur.
  // Parallèle (non classé par le cahier des charges) : juste après Prolongement.
  const RANK = { int: 0, end: 1, mid: 2, cen: 3, quad: 3, perp: 4, ext: 5, par: 6, near: 7 };
  const DEFAULTS = { end: true, mid: true, int: true, perp: true, near: false, cen: true, quad: true, par: false, ext: false };

  // ------------------------------------------------------------------ géométrie élémentaire (segments : [x1, y1, x2, y2])
  // Projection de p sur la droite du segment : { x, y, t } (t = 0 en A, 1 en B ; hors [0, 1] = prolongement).
  function project(p, s) {
    const dx = s[2] - s[0], dy = s[3] - s[1], l2 = dx * dx + dy * dy;
    const t = l2 ? ((p[0] - s[0]) * dx + (p[1] - s[1]) * dy) / l2 : 0;
    return { x: s[0] + t * dx, y: s[1] + t * dy, t };
  }
  function nearestOnSeg(p, s) { const q = project(p, s); const t = Math.max(0, Math.min(1, q.t)); return [s[0] + t * (s[2] - s[0]), s[1] + t * (s[3] - s[1])]; }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function intersect(a, b) { // segments dans leurs étendues
    const d1x = a[2] - a[0], d1y = a[3] - a[1], d2x = b[2] - b[0], d2y = b[3] - b[1];
    const den = d1x * d2y - d1y * d2x;
    if (Math.abs(den) < 1e-12) return null;
    const t = ((b[0] - a[0]) * d2y - (b[1] - a[1]) * d2x) / den, u = ((b[0] - a[0]) * d1y - (b[1] - a[1]) * d1x) / den;
    if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
    return [a[0] + t * d1x, a[1] + t * d1y];
  }
  // Point le plus proche sur une ellipse d'axes parallèles (approximation par échantillonnage puis affinage).
  function nearestOnEllipse(p, c) {
    const [cx, cy, rx, ry] = c;
    let best = 0, bd = Infinity;
    const at = (a) => [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
    for (let k = 0; k < 64; k++) { const a = (k / 64) * 2 * Math.PI; const d = dist(at(a), p); if (d < bd) { bd = d; best = a; } }
    let step = (2 * Math.PI) / 64;
    for (let it = 0; it < 20; it++) { step /= 2; for (const a of [best - step, best + step]) { const d = dist(at(a), p); if (d < bd) { bd = d; best = a; } } }
    return at(best);
  }
  const ellipseDist = (p, c) => dist(nearestOnEllipse(p, c), p);

  // ------------------------------------------------------------------ index spatial (grille) d'une géométrie
  class Index {
    constructor(geom, bounds) {
      this.g = geom;
      const w = Math.max(1, bounds.w), h = Math.max(1, bounds.h);
      this.x0 = bounds.x0; this.y0 = bounds.y0;
      this.cell = Math.max(w, h) / 64;
      this.n = Math.ceil(Math.max(w, h) / this.cell) + 1;
      this.grids = { s: new Map(), c: new Map(), p: new Map() };
      this.addSegs('s', geom.segs || []);
      this.addSegs('c', geom.csegs || []);
      const pts = geom.pts || [];
      for (let i = 0; i < pts.length; i += 2) this.put('p', this.cellOf(pts[i], pts[i + 1]), i / 2);
    }
    cellOf(x, y) { return [Math.floor((x - this.x0) / this.cell), Math.floor((y - this.y0) / this.cell)]; }
    put(g, [cx, cy], v) { const k = cx * this.n + cy; const m = this.grids[g]; const a = m.get(k) || m.set(k, []).get(k); if (a[a.length - 1] !== v) a.push(v); }
    addSegs(g, arr) {
      for (let i = 0; i < arr.length; i += 4) {
        const sx = arr[i], sy = arr[i + 1], ex = arr[i + 2], ey = arr[i + 3];
        const steps = Math.max(1, Math.ceil(Math.hypot(ex - sx, ey - sy) / (this.cell / 4)));
        for (let t = 0; t <= steps; t++) this.put(g, this.cellOf(sx + ((ex - sx) * t) / steps, sy + ((ey - sy) * t) / steps), i / 4);
      }
    }
    // Éléments des cellules touchées par le carré [x ± r, y ± r] : { s: [segments droits], c: [morceaux de courbes], p: [points] }.
    near(x, y, r, limit) {
      const [cx0, cy0] = this.cellOf(x - r, y - r), [cx1, cy1] = this.cellOf(x + r, y + r);
      const out = { s: new Set(), c: new Set(), p: new Set() };
      for (let cx = cx0; cx <= cx1; cx++) for (let cy = cy0; cy <= cy1; cy++) {
        const k = cx * this.n + cy;
        for (const g of ['s', 'c', 'p']) { const a = this.grids[g].get(k); if (a) for (const v of a) out[g].add(v); }
      }
      const seg = (arr, i) => [arr[i * 4], arr[i * 4 + 1], arr[i * 4 + 2], arr[i * 4 + 3]];
      const lim = limit || 120;
      return {
        s: [...out.s].slice(0, lim).map((i) => seg(this.g.segs, i)),
        c: [...out.c].slice(0, lim).map((i) => seg(this.g.csegs, i)),
        p: [...out.p].map((i) => [this.g.pts[i * 2], this.g.pts[i * 2 + 1]]),
      };
    }
  }

  // Segment droit le plus proche du curseur dans la tolérance (acquisition pour Parallèle / Prolongement), ou null.
  function acquire(indexes, x, y, tol) {
    let best = null, bd = Infinity;
    for (const ix of indexes) {
      if (!ix) continue;
      for (const s of ix.near(x, y, tol).s) { const d = dist(nearestOnSeg([x, y], s), [x, y]); if (d <= tol && d < bd) { bd = d; best = s; } }
    }
    return best;
  }

  // Meilleure accroche autour de (x, y). o = { tol (unités PDF), modes: { end, mid, … } (DEFAULTS si absent), from: [x, y] | null (dernier
  // point posé : Perpendiculaire / Parallèle, sans lui ces deux modes ne proposent rien), acquired: [segments] (Parallèle / Prolongement) } → { x, y, kind, label, d, ref? } ou null.
  function find(indexes, x, y, o) {
    const tol = o.tol, M = Object.assign({}, DEFAULTS, o.modes || {}), from = o.from || null;
    const P = [x, y];
    const cands = [];
    const add = (q, kind, d, ref) => { if (d <= tol + 1e-9) cands.push({ x: q[0], y: q[1], kind, label: LABELS[kind], d, ref: ref || null }); };
    for (const ix of indexes) {
      if (!ix) continue;
      const nb = ix.near(x, y, tol);
      const g = ix.g;
      if (M.end) {
        for (const p of nb.p) add(p, 'end', dist(p, P));
        for (const s of nb.s) { add([s[0], s[1]], 'end', dist([s[0], s[1]], P)); add([s[2], s[3]], 'end', dist([s[2], s[3]], P)); }
      }
      if (M.mid) for (const s of nb.s) { const m = [(s[0] + s[2]) / 2, (s[1] + s[3]) / 2]; add(m, 'mid', dist(m, P)); }
      if (M.int) {
        const all = nb.s.concat(nb.c).slice(0, 90);
        const isEnd = (s, q) => dist([s[0], s[1]], q) < 1e-6 || dist([s[2], s[3]], q) < 1e-6;
        for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
          const q = intersect(all[i], all[j]);
          // sommet commun (polyligne, morceaux d'une même courbe, coin de rectangle) : c'est une extrémité, pas une intersection
          if (q && !(isEnd(all[i], q) && isEnd(all[j], q))) add(q, 'int', dist(q, P));
        }
      }
      if (M.cen || M.quad || M.near) {
        for (const c of g.circles || []) {
          const de = ellipseDist(P, c);
          if (M.cen) add([c[0], c[1]], 'cen', Math.min(dist([c[0], c[1]], P), de));
          if (M.quad) for (const q of [[c[0] + c[2], c[1]], [c[0], c[1] + c[3]], [c[0] - c[2], c[1]], [c[0], c[1] - c[3]]]) add(q, 'quad', dist(q, P));
          if (M.near && de <= tol) add(nearestOnEllipse(P, c), 'near', de);
        }
        if (M.cen) {
          for (const a of g.arcs || []) { const de = Math.abs(dist([a[0], a[1]], P) - a[2]); add([a[0], a[1]], 'cen', Math.min(dist([a[0], a[1]], P), de)); }
          for (const r of g.rects || []) add(r, 'cen', dist(r, P));
        }
      }
      if (M.perp || M.near) {
        for (const s of nb.s.concat(nb.c)) {
          const n = nearestOnSeg(P, s), dn = dist(n, P);
          if (dn > tol) continue;
          if (M.near) add(n, 'near', dn);
          if (M.perp && from && s.length) { // pied de la perpendiculaire depuis le dernier point, sur le segment survolé ou son prolongement
            const f = project(from, s);
            if (dist(from, [f.x, f.y]) > 1e-6) add([f.x, f.y], 'perp', dn, s);
          }
        }
      }
    }
    // Prolongement et Parallèle : segments acquis (survolés auparavant)
    for (const s of o.acquired || []) {
      if (M.ext) {
        const f = project(P, s);
        if (f.t < -1e-6 || f.t > 1 + 1e-6) add([f.x, f.y], 'ext', dist([f.x, f.y], P), s);
      }
      if (M.par && from) {
        const L = [from[0], from[1], from[0] + (s[2] - s[0]), from[1] + (s[3] - s[1])];
        const f = project(P, L);
        if (dist(from, [f.x, f.y]) > tol) add([f.x, f.y], 'par', dist([f.x, f.y], P), s);
      }
    }
    if (!cands.length) return null;
    cands.sort((a, b) => RANK[a.kind] - RANK[b.kind] || a.d - b.d);
    return cands[0];
  }

  // Ortho : point contraint à l'horizontale ou à la verticale du dernier point (la plus proche du curseur).
  function ortho(from, p) { return Math.abs(p[0] - from[0]) >= Math.abs(p[1] - from[1]) ? [p[0], from[1]] : [from[0], p[1]]; }

  // Modes enregistrés (réglage) → objet complet ; valeurs inconnues ignorées.
  function normalizeModes(m) {
    const out = Object.assign({}, DEFAULTS);
    if (m && typeof m === 'object') for (const k of MODES) if (typeof m[k] === 'boolean') out[k] = m[k];
    return out;
  }

  return { MODES, LABELS, RANK, DEFAULTS, Index, find, acquire, ortho, project, nearestOnSeg, nearestOnEllipse, intersect, normalizeModes };
});
