// Chargement des extensions dans la fenêtre (docs/EXTENSIONS.md § 2-3). Appelé par app.js init :
//   1. requestList() au tout début : ext:loaded fige, dans le processus principal, l'ensemble servi par orical-ext:// (AVANT tout import :
//      Chromium garde l'échec d'un module pour la page) ;
//   2. loadAll(liste) après les modules du cœur, avant les favoris et les fichiers du lancement : pour chaque extension, styles
//      (<link>), import('orical-ext://<id>/<entrée>'), activate(api) (façade src/js/ext-api.js), 10 s au plus.
// Une extension en erreur (version d'API, style, import, activate qui lève ou dépasse le délai) : tout ce qu'elle a enregistré est retiré, ses
// styles aussi, statut « error » avec la raison ; les autres et l'application démarrent normalement. Pas de déchargement à chaud (Q4).
import { api as host, toast } from './ui.js';
import { createApi, API_VERSION } from './ext-api.js';

export const ACTIVATE_MS = 10000;
// État de la session : [{ id, name, version, builtin, status: 'active' | 'error', reason }]
export const state = [];

export function requestList() {
  if (!host || typeof host.extLoaded !== 'function') return Promise.resolve([]);
  return host.extLoaded().catch((e) => { console.warn('Extensions : liste illisible :', e && e.message); return []; });
}

const timeout = (p, ms, what) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error(`${what} : délai de ${ms / 1000} s dépassé`)), ms);
  Promise.resolve(p).then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
});

function addStyle(href, id) {
  return new Promise((resolve, reject) => {
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = href; l.dataset.ext = id;
    l.onload = () => resolve(l);
    l.onerror = () => { l.remove(); reject(new Error('feuille de style illisible : ' + href)); };
    document.head.append(l);
  });
}

async function loadOne(x) {
  const rec = { id: x.id, name: x.name || x.id, version: x.version || null, builtin: !!x.builtin, status: 'active', reason: null };
  state.push(rec);
  if (x.apiVersion !== API_VERSION) { rec.status = 'error'; rec.reason = `version d'API ${x.apiVersion} non prise en charge`; return rec; }
  const links = [];
  const { api, dispose } = createApi(x);
  try {
    for (const s of x.styles || []) links.push(await addStyle(s, x.id));
    const m = await import(x.entry);
    if (typeof m.activate !== 'function') throw new Error('le module d\'entrée n\'exporte pas activate(api)');
    await timeout(m.activate(api), ACTIVATE_MS, 'activate');
  } catch (e) {
    dispose();
    for (const l of links) l.remove();
    rec.status = 'error';
    rec.reason = String((e && e.message) || e).slice(0, 300);
    console.warn(`Extension ${x.id} : désactivée pour cette session :`, rec.reason);
  }
  return rec;
}

export async function loadAll(listPromise) {
  const list = await (listPromise || requestList());
  for (const x of Array.isArray(list) ? list : []) await loadOne(x); // l'une après l'autre : ordre stable des ajouts au ruban
  const bad = state.filter((r) => r.status === 'error');
  if (bad.length) toast(bad.length === 1 ? `L'extension « ${bad[0].name} » n'a pas pu être chargée : ${bad[0].reason}` : `${bad.length} extensions n'ont pas pu être chargées.`, 8000);
  return state;
}
