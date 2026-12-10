// Onglet « Mesure » : outils (distance, polyligne, surface, angle, cote, cercle, trou), échelle et calibrage, aimantation,
// panneau « Mesures » (tableau, tri, filtre, totaux), export CSV. Les calculs et le dessin sont dans src/measure.js ;
// l'aimantation dans src/snap-geometry.js. Les outils s'enregistrent auprès d'annotate.js (registerTool).
// Cote : toujours posée ALIGNÉE (3 clics) ; horizontale / verticale = Ortho (F8). Aucune touche propre à l'outil (H / V / A retirées).
// Échelle : chaque mesure à longueur garde l'échelle avec laquelle elle a été posée (o.scale, Measure.scaleAtPose) ; changer l'échelle
// d'une page ou d'un bloc fige d'abord les mesures qui la suivaient (Measure.applyScaleChange), en UNE étape d'historique.
import { $, api, bus, store, toast } from './ui.js';
import * as V from './viewer.js';
import * as A from './annotate.js';
import * as Settings from './settings.js';
import * as Sidebar from './sidebar.js';
import * as Osnap from './osnap-ui.js';

const { DocModel, Measure, Dimension } = window;
const clone = (o) => JSON.parse(JSON.stringify(o));
const rt = (doc) => doc.runtime;
const SVGNS = 'http://www.w3.org/2000/svg';

// Nombre de points : n fixe, ou min (nombre variable : double-clic / Entrée pour terminer).
const SPEC = {
  'm-dist': { n: 2, label: 'Distance' }, 'm-dim': { n: 3, label: 'Cote' }, 'm-angle': { n: 3, label: 'Angle' }, 'm-circle': { n: 3, label: 'Cercle' },
  'm-poly': { n: 0, min: 2, label: 'Polyligne (mesure)' }, 'm-area': { n: 0, min: 3, label: 'Surface' },
  'm-hole': { n: 0, min: 3, label: 'Trou dans une surface' }, 'm-calib': { n: 2, label: 'Calibrer' },
};
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const state = (doc) => rt(doc).mx || null;

// ----------------------------------------------------------------------------- accroches (src/js/osnap-ui.js)
// Index des tracés de la page : calculé en tâche de fond (osnap-ui), réexporté ici pour les modules qui l'importaient (légende).
export const snapIndex = Osnap.pageIndex;
export const snapPending = Osnap.pagePending;

const angle15 = (dx, dy) => { const L = Math.hypot(dx, dy); const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12); return [L * Math.cos(a), L * Math.sin(a)]; };

// Point effectif sous la souris : accroché (modes de la barre d'état ; Perpendiculaire / Parallèle depuis le dernier point posé), sinon
// Ortho (F8), sinon contraint à 15° avec Maj. Alt = point libre.
function pointFor(doc, rec, ev) {
  const s = state(doc);
  const last = s && s.points.length ? s.points[s.points.length - 1] : null;
  let { pt, snap } = Osnap.snapAt(doc, rec, A.pdfPoint(rec, ev), ev, { from: last });
  if (!snap && ev.shiftKey && last) {
    const [dx, dy] = angle15(pt[0] - last[0], pt[1] - last[1]);
    pt = [last[0] + dx, last[1] + dy];
  }
  return { pt, snap };
}

// ----------------------------------------------------------------------------- aperçu pendant le tracé
// Cote (3 clics, comme Tekla) : clic 1 = p1, clic 2 = p2, clic 3 = position de la ligne de cote (décalage). Toujours ALIGNÉE sur p1 → p2
// (une cote horizontale ou verticale se pose avec Ortho, F8) ; les cotes horizontales / verticales existantes restent lues (dimension.js).
function dimObject(s, pts) {
  const base = Object.assign(clone(A.defaultsOf('m-dim')), { page: s.rec.index });
  const [p1, p2] = pts;
  const o = Dimension.create(base, p1, p2, 'aligned');
  if (pts.length >= 3) o.offset = Dimension.offsetFor(o, pts[2]);
  return o;
}

