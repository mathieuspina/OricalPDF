// Accroches objet (interface) : index des tracés de chaque page (calcul en tâche de fond, cache par page), géométrie des objets Orical de la
// page (cache par état du document), recherche (src/osnap.js), Ortho, repères (glyphe par mode + infobulle), barre d'état (« Accroches » F3,
// menu des modes et tolérance, « Ortho » F8). Utilisé par les outils de mesure (cote comprise), la pointe de la légende et les poignées de
// points. Alt pendant le tracé : point libre (ni accroche ni Ortho). Réglages : snap (accroches actives), osnap (modes), osnapTol (px), ortho.
import { $, bus, store, toast } from './ui.js';
import * as V from './viewer.js';
import * as A from './annotate.js';
import * as Settings from './settings.js';

const { OSnap, SnapGeometry, Shapes, Measure } = window;
const SVGNS = 'http://www.w3.org/2000/svg';
const rt = (doc) => doc.runtime;
const TOL_DEFAULT = 10;
export const tolPx = () => { const t = Number(Settings.get('osnapTol')); return Number.isFinite(t) && t >= 3 && t <= 40 ? t : TOL_DEFAULT; };
export const modes = () => OSnap.normalizeModes(Settings.get('osnap'));
export const enabled = () => Settings.get('snap') !== false;
export const orthoOn = () => Settings.get('ortho') === true;

// ----------------------------------------------------------------------------- index des tracés de la page (cache par uid de page)
export function pageIndex(doc, rec) {
  const r = rt(doc);
  const cache = r.mxSnap || (r.mxSnap = {});
  const c = cache[rec.uid];
  if (c) return c.idx || null;
  const entry = cache[rec.uid] = { idx: null, done: false };
  busy(+1);
  entry.ready = (async () => {
    try {
      const ol = await rec.page.getOperatorList();
      const g = SnapGeometry.extract(ol, V.OPS);
      const v = rec.page.view;
      entry.idx = new OSnap.Index(g, { x0: v[0], y0: v[1], w: v[2] - v[0], h: v[3] - v[1] });
    } catch { /* pas d'accroche sur cette page */ }
    entry.done = true;
    busy(-1);
    return entry.idx;
  })();
  return null;
}
// Analyse en cours pour cette page : promesse de l'index (null si l'analyse est finie ou n'a pas commencé).
export function pagePending(doc, rec) {
  const c = (rt(doc).mxSnap || {})[rec.uid];
  return c && !c.done ? c.ready : null;
}
let busyCount = 0;
function busy(d) {
  busyCount = Math.max(0, busyCount + d);
  const el = document.getElementById('snap-busy');
  if (el) el.hidden = busyCount === 0;
}

// ----------------------------------------------------------------------------- géométrie des objets Orical de la page (cache par état)
const pageRotOf = (rec) => (((rec.page && rec.page.rotate) || 0) + ((rec.desc && rec.desc.rot) || 0)) % 360;
function objIndex(doc, rec, exclude) {
  const r = rt(doc);
  const key = `${doc.stateId}|${rec.index}|${(exclude || []).join(',')}`;
  if (r.osnapObj && r.osnapObj.key === key) return r.osnapObj.idx;
  const skip = new Set(exclude || []);
  const prims = [];
  const ctx = { measure: A.measureCtx ? A.measureCtx(doc) : doc.measure, pageRot: pageRotOf(rec) };
  for (const o of doc.edits) {
    if (o.page !== rec.index || skip.has(o.id) || o.type === 'redact' || o.type === 'field') continue;
    try { prims.push(...Shapes.primitives(o, A.measure, ctx)); } catch { /* objet non dessinable */ }
  }
  const v = rec.page.view;
  const idx = prims.length ? new OSnap.Index(SnapGeometry.fromPrims(prims), { x0: v[0], y0: v[1], w: v[2] - v[0], h: v[3] - v[1] }) : null;
  r.osnapObj = { key, idx };
  return idx;
}

// ----------------------------------------------------------------------------- recherche
// Point effectif pour `pt` (coordonnées PDF) : { pt, snap } ; o = { from: dernier point posé, exclude: [ids d'objets à ignorer] }.
// Repère mémorisé dans runtime.osnapMark (dessiné par le calque temporaire) ; clearMark à la fin du geste.
export function snapAt(doc, rec, pt, ev, o) {
  const r = rt(doc);
  const opt = o || {};
  let snap = null;
  let out = pt;
  if (!(ev && ev.altKey)) {
    if (enabled()) {
      const tol = tolPx() / rec.vp.scale;
      const M = modes();
      const idx = [pageIndex(doc, rec), objIndex(doc, rec, opt.exclude)].filter(Boolean);
      if (M.par || M.ext) { // acquisition : segment survolé (gardé pour Parallèle / Prolongement, 2 au plus)
        const s = OSnap.acquire(idx, pt[0], pt[1], tol);
        const acq = r.osnapAcq || (r.osnapAcq = []);
        if (s && !acq.some((a) => a.every((v, k) => Math.abs(v - s[k]) < 1e-9))) { acq.unshift(s); acq.length = Math.min(acq.length, 2); }
      }
      snap = OSnap.find(idx, pt[0], pt[1], { tol, modes: M, from: opt.from || null, acquired: r.osnapAcq || [] });
      if (snap) out = [snap.x, snap.y];
    }
    if (!snap && orthoOn() && opt.from) { out = OSnap.ortho(opt.from, pt); snap = { x: out[0], y: out[1], kind: 'ortho', label: OSnap.LABELS.ortho, d: 0 }; }
  }
  r.osnapMark = snap ? { rec, snap, from: opt.from || null } : null;
  return { pt: out, snap };
}
export function clearMark(doc) { if (doc && rt(doc).osnapMark) { const m = rt(doc).osnapMark; rt(doc).osnapMark = null; A.renderTemp(doc, m.rec); } }
export function resetAcquired(doc) { if (doc) rt(doc).osnapAcq = []; }

