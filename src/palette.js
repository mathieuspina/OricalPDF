// Palette de couleurs proposée sous chaque choix de couleur du panneau Propriétés : Noir et Blanc (fixes) + 5 couleurs PERSONNELLES.
// Pur (ni DOM ni Electron). Mémorisée dans les réglages (settings.json, clé `palette` : 5 couleurs [r, g, b] dans 0..1).
// normalize : valeur absente ou illisible (pas un tableau de 5) = couleurs de départ ; une couleur illisible = couleur de départ de sa case.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Palette = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SIZE = 5;
  const DEFAULTS = Object.freeze([[0, 0, 1], [1, 0, 0], [0, 0.5, 0], [1, 0.5, 0], [1, 1, 0]].map((c) => Object.freeze(c))); // bleu, rouge, vert, orange, jaune
  const FIXED = Object.freeze([['Noir', Object.freeze([0, 0, 0])], ['Blanc', Object.freeze([1, 1, 1])]]);

  const round = (v) => Math.round(v * 10000) / 10000;
  const isColor = (c) => Array.isArray(c) && c.length === 3 && c.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1);
  const defaults = () => DEFAULTS.map((c) => c.slice());

  function normalize(v) {
    if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return defaults(); } }
    if (v && !Array.isArray(v) && typeof v === 'object' && Array.isArray(v.palette)) v = v.palette; // objet de réglages entier
    if (!Array.isArray(v) || v.length !== SIZE) return defaults();
    return v.map((c, i) => (isColor(c) ? c.map(round) : DEFAULTS[i].slice()));
  }
  // Nouvelle palette avec la case i remplacée (couleur illisible ou case hors limites : palette inchangée).
  function replace(list, i, color) {
    const p = normalize(list);
    if (!(Number.isInteger(i) && i >= 0 && i < SIZE) || !isColor(color)) return p;
    p[i] = color.map(round);
    return p;
  }
  const isDefault = (list) => JSON.stringify(normalize(list)) === JSON.stringify(defaults());

  const toHex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
  function fromHex(h) {
    if (typeof h !== 'string' || !/^#[0-9a-f]{6}$/i.test(h)) return null;
    const n = parseInt(h.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map(round);
  }

  return { SIZE, DEFAULTS, FIXED, defaults, normalize, replace, isDefault, isColor, toHex, fromHex };
});