function previewObject(s, pts) {
  const type = s.type;
  const base = (t) => Object.assign(clone(A.defaultsOf(t)), { type: t, page: s.rec.index });
  if (type === 'm-dim' && pts.length >= 2) return dimObject(s, pts);
  const line = (p) => Object.assign(base('line'), { points: p });
  const n = pts.length;
  if (n < 2) return null;
  if (type === 'm-calib') return line(pts);
  if (type === 'm-hole') return n >= 3 ? Object.assign(base('polygon'), { points: pts }) : line(pts);
  if (type === 'm-angle' || type === 'm-circle') return n >= 3 ? Object.assign(base(type), { points: pts }) : line(pts);
  if (type === 'm-area') return n >= 3 ? Object.assign(base(type), { points: pts }) : line(pts);
  return Object.assign(base(type), { points: pts });
}

function preview(doc, rec) {
  const s = state(doc);
  const pts = s ? (s.cursor ? [...s.points, s.cursor] : [...s.points]) : [];
  const obj = s && s.rec === rec ? previewObject(s, pts) : null;
  A.setTmp(doc, rec, obj ? { obj } : null); // le repère d'accroche est dessiné par le calque temporaire (osnap-ui)
}

// ----------------------------------------------------------------------------- création
function addHole(doc, pageIdx, pts) {
  const inside = (poly, p) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const areas = doc.edits.filter((e) => e.type === 'm-area' && e.page === pageIdx && inside(e.points, pts[0]));
  const target = areas[areas.length - 1];
  if (!target) { toast('Le trou doit commencer à l\'intérieur d\'une surface mesurée.', 4000); return; }
  if (A.isLocked(target)) { toast(A.LOCKED_MSG + '.', 2500); return; } // surface verrouillée : géométrie figée
  DocModel.updateEdits(doc, [target.id], (e) => ({ holes: [...(e.holes || []), pts] }));
  A.changed(doc);
}

// Règle A : à la pose, l'échelle effective (bloc qui contiendra l'objet, sinon page) est copiée dans o.scale ; sans échelle, rien
// (mesure « * », elle suivra la future échelle). Une échelle restée dans les réglages de l'outil (panneau Propriétés) ne compte pas.
function poseScale(doc, o) {
  delete o.scale;
  if (!Measure.SCALED.includes(o.type)) return;
  let b = null;
  if (!o.blocId && doc.blocs && doc.blocs.length) { try { const p = window.Blocs.anchorOf(o, A.measure); b = p && window.Blocs.at(doc.blocs, o.page, p); } catch { b = null; } }
  const s = Measure.scaleAtPose(b ? Object.assign({}, o, { blocId: b.id }) : o, A.measureCtx(doc));
  if (s) o.scale = s;
}

function finish(doc) {
  const s = state(doc);
  if (!s) return false;
  rt(doc).mx = null;
  Osnap.clearMark(doc);
  A.setTmp(doc, s.rec, null);
  const spec = SPEC[s.type];
  if (s.points.length < (spec.n || spec.min)) return true;
  if (s.type === 'm-calib') { openScale(doc, dist(s.points[0], s.points[1]), s.rec.index, { points: s.points }); return true; }
  if (s.type === 'm-hole') { addHole(doc, s.rec.index, s.points); return true; }
  const o = s.type === 'm-dim' ? dimObject(s, s.points) : Object.assign(clone(A.defaultsOf(s.type)), { type: s.type, page: s.rec.index, points: s.points });
  poseScale(doc, o);
  A.afterCreate(doc, DocModel.addEdit(doc, o));
  A.changed(doc);
  return true;
}

