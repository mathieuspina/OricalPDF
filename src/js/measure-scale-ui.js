// Champ « Échelle » du panneau Propriétés pour les mesures à longueur (Measure.SCALED : distance, polyligne, surface, cote, cercle ; pas
// l'angle). Affiche l'échelle effective (Measure.scaleLabel) ; choix : « Suivre la page » (o.scale retiré : échelle du bloc s'il en a une,
// sinon de la page), préréglages Measure.PRESETS, « Autre… » (saisie 1 : n). Sélection multiple : toutes les mesures concernées, UNE étape
// d'historique. Le texte forcé (textOverride / lockedText) n'est pas touché. L'échelle propre est posée par measure-ui.js (règle A).
import { bus, store } from './ui.js';
import * as A from './annotate.js';
import { askForm } from './pages-ui.js';

const { DocModel, Measure } = window;
const clone = (o) => JSON.parse(JSON.stringify(o));
const ctxOf = () => (store.active ? A.measureCtx(store.active) : {});
// Préréglage (1:n entier de la liste) correspondant à l'échelle, sinon null.
function presetOf(s) {
  const r = Measure.ratioOf(s), n = Math.round(r);
  return Measure.PRESETS.includes(n) && Math.abs(r - n) < 1e-6 ? n : null;
}
// Libellé : le ratio mémorisé n'est cru que s'il correspond encore à mm/pt (une mise à l'échelle géométrique de bloc ne change que mm/pt).
const labelOf = (s) => (s.source === 'ratio' && Math.abs(Measure.ratioOf(s) - s.ratio) > 1e-6 ? Measure.scaleLabel(Object.assign({}, s, { source: 'calibration' })) : Measure.scaleLabel(s));

function valueOf(o) {
  const s = Measure.validScale(o.scale);
  if (!s) return 'follow';
  const n = presetOf(s);
  return n ? 'r' + n : 'own';
}
function options(o) {
  const ctx = ctxOf();
  const inherited = Measure.scaleFor(Object.assign({}, o, { scale: null }), ctx);
  const bloc = o.blocId && Array.isArray(ctx.blocs) ? ctx.blocs.find((b) => b.id === o.blocId && Measure.validScale(b.scale)) : null;
  const opts = [['follow', `${bloc ? 'Suivre le bloc ' + bloc.id : 'Suivre la page'} (${inherited ? labelOf(inherited) : 'non définie'})`]];
  const s = Measure.validScale(o.scale);
  if (s && !presetOf(s)) opts.push(['own', labelOf(s)]);
  for (const n of Measure.PRESETS) opts.push(['r' + n, '1:' + n]);
  opts.push(['custom', 'Autre…']);
  return opts;
}

async function set(doc, v) {
  const list = doc.selection.map((id) => DocModel.getEdit(doc, id)).filter((e) => e && Measure.SCALED.includes(e.type));
  if (!list.length || v === 'own') return;
  let scale = null;
  if (v === 'custom') {
    const cur = Measure.scaleFor(list[0], A.measureCtx(doc));
    const r = await askForm({
      title: 'Échelle de la mesure',
      intro: list.length > 1 ? `S'applique aux ${list.length} mesures sélectionnées.` : 'Échelle propre de cette mesure (la page garde la sienne).',
      fields: [{ id: 'n', label: 'Échelle 1 :', type: 'number', value: cur ? Math.round(Measure.ratioOf(cur) * 100) / 100 : 50, min: 0.01 }],
      validate: (x) => (Number.isFinite(x.n) && x.n > 0 ? '' : 'Indiquez une échelle valide.'),
      okLabel: 'Appliquer',
    });
    if (!r) { bus.emit('doc-changed', doc); return; } // annulé : le panneau reprend la valeur actuelle
    scale = Measure.scaleFromRatio(Number(r.n));
  } else if (v !== 'follow') scale = Measure.scaleFromRatio(Number(v.slice(1)));
  const ids = new Set(list.map((e) => e.id));
  DocModel.commit(doc, (d) => { for (const e of d.edits) if (ids.has(e.id)) { if (scale) e.scale = clone(scale); else delete e.scale; } });
  A.changed(doc);
}

export function initMeasureScale() {
  A.FIELDS.push({
    k: 'scale', label: 'Échelle', kind: 'select', group: 'Mesure', types: Measure.SCALED.slice(),
    when: (o) => o.id !== undefined, // objet posé seulement (pas les réglages de l'outil : l'échelle se fige à la pose)
    options, get: valueOf, set,
  });
}