// ----------------------------------------------------------------------------- repères (glyphe par mode + infobulle)
const GLYPH = {
  end: (x, y) => `M${x - 6} ${y - 6}h12v12h-12z`,
  mid: (x, y) => `M${x} ${y - 7}L${x + 7} ${y + 5}H${x - 7}Z`,
  int: (x, y) => `M${x - 6} ${y - 6}l12 12M${x + 6} ${y - 6}l-12 12`,
  perp: (x, y) => `M${x - 7} ${y - 7}V${y + 6}H${x + 7}M${x - 7} ${y - 1}H${x - 1}V${y + 6}`,
  near: (x, y) => `M${x - 6} ${y - 6}H${x + 6}L${x - 6} ${y + 6}H${x + 6}Z`,
  cen: (x, y) => `M${x + 7} ${y}A7 7 0 1 1 ${x - 7} ${y}A7 7 0 1 1 ${x + 7} ${y}`,
  quad: (x, y) => `M${x} ${y - 7}L${x + 7} ${y}L${x} ${y + 7}L${x - 7} ${y}Z`,
  par: (x, y) => `M${x - 8} ${y + 5}L${x - 1} ${y - 6}M${x + 1} ${y + 5}L${x + 8} ${y - 6}`,
  ext: (x, y) => `M${x - 4} ${y}h8M${x} ${y - 4}v8`,
  ortho: (x, y) => `M${x - 6} ${y + 6}V${y - 6}M${x - 6} ${y + 6}H${x + 6}`,
};
function tipText(doc, rec, m) {
  let t = m.snap.label;
  if (m.from) { // distance depuis le dernier point posé, en mm réels si une échelle est connue
    const ctx = A.measureCtx ? A.measureCtx(doc) : doc.measure;
    const sc = (ctx.scales || {})[rec.index];
    const dpt = Math.hypot(m.snap.x - m.from[0], m.snap.y - m.from[1]);
    if (sc && dpt > 0) t += ' · ' + Measure.fmtNum(dpt * sc.mmPerPt, 0) + ' mm';
  }
  return t;
}
function drawMarkFor(doc, rec) {
  const m = rt(doc).osnapMark;
  if (!m || m.rec !== rec) return;
  const f = A.toPx(rec);
  const [x, y] = f(m.snap.x, m.snap.y);
  const g = document.createElementNS(SVGNS, 'g');
  g.setAttribute('class', 'osnap-mark');
  g.dataset.kind = m.snap.kind;
  if ((m.snap.kind === 'ext' || m.snap.kind === 'par' || m.snap.kind === 'perp') && m.snap.ref) { // ligne d'appui en pointillés
    const s = m.snap.ref;
    const a = m.snap.kind === 'par' && m.from ? f(m.from[0], m.from[1]) : f(s[0], s[1]);
    const b = m.snap.kind === 'par' ? [x, y] : f(s[2], s[3]);
    const pts = m.snap.kind === 'ext' ? [Math.hypot(a[0] - x, a[1] - y) < Math.hypot(b[0] - x, b[1] - y) ? a : b, [x, y]] : [a, b];
    const l = document.createElementNS(SVGNS, 'path');
    l.setAttribute('class', 'osnap-guide');
    l.setAttribute('d', `M${pts[0][0]} ${pts[0][1]}L${pts[1][0]} ${pts[1][1]}`);
    g.append(l);
  }
  const p = document.createElementNS(SVGNS, 'path');
  p.setAttribute('class', 'snap-mark');
  p.setAttribute('d', (GLYPH[m.snap.kind] || GLYPH.end)(x, y));
  const txt = tipText(doc, rec, m);
  const t = document.createElementNS(SVGNS, 'text');
  t.setAttribute('class', 'osnap-tip');
  t.setAttribute('x', x + 12); t.setAttribute('y', y + 22);
  t.textContent = txt;
  const title = document.createElementNS(SVGNS, 'title');
  title.textContent = txt;
  g.append(p, t, title);
  rec.gTmp.append(g);
}