const tool = {
  down(doc, rec, ev) {
    let s = state(doc);
    if (s && s.rec !== rec) return;
    const spec = SPEC[doc.tool];
    const { pt, snap } = pointFor(doc, rec, ev);
    if (!s) s = rt(doc).mx = { rec, type: doc.tool, points: [], cursor: null };
    else if (!spec.n && ev.detail >= 2) { finish(doc); return; } // double-clic : terminer
    const first = s.points[0];
    if (!spec.n && s.points.length >= 3 && first) { // clic sur le 1er point : fermer
      const f = A.toPx(rec)(first[0], first[1]);
      const [lx, ly] = A.localXY(rec, ev);
      if (Math.hypot(f[0] - lx, f[1] - ly) < 9) { finish(doc); return; }
    }
    const last = s.points[s.points.length - 1];
    if (!last || dist(last, pt) > 1e-6) s.points.push(pt);
    if (spec.n && s.points.length >= spec.n) { finish(doc); return; }
    s.cursor = pt;
    preview(doc, rec, snap);
  },
  move(doc, rec, ev) {
    const s = state(doc);
    if (s && s.rec !== rec) return;
    const { pt, snap } = pointFor(doc, rec, ev);
    if (s) s.cursor = pt;
    preview(doc, rec, snap);
  },
  cancel(doc) {
    const s = state(doc);
    if (!s) return false;
    rt(doc).mx = null;
    Osnap.clearMark(doc);
    A.setTmp(doc, s.rec, null);
    return true;
  },
  finish(doc) { return finish(doc); },
};

// ----------------------------------------------------------------------------- échelle et calibrage
let dlg = null; // { doc, page, picked, mode }

function ratioChoice(sc) {
  if (!sc) return null;
  const n = Measure.ratioOf(sc);
  return Number.isFinite(n) ? n : null;
}

function setMode(mode) {
  dlg.mode = mode;
  $('mc-tab-ratio').setAttribute('aria-selected', String(mode === 'ratio'));
  $('mc-tab-pts').setAttribute('aria-selected', String(mode === 'pts'));
  $('mc-ratio').hidden = mode !== 'ratio';
  $('mc-pts').hidden = mode !== 'pts';
}

// o.points : points du calibrage (bloc qui les contient présélectionné) ; o.bloc : id du bloc présélectionné.
export function openScale(doc, pickedPt, pageIdx, o) {
  if (!doc) return;
  const page = pageIdx === undefined ? doc.page : pageIdx;
  dlg = { doc, page, picked: pickedPt || 0, mode: pickedPt ? 'pts' : 'ratio' };
  // Cible : la page, ou un bloc de la page (échelle propre d'un détail, contrat § 4)
  const blocs = (doc.blocs || []).filter((b) => b.page === page);
  const tsel = $('mc-target');
  tsel.replaceChildren();
  const opt = (v, t) => { const x = document.createElement('option'); x.value = v; x.textContent = t; tsel.append(x); };
  opt('', `Page ${page + 1}`);
  for (const b of blocs) opt(b.id, `Bloc ${b.id}${b.label ? ' : ' + b.label : ''}`);
  const mid = o && o.points ? [(o.points[0][0] + o.points[1][0]) / 2, (o.points[0][1] + o.points[1][1]) / 2] : null;
  const pre = (o && o.bloc) || (mid && window.Blocs.at(doc.blocs || [], page, mid) || {}).id || '';
  tsel.value = pre;
  $('mc-target-row').hidden = !blocs.length;
  const target = () => blocs.find((b) => b.id === tsel.value) || null;
  dlg.target = target;
  const sc = target() ? target().scale || null : doc.measure.scales[page];
  const sel = $('mc-preset');
  sel.replaceChildren();
  for (const n of Measure.PRESETS) { const o = document.createElement('option'); o.value = String(n); o.textContent = String(n); sel.append(o); }
  const other = document.createElement('option'); other.value = 'custom'; other.textContent = 'Autre…'; sel.append(other);
  const cur = ratioChoice(sc);
  if (cur && Measure.PRESETS.includes(Math.round(cur)) && Math.abs(cur - Math.round(cur)) < 1e-6) sel.value = String(Math.round(cur));
  else if (cur) { sel.value = 'custom'; $('mc-custom').value = String(Math.round(cur * 100) / 100); }
  else sel.value = '50';
  $('mc-custom').disabled = sel.value !== 'custom';
  $('mc-all').checked = false;
  $('mc-all').disabled = !!target();
  $('mc-len').value = '';
  $('mc-picked').textContent = dlg.picked ? `${Measure.fmtNum(dlg.picked * Measure.MM_PER_PT, 1)} mm sur le papier` : 'aucune : utilisez « Tracer deux points… »';
  $('mcdlg-title').textContent = target() ? `Échelle du bloc ${target().id}` : `Échelle de la page ${page + 1}`;
  $('mc-note').textContent = `Échelle actuelle : ${Measure.scaleLabel(sc)}. Les cotes déjà posées gardent leur échelle ; pour en changer une, utilisez le panneau Propriétés.`;
  $('mc-clear').disabled = !sc;
  setMode(dlg.mode);
  $('mcdlg').hidden = false;
  (dlg.mode === 'pts' ? $('mc-len') : sel).focus();
}

