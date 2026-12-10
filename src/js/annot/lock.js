// Verrouillage de la position des objets (Ctrl+L, panneau Propriétés > Position) : champ `locked: true` de l'objet, absent = déverrouillé.
// Les garde-fous sont dans drag.js (glisser, gomme), select.js (poignées, cadenas), clipboard.js (Suppr, Ctrl+X, flèches, copies), align.js.
import { toast } from '../ui.js';

const { DocModel } = window;
import { isLocked } from './common.js';
import { changed } from './select.js';

const selected = (doc) => (doc ? doc.selection.map((id) => DocModel.getEdit(doc, id)).filter(Boolean) : []);

// État de la sélection : 'none' (rien), 'locked' (tous verrouillés), 'unlocked' (aucun), 'mixed'.
export function lockState(doc) {
  const objs = selected(doc);
  if (!objs.length) return 'none';
  const n = objs.filter(isLocked).length;
  return n === objs.length ? 'locked' : n === 0 ? 'unlocked' : 'mixed';
}

// Verrouille (ou, si tous le sont déjà, déverrouille) les objets sélectionnés : UNE étape d'annulation. Renvoie true / false (verrouillé ou
// déverrouillé), null si rien n'est sélectionné. `want` (facultatif) impose l'état voulu.
export function toggleLock(doc, want) {
  const objs = selected(doc);
  if (!objs.length) return null;
  const lock = typeof want === 'boolean' ? want : !objs.every(isLocked);
  const ids = new Set(objs.filter((e) => isLocked(e) !== lock).map((e) => e.id));
  if (!ids.size) return lock;
  DocModel.commit(doc, (d) => { for (const e of d.edits) if (ids.has(e.id)) { if (lock) e.locked = true; else delete e.locked; } });
  changed(doc);
  const many = objs.length > 1;
  toast(lock ? (many ? 'Positions verrouillées (Ctrl+L pour déverrouiller).' : 'Position verrouillée (Ctrl+L pour déverrouiller).') : (many ? 'Positions déverrouillées.' : 'Position déverrouillée.'), 2000);
  return lock;
}
