// Constantes, outils, valeurs par défaut et coordonnées partagées par les modules d'annotation.
// (Découpé de annotate.js : voir src/js/annotate.js pour l'API publique.)
import { bus, store } from '../ui.js';
import * as V from '../viewer.js';
import * as Settings from '../settings.js';

const { DocModel, PdfEdit, Shapes, PDFLib, TextInfo } = window;

export const SVGNS = 'http://www.w3.org/2000/svg';
export const measure = Shapes.makeMeasure(PDFLib);

export const SHAPE_TOOLS = ['line', 'arrow', 'rect', 'ellipse', 'hlrect', 'polygon', 'polyline', 'cloud', 'pen'];
export const MARKUP_TOOLS = ['highlight', 'underline', 'strike'];
export const PLACE_TOOLS = ['stamp', 'tstamp', 'image', 'signature']; // outils de pose (tampon, tampon technique, image, signature) : charge utile = placing
export const TOOLS = ['select', 'add', 'note', 'edit', 'eraser', ...PLACE_TOOLS, ...SHAPE_TOOLS, ...MARKUP_TOOLS];
export const POLY_TOOLS = new Set(['polygon', 'polyline', 'cloud']);
// Outils ajoutés par d'autres modules (ex. mesures) : { down(doc, rec, ev), move?(doc, rec, ev), cancel?(doc) → true si quelque chose était en cours, finish?(doc) → true si traité }
export const extTools = {};
export function registerTool(name, label, handlers) { extTools[name] = handlers; TOOLS.push(name); TOOL_LABELS[name] = label; }
export function unregisterTool(name) { delete extTools[name]; const i = TOOLS.indexOf(name); if (i >= 0) TOOLS.splice(i, 1); delete TOOL_LABELS[name]; } // extension en erreur
export const ROTATED_MSG = V.ROTATED_MSG;
export const TOOL_LABELS = {
  select: 'Sélection', note: 'Note', stamp: 'Tampon', tstamp: 'Tampon technique', image: 'Image', signature: 'Signature', add: 'Ajouter texte', edit: 'Modifier texte', eraser: 'Gomme', line: 'Ligne', arrow: 'Flèche', rect: 'Rectangle',
  ellipse: 'Ellipse', hlrect: 'Surlignage libre', polygon: 'Polygone', polyline: 'Polyligne', cloud: 'Nuage', pen: 'Crayon',
  highlight: 'Surligner', underline: 'Souligner', strike: 'Barrer',
};

export const rt = (d) => d.runtime;
export const svgEl = (tag) => document.createElementNS(SVGNS, tag);
export const rgb = (c) => `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;
export const clone = (o) => JSON.parse(JSON.stringify(o));
export const scaleOf = (rec) => rec.vp.scale;

// ----------------------------------------------------------------------------- valeurs par défaut (par type)
export const defaultsByType = {};
export const defaultsOf = (type) => defaultsByType[type] || (defaultsByType[type] = Shapes.defaultsFor(type));
export const toolType = (tool) => (tool === 'edit' ? 'add' : tool === 'signature' ? 'sig' : tool);
// Angle par défaut des NOUVEAUX textes, notes et légendes (Réglages > Annotations, réglage annotAngle, 1.5.0) : degrés, sens anti-horaire,
// AJOUTÉ à la rotation d'affichage (0 = texte droit à l'écran, comme avant). Valeur illisible = 0. Résultat dans [0, 360).
export function textAngle(viewRotation) {
  const a = Number(Settings.get('annotAngle'));
  const extra = Number.isFinite(a) ? Math.round(a) : 0;
  return ((((viewRotation || 0) + extra) % 360) + 360) % 360;
}
// Position verrouillée (champ `locked: true` de l'objet ; absent = déverrouillé) : l'objet reste sélectionnable et ses propriétés modifiables,
// mais il ne bouge pas (souris, flèches, alignement), n'a pas de poignées et n'est supprimé ni par Suppr ni par la gomme. Jamais dessiné.
export const isLocked = (e) => !!(e && e.locked === true);
export const LOCKED_MSG = 'Objet verrouillé : déverrouillez-le d\'abord';
export const unlockedCopy = (c) => { delete c.locked; return c; }; // copie (Ctrl+D, collage) : toujours déverrouillée
export const isTextType = (t) => t === 'add' || t === 'note' || t === 'replace' || t === 'callout';
// Crochets posés par d'autres modules (légende : aimantation de la pointe).
// snapPoint(doc, rec, pt, ev, { from, exclude }) → point accroché ; snapEnd(doc) : fin d'un glisser (repère retiré) ;
// tmpExtra(doc, rec) : dessin ajouté au calque temporaire (repère d'accroche) ; handles(o, scale) / handleDrag(o, handle, p, m, doc, rec) :
// poignées propres à un type (cote associative).
export const hooks = { snapPoint: null, snapEnd: null, tmpExtra: null, handles: {}, handleDrag: {}, dblclick: {}, beforeAdd: [], pageExtra: [] }; // beforeAdd(doc, copies) : avant l'ajout de copies (Ctrl+D, collage) ; pageExtra(doc, rec) : calques propres à un module (blocs), redessinés avec la page

// ----------------------------------------------------------------------------- coordonnées
export function localXY(rec, ev) {
  const r = rec.div.getBoundingClientRect();
  return [ev.clientX - r.left, ev.clientY - r.top];
}
export const pdfPoint = (rec, ev) => rec.vp.convertToPdfPoint(...localXY(rec, ev));
export const toPx = (rec) => (x, y) => rec.vp.convertToViewportPoint(x, y);
export const tolOf = (rec) => 6 / scaleOf(rec);
// Contexte des mesures (échelles de page, unité, précision) + blocs (échelle d'un bloc : contrat ifcplans § 4).
export const measureCtx = (doc) => (doc.blocs && doc.blocs.length ? Object.assign({}, doc.measure, { blocs: doc.blocs }) : doc.measure);