function closeScale() { $('mcdlg').hidden = true; dlg = null; }

// Règles B, C, D : échelle d'un bloc ou de page(s) (« Toutes les pages », suppression comprise) ; les mesures qui suivaient l'ancienne
// échelle la gardent (o.scale) ; échelle et mesures en UNE étape d'historique.
function applyScale(scale) { // scale null : supprime
  const { doc, page } = dlg;
  const tb = dlg.target && dlg.target();
  const target = tb ? { blocId: tb.id } : { pages: $('mc-all').checked ? Array.from({ length: V.pageCount(doc) }, (_, i) => i) : [page] };
  DocModel.commit(doc, (d) => { Measure.applyScaleChange(d, target, scale); });
  closeScale();
  A.changed(doc);
}

function okScale() {
  if (!dlg) return;
  if (dlg.mode === 'ratio') {
    const n = $('mc-preset').value === 'custom' ? Number($('mc-custom').value) : Number($('mc-preset').value);
    if (!(n > 0)) { toast('Indiquez une échelle valide.', 3000); return; }
    applyScale(Measure.scaleFromRatio(n));
  } else {
    const sc = Measure.scaleFromTwoPoints(dlg.picked, Number($('mc-len').value), $('mc-unit').value);
    if (!sc) { toast(dlg.picked ? 'Indiquez la longueur réelle.' : 'Tracez d\'abord deux points sur le plan.', 3000); return; }
    applyScale(sc);
  }
}

function initScaleDialog() {
  $('mc-tab-ratio').addEventListener('click', () => dlg && setMode('ratio'));
  $('mc-tab-pts').addEventListener('click', () => dlg && setMode('pts'));
  $('mc-target').addEventListener('change', () => { // cible changée : la boîte se recharge (échelle actuelle de la cible), saisie gardée
    if (!dlg) return;
    const d = dlg, len = $('mc-len').value, unit = $('mc-unit').value;
    openScale(d.doc, d.picked, d.page, { bloc: $('mc-target').value || '' });
    $('mc-len').value = len; $('mc-unit').value = unit;
    setMode(d.mode);
  });
  $('mc-preset').addEventListener('change', () => { $('mc-custom').disabled = $('mc-preset').value !== 'custom'; if (!$('mc-custom').disabled) $('mc-custom').focus(); });
  $('mc-ok').addEventListener('click', okScale);
  $('mc-cancel').addEventListener('click', closeScale);
  $('mc-clear').addEventListener('click', () => dlg && applyScale(null));
  $('mc-draw').addEventListener('click', () => { const d = dlg && dlg.doc; closeScale(); if (d) A.setTool(d, 'm-calib'); });
  $('mcdlg').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeScale(); }
    else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); e.stopPropagation(); okScale(); }
    else e.stopPropagation();
  }, true);
  $('scale-label').addEventListener('click', () => openScale(store.active));
}