// ----------------------------------------------------------------------------- barre d'état et menu
function syncBar() {
  const doc = store.active;
  const tg = $('osnap-toggle'), or = $('osnap-ortho'), more = $('osnap-more');
  if (!tg) return;
  tg.disabled = or.disabled = more.disabled = !doc;
  tg.setAttribute('aria-pressed', String(enabled()));
  or.setAttribute('aria-pressed', String(orthoOn()));
  const M = modes();
  for (const el of document.querySelectorAll('#osnap-menu [data-osnap]')) el.setAttribute('aria-checked', String(!!M[el.dataset.osnap]));
  const tol = $('osnap-tol'); if (tol && document.activeElement !== tol) tol.value = String(tolPx());
}
export function toggleSnap() {
  Settings.set('snap', !enabled());
  syncBar();
  bus.emit('view', store.active);
  toast(enabled() ? 'Accroches aux objets activées (F3).' : 'Accroches aux objets désactivées (F3).', 1800);
}
export function toggleOrtho() {
  Settings.set('ortho', !orthoOn());
  syncBar();
  toast(orthoOn() ? 'Ortho activé (F8) : horizontal / vertical depuis le dernier point.' : 'Ortho désactivé (F8).', 1800);
}
function setMode(k, on) { const M = modes(); M[k] = on; Settings.set('osnap', M); syncBar(); }

function openMenu() {
  const menu = $('osnap-menu'), btn = $('osnap-more');
  if (!menu.hidden) { closeMenu(); return; }
  syncBar();
  menu.hidden = false;
  const r = btn.getBoundingClientRect();
  menu.style.left = Math.max(4, Math.min(window.innerWidth - menu.offsetWidth - 4, r.left)) + 'px';
  menu.style.top = Math.max(4, r.top - menu.offsetHeight - 6) + 'px';
  btn.setAttribute('aria-expanded', 'true');
  const first = menu.querySelector('[data-osnap]');
  if (first) first.focus();
}
function closeMenu() { const menu = $('osnap-menu'); if (menu.hidden) return; menu.hidden = true; $('osnap-more').setAttribute('aria-expanded', 'false'); }

export function initOsnap() {
  A.hooks.tmpExtra = drawMarkFor;
  A.hooks.snapEnd = (doc) => { clearMark(doc); };
  A.hooks.snapPoint = (doc, rec, pt, ev, o) => snapAt(doc, rec, pt, ev, o).pt;
  const menu = $('osnap-menu');
  for (const k of OSnap.MODES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'recent-item osnap-item';
    b.setAttribute('role', 'menuitemcheckbox');
    b.dataset.osnap = k;
    const glyph = document.createElementNS(SVGNS, 'svg');
    glyph.setAttribute('viewBox', '-10 -10 20 20'); glyph.setAttribute('class', 'osnap-glyph'); glyph.setAttribute('aria-hidden', 'true');
    const gp = document.createElementNS(SVGNS, 'path'); gp.setAttribute('d', GLYPH[k](0, 0)); glyph.append(gp);
    const lab = document.createElement('span'); lab.textContent = OSnap.LABELS[k];
    b.append(glyph, lab);
    b.addEventListener('click', () => setMode(k, !modes()[k]));
    menu.insertBefore(b, $('osnap-tol-row'));
  }
  $('osnap-tol').addEventListener('change', () => {
    const v = Math.round(Number($('osnap-tol').value));
    if (Number.isFinite(v) && v >= 3 && v <= 40) Settings.set('osnapTol', v); else toast('Tolérance : de 3 à 40 pixels.', 2500);
    syncBar();
  });
  $('osnap-toggle').addEventListener('click', toggleSnap);
  $('osnap-ortho').addEventListener('click', toggleOrtho);
  $('osnap-more').addEventListener('click', (e) => { e.stopPropagation(); openMenu(); });
  menu.addEventListener('keydown', (e) => {
    const items = [...menu.querySelectorAll('[data-osnap]')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); $('osnap-more').focus(); }
    else if (e.key === 'ArrowDown' && i >= 0) { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === 'ArrowUp' && i >= 0) { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    else e.stopPropagation();
  });
  document.addEventListener('mousedown', (e) => { if (!menu.hidden && !menu.contains(e.target) && e.target !== $('osnap-more')) closeMenu(); }, true);
  bus.on('tool', (doc) => {
    if (!doc) return;
    resetAcquired(doc); clearMark(doc);
    // outils qui accrochent : l'analyse des tracés de la page courante démarre dès le choix de l'outil (tâche de fond)
    if (/^m-/.test(doc.tool) || doc.tool === 'callout') { const rec = V.getPages(doc)[Math.min(doc.page, V.getPages(doc).length - 1)]; if (rec && rec.page) pageIndex(doc, rec); }
  });
  for (const ev of ['doc-changed', 'view', 'active']) bus.on(ev, syncBar);
  syncBar();
}
export { syncBar };
