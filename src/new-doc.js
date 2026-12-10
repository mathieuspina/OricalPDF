// Nouveau PDF vierge (Accueil > Nouveau, Ctrl+N, écran d'accueil) : formats, réglage mémorisé `newDoc`, nom « Sans titre N » et
// construction du fichier. Pur (ni DOM ni Electron) ; build reçoit PDFLib (pdf-lib) en paramètre.
// Le document neuf est un VRAI PDF (source '0' de doc.pages, comme un fichier ouvert) sans chemin : onglet, miniatures, impression,
// mesures, enregistrement (modifiable compris) et opérations de pages le traitent comme le résultat d'une fusion (app.js, openMerged).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NewDoc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PT_PER_MM = 72 / 25.4;
  // Dimensions en portrait. Lettre US : 8,5 × 11 pouces = 612 × 792 pt exactement.
  const FORMATS = Object.freeze([
    { id: 'A4', label: 'A4 (210 × 297 mm)', mm: [210, 297] },
    { id: 'A3', label: 'A3 (297 × 420 mm)', mm: [297, 420] },
    { id: 'A2', label: 'A2 (420 × 594 mm)', mm: [420, 594] },
    { id: 'A1', label: 'A1 (594 × 841 mm)', mm: [594, 841] },
    { id: 'A0', label: 'A0 (841 × 1189 mm)', mm: [841, 1189] },
    { id: 'Letter', label: 'Lettre US (8,5 × 11 po)', pt: [612, 792] },
  ].map((f) => Object.freeze(f)));
  const ORIENTS = Object.freeze(['portrait', 'landscape']);
  const MAX_PAGES = 100;
  const DEFAULTS = Object.freeze({ format: 'A4', orient: 'portrait', count: 1 });
  const UNTITLED = 'Sans titre';
  const SAVE_NAME = UNTITLED + '.pdf'; // nom proposé par « Enregistrer sous » au premier enregistrement

  const formatOf = (id) => FORMATS.find((f) => f.id === id) || null;

  // Réglage `newDoc` (dernier choix) : valeur absente, illisible ou hors limites = valeur de départ, champ par champ.
  function normalize(v) {
    if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
    const o = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    const count = Number(o.count);
    return {
      format: formatOf(o.format) ? o.format : DEFAULTS.format,
      orient: ORIENTS.includes(o.orient) ? o.orient : DEFAULTS.orient,
      count: Number.isInteger(count) && count >= 1 && count <= MAX_PAGES ? count : DEFAULTS.count,
    };
  }

  // Message d'erreur du nombre de pages saisi ('' = valide).
  function countError(n) {
    return Number.isInteger(n) && n >= 1 && n <= MAX_PAGES ? '' : `Indiquez un nombre entier de pages entre 1 et ${MAX_PAGES}.`;
  }

  // Taille d'une page en points ({ w, h }), orientation appliquée. Format inconnu → null.
  function pageSize(format, orient) {
    const f = formatOf(format);
    if (!f) return null;
    const [a, b] = f.pt || f.mm.map((v) => v * PT_PER_MM);
    const p = { w: Math.min(a, b), h: Math.max(a, b) };
    return orient === 'landscape' ? { w: p.h, h: p.w } : p;
  }

  // Nom de l'onglet : « Sans titre N », N = plus petit entier ≥ 1 qui n'est pas celui d'un onglet ouvert.
  function untitledName(names) {
    const used = new Set();
    for (const n of names || []) {
      const m = new RegExp('^' + UNTITLED + ' (\\d+)$').exec(String(n));
      if (m) used.add(Number(m[1]));
    }
    let i = 1;
    while (used.has(i)) i++;
    return `${UNTITLED} ${i}`;
  }

  // PDF de `count` pages vierges (octets). Métadonnées neutres : Producteur / Créateur = Orical PDF, sans titre ni auteur.
  async function build(PDFLib, opts) {
    const o = normalize(opts);
    const { w, h } = pageSize(o.format, o.orient);
    const d = await PDFLib.PDFDocument.create();
    for (let i = 0; i < o.count; i++) d.addPage([w, h]);
    d.setProducer('Orical PDF');
    d.setCreator('Orical PDF');
    return d.save();
  }

  return { PT_PER_MM, FORMATS, ORIENTS, MAX_PAGES, DEFAULTS, UNTITLED, SAVE_NAME, formatOf, normalize, countError, pageSize, untitledName, build };
});