// ----------------------------------------------------------------------------- réglages d'affichage, persistance
function setDisplay(doc, patch) {
  DocModel.setMeasure(doc, patch);
  A.changed(doc);
}

const measuresOf = (doc) => doc.edits.filter((e) => Measure.isMeasure(e));
const lastSaved = new WeakMap();
function persist(doc) {
  if (!doc || !doc.path || !doc.runtime.mxLoaded) return;
  const data = JSON.stringify({ scales: doc.measure.scales, unit: doc.measure.unit, precision: doc.measure.precision, include: doc.measure.include });
  if (lastSaved.get(doc) === data) return;
  lastSaved.set(doc, data);
  api.measureSave(doc.path, JSON.parse(data));
}
function ensureLoaded(doc) {
  if (!doc || doc.runtime.mxLoaded !== undefined) return;
  doc.runtime.mxLoaded = false;
  const done = (d) => {
    if (d && d.scales) {
      Object.assign(doc.measure, { scales: d.scales, unit: d.unit || doc.measure.unit, precision: d.precision === undefined ? doc.measure.precision : d.precision, include: d.include !== false });
      lastSaved.set(doc, JSON.stringify({ scales: doc.measure.scales, unit: doc.measure.unit, precision: doc.measure.precision, include: doc.measure.include }));
    }
    doc.runtime.mxLoaded = true;
    if (d) { A.renderAll(doc); refresh(); }
  };
  if (!doc.path) { done(null); return; }
  api.measureLoad(doc.path).then(done, () => done(null));
}

// ----------------------------------------------------------------------------- ruban et barre d'état
export function ribbonState(cmd, doc) {
  if (!cmd.startsWith('m-')) return null;
  const sel = doc ? doc.selection.map((id) => DocModel.getEdit(doc, id)).filter((e) => Measure.isMeasure(e)) : [];
  switch (cmd) {
    case 'm-snap': return { disabled: !doc, pressed: Settings.get('snap') !== false };
    case 'm-include': return { disabled: !doc, pressed: !!doc && doc.measure.include !== false };
    case 'm-lock': return { disabled: !sel.length };
    case 'm-panel': return { disabled: !doc, pressed: Sidebar.isOpen() && $('sbtab-measures').getAttribute('aria-selected') === 'true' };
    case 'm-csv': return { disabled: !doc || !measuresOf(doc).length };
    default: return { disabled: !doc };
  }
}

function refresh() {
  const doc = store.active;
  const lab = $('scale-label');
  lab.disabled = !doc;
  if (!doc) { lab.textContent = ''; lab.classList.remove('uncal'); return; }
  const sc = doc.measure.scales[doc.page];
  lab.textContent = 'Échelle : ' + Measure.scaleLabel(sc);
  lab.classList.toggle('uncal', !sc);
  if (document.activeElement !== $('m-unit')) $('m-unit').value = doc.measure.unit;
  if (document.activeElement !== $('m-prec')) $('m-prec').value = String(doc.measure.precision);
  $('m-unit').disabled = $('m-prec').disabled = false;
  renderPanel(doc);
}

function lockSelection(doc) {
  const sel = doc.selection.map((id) => DocModel.getEdit(doc, id)).filter((e) => Measure.isMeasure(e));
  if (!sel.length) { toast('Sélectionnez une mesure.', 2500); return; }
  const unlock = sel.every((e) => Measure.forcedText(e));
  DocModel.updateEdits(doc, sel.map((e) => e.id), (e) => {
    const v = unlock ? null : Measure.describe(Object.assign({}, e, { label: '', lockedText: null, textOverride: null }), A.measureCtx(doc));
    return e.type === 'm-dim' ? { lockedText: v, textOverride: v } : { lockedText: v }; // cote : textOverride = lockedText (contrat § 5)
  });
  A.changed(doc);
  toast(unlock ? 'Valeur déverrouillée : elle suit à nouveau l\'échelle.' : 'Valeur verrouillée : elle ne suit plus l\'échelle.', 2500);
}

