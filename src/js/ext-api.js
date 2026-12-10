// Façade des extensions signées, API v1 (docs/EXTENSIONS.md § 3). Chaque extension reçoit dans activate(api) un objet PROPRE (identifiant et
// permissions liés) ; elle ne peut pas importer les modules du cœur (origine orical-ext:// ≠ file://) : tout passe par ici.
// Une extension signée est du code d'Orical, de confiance : les permissions sont un garde-fou contre les erreurs (exception claire), pas une
// frontière de sécurité. Tout ce qu'une extension enregistre est noté (dispose) : une erreur pendant activate retire TOUT ce qu'elle a ajouté.
// Espaces de noms imposés :
//   - types d'objets et outils : « ext:<id>:<nom> » (nom court accepté et préfixé) ; extension INTÉGRÉE : types de manifest.legacy.types ;
//   - commandes, groupes, rubriques d'aide : « ext-<id>-<nom> » ; commande d'un outil : « tool-<outil> » ; intégrée : manifest.legacy.commands
//     (motif « tst-* » = préfixe).
// API : commands.register / ribbon.addGroup, addButton, refresh / tools.register, registerPlace / objects.register, fields, patch / events.on /
// document.active, edits, add, update, measure / settings.get, set / help.addTopic / ui.toast, ask. (panels : lot ultérieur.)
import { $, api as host, bus, store, toast, askChoice } from './ui.js';
import * as A from './annotate.js';
import * as Commands from './commands.js';
import * as Help from './help-ui.js';

const { DocModel, Shapes, PdfEdit } = window;

export const API_VERSION = 1;
export const TABS = ['home', 'annotate', 'pages', 'document', 'forms', 'measure', 'view'];
export const EVENTS = ['documentOpened', 'documentClosed', 'editAdded', 'editsChanged', 'scaleChanged', 'toolChanged'];
const FIELD_KINDS = ['color', 'colorOrNone', 'number', 'optnum', 'range', 'bool', 'text', 'textarea', 'select'];
const CORE_FIELDS = ['color', 'opacity', 'width', 'dash', 'fill']; // champs communs auxquels un type d'extension peut s'ajouter
const RESERVED_KEYS = new Set(['id', 'type', 'page']);
const NAME = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const deepFreeze = (o) => { for (const v of Object.values(o)) if (v && typeof v === 'object' && !Object.isFrozen(v)) deepFreeze(v); return Object.freeze(o); };

// Résumé d'un document pour les extensions (jamais l'objet interne)
export function docInfo(doc) {
  if (!doc) return null;
  return { id: doc.id, name: doc.name, page: doc.page || 0, pageCount: doc.pages ? doc.pages.length : 0, tool: doc.tool, selection: [...(doc.selection || [])], dirty: !!doc.dirty };
}

// ----------------------------------------------------------------------------- événements (un seul branchement sur le cœur pour toutes les extensions)
const listeners = new Map(EVENTS.map((n) => [n, new Set()])); // nom → { ext, fn }
const lastScale = new WeakMap();
const scaleSig = (doc) => JSON.stringify({ s: doc.measure && doc.measure.scales, b: (doc.blocs || []).map((b) => [b.id, b.scale]) });
function emit(name, payload) {
  for (const l of [...listeners.get(name)]) {
    try { l.fn(clone(payload)); } catch (e) { console.warn(`Extension ${l.ext.id} : erreur dans l'événement ${name} :`, e && e.message); }
  }
}
let wired = false;
function wire() {
  if (wired) return;
  wired = true;
  bus.on('doc-opened', (doc) => { if (doc) lastScale.set(doc, scaleSig(doc)); emit('documentOpened', { doc: docInfo(doc) }); });
  bus.on('doc-closed', (doc) => emit('documentClosed', { doc: docInfo(doc) }));
  bus.on('tool', (doc) => emit('toolChanged', { doc: docInfo(doc), tool: doc ? doc.tool : null }));
  bus.on('doc-changed', (doc) => {
    if (!doc) return;
    if (listeners.get('editsChanged').size) emit('editsChanged', { doc: docInfo(doc) });
    if (!listeners.get('scaleChanged').size) return;
    const sig = scaleSig(doc); // échelle de page ou de bloc changée (aussi par annuler / rétablir)
    if (lastScale.has(doc) && lastScale.get(doc) !== sig) emit('scaleChanged', { doc: docInfo(doc), measure: clone(doc.measure) });
    lastScale.set(doc, sig);
  });
  DocModel.hooks.onAdd.push((doc, o) => { if (listeners.get('editAdded').size) emit('editAdded', { doc: docInfo(doc), edit: o }); });
}

