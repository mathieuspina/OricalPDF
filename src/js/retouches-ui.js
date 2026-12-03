// Retouches pour ifcplans (contrat § 9) : écarts entre l'état à l'ouverture du PDF et l'état courant (src/retouches.js), exportés par
// « Exporter les retouches pour ifcplans » (Document > Exporter : <nom>_retouches.json) et embarqués dans l'état modifiable
// (OricalPDFState.retouches) à chaque enregistrement « Modifiables ». Identifiants stables : une copie (Ctrl+D, collage, page dupliquée)
// perd son stableId (ce n'est plus l'objet du générateur).
import { api, toast } from './ui.js';
import * as A from './annotate.js';

const { Retouches, EditableState: ES, PageOps } = window;

// État à l'ouverture : premier instantané de l'historique (l'historique n'est jamais tronqué), sinon l'état courant.
export function baseOf(doc) {
  const s = doc.undo && doc.undo.length ? doc.undo[0] : null;
  return s ? { edits: s.edits || [], blocs: s.blocs || [] } : { edits: doc.edits, blocs: doc.blocs || [] };
}

// Fichier de retouches du document (session précédente comprise), ou null s'il n'y a aucun écart ni retouche antérieure.
export async function compute(doc, opts) {
  const o = opts || {};
  const ops = Retouches.diff(baseOf(doc), { edits: doc.edits, blocs: doc.blocs || [] });
  const prev = doc.retouchesPrev || null;
  if (!ops.length && !prev && !o.always) return null;
  const src = doc.fileBytes || doc.bytes;
  if (!doc.runtime.sourceHash) doc.runtime.sourceHash = src ? await ES.sha256(src) : '0'.repeat(64);
  const f = Retouches.build({ pdf: doc.name, hash: doc.runtime.sourceHash, pages: (doc.pages || []).length, ops, affaire: doc.affaire || null });
  return Retouches.merge(prev, f);
}

export async function exportFile(doc) {
  if (!doc) return null;
  const f = await compute(doc, { always: true });
  if (!f.ops.length) toast('Aucune retouche depuis l\'ouverture : le fichier exporté ne contient aucune opération.', 6000);
  const r = await api.saveText(JSON.stringify(f, null, 2) + '\n', Retouches.fileName(doc.name), 'Retouches ifcplans (JSON)', 'json');
  if (r && r.saved) toast(`Retouches exportées : ${f.ops.length} opération${f.ops.length > 1 ? 's' : ''}.`);
  return r && r.saved ? { path: r.path, file: f } : null;
}

export const commands = { 'ifc-retouches': (doc) => exportFile(doc) };

export function initRetouches() {
  const strip = (list) => { for (const e of list) if (e && e.stableId) delete e.stableId; };
  A.hooks.beforeAdd.push((doc, copies) => strip(copies || []));
  PageOps.hooks.afterCopy.push((copies) => strip(copies || []));
}