async function exportCsv(doc) {
  const rows = measuresOf(doc).sort((a, b) => a.page - b.page || a.id - b.id).map((e) => Measure.rowOf(e, A.measureCtx(doc)));
  if (!rows.length) { toast('Aucune mesure à exporter.', 3000); return; }
  const name = doc.name.replace(/\.pdf$/i, '') + '-mesures.csv';
  const r = await api.saveText(Measure.CSV_BOM + Measure.toCsv(rows, doc.measure.precision), name, 'Fichier CSV', 'csv');
  if (r && r.saved) toast('Mesures exportées : ' + r.path, 4000);
}

// Commandes du ruban (data-cmd) ; app.js les fusionne dans sa table.
export const commands = {
  'm-scale': () => openScale(store.active),
  'm-snap': () => Osnap.toggleSnap(),
  'm-include': () => { const d = store.active; if (d) setDisplay(d, { include: d.measure.include === false }); },
  'm-lock': () => { const d = store.active; if (d) lockSelection(d); },
  'm-csv': () => { const d = store.active; if (d) exportCsv(d); },
  'm-panel': () => { Sidebar.showTab('sbtab-measures'); refresh(); },
};

// ----------------------------------------------------------------------------- panneau « Mesures »
const panel = { sort: 'page', dir: 1, type: 'all', onlyPage: false };
const COLS = [['page', 'Page'], ['typeId', 'Type'], ['name', 'Libellé'], ['value', 'Valeur']];
const fmtRow = (r, p) => Measure.fmtNum(r.value, r.kind === 'angle' ? Math.min(p, 2) : p) + ' ' + r.unit + (!r.calibrated && r.kind !== 'angle' && !r.locked ? ' *' : '');

