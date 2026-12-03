// Aimantation : extrait les segments des tracés vectoriels d'une page (liste d'opérateurs PDF.js) et propose le point d'accroche
// le plus proche (extrémités, coins de rectangles, intersections). Pur : prend en entrée le résultat de page.getOperatorList() et pdfjs.OPS.
//
// Décision (2b-2) : FAISABLE et rapide. constructPath (moveTo/lineTo/rectangle/curveTo/closePath) + save/restore/transform/formes XObject
// donnent les segments en espace utilisateur ; un index en grille répond en quelques dizaines de microsecondes. Limites : les courbes
// ne sont accrochées que par leurs extrémités ; le texte, les images et les tracés non peints (clips) sont ignorés.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SnapGeometry = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const mul = (a, b) => [
    a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
  ];
  const app = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

  // Courbe de Bézier cubique aplatie en n morceaux (points, départ compris).
  function flatten(p0, c1, c2, p3, n) {
    const out = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n, u = 1 - t;
      const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
      out.push([a * p0[0] + b * c1[0] + c * c2[0] + d * p3[0], a * p0[1] + b * c1[1] + c * c2[1] + d * p3[1]]);
    }
    return out;
  }
  // Cercle passant par trois points : [cx, cy, r] ou null.
  function circ3(a, b, c) {
    const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
    if (Math.abs(d) < 1e-9) return null;
    const a2 = a[0] * a[0] + a[1] * a[1], b2 = b[0] * b[0] + b[1] * b[1], c2 = c[0] * c[0] + c[1] * c[1];
    const cx = (a2 * (b[1] - c[1]) + b2 * (c[1] - a[1]) + c2 * (a[1] - b[1])) / d, cy = (a2 * (c[0] - b[0]) + b2 * (a[0] - c[0]) + c2 * (b[0] - a[0])) / d;
    return [cx, cy, Math.hypot(a[0] - cx, a[1] - cy)];
  }

  // Accumulateur de géométrie, commun aux tracés du PDF (extract) et aux objets Orical (fromPrims). Par sous-chemin : segments droits,
  // courbes (aplaties : accroches « le plus proche », intersection, perpendiculaire ; extrémités des courbes seulement), cercles / ellipses
  // fermés d'axes parallèles à la page (centre, quadrants), arcs de cercle (centre), centres des rectangles (opérateur re).
  function builder() {
    const g = { segs: [], pts: [], csegs: [], circles: [], arcs: [], rects: [] };
    let sub = null; // { start, cur, lines: n, curves: [[p0,c1,c2,p3]], flat: [points], closed }
    const pend = { segs: [], pts: [], csegs: [], circles: [], arcs: [], rects: [] };
    const endSub = () => {
      if (!sub) return;
      const cv = sub.curves;
      const v = sub.verts;
      if (!cv.length && sub.closed && v.length === 4) { // rectangle (droit ou tourné) fermé à 4 côtés : centre
        const d1 = [v[1][0] - v[0][0], v[1][1] - v[0][1]], d3 = [v[3][0] - v[0][0], v[3][1] - v[0][1]];
        const L = Math.hypot(...d1) * Math.hypot(...d3);
        if (L > 1e-9 && Math.abs(d1[0] * d3[0] + d1[1] * d3[1]) < 1e-3 * L && Math.hypot(v[0][0] + v[2][0] - v[1][0] - v[3][0], v[0][1] + v[2][1] - v[1][1] - v[3][1]) < 1e-6 * (1 + Math.sqrt(L))) pend.rects.push([(v[0][0] + v[2][0]) / 2, (v[0][1] + v[2][1]) / 2]);
      }
      if (cv.length >= 2 && !sub.lines && sub.closedAt) {
        // ellipse d'axes parallèles : boîte des points sur la courbe, tous les points aplatis proches de l'équation
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const p of sub.flat) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2;
        if (rx > 1e-6 && ry > 1e-6 && sub.flat.every((p) => Math.abs(((p[0] - cx) / rx) ** 2 + ((p[1] - cy) / ry) ** 2 - 1) < 0.06)) {
          pend.circles.push([cx, cy, rx, ry]);
          pend.pts.splice(sub.pt0); // un cercle n'a pas d'extrémités (départ et jonctions des arcs de Bézier = quadrants)
        }
      } else {
        for (const [p0, c1, c2, p3] of cv) { // arc de cercle (congé, porte…) : centre si les points intermédiaires sont sur le même cercle
          const m = flatten(p0, c1, c2, p3, 4);
          const c = circ3(m[0], m[2], m[4]);
          if (c && c[2] > 1e-3 && Math.abs(Math.hypot(m[1][0] - c[0], m[1][1] - c[1]) - c[2]) < c[2] * 0.02 && Math.abs(Math.hypot(m[3][0] - c[0], m[3][1] - c[1]) - c[2]) < c[2] * 0.02) pend.arcs.push(c);
        }
      }
      sub = null;
    };
    const api = {
      moveTo(p) { endSub(); sub = { start: p, cur: p, lines: 0, curves: [], flat: [p], closedAt: false, verts: [p], closed: false, pt0: pend.pts.length }; pend.pts.push(p); },
      lineTo(p) { if (!sub) { api.moveTo(p); return; } pend.segs.push([sub.cur[0], sub.cur[1], p[0], p[1]]); pend.pts.push(p); sub.lines++; sub.cur = p; sub.verts.push(p); },
      curveTo(c1, c2, p) {
        if (!sub) { api.moveTo(p); return; }
        const f = flatten(sub.cur, c1, c2, p, 8);
        for (let k = 0; k < f.length - 1; k++) pend.csegs.push([f[k][0], f[k][1], f[k + 1][0], f[k + 1][1]]);
        sub.flat.push(...f.slice(1));
        sub.curves.push([sub.cur, c1, c2, p]);
        pend.pts.push(p); sub.cur = p;
        if (sub.curves.length >= 2 && Math.hypot(p[0] - sub.start[0], p[1] - sub.start[1]) < 1e-3 * (1 + Math.abs(p[0]) + Math.abs(p[1]))) sub.closedAt = true;
      },
      close() {
        if (!sub) return;
        sub.closed = true;
        if (Math.hypot(sub.cur[0] - sub.start[0], sub.cur[1] - sub.start[1]) > 1e-9) { pend.segs.push([sub.cur[0], sub.cur[1], sub.start[0], sub.start[1]]); sub.lines++; }
        else if (sub.verts.length > 1) sub.verts.pop(); // dernier sommet = départ
        else if (sub.curves.length >= 2) sub.closedAt = true;
        sub.cur = sub.start;
      },
      rect(q) { endSub(); for (let j = 0; j < 4; j++) pend.segs.push([q[j][0], q[j][1], q[(j + 1) % 4][0], q[(j + 1) % 4][1]]); pend.pts.push(...q); pend.rects.push([(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2]); sub = { start: q[0], cur: q[0], lines: 4, curves: [], flat: [], closedAt: false, verts: [], closed: false }; },
      paint() { endSub(); for (const k of Object.keys(pend)) { g[k].push(...pend[k]); pend[k] = []; } },
      drop() { sub = null; for (const k of Object.keys(pend)) pend[k] = []; },
      result() {
        const out = [];
        for (const s of g.segs) if (Math.hypot(s[2] - s[0], s[3] - s[1]) > 1e-6) out.push(s[0], s[1], s[2], s[3]);
        const cs = [];
        for (const s of g.csegs) if (Math.hypot(s[2] - s[0], s[3] - s[1]) > 1e-9) cs.push(s[0], s[1], s[2], s[3]);
        const pts = []; for (const p of g.pts) pts.push(p[0], p[1]);
        return { segs: Float64Array.from(out), pts: Float64Array.from(pts), csegs: Float64Array.from(cs), circles: g.circles, arcs: g.arcs, rects: g.rects };
      },
    };
    return api;
  }

  // → { segs: Float64Array [x1,y1,x2,y2,…] (segments droits), pts: Float64Array [x,y,…] (extrémités), csegs (courbes aplaties),
  //     circles: [[cx,cy,rx,ry]], arcs: [[cx,cy,r]], rects: [[cx,cy]] } en coordonnées PDF (espace utilisateur de la page).
  function extract(opList, OPS) {
    const B = builder();
    let ctm = [1, 0, 0, 1, 0, 0];
    const stack = [];
    const PAINT = new Set([OPS.stroke, OPS.closeStroke, OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
    const fn = opList.fnArray, args = opList.argsArray;
    for (let i = 0; i < fn.length; i++) {
      const op = fn[i];
      if (op === OPS.save) stack.push(ctm);
      else if (op === OPS.restore) { if (stack.length) ctm = stack.pop(); }
      else if (op === OPS.transform) ctm = mul(ctm, args[i]);
      else if (op === OPS.paintFormXObjectBegin) { stack.push(ctm); if (args[i] && args[i][0]) ctm = mul(ctm, args[i][0]); }
      else if (op === OPS.paintFormXObjectEnd) { if (stack.length) ctm = stack.pop(); }
      else if (op === OPS.constructPath) {
        const ops = args[i][0], c = args[i][1];
        let k = 0, cur = null;
        const P = (x, y) => app(ctm, x, y);
        for (const o of ops) {
          if (o === OPS.moveTo) { cur = P(c[k], c[k + 1]); B.moveTo(cur); k += 2; }
          else if (o === OPS.lineTo) { cur = P(c[k], c[k + 1]); B.lineTo(cur); k += 2; }
          else if (o === OPS.curveTo) { const p = P(c[k + 4], c[k + 5]); B.curveTo(P(c[k], c[k + 1]), P(c[k + 2], c[k + 3]), p); cur = p; k += 6; }
          else if (o === OPS.curveTo2) { const p = P(c[k + 2], c[k + 3]); B.curveTo(cur || p, P(c[k], c[k + 1]), p); cur = p; k += 4; } // v : 1er point de contrôle = point courant
          else if (o === OPS.curveTo3) { const p = P(c[k + 2], c[k + 3]); B.curveTo(P(c[k], c[k + 1]), p, p); cur = p; k += 4; } // y : 2e point de contrôle = point d'arrivée
          else if (o === OPS.closePath) B.close();
          else if (o === OPS.rectangle) {
            const x = c[k], y = c[k + 1], w = c[k + 2], h = c[k + 3]; k += 4;
            B.rect([P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h)]);
            cur = P(x, y);
          }
        }
      } else if (PAINT.has(op)) B.paint();
      else if (op === OPS.endPath || op === OPS.clip || op === OPS.eoClip) B.drop();
    }
    return B.result();
  }

  // Même géométrie depuis des primitives Orical (Shapes.primitives : chemins M / L / C / Z) : accroches sur les annotations et cotes posées.
  // Seuls les chemins tracés (stroke) comptent : les fonds de texte et les pointes de flèches pleines ne donnent pas de points d'accroche.
  function fromPrims(prims) {
    const B = builder();
    for (const p of prims || []) {
      if (!p || p.kind !== 'path' || !p.stroke) continue;
      let cur = null;
      for (const s of p.segs || []) {
        if (s[0] === 'M') { cur = [s[1], s[2]]; B.moveTo(cur); }
        else if (s[0] === 'L') { cur = [s[1], s[2]]; B.lineTo(cur); }
        else if (s[0] === 'C') { cur = [s[5], s[6]]; B.curveTo([s[1], s[2]], [s[3], s[4]], cur); }
        else if (s[0] === 'Z') B.close();
      }
      B.paint();
    }
    return B.result();
  }

  function intersect(a, b) { // intersection de deux segments (dans leurs étendues) ou null
    const d1x = a[2] - a[0], d1y = a[3] - a[1], d2x = b[2] - b[0], d2y = b[3] - b[1];
    const den = d1x * d2y - d1y * d2x;
    if (Math.abs(den) < 1e-12) return null;
    const t = ((b[0] - a[0]) * d2y - (b[1] - a[1]) * d2x) / den;
    const u = ((b[0] - a[0]) * d1y - (b[1] - a[1]) * d1x) / den;
    if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
    return [a[0] + t * d1x, a[1] + t * d1y];
  }

  class Index {
    constructor(geom, bounds) {
      this.segs = geom.segs;
      this.pts = geom.pts;
      const w = Math.max(1, bounds.w), h = Math.max(1, bounds.h);
      this.x0 = bounds.x0; this.y0 = bounds.y0;
      this.cell = Math.max(w, h) / 64;
      this.n = Math.ceil(Math.max(w, h) / this.cell) + 1;
      this.sgrid = new Map(); // cellule → indices de segments
      this.pgrid = new Map(); // cellule → indices de points
      const key = (cx, cy) => cx * this.n + cy;
      this.key = key;
      for (let i = 0; i < this.segs.length; i += 4) {
        const s = i / 4;
        // Cellules traversées par le segment (échantillonnage plus fin qu'une cellule).
        const sx = this.segs[i], sy = this.segs[i + 1], ex = this.segs[i + 2], ey = this.segs[i + 3];
        const steps = Math.max(1, Math.ceil(Math.hypot(ex - sx, ey - sy) / (this.cell / 4)));
        let last = -1;
        for (let t = 0; t <= steps; t++) {
          const cx = Math.floor((sx + ((ex - sx) * t) / steps - this.x0) / this.cell), cy = Math.floor((sy + ((ey - sy) * t) / steps - this.y0) / this.cell);
          const k = key(cx, cy);
          if (k === last) continue;
          last = k;
          const arr = this.sgrid.get(k) || this.sgrid.set(k, []).get(k);
          if (arr[arr.length - 1] !== s) arr.push(s);
        }
      }
      for (let i = 0; i < this.pts.length; i += 2) {
        const k = key(Math.floor((this.pts[i] - this.x0) / this.cell), Math.floor((this.pts[i + 1] - this.y0) / this.cell));
        (this.pgrid.get(k) || this.pgrid.set(k, []).get(k)).push(i / 2);
      }
    }

    // Point d'accroche le plus proche de (x, y) dans le rayon r (unités PDF) : { x, y, kind: 'end' | 'int' } ou null.
    snap(x, y, r) {
      const cx0 = Math.floor((x - r - this.x0) / this.cell), cx1 = Math.floor((x + r - this.x0) / this.cell);
      const cy0 = Math.floor((y - r - this.y0) / this.cell), cy1 = Math.floor((y + r - this.y0) / this.cell);
      let best = null;
      const consider = (px, py, kind) => {
        const d = Math.hypot(px - x, py - y);
        if (d > r) return;
        // une extrémité l'emporte sur une intersection à peu près aussi proche
        if (!best || d + (kind === 'end' ? 0 : r * 0.15) < best.d + (best.kind === 'end' ? 0 : r * 0.15)) best = { x: px, y: py, kind, d };
      };
      const cand = new Set();
      for (let cx = cx0; cx <= cx1; cx++) {
        for (let cy = cy0; cy <= cy1; cy++) {
          const k = this.key(cx, cy);
          const ps = this.pgrid.get(k);
          if (ps) for (const p of ps) consider(this.pts[p * 2], this.pts[p * 2 + 1], 'end');
          const ss = this.sgrid.get(k);
          if (ss) for (const s of ss) cand.add(s);
        }
      }
      const list = [...cand].slice(0, 80).map((s) => this.segs.subarray(s * 4, s * 4 + 4));
      for (const s of list) { consider(s[0], s[1], 'end'); consider(s[2], s[3], 'end'); }
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const p = intersect(list[i], list[j]); if (p) consider(p[0], p[1], 'int'); }
      return best && { x: best.x, y: best.y, kind: best.kind };
    }
  }

  return { extract, fromPrims, Index, intersect, flatten, circ3 };
});
