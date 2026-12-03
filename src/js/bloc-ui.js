// Outil « Blocs » (onglet Mesure, contrat ifcplans § 6-7) : les blocs de la page (détails, vues, cartouches…) sont dessinés en pointillés ;
// clic = sélection, glisser = déplacement, coin = mise à l'échelle (autour du coin opposé ; Maj : pas de 5 %), Suppr = suppression,
// double-clic = propriétés (libellé, type, Form XObject, échelle en %), glisser dans le vide = créer un bloc (rectangle). Les annotations
// rattachées (blocId) suivent. Le dessin de la page est réécrit par src/bloc-pdf.js (Form XObject déclarée, sinon masque blanc + copie)
// en une nouvelle source de page, comme le caviardage : une seule étape d'historique (Ctrl+Z rétablit tout).
import { toast } from './ui.js';
import * as V from './viewer.js';
import * as A from './annotate.js';
import { askForm } from './pages-ui.js';

const { DocModel, Blocs, BlocPdf, PDFLib } = window;
const HANDLE = 7; // demi-côté des poignées de coin (px)
const rt = (doc) => doc.runtime;
let seq = 1;

// ----------------------------------------------------------------------------- géométrie écran
const cornersPdf = (bb) => [[bb[0], bb[1]], [bb[2], bb[1]], [bb[2], bb[3]], [bb[0], bb[3]]];
const cornersPx = (rec, bb) => cornersPdf(bb).map((p) => A.toPx(rec)(p[0], p[1]));
function hitCorner(rec, b, ev) {
  const [lx, ly] = A.localXY(rec, ev);
  const cs = cornersPx(rec, b.bbox);
  for (let i = 0; i < 4; i++) if (Math.abs(cs[i][0] - lx) <= HANDLE + 1 && Math.abs(cs[i][1] - ly) <= HANDLE + 1) return i;
  return -1;
}
const selected = (doc) => (doc.blocs || []).find((b) => b.id === rt(doc).blocSel) || null;

// ----------------------------------------------------------------------------- dessin (calque rec.gBlocs)
function drawBlocs(doc, rec) {
  const g = rec.gBlocs;
  if (!g) return;
  g.replaceChildren();
  const show = doc.tool === 'bloc';
  if (!show) return;
  const prev = rt(doc).blocPreview;
  for (const b of doc.blocs || []) {
    if (b.page !== rec.index) continue;
    const sel = b.id === rt(doc).blocSel;
    const bb = prev && prev.id === b.id ? Blocs.transformBloc(b, prev.T, prev.k).bbox : b.bbox;
    const cs = cornersPx(rec, bb);
    const poly = A.svgEl('polygon');
    poly.setAttribute('points', cs.map((p) => p.join(',')).join(' '));
    poly.setAttribute('class', 'bloc-box' + (sel ? ' sel' : ''));
    poly.dataset.bloc = b.id;
    g.append(poly);
    const tl = cs.reduce((a, p) => (p[1] < a[1] || (p[1] === a[1] && p[0] < a[0]) ? p : a));
    const t = A.svgEl('text');
    t.setAttribute('x', String(tl[0] + 3)); t.setAttribute('y', String(tl[1] - 4));
    t.setAttribute('class', 'bloc-label');
    t.textContent = b.id + (b.label ? ' · ' + b.label : '') + (b.scale ? ' · ' + scaleText(b.scale) : '');
    g.append(t);
    if (sel && !prev) for (const p of cs) {
      const h = A.svgEl('rect');
      h.setAttribute('x', String(p[0] - HANDLE / 2 - 1)); h.setAttribute('y', String(p[1] - HANDLE / 2 - 1));
      h.setAttribute('width', String(HANDLE + 2)); h.setAttribute('height', String(HANDLE + 2));
      h.setAttribute('class', 'bloc-handle');
      g.append(h);
    }
  }
  const band = rt(doc).blocBand;
  if (band && band.rec === rec) {
    const cs = cornersPx(rec, Blocs.normBox(band.a, band.b));
    const poly = A.svgEl('polygon');
    poly.setAttribute('points', cs.map((p) => p.join(',')).join(' '));
    poly.setAttribute('class', 'bloc-box new');
    g.append(poly);
  }
}
const scaleText = (s) => (s && s.ratio ? `1:${Math.round(s.ratio * 100) / 100}` : s && s.mmPerPt ? `${Math.round(s.mmPerPt * 1000) / 1000} mm/pt` : '');
const redraw = (doc) => { for (const rec of V.getPages(doc)) drawBlocs(doc, rec); };