function renderPanel(doc) {
  const el = $('sb-measures');
  if (el.hidden || !doc) return;
  const p = doc.measure.precision;
  let rows = measuresOf(doc).map((e) => Measure.rowOf(e, A.measureCtx(doc)));
  const all = rows;
  if (panel.type !== 'all') rows = rows.filter((r) => r.typeId === panel.type);
  if (panel.onlyPage) rows = rows.filter((r) => r.page === doc.page + 1);
  const key = panel.sort;
  rows.sort((a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0) * panel.dir || a.id - b.id);
  const root = document.createElement('div');
  root.className = 'm-panel';

  const bar = document.createElement('div');
  bar.className = 'm-bar';
  const sel = document.createElement('select');
  sel.setAttribute('aria-label', 'Filtrer par type');
  for (const [v, t] of [['all', 'Tous les types'], ...Measure.TYPES.map((t) => [t, Measure.LABELS[t]])]) { const o = document.createElement('option'); o.value = v; o.textContent = t; if (v === panel.type) o.selected = true; sel.append(o); }
  sel.addEventListener('change', () => { panel.type = sel.value; renderPanel(store.active); });
  const lab = document.createElement('label');
  const cb = document.createElement('input');
  cb.type = 'checkbox'; cb.checked = panel.onlyPage;
  cb.addEventListener('change', () => { panel.onlyPage = cb.checked; renderPanel(store.active); });
  lab.append(cb, document.createTextNode(' Page courante'));
  const csv = document.createElement('button');
  csv.type = 'button'; csv.className = 'secondary'; csv.textContent = 'Exporter en CSV'; csv.disabled = !all.length;
  csv.addEventListener('click', () => exportCsv(store.active));
  bar.append(sel, lab, csv);
  root.append(bar);

  if (!rows.length) {
    const m = document.createElement('p');
    m.className = 'muted';
    m.textContent = all.length ? 'Aucune mesure pour ce filtre.' : 'Aucune mesure. Choisissez un outil dans l\'onglet « Mesure » du ruban.';
    root.append(m);
  } else {
    const table = document.createElement('table');
    const head = document.createElement('tr');
    for (const [k, t] of COLS) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = t + (panel.sort === k ? (panel.dir > 0 ? ' ▲' : ' ▼') : '');
      th.tabIndex = 0;
      const go = () => { if (panel.sort === k) panel.dir = -panel.dir; else { panel.sort = k; panel.dir = 1; } renderPanel(store.active); };
      th.addEventListener('click', go);
      th.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      head.append(th);
    }
    table.append(head);
    for (const r of rows) {
      const tr = document.createElement('tr');
      tr.className = 'm-row' + (doc.selection.includes(r.id) ? ' sel' : '');
      tr.dataset.id = String(r.id);
      tr.tabIndex = 0;
      const cells = [r.page, r.type, r.name, fmtRow(r, p)];
      cells.forEach((c, i) => { const td = document.createElement('td'); td.textContent = String(c); if (i === 3) td.className = 'num'; tr.append(td); });
      const go = () => { A.setTool(doc, 'select'); A.selectIds(doc, [r.id]); const e = DocModel.getEdit(doc, r.id); if (e) V.goToPage(doc, e.page); bus.emit('doc-changed', doc); };
      tr.addEventListener('click', go);
      tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      table.append(tr);
    }
    root.append(table);
    const tot = document.createElement('ul');
    tot.className = 'm-tot';
    tot.setAttribute('aria-label', 'Totaux par type');
    for (const t of Measure.totalsByType(rows)) {
      const li = document.createElement('li');
      const a = document.createElement('span'); a.textContent = `${t.type} (${t.count})`;
      const b = document.createElement('strong'); b.textContent = t.kind === 'angle' ? '' : Measure.fmtNum(t.total, p) + ' ' + t.unit;
      li.append(a, b); tot.append(li);
    }
    root.append(tot);
  }
  el.replaceChildren(root);
}

// ----------------------------------------------------------------------------- initialisation
export function initMeasure() {
  for (const t of Object.keys(SPEC)) A.registerTool(t, SPEC[t].label, tool);
  const MT = Measure.TYPES;
  A.FIELDS.push(
    { k: 'label', label: 'Libellé', kind: 'text', empty: true, types: MT },
    { k: 'color', label: 'Couleur', kind: 'color', types: MT },
    { k: 'width', label: 'Épaisseur', kind: 'number', min: 0.5, max: 20, step: 0.5, types: MT },
    { k: 'size', label: 'Taille du texte', kind: 'number', min: 6, max: 48, step: 1, types: MT },
    { k: 'showDelta', label: 'Afficher dX / dY', kind: 'bool', types: ['m-dist'] },
    { k: 'showSegments', label: 'Longueur de chaque segment', kind: 'bool', types: ['m-poly'] },
    { k: 'offset', label: 'Décalage de la cote', kind: 'number', min: -200, max: 200, step: 1, types: ['m-dim'] },
  );
  initScaleDialog();
  $('m-unit').addEventListener('change', () => { const d = store.active; if (d) setDisplay(d, { unit: $('m-unit').value }); });
  $('m-prec').addEventListener('change', () => { const d = store.active; if (d) setDisplay(d, { precision: Number($('m-prec').value) }); });
  $('sbtab-measures').addEventListener('click', () => setTimeout(() => { renderPanel(store.active); bus.emit('view', store.active); }, 0));
  for (const ev of ['doc-changed', 'page', 'tool', 'view']) bus.on(ev, onChange);
  onChange();
}

// Appelé aussi par app.js à chaque rafraîchissement de la barre d'état (ouverture, changement d'onglet…).
export function onChange() { const d = store.active; ensureLoaded(d); refresh(); persist(d); }
