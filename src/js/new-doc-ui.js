// Accueil > Nouveau (Ctrl+N, tuile de l'écran d'accueil) : boîte « Nouveau PDF » (askForm de pages-ui) puis PDF vierge construit
// par NewDoc.build. L'ouverture de l'onglet (sans chemin, non enregistré) est faite par app.js (openNew), comme le résultat d'une fusion.
import { store } from './ui.js';
import { askForm } from './pages-ui.js';
import * as Settings from './settings.js';

const { NewDoc, PDFLib } = window;

// Renvoie { name, bytes, opts } ou null (annulé).
export async function ask() {
  const last = NewDoc.normalize(Settings.get('newDoc'));
  const v = await askForm({
    title: 'Nouveau PDF',
    intro: 'Document vierge, sans titre : « Enregistrer » demandera où l\'écrire.',
    fields: [
      { id: 'format', label: 'Format', type: 'select', value: last.format, options: NewDoc.FORMATS.map((f) => ({ v: f.id, t: f.label })) },
      { id: 'orient', label: 'Orientation', type: 'radio', value: last.orient, options: [{ v: 'portrait', t: 'Portrait' }, { v: 'landscape', t: 'Paysage' }] },
      { id: 'count', label: 'Nombre de pages', type: 'number', value: last.count, min: 1, max: NewDoc.MAX_PAGES },
    ],
    okLabel: 'Créer',
    validate: (x) => NewDoc.countError(x.count),
  });
  if (!v) return null;
  const opts = NewDoc.normalize(v);
  Settings.set('newDoc', opts);
  const bytes = await NewDoc.build(PDFLib, opts);
  return { name: NewDoc.untitledName(store.docs.map((d) => d.name)), bytes, opts };
}
