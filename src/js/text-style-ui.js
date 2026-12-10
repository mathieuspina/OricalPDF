// Copier / coller le style des objets texte (texte ajouté, note, légende) : boutons du panneau Propriétés et Ctrl+Maj+C / Ctrl+Maj+V.
// Le style copié (TextStyle.copy : apparence seulement) vit en mémoire pendant la session, pour tous les onglets. Coller = UNE étape
// d'annulation sur tous les objets texte sélectionnés (seuls les champs que chaque type possède).
import { bus } from './ui.js';
import * as A from './annotate.js';

const { DocModel, TextStyle } = window;
let copied = null;

export const hasStyle = () => !!copied;
export const copiedStyle = () => (copied ? JSON.parse(JSON.stringify(copied)) : null);
const textObjs = (doc) => (doc ? doc.selection.map((id) => DocModel.getEdit(doc, id)).filter((o) => TextStyle.isText(o)) : []);
export const canCopy = (doc) => textObjs(doc).length > 0;
export const canPaste = (doc) => !!copied && textObjs(doc).length > 0;

// Style du premier objet texte sélectionné (ordre de sélection).
export function copyStyle(doc) {
  const o = textObjs(doc)[0];
  if (!o) return false;
  copied = TextStyle.copy(o);
  bus.emit('text-style', copied);
  return true;
}

export function pasteStyle(doc) {
  if (!copied) return false;
  const objs = textObjs(doc).filter((o) => TextStyle.patch(o, copied));
  if (!objs.length) return false;
  DocModel.updateEdits(doc, objs.map((o) => o.id), (e) => TextStyle.patch(e, copied) || {});
  A.changed(doc);
  return true;
}

// Ctrl+Maj+C / Ctrl+Maj+V (app.js, hors champ de saisie) : true si traité ; sinon la touche suit son chemin habituel.
export function handleKey(doc, e) {
  if (!doc || !(e.ctrlKey || e.metaKey) || !e.shiftKey || e.altKey) return false;
  const k = e.key.toLowerCase();
  if (k === 'c') return copyStyle(doc);
  if (k === 'v') return pasteStyle(doc);
  return false;
}
