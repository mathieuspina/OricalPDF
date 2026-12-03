// Zoom ancré sur le curseur : le point du document situé sous la souris reste sous la souris après le changement d'échelle.
// Pur (ni DOM ni Electron) : le visionneur mesure la page sous le curseur avant / après la nouvelle mise en page et applique le décalage.
//
// Repère : coordonnées écran (px), y vers le bas. Une page affichée = un rectangle dont le coin haut-gauche est `tl` et dont la taille est
// proportionnelle à l'échelle (rotation de vue comprise : le contenu de la page s'étire uniformément avec elle).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ZoomAnchor = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STEP = 1.1; // facteur d'un cran de molette (10 %), inchangé depuis 0.1

  // Point « monde » (unités de page à l'échelle 1) sous le curseur `m`, pour une page de coin haut-gauche `tl` affichée à l'échelle `s`.
  const worldAt = (m, tl, s) => [(m[0] - tl[0]) / s, (m[1] - tl[1]) / s];

  // Position écran du point monde `w` pour une page de coin `tl` à l'échelle `s`.
  const screenOf = (w, tl, s) => [tl[0] + w[0] * s, tl[1] + w[1] * s];

  // Défilement à AJOUTER (dx, dy en px) après la nouvelle mise en page pour que le point sous le curseur `m` ne bouge pas :
  //   tl0 / s0 : coin et échelle de la page avant ; tl1 / s1 : coin et échelle après (défilement inchangé, mesurés après la mise en page).
  // Ajouter (dx, dy) au défilement déplace le contenu de (−dx, −dy) à l'écran : le point revient exactement sous le curseur.
  function scrollDelta(m, tl0, s0, tl1, s1) {
    const p = screenOf(worldAt(m, tl0, s0), tl1, s1);
    return [p[0] - m[0], p[1] - m[1]];
  }

  // Page à utiliser comme ancre : celle qui contient le curseur, sinon la plus proche (rectangles visibles seulement).
  // rects : [{ left, top, width, height }] ; → indice ou -1.
  function pickRect(m, rects) {
    let best = -1, bd = Infinity;
    rects.forEach((r, i) => {
      if (!r || !(r.width > 0) || !(r.height > 0)) return;
      const dx = Math.max(r.left - m[0], 0, m[0] - (r.left + r.width));
      const dy = Math.max(r.top - m[1], 0, m[1] - (r.top + r.height));
      const d = Math.hypot(dx, dy);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }

  // Facteur de zoom d'un événement de molette (Ctrl+molette ou pincement du pavé tactile, que Chromium envoie comme Ctrl+molette) :
  //   molette classique (≥ 50 px par événement, ou lignes / pages) : un cran = STEP, quel que soit le pilote (100 ou 120 px par cran) ;
  //   pavé tactile / molette fine (petits deltas en pixels) : continu, 100 px cumulés = un cran.
  // deltaMode : 0 pixels, 1 lignes, 2 pages (WheelEvent). Facteur borné à [STEP^-3, STEP^3] par événement.
  function wheelFactor(deltaY, deltaMode, step) {
    const k = step || STEP;
    if (!deltaY || !Number.isFinite(deltaY)) return 1;
    let notches;
    if (deltaMode === 1) notches = deltaY / 3;
    else if (deltaMode === 2) notches = deltaY;
    else notches = Math.abs(deltaY) >= 50 ? Math.sign(deltaY) : deltaY / 100;
    notches = Math.max(-3, Math.min(3, notches));
    return Math.pow(k, -notches); // vers le haut (deltaY < 0) = agrandir
  }

  const clamp = (z, min, max) => Math.min(max, Math.max(min, z));

  // Résolution sur UN axe du décalage voulu `d` (px, à ajouter au défilement) quand le défilement ne suffit pas (page plus petite que la
  // fenêtre, ou point près du bord du document) : le contenu est alors translaté de `t` px (CSS transform) en plus du défilement `s`.
  // Position écran du contenu = position de mise en page − s + t ; « défilement effectif » E = s − t ; on veut E' = E + d.
  //   W : longueur du contenu en mise en page (marges comprises, sans translation) ; C : longueur visible de la fenêtre ;
  //   centered : contenu centré quand il est plus court que la fenêtre (horizontal) ; sinon calé au début (vertical).
  // Bornes : contenu plus court que la fenêtre → il reste entièrement visible ; plus long → jamais de partie gauche / haute inaccessible
  // (t ≥ 0), translation au plus C / 2 ; dès que possible, la translation est convertie en défilement (t = 0).
  // → { s, t, exact } (exact = false si une borne a empêché de garder le point).
  function resolveAxis({ s, t, d, W, C, centered }) {
    const E = (s || 0) - (t || 0) + d;
    if (W <= C + 0.5) {
      const slack = Math.max(0, C - W);
      const lo = centered ? -slack / 2 : 0, hi = centered ? slack / 2 : slack;
      const tt = clamp(-E, lo, hi);
      return { s: 0, t: tt, exact: Math.abs(tt + E) < 0.5 };
    }
    const maxS = W - C;
    if (E < 0) { const tt = Math.min(-E, C / 2); return { s: 0, t: tt, exact: tt === -E }; }
    if (E > maxS) return { s: maxS, t: 0, exact: E - maxS < 0.5 };
    return { s: E, t: 0, exact: true };
  }

  return { STEP, worldAt, screenOf, scrollDelta, pickRect, wheelFactor, clamp, resolveAxis };
});