// ----------------------------------------------------------------------------- façade d'une extension
// ext : { id, name, version, apiVersion, permissions, legacy, builtin } (ext:loaded). Renvoie { api, dispose }.
export function createApi(ext) {
  wire();
  const undo = []; // fonctions de retrait, dans l'ordre d'enregistrement
  let disposed = false;
  const perms = new Set(ext.permissions || []);
  const legacy = ext.builtin && isObj(ext.legacy) ? ext.legacy : {};
  const legacyTypes = new Set(Array.isArray(legacy.types) ? legacy.types : []);
  const legacyCmds = Array.isArray(legacy.commands) ? legacy.commands : [];
  const ownTypes = new Set(); // types d'objets enregistrés par l'extension
  const ownTools = new Set();
  const label = `Extension « ${ext.name || ext.id} »`;
  const fail = (msg) => { throw new Error(`${label} : ${msg}`); };
  const need = (...ps) => {
    if (disposed) fail('API retirée (extension en erreur)');
    if (!ps.some((p) => perms.has(p))) fail(`permission « ${ps[0]} » non déclarée dans le manifeste`);
  };
  const warn = (what, e) => console.warn(`${label} : erreur (${what}) :`, e && e.message ? e.message : e);
  const guard = (what, fn) => (...args) => { try { return fn(...args); } catch (e) { warn(what, e); return undefined; } };

  // nom complet d'un type / outil : « ext:<id>:<nom> », type hérité (intégrée) tel quel
  function typeName(n) {
    if (typeof n !== 'string') fail('nom de type attendu');
    if (legacyTypes.has(n)) return n;
    const pre = `ext:${ext.id}:`;
    const short = n.startsWith(pre) ? n.slice(pre.length) : n;
    if (!NAME.test(short)) fail(`nom de type « ${n} » invalide (attendu : ${pre}<nom>, nom en minuscules, chiffres et tirets)`);
    return pre + short;
  }
  const own = (t) => ownTypes.has(t);
  function cmdName(id) {
    if (typeof id !== 'string' || !id) fail('identifiant de commande attendu');
    if (id.startsWith('tool-') && ownTools.has(id.slice(5))) return id;
    if (legacyCmds.some((p) => (p.endsWith('*') ? id.startsWith(p.slice(0, -1)) && id.length > p.length - 1 : id === p))) return id;
    const pre = `ext-${ext.id}-`;
    const full = id.startsWith(pre) ? id : pre + id;
    if (!/^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/.test(full.slice(pre.length))) fail(`identifiant de commande « ${id} » invalide`);
    return full;
  }
  const groupId = (g) => (g.startsWith(`ext-${ext.id}-`) ? g : `ext-${ext.id}-${g}`);
  const panel = (tab) => {
    if (!TABS.includes(tab)) fail(`onglet « ${tab} » inconnu (${TABS.join(', ')})`);
    return $('rpanel-' + tab);
  };
  // Objet écrit par l'extension : type à elle, page existante ; clés id / type / page jamais modifiées par un correctif
  function checkObject(doc, o, defType) {
    if (!isObj(o)) fail('objet attendu');
    const x = clone(o);
    x.type = x.type === undefined ? defType : x.type;
    if (typeof x.type === 'string' && !x.type.startsWith('ext:') && !legacyTypes.has(x.type) && NAME.test(x.type)) x.type = `ext:${ext.id}:${x.type}`; // nom court
    if (!x.type || !own(x.type)) fail(`type « ${x.type} » : seuls les types de l'extension peuvent être écrits`);
    const n = doc.pages ? doc.pages.length : 0;
    if (!Number.isInteger(x.page) || x.page < 0 || x.page >= n) fail(`page ${x.page} hors du document`);
    delete x.id;
    return x;
  }
  const cleanPatch = (p) => { if (!isObj(p)) return {}; const q = clone(p); for (const k of RESERVED_KEYS) delete q[k]; return q; };

  // ---------------------------------------------------------------- commandes
  const commands = {
    register(id, fn, opts = {}) {
      need('commands', 'ribbon');
      const c = cmdName(id);
      if (typeof fn !== 'function') fail(`commande ${c} : fonction attendue`);
      if (Commands.has(c)) fail(`commande ${c} déjà enregistrée`);
      const st = typeof opts.state === 'function' ? (doc) => opts.state(docInfo(doc)) : null;
      Commands.register(c, guard(`commande ${c}`, (btn) => fn(btn)), st);
      undo.push(() => Commands.unregister(c));
      return c;
    },
  };

  // ---------------------------------------------------------------- ruban
  function setIcon(ico, icon) {
    if (!icon) { ico.dataset.icon = 'pin'; return; }
    if (typeof icon !== 'string') fail('icône : chaîne attendue');
    if (/^[a-z0-9-]{1,60}$/.test(icon)) { ico.dataset.icon = icon; return; } // icône Lucide livrée avec l'application
    const mine = icon.startsWith(`orical-ext://${ext.id}/`);
    if (!mine && !/^data:image\/(svg\+xml|png)[;,]/.test(icon)) fail(`icône « ${icon.slice(0, 60)} » : nom d'icône, adresse orical-ext://${ext.id}/… ou data:image attendu`);
    const u = `url("${icon.replace(/["\\\n\r]/g, encodeURIComponent)}")`;
    ico.style.webkitMaskImage = u; ico.style.maskImage = u; // masque CSS (CSSOM : permis par la CSP ; images : img-src orical-ext: data:)
  }
  const ribbon = {
    addGroup(tab, o = {}) {
      need('ribbon');
      const p = panel(tab);
      if (typeof o.label !== 'string' || !o.label.trim()) fail('groupe : libellé attendu');
      const id = groupId(o.id || o.label.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'groupe');
      if ($(id)) fail(`groupe ${id} déjà présent`);
      const g = document.createElement('div');
      g.className = 'rgroup'; g.id = id; g.setAttribute('role', 'group'); g.setAttribute('aria-label', o.label); g.dataset.ext = ext.id;
      const body = document.createElement('div'); body.className = 'rgroup-body' + (o.layout === 'stack' ? ' stack' : '');
      const lab = document.createElement('div'); lab.className = 'rgroup-label'; lab.textContent = o.label;
      g.append(body, lab);
      const fav = $('fav-group');
      if (fav && fav.parentNode === p) p.insertBefore(g, fav); else p.append(g); // en fin d'onglet, avant les favoris (Accueil)
      undo.push(() => g.remove());
      return id;
    },
    addButton(o = {}) {
      need('ribbon');
      const p = panel(o.tab);
      const cmd = cmdName(o.cmd);
      if (typeof o.label !== 'string' || !o.label.trim()) fail(`bouton ${cmd} : libellé attendu`);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rbtn ' + (o.size === 'small' ? 'small' : 'big');
      b.dataset.cmd = cmd; b.dataset.ext = ext.id;
      b.title = typeof o.title === 'string' ? o.title : o.label;
      if (o.pressable) b.setAttribute('data-pressable', '');
      if (o.menu) { b.setAttribute('aria-haspopup', 'menu'); b.setAttribute('aria-expanded', 'false'); }
      const ico = document.createElement('span'); ico.className = 'ico';
      setIcon(ico, o.icon);
      const lbl = document.createElement('span'); lbl.className = 'lbl'; lbl.textContent = o.label;
      b.append(ico, lbl);
      if (o.hidden) { // commande cachée, épinglable en favori (même data-cmd)
        let host = $(`ext-cmds-${ext.id}-${o.tab}`);
        if (!host) {
          host = document.createElement('div'); host.id = `ext-cmds-${ext.id}-${o.tab}`; host.hidden = true; host.dataset.ext = ext.id;
          p.append(host);
          undo.push(() => host.remove());
        }
        host.append(b);
      } else {
        if (typeof o.group !== 'string' || !o.group) fail(`bouton ${cmd} : groupe attendu (libellé d'un groupe de l'onglet ou identifiant d'un groupe de l'extension)`);
        const g = (p.querySelector(`#${CSS.escape(groupId(o.group))}`)) || [...p.querySelectorAll(':scope > .rgroup')].find((x) => x.getAttribute('aria-label') === o.group && x.id !== 'fav-group');
        if (!g) fail(`groupe « ${o.group} » introuvable dans l'onglet ${o.tab}`);
        const body = g.querySelector('.rgroup-body');
        const after = o.after ? body.querySelector(`:scope > [data-cmd="${CSS.escape(o.after)}"]`) : null;
        if (o.after && !after) fail(`bouton ${cmd} : bouton « ${o.after} » introuvable dans le groupe « ${o.group} »`);
        if (after) after.after(b); else body.append(b);
      }
      undo.push(() => b.remove());
    },
    // Recalcule l'état des boutons (actif / grisé) après un changement propre à l'extension
    refresh() { need('ribbon', 'commands'); bus.emit('view', store.active); },
  };

  // ---------------------------------------------------------------- outils
  const tools = {
    // Outil à gestionnaires (comme les mesures) : { down(doc, rec, ev), move?, cancel?, finish?, escape?, keepSelection? } ; le nom est
    // celui du type d'objet qu'il crée (réglages de l'outil = valeurs par défaut du type au panneau Propriétés).
    register(name, labelText, handlers) {
      need('tools');
      const t = typeName(name);
      if (A.TOOLS.includes(t)) fail(`outil ${t} déjà enregistré`);
      if (!isObj(handlers) || typeof handlers.down !== 'function') fail(`outil ${t} : gestionnaire down attendu`);
      const h = {};
      for (const [k, v] of Object.entries(handlers)) h[k] = typeof v === 'function' ? guard(`outil ${t}.${k}`, v) : v;
      A.registerTool(t, String(labelText || t), h);
      ownTools.add(t);
      undo.push(() => { A.unregisterTool(t); ownTools.delete(t); });
      return t;
    },
    // Poseur par clic (outil persistant) : create(pt, { page, rotation, defaults, measure }) → objet ou liste d'objets de l'extension.
    // defaults = valeurs par défaut du type, avec les réglages choisis au panneau Propriétés (gardés d'une pose à l'autre).
    registerPlace(name, o = {}) {
      need('tools');
      const t = typeName(name);
      if (typeof o.create !== 'function') fail(`poseur ${t} : create attendu`);
      return tools.register(t, o.label || Shapes.LABELS[t] || t, {
        down(doc, rec, ev) {
          ev.preventDefault();
          const pt = A.pdfPoint(rec, ev);
          let r;
          try { r = o.create(pt, { page: rec.index, rotation: rec.vp.rotation || 0, defaults: clone(A.defaultsOf(t)), measure: A.measure }); } catch (e) { warn(`poseur ${t}`, e); return; }
          if (!r) return;
          let list;
          try { list = (Array.isArray(r) ? r : [r]).map((x) => checkObject(doc, Object.assign({ page: rec.index }, x), t)); } catch (e) { warn(`poseur ${t}`, e); return; }
          A.placeObjects(doc, list);
        },
      });
    },
  };

  // ---------------------------------------------------------------- objets
  // Primitive de repli : cadre barré rouge (erreur de dessin de l'extension : jamais de perte silencieuse, ni à l'écran ni dans le PDF)
  const errorPrims = (o) => {
    if (![o.cx, o.cy, o.w, o.h].every(Number.isFinite)) return [];
    const c = Shapes.rectCorners(o);
    const st = { color: [0.85, 0.1, 0.1], width: 1, opacity: 1, dash: null };
    return [{ kind: 'path', segs: Shapes.polySegs(c, true), fill: null, stroke: st, blend: null },
      { kind: 'path', segs: Shapes.polySegs([c[0], c[2]], false), fill: null, stroke: st, blend: null },
      { kind: 'path', segs: Shapes.polySegs([c[1], c[3]], false), fill: null, stroke: st, blend: null }];
  };
  let drawWarned = false;
  const objects = {
    // impl : { label, primitives(o, measure, ctx) (obligatoire), defaults?() , kind: 'frame' (cadre cx, cy, w, h, rot ; seul genre en v1),
    //          solid? (cliquable à l'intérieur), aspectLocked? (proportions gardées, Maj = libre), noRotate?, bounds?, hit? }
    register(name, impl = {}) {
      need('objects');
      const t = typeName(name);
      if (Shapes.registered(t) || PdfEdit.knownType(t)) fail(`type ${t} déjà enregistré`);
      if (typeof impl.primitives !== 'function') fail(`type ${t} : primitives attendues`);
      if (impl.kind !== undefined && impl.kind !== 'frame') fail(`type ${t} : seul le genre « frame » (cadre) est pris en charge en v1`);
      const prims = (o, m, c) => {
        try { const r = impl.primitives(o, m, c); if (Array.isArray(r)) return r; throw new Error('liste de primitives attendue'); } catch (e) {
          if (!drawWarned) { drawWarned = true; toast(`${label} : erreur de dessin, objet affiché barré.`, 6000); }
          warn(`dessin de ${t}`, e);
          return errorPrims(o);
        }
      };
      const reg = { primitives: prims, label: typeof impl.label === 'string' ? impl.label : t, noRotate: !!impl.noRotate };
      reg.defaults = guard(`valeurs par défaut de ${t}`, () => Object.assign({ cx: 0, cy: 0, w: 40, h: 40, rot: 0 }, typeof impl.defaults === 'function' ? impl.defaults() : {}));
      if (typeof impl.bounds === 'function') reg.bounds = guard(`bornes de ${t}`, impl.bounds);
      if (typeof impl.hit === 'function') reg.hit = guard(`sélection de ${t}`, impl.hit);
      Shapes.FRAME.add(t);
      if (impl.solid) Shapes.SOLID.add(t);
      if (impl.aspectLocked) Shapes.ASPECT_LOCKED.add(t);
      Shapes.register(t, reg);
      PdfEdit.registerShapeType(t); // écriture = mêmes primitives que l'aperçu
      ownTypes.add(t);
      undo.push(() => { Shapes.unregister(t); PdfEdit.unregisterType(t); ownTypes.delete(t); });
      return t;
    },
    // Champs du panneau Propriétés : nom d'un champ commun (color, opacity, width, dash, fill) ou
    // { k, label, kind, options, min, max, step, def, empty, when(o), get(o), group }
    fields(type, list) {
      need('objects');
      const t = typeName(type);
      if (!own(t)) fail(`champs : type ${t} non enregistré par l'extension`);
      if (!Array.isArray(list)) fail('champs : liste attendue');
      for (const f of list) {
        if (typeof f === 'string') {
          if (!CORE_FIELDS.includes(f)) fail(`champ commun « ${f} » inconnu (${CORE_FIELDS.join(', ')})`);
          const core = A.FIELDS.find((x) => x.k === f && !x.ext);
          core.types = core.types.concat([t]); // nouveau tableau : jamais muter une liste partagée (ex. ALL, Measure.TYPES)
          undo.push(() => { core.types = core.types.filter((x) => x !== t); });
          continue;
        }
        if (!isObj(f) || typeof f.k !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(f.k) || RESERVED_KEYS.has(f.k)) fail(`champ « ${f && f.k} » : clé invalide`);
        if (!FIELD_KINDS.includes(f.kind)) fail(`champ ${f.k} : genre « ${f.kind} » inconnu`);
        const x = Object.assign({}, f, { types: [t], ext: ext.id, label: String(f.label || f.k) });
        if (typeof f.when === 'function') x.when = (o) => { try { return !!f.when(clone(o)); } catch (e) { warn(`champ ${f.k}`, e); return false; } };
        if (typeof f.get === 'function') x.get = guard(`champ ${f.k}`, (o) => f.get(clone(o)));
        if (typeof f.options === 'function') x.options = (o) => { try { return f.options(clone(o)) || []; } catch (e) { warn(`champ ${f.k}`, e); return []; } };
        A.FIELDS.push(x);
        undo.push(() => { const i = A.FIELDS.indexOf(x); if (i >= 0) A.FIELDS.splice(i, 1); });
      }
    },
    // Modification composée : fn(copie de l'objet, clé, valeur, measure) → clés à changer (une étape), ou null (réglage simple)
    patch(type, fn) {
      need('objects');
      const t = typeName(type);
      if (!own(t)) fail(`correctif : type ${t} non enregistré par l'extension`);
      if (typeof fn !== 'function') fail('correctif : fonction attendue');
      A.propPatch[t] = (o, key, value) => { try { const r = fn(clone(o), key, value, A.measure); return r ? cleanPatch(r) : null; } catch (e) { warn(`correctif de ${t}`, e); return null; } };
      undo.push(() => { delete A.propPatch[t]; });
    },
  };

  // ---------------------------------------------------------------- événements
  const events = {
    on(name, fn) {
      need('events');
      if (!listeners.has(name)) fail(`événement « ${name} » inconnu (${EVENTS.join(', ')})`);
      if (typeof fn !== 'function') fail('événement : fonction attendue');
      const l = { ext, fn };
      listeners.get(name).add(l);
      const off = () => listeners.get(name).delete(l);
      undo.push(off);
      return off;
    },
  };

  // ---------------------------------------------------------------- document actif
  const docOrFail = () => { const d = store.active; if (!d) fail('aucun document ouvert'); return d; };
  const document_ = {
    active() { need('document.read', 'document.write'); return docInfo(store.active); },
    edits(filter = {}) {
      need('document.read', 'document.write');
      const d = store.active;
      if (!d) return [];
      return clone(d.edits.filter((e) => !filter.type || e.type === filter.type));
    },
    measure() { need('document.read', 'document.write'); const d = store.active; return d ? clone({ scales: d.measure.scales, unit: d.measure.unit, precision: d.measure.precision }) : null; },
    // Ajout (une étape d'historique) : types de l'extension seulement ; renvoie les identifiants
    add(o) {
      need('document.write');
      const d = docOrFail();
      const list = (Array.isArray(o) ? o : [o]).map((x) => checkObject(d, x, null));
      if (!list.length) return [];
      const ids = DocModel.addEdits(d, list);
      A.changed(d);
      return ids;
    },
    // Modification (une étape) : fn(copie) → clés à changer ; objets de l'extension seulement
    update(ids, fn) {
      need('document.write');
      const d = docOrFail();
      if (!Array.isArray(ids) || typeof fn !== 'function') fail('update(ids, fn) attendu');
      for (const id of ids) { const e = DocModel.getEdit(d, id); if (!e) fail(`objet ${id} introuvable`); if (!own(e.type)) fail(`objet ${id} (${e.type}) : pas un objet de l'extension`); }
      if (!ids.length) return;
      const patches = new Map(ids.map((id) => [id, cleanPatch(fn(clone(DocModel.getEdit(d, id))))]));
      DocModel.updateEdits(d, ids, (e) => patches.get(e.id));
      A.changed(d);
    },
  };

  // ---------------------------------------------------------------- réglages, aide, interface
  const settings = {
    get() { need('settings'); return host.extSettingsGet(ext.id); },
    set(patch) { need('settings'); return host.extSettingsSet(ext.id, clone(patch)); },
  };
  const help = {
    addTopic(o = {}) {
      need('help');
      if (typeof o.id !== 'string' || !NAME.test(o.id)) fail('rubrique d\'aide : identifiant attendu (minuscules, chiffres, tirets)');
      if (typeof o.title !== 'string' || !o.title.trim() || typeof o.html !== 'string') fail('rubrique d\'aide : titre et html attendus');
      const id = `ext-${ext.id}-${o.id}`;
      if (!Help.addSection({ id, title: o.title, html: o.html })) fail(`rubrique ${id} déjà présente`);
      undo.push(() => Help.removeSection(id));
      return id;
    },
  };
  const ui = {
    toast: (msg, ms) => toast(String(msg), Number.isFinite(ms) ? ms : undefined),
    ask: (o) => askChoice(o),
  };

  const api = deepFreeze({ apiVersion: API_VERSION, id: ext.id, version: ext.version, commands, ribbon, tools, objects, events, document: document_, settings, help, ui });
  function dispose() {
    disposed = true;
    for (const f of undo.reverse()) { try { f(); } catch (e) { console.warn(label + ' : retrait incomplet :', e && e.message); } }
    undo.length = 0;
  }
  return { api, dispose };
}