// ----------------------------------------------------------------------------- opérations (dessin réécrit + objets rattachés, une étape)
// → { method, count } ou null (rien fait).
export async function applyOp(doc, id, op) {
  const r = rt(doc);
  if (r.blocBusy) return null;
  const b = (doc.blocs || []).find((x) => x.id === id);
  if (!b) return null;
  const res = Blocs.operate({ blocs: doc.blocs, edits: doc.edits }, id, op);
  const pg = doc.pages[b.page];
  const src = pg && (pg.src === '0' ? { bytes: doc.bytes } : doc.sources[pg.src]);
  let baked = null;
  r.blocBusy = true;
  try {
    if (src && src.bytes) baked = await BlocPdf.bake(PDFLib, src.bytes, pg.i, b, { kind: op.kind, T: res.T, k: res.k });
  } catch (err) {
    toast('Bloc : le dessin de la page n\'a pas pu être réécrit (' + (err.message || err) + ').');
    return null;
  } finally { r.blocBusy = false; }
  let sid = null;
  if (baked) {
    do sid = 'bk' + seq++; while (doc.sources[sid]);
    DocModel.addSource(doc, sid, { bytes: baked.bytes, name: `Page (bloc ${b.id})` });
  }
  DocModel.commit(doc, (d) => {
    d.blocs = res.blocs;
    d.edits = res.edits;
    if (sid) {
      const pages = d.pages.slice();
      pages[b.page] = Object.assign({}, pg, { src: sid, i: 0 });
      d.pages = pages;
      const ocr = Object.assign({}, d.ocr); delete ocr[pg.u]; d.ocr = ocr; // texte reconnu : positions périmées
    }
    d.selection = d.selection.filter((x) => !res.removed.includes(x));
  });
  r.blocSel = op.kind === 'delete' ? null : id;
  r.blocLast = baked ? { method: baked.method, count: baked.count } : { method: 'aucun', count: 0 };
  await V.syncPages(doc);
  V.syncOcr(doc);
  A.changed(doc);
  const how = !baked ? '' : baked.method === 'xobject' ? ' (dessin du bloc réécrit)' : ' (masque blanc : le bloc n\'a pas de Form XObject déclarée)';
  const what = op.kind === 'delete' ? 'supprimé' : op.kind === 'move' ? 'déplacé' : `mis à l'échelle ${Math.round(res.k * 1000) / 10} %`;
  toast(`Bloc ${b.id} ${what}${how}. Ctrl+Z pour annuler.`);
  return r.blocLast;
}

// Création : bloc ajouté et objets dont le point d'ancrage est dedans rattachés (s'ils ne le sont pas déjà), une étape.
export function createBloc(doc, bloc) {
  DocModel.commit(doc, (d) => {
    d.blocs = (d.blocs || []).concat([bloc]);
    d.edits = d.edits.map((e) => {
      if (e.page !== bloc.page || e.blocId || e.type === 'redact') return e;
      const p = Blocs.anchorOf(e, A.measure);
      return p && Blocs.contains(bloc, p) ? Object.assign({}, e, { blocId: bloc.id }) : e;
    });
  });
  rt(doc).blocSel = bloc.id;
  A.changed(doc);
}

