// Clavier des annotations (Ctrl+L : verrouiller / déverrouiller la position des objets sélectionnés).
// (Découpé de annotate.js : voir src/js/annotate.js pour l'API publique.)
import { bus, store } from '../ui.js';
import * as V from '../viewer.js';
import * as Settings from '../settings.js';

const { DocModel, PdfEdit, Shapes, PDFLib, TextInfo } = window;
import { copySelection, cutSelection, duplicateSelection, hasClipboard, nudge, paste } from './clipboard.js';
import { extTools, rt } from './common.js';
import { finishPoly } from './drag.js';
import { cancelPending, setTool } from './events.js';
import { clearSelection } from './select.js';
import { toggleLock } from './lock.js';

// ----------------------------------------------------------------------------- clavier
// Renvoie true si la touche a été traitée.
export function handleKey(doc, e) {
  const r = rt(doc);
  if (e.key === 'Escape') {
    if (r.poly) { cancelPending(doc); return true; }
    if (Object.values(extTools).some((t) => t.cancel && t.cancel(doc))) return true;
    if (r.drag) { cancelPending(doc); return true; }
    if (extTools[doc.tool] && extTools[doc.tool].escape && extTools[doc.tool].escape(doc)) return true; // ex. bloc sélectionné : désélection avant de quitter l'outil
    if (doc.tool !== 'select') { setTool(doc, 'select'); return true; } // quitte l'outil actif
    if (doc.selection.length) { clearSelection(doc); return true; }
    return false;
  }
  if (!e.ctrlKey && !e.metaKey && !e.altKey && extTools[doc.tool] && extTools[doc.tool].key && extTools[doc.tool].key(doc, e)) return true; // touches propres à un outil (ex. outil Blocs)
  if (e.key === 'Enter' && r.poly) { finishPoly(doc); return true; }
  if (e.key === 'Enter' && extTools[doc.tool] && extTools[doc.tool].finish && extTools[doc.tool].finish(doc)) return true;
  const ctrl = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (ctrl && k === 'd') { duplicateSelection(doc); return true; }
  if (ctrl && k === 'l' && !e.shiftKey && doc.selection.length) { toggleLock(doc); return true; } // verrouiller / déverrouiller la position
  if (ctrl && k === 'c' && doc.selection.length && !window.getSelection().toString()) { copySelection(doc); return true; }
  if (ctrl && k === 'x' && doc.selection.length) { cutSelection(doc); return true; }
  if (ctrl && k === 'v' && hasClipboard()) { paste(doc); return true; }
  if (!ctrl && doc.selection.length && r.view && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
    const step = e.shiftKey ? 10 : 1;
    nudge(doc, e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0);
    return true;
  }
  return false;
}

