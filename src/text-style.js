// Style des objets texte (texte ajouté 'add', note 'note', légende 'callout') : copier / coller l'apparence d'un objet à l'autre.
// Pur (ni DOM ni Electron). Le style copié ne contient QUE des champs d'apparence : jamais le texte, la position, la largeur fixe
// (taille du cadre), la rotation, la pointe de la légende ni le type. Coller n'écrit que les champs que le type cible possède.
// Bordure : 'add' / 'note' ont une couleur de bordure (ou null) ; la légende a UNE couleur pour le cadre et la flèche (lineColor,
// recopiée dans border quand le cadre est présent, 1.5.0 ; border true = couleur de la flèche). Un style de légende collé sur une note
// donne donc une bordure de la couleur du cadre ; un style de note collé sur une légende colore le cadre ET la flèche.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TextStyle = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const BASE = ['font', 'size', 'bold', 'italic', 'underline', 'color', 'align', 'fill', 'border'];
  const KEYS = Object.freeze({
    add: Object.freeze(BASE.slice()),
    note: Object.freeze(BASE.concat('shadow')),
    callout: Object.freeze(BASE.concat('borderWidth', 'opacity', 'lineColor', 'lineWidth')),
  });
  const TYPES = Object.freeze(Object.keys(KEYS));
  const BOOL = new Set(['bold', 'italic', 'underline', 'shadow']);
  const CALLOUT_LINE = [0.88, 0.15, 0.18]; // couleur de flèche par défaut de la légende (Callout.DEFAULTS.lineColor)

  const clone = (v) => (Array.isArray(v) ? v.slice() : v);
  const isText = (o) => !!o && Object.prototype.hasOwnProperty.call(KEYS, o.type);

  // Style d'un objet texte (null si l'objet n'est pas un texte).
  function copy(o) {
    if (!isText(o)) return null;
    const s = { from: o.type };
    for (const k of KEYS[o.type]) {
      if (BOOL.has(k)) s[k] = !!o[k];
      else if (k === 'opacity') s[k] = typeof o.opacity === 'number' ? o.opacity : 1;
      else if (o[k] !== undefined) s[k] = clone(o[k]);
    }
    if (o.type === 'callout') {
      const line = Array.isArray(o.lineColor) ? o.lineColor : CALLOUT_LINE;
      s.lineColor = line.slice();
      s.border = o.border ? (Array.isArray(o.border) ? o.border.slice() : line.slice()) : null; // true = couleur de la flèche
    }
    return s;
  }

  // Champs à changer sur l'objet cible (null : type non texte ou rien à changer).
  function patch(target, style) {
    if (!isText(target) || !style) return null;
    const keys = KEYS[target.type];
    const p = {};
    for (const k of keys) if (k !== 'border' && k !== 'lineColor' && style[k] !== undefined) p[k] = clone(style[k]);
    if (style.border !== undefined) {
      if (target.type === 'callout') {
        if (style.from === 'callout') { if (style.lineColor) p.lineColor = style.lineColor.slice(); p.border = clone(style.border); }
        else if (style.border) { p.lineColor = style.border.slice(); p.border = style.border.slice(); } // une couleur pour le cadre et la flèche
        else p.border = null;
      } else p.border = clone(style.border);
    }
    return Object.keys(p).length ? p : null;
  }

  return { TYPES, KEYS, isText, copy, patch };
});