async function askNew(doc, rec, bbox) {
  const v = await askForm({
    title: 'Nouveau bloc',
    intro: 'Région du dessin (détail, vue, coupe, cartouche…). Les annotations qu\'elle contient lui sont rattachées et la suivront.',
    okLabel: 'Créer',
    fields: [
      { id: 'id', label: 'Identifiant', value: Blocs.nextId(doc.blocs) },
      { id: 'label', label: 'Libellé', value: '' },
      { id: 'kind', label: 'Type', type: 'select', value: 'detail', options: Blocs.KINDS.map((k) => ({ v: k, t: Blocs.KIND_LABELS[k] })) },
      { id: 'xobject', label: 'Form XObject', value: '', placeholder: 'facultatif', hint: 'Nom de la Form XObject du bloc dans la page (déclaré par le générateur). Vide : déplacement par masque blanc.' },
    ],
    validate: (x) => Blocs.validate({ id: x.id.trim(), bbox, kind: x.kind }, doc.blocs),
  });
  if (!v) return;
  const b = { id: v.id.trim(), page: rec.index, bbox: bbox.map((n) => Math.round(n * 100) / 100), label: v.label.trim(), kind: v.kind };
  if (v.xobject.trim()) b.xobject = v.xobject.trim().replace(/^\//, '');
  createBloc(doc, b);
  toast(`Bloc ${b.id} créé. Glisser = déplacer, coins = échelle, Suppr = supprimer, double-clic = propriétés.`);
}

async function askProps(doc, b) {
  const v = await askForm({
    title: `Bloc ${b.id}`,
    okLabel: 'Appliquer',
    fields: [
      { id: 'label', label: 'Libellé', value: b.label || '' },
      { id: 'kind', label: 'Type', type: 'select', value: b.kind || 'autre', options: Blocs.KINDS.map((k) => ({ v: k, t: Blocs.KIND_LABELS[k] })) },
      { id: 'xobject', label: 'Form XObject', value: b.xobject || '', placeholder: 'facultatif' },
      { id: 'pct', label: 'Mise à l\'échelle (%)', type: 'number', value: 100, min: 1, max: 1000, hint: 'Autour de l\'origine du bloc (coin bas gauche par défaut). 100 = inchangé.' },
    ],
    validate: (x) => (Number.isFinite(x.pct) && x.pct > 0 ? '' : 'Pourcentage invalide.'),
  });
  if (!v) return;
  const patch = { label: v.label.trim(), kind: v.kind };
  const xo = v.xobject.trim().replace(/^\//, '');
  if (patch.label !== (b.label || '') || patch.kind !== b.kind || xo !== (b.xobject || '')) {
    DocModel.setBlocs(doc, (list) => list.map((x) => { if (x.id !== b.id) return x; const o = Object.assign({}, x, patch); if (xo) o.xobject = xo; else delete o.xobject; return o; }));
    A.changed(doc);
  }
  if (Math.abs(v.pct - 100) > 1e-9) await applyOp(doc, b.id, { kind: 'scale', k: v.pct / 100 });
}

// ----------------------------------------------------------------------------- outil
function drag(doc, rec, ev, onMove, onUp) {
  const r = rt(doc);
  const start = [ev.clientX, ev.clientY];
  let moved = false;
  const move = (m) => {
    if (!moved && Math.hypot(m.clientX - start[0], m.clientY - start[1]) < 3) return;
    moved = true;
    onMove(m);
  };
  const up = (m) => {
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', up);
    r.drag = null;
    onUp(m, moved);
  };
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', up);
  r.drag = { kind: 'bloc', move, up };
}

const tool = {
  keepSelection: true,
  down(doc, rec, ev) {
    const r = rt(doc);
    if (r.drag || r.blocBusy || ev.button !== 0) return;
    const p0 = A.pdfPoint(rec, ev);
    const sel = selected(doc);
    // coin du bloc sélectionné : mise à l'échelle autour du coin opposé
    const ci = sel && sel.page === rec.index ? hitCorner(rec, sel, ev) : -1;
    if (ci >= 0) {
      const cs = cornersPdf(sel.bbox), about = cs[(ci + 2) % 4], from = cs[ci];
      const d0 = Math.hypot(from[0] - about[0], from[1] - about[1]);
      const kOf = (m) => {
        const p = A.pdfPoint(rec, m);
        // projection sur la diagonale : le facteur suit la souris le long de la diagonale
        const ux = (from[0] - about[0]) / d0, uy = (from[1] - about[1]) / d0;
        let k = Math.max(0.05, ((p[0] - about[0]) * ux + (p[1] - about[1]) * uy) / d0);
        if (m.shiftKey) k = Math.max(0.05, Math.round(k * 20) / 20);
        return k;
      };
      drag(doc, rec, ev, (m) => { const k = kOf(m); r.blocPreview = { id: sel.id, T: Blocs.scaleAbout(k, about), k }; redraw(doc); },
        (m, moved) => {
          r.blocPreview = null;
          const k = moved ? kOf(m) : 1;
          if (Math.abs(k - 1) > 1e-3) applyOp(doc, sel.id, { kind: 'scale', k, about });
          else redraw(doc);
        });
      return;
    }
    const hit = Blocs.at(doc.blocs, rec.index, p0);
    if (hit) {
      r.blocSel = hit.id;
      redraw(doc);
      if (ev.detail >= 2) { askProps(doc, hit); return; }
      const dOf = (m) => { const p = A.pdfPoint(rec, m); let dx = p[0] - p0[0], dy = p[1] - p0[1]; if (m.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; } return [dx, dy]; };
      drag(doc, rec, ev, (m) => { const [dx, dy] = dOf(m); r.blocPreview = { id: hit.id, T: Blocs.translate(dx, dy), k: 1 }; redraw(doc); },
        (m, moved) => {
          r.blocPreview = null;
          const [dx, dy] = moved ? dOf(m) : [0, 0];
          if (Math.hypot(dx, dy) > 0.01) applyOp(doc, hit.id, { kind: 'move', dx: Math.round(dx * 100) / 100, dy: Math.round(dy * 100) / 100 });
          else redraw(doc);
        });
      return;
    }
    // vide : nouveau bloc par rectangle (un simple clic désélectionne)
    r.blocSel = null;
    redraw(doc);
    drag(doc, rec, ev, (m) => { r.blocBand = { rec, a: p0, b: A.pdfPoint(rec, m) }; redraw(doc); },
      (m, moved) => {
        const band = r.blocBand;
        r.blocBand = null;
        redraw(doc);
        if (!moved || !band) return;
        const bb = Blocs.normBox(band.a, A.pdfPoint(rec, m));
        if (bb[2] - bb[0] < 4 || bb[3] - bb[1] < 4) return;
        askNew(doc, rec, bb);
      });
  },
  key(doc, e) {
    const sel = selected(doc);
    if (!sel) return false;
    if (e.key === 'Delete' || e.key === 'Backspace') { applyOp(doc, sel.id, { kind: 'delete' }); return true; }
    if (e.key === 'Enter') { askProps(doc, sel); return true; }
    return false;
  },
  // geste en cours abandonné (Échap, zoom, changement d'outil) : la sélection du bloc reste
  cancel(doc) {
    const r = rt(doc);
    if (!r.blocBand && !r.blocPreview) return false;
    r.blocBand = null; r.blocPreview = null;
    redraw(doc);
    return false;
  },
  escape(doc) {
    if (!rt(doc).blocSel) return false;
    rt(doc).blocSel = null;
    redraw(doc);
    return true;
  },
};

export function initBlocs() {
  A.registerTool('bloc', 'Blocs', tool);
  A.hooks.pageExtra.push(drawBlocs);
  // Objet créé (ou collé) dans un bloc : rattaché à ce bloc (il le suivra)
  DocModel.hooks.onAdd.push((doc, o) => {
    if (o.blocId || o.type === 'redact' || !doc.blocs || !doc.blocs.length) return;
    let p = null;
    try { p = Blocs.anchorOf(o, A.measure); } catch { p = null; }
    const b = p && Blocs.at(doc.blocs, o.page, p);
    if (b) o.blocId = b.id;
  });
}

// Pour les tests et la phase « retouches » : bloc sélectionné.
export const selectedBloc = (doc) => selected(doc);
