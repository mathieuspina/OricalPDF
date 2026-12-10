// Cote associative (type 'm-dim', contrat docs/FORMAT_ECHANGE_ORICAL_IFCPLANS.md § 5) : géométrie commune à l'aperçu, à l'écriture, aux
// poignées et à la pose en 3 clics. Pur (ni DOM ni Electron).
//
// En mémoire, une cote garde `points: [p1, p2]` (comme en v1 : les poignées p0 / p1 génériques, le déplacement, la rotation, la
// duplication s'appliquent tels quels) ; `p1` / `p2` ne sont écrits qu'à l'enregistrement v2 (editable-state.js).
// Champs : orientation 'horizontal' | 'vertical' | 'aligned' (ABSENT = cote v1 : alignée, texte au-dessus de la ligne dans le sens de
// lecture, rendu 1.0.2 inchangé), offset (pt, signé, positif = à gauche de p1 → p2 ; défaut v1 20), textOffset [tx, ty] (pt),
// textAnchor 'above' (cote v1 migrée : position de texte v1 gardée), lockedText (= textOverride), scale, blocId, stableId,
// tick 'arrow' | 'tick' | 'dot', extGap (2), extOver (4).
// CRÉATION : Orical ne pose plus que des cotes ALIGNÉES (create, sans orientation = 'aligned' ; horizontale / verticale = Ortho F8).
// LECTURE : les trois orientations restent rendues, écrites et relues à l'identique (fichiers antérieurs, cotes produites par ifcplans) ;
// une ancienne cote H / V peut être convertie en alignée depuis le panneau Propriétés (dimension-ui.js).
// RÉSERVÉS à la lecture / aux tests (plus appelés à la pose) : THRESHOLD, orientationOf, screenOrientation.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Dimension = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const THRESHOLD = 15; // degrés : seuil historique de l'orientation automatique (contrat § 5) ; n'intervient plus à la création
  const NEW_OFFSET = 12; // décalage par défaut d'une cote v2 (contrat § 5)
  const V1_OFFSET = 20; // décalage d'une cote v1 sans champ offset
  const ORIENTATIONS = ['horizontal', 'vertical', 'aligned'];

  // Orientation d'après l'angle de p1 → p2 avec les axes de la page (repère PDF). Réservé (n'est plus utilisé à la pose).
  function orientationOf(p1, p2, thr) {
    const t = thr === undefined ? THRESHOLD : thr;
    const dx = p2[0] - p1[0], dy = p2[1] - p1[1];
    if (Math.hypot(dx, dy) < 1e-9) return 'horizontal';
    const a = (Math.abs(Math.atan2(dy, dx)) * 180) / Math.PI; // 0..180
    if (Math.min(a, 180 - a) <= t + 1e-9) return 'horizontal';
    if (Math.abs(90 - a) <= t + 1e-9) return 'vertical';
    return 'aligned';
  }

  // Orientation de l'écran (H / V) traduite pour une page AFFICHÉE avec la rotation `rot` : à 90 / 270°, l'horizontale de l'écran est la
  // verticale du PDF. Réservé (les touches H / V / A de l'outil Cote ont été retirées).
  function screenOrientation(kind, rot) {
    const swap = ((((rot || 0) % 180) + 180) % 180) === 90;
    if (!swap || kind === 'aligned') return kind;
    return kind === 'horizontal' ? 'vertical' : 'horizontal';
  }

  // Géométrie : { p1, p2, ori, off, d (direction de la ligne de cote), n (normale « à gauche » de d), A2, B2 (extrémités de la ligne de
  // cote), len (longueur mesurée en pt : projetée pour horizontal / vertical, réelle pour aligned) }.
  function geometry(o) {
    const pts = o.points || [];
    const p1 = pts[0], p2 = pts[1];
    const ori = ORIENTATIONS.includes(o.orientation) ? o.orientation : 'aligned';
    const off = Number.isFinite(o.offset) ? o.offset : V1_OFFSET;
    let d, n, A2, B2, len;
    if (ori === 'horizontal') {
      const s = p2[0] >= p1[0] ? 1 : -1;
      d = [s, 0]; n = [0, s];
      const y = (p1[1] + p2[1]) / 2 + s * off;
      A2 = [p1[0], y]; B2 = [p2[0], y]; len = Math.abs(p2[0] - p1[0]);
    } else if (ori === 'vertical') {
      const s = p2[1] >= p1[1] ? 1 : -1;
      d = [0, s]; n = [-s, 0];
      const x = (p1[0] + p2[0]) / 2 - s * off;
      A2 = [x, p1[1]]; B2 = [x, p2[1]]; len = Math.abs(p2[1] - p1[1]);
    } else {
      const dx = p2[0] - p1[0], dy = p2[1] - p1[1], L = Math.hypot(dx, dy);
      d = L > 1e-12 ? [dx / L, dy / L] : [1, 0]; n = [-d[1], d[0]];
      A2 = [p1[0] + n[0] * off, p1[1] + n[1] * off]; B2 = [p2[0] + n[0] * off, p2[1] + n[1] * off]; len = L;
    }
    return { p1, p2, ori, off, d, n, A2, B2, len };
  }

  // Décalage (pt) qui place la ligne de cote sur le point `c` (3e clic, poignée de décalage) : projection sur la normale depuis le
  // milieu de p1 / p2 (même référence que geometry, pour les trois orientations).
  function offsetFor(o, c) {
    const g = geometry(Object.assign({}, o, { offset: 0 }));
    const m = [(g.p1[0] + g.p2[0]) / 2, (g.p1[1] + g.p2[1]) / 2];
    if (g.ori === 'aligned') return (c[0] - g.p1[0]) * g.n[0] + (c[1] - g.p1[1]) * g.n[1];
    return (c[0] - m[0]) * g.n[0] + (c[1] - m[1]) * g.n[1];
  }

  // Ligne d'attache : de p (à extGap du point) jusqu'à extOver au-delà de la ligne de cote ; dir = direction de repli si p est sur la
  // ligne de cote (décalage nul).
  function extLine(p, q, gap, over, dir) {
    const vx = q[0] - p[0], vy = q[1] - p[1], L = Math.hypot(vx, vy);
    const ux = L < 1e-9 ? dir[0] : vx / L, uy = L < 1e-9 ? dir[1] : vy / L;
    if (L <= gap) return [[q[0] - ux * Math.min(gap, L), q[1] - uy * Math.min(gap, L)], [q[0] + ux * over, q[1] + uy * over]];
    return [[p[0] + ux * gap, p[1] + uy * gap], [q[0] + ux * over, q[1] + uy * over]];
  }

  // Cote neuve (pose en 3 clics) : objet complet, valeurs par défaut du contrat. Sans orientation : alignée (jamais déduite de l'angle) ;
  // une orientation explicite reste acceptée (tests, cotes reconstruites).
  function create(base, p1, p2, orientation, offset) {
    return Object.assign({}, base, {
      type: 'm-dim', points: [p1.slice(), p2.slice()], orientation: ORIENTATIONS.includes(orientation) ? orientation : 'aligned',
      offset: Number.isFinite(offset) ? offset : NEW_OFFSET, textOffset: [0, 0],
    });
  }

  return { THRESHOLD, NEW_OFFSET, V1_OFFSET, ORIENTATIONS, orientationOf, screenOrientation, geometry, offsetFor, extLine, create };
});
