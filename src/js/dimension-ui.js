// Cote associative après pose (contrat ifcplans § 5) : poignées p1 / p2 (génériques : la cote se recalcule en direct), poignée de
// décalage (milieu de la ligne de cote : seule la ligne et le texte bougent), poignée du texte (écrit textOffset), double-clic = texte
// forcé (textOverride ; champ vide = valeur calculée), propriété Extrémités. La pose en 3 clics (toujours alignée) est dans
// measure-ui.js, la géométrie dans src/dimension.js et src/measure.js (dimLayout).
// Orientation : affichée SEULEMENT pour une ancienne cote horizontale / verticale (fichier antérieur, ifcplans) : choix « … (ancienne) »
// ou « Alignée » = conversion (une étape d'annulation, ligne de cote gardée au même endroit). Aucun retour vers H / V une fois alignée.
import { store } from './ui.js';
import * as V from './viewer.js';
import * as A from './annotate.js';
import { askForm } from './pages-ui.js';

const { DocModel, Measure, Dimension } = window;

// Rotation de la page AFFICHÉE (/Rotate + onglet Pages) : position du texte d'une cote v1 (au-dessus de la ligne pour le lecteur).
const rotOfRec = (rec) => (rec ? (((rec.page && rec.page.rotate) || 0) + ((rec.desc && rec.desc.rot) || 0)) % 360 : 0);
const recOf = (doc, o) => (doc ? V.getPages(doc)[o.page] : null);

// Conversion d'une ancienne cote H / V en alignée : la ligne de cote passe par le milieu de l'ancienne (décalage recalculé), la valeur
// devient la longueur réelle p1 → p2. Toute autre demande (retour vers H / V) est ignorée. Sans points (valeurs par défaut de l'outil) :
// rien à changer (les nouvelles cotes sont toujours alignées).
function orientationPatch(o, key, value) {
  if (key !== 'orientation') return null;
  if (value !== 'aligned' || !o.points || o.points.length < 2) return {};
  if (o.orientation !== 'horizontal' && o.orientation !== 'vertical') return {};
  const g = Dimension.geometry(o);
  const mid = [(g.A2[0] + g.B2[0]) / 2, (g.A2[1] + g.B2[1]) / 2];
  const off = Dimension.offsetFor(Object.assign({}, o, { orientation: 'aligned' }), mid);
  return { orientation: 'aligned', offset: Math.round(off * 100) / 100 };
}
const legacy = (ori, label) => ({
  k: 'orientation', label: 'Orientation', kind: 'select', options: [[ori, label + ' (ancienne)'], ['aligned', 'Alignée']], types: ['m-dim'],
  when: (o) => o.orientation === ori, get: (o) => o.orientation,
});

function handles(o) {
  const L = Measure.dimLayout(o, rotOfRec(recOf(store.active, o)));
  const { A2, B2 } = L.g;
  // décalage : au quart de la ligne de cote (le milieu est sous le texte) ; texte avant les autres (prioritaire s'ils se recouvrent)
  return [
    { name: 'dimtxt', x: L.center[0], y: L.center[1], title: 'Texte de la cote (glisser) ; double-clic : texte forcé' },
    { name: 'p0', x: o.points[0][0], y: o.points[0][1] },
    { name: 'p1', x: o.points[1][0], y: o.points[1][1] },
    { name: 'dimoff', x: A2[0] + (B2[0] - A2[0]) * 0.25, y: A2[1] + (B2[1] - A2[1]) * 0.25, title: 'Décalage de la ligne de cote (glisser)' },
  ];
}

// Glisser d'une poignée propre à la cote : true si traité (p0 / p1 : traitement générique, accroches comprises).
function handleDrag(o, handle, p, m, doc, rec) {
  if (handle === 'dimoff') {
    const q = A.hooks.snapPoint ? A.hooks.snapPoint(doc, rec, p, m, { exclude: [o.id] }) : p; // accroches : aligner la ligne de cote sur un point
    o.offset = Math.round(Dimension.offsetFor(o, q) * 100) / 100;
    return true;
  }
  if (handle === 'dimtxt') {
    const base = Measure.dimLayout(Object.assign({}, o, { textOffset: [0, 0] }), rotOfRec(rec)).center;
    const t = [p[0] - base[0], p[1] - base[1]];
    o.textOffset = Math.hypot(t[0], t[1]) < 0.5 ? [0, 0] : [Math.round(t[0] * 100) / 100, Math.round(t[1] * 100) / 100];
    return true;
  }
  return false;
}

// Double-clic : texte forcé. La géométrie continue de suivre p1 / p2.
async function editText(doc, rec, o) {
  const cur = Measure.forcedText(o) || '';
  const calc = Measure.describe(Object.assign({}, o, { label: '', lockedText: null, textOverride: null }), A.measureCtx(doc));
  const v = await askForm({
    title: 'Texte de la cote',
    intro: `Valeur calculée : ${calc}. Laissez le champ vide pour revenir à la valeur calculée.`,
    fields: [{ id: 'text', label: 'Texte affiché', type: 'text', value: cur, placeholder: calc }],
    okLabel: 'Appliquer',
  });
  if (!v) return;
  const t = String(v.text || '').trim() || null;
  if (t === (Measure.forcedText(o) || null)) return;
  DocModel.updateEdits(doc, [o.id], () => ({ lockedText: t, textOverride: t }));
  A.changed(doc);
}

export function initDimension() {
  A.hooks.handles['m-dim'] = handles;
  A.hooks.handleDrag['m-dim'] = handleDrag;
  A.hooks.dblclick['m-dim'] = (doc, rec, o) => { editText(doc, rec, o); };
  A.propPatch['m-dim'] = orientationPatch;
  A.FIELDS.push(
    legacy('horizontal', 'Horizontale'), legacy('vertical', 'Verticale'), // ancienne cote seulement (alignée ou v1 : champ masqué)
    { k: 'tick', label: 'Extrémités', kind: 'select', options: [['arrow', 'Flèches'], ['tick', 'Traits obliques'], ['dot', 'Points']], types: ['m-dim'], get: (o) => o.tick || 'arrow' },
  );
}
