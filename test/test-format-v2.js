// Contrat Orical PDF / ifcplans (docs/FORMAT_ECHANGE_ORICAL_IFCPLANS.md § 8, 9, 12) : l'état réellement écrit dans un PDF (flux
// /Type /OricalPDFState /V 2) et le fichier de retouches sont valides selon docs/schemas/*.schema.json, plus les contraintes que les
// schémas n'expriment pas (points = [p1, p2], bbox ordonnée, page ≤ pages) ; les schémas refusent des cas invalides ; RÉTROCOMPATIBILITÉ :
// un PDF à état v1 (Orical ≤ 1.5) s'ouvre, ses cotes sont migrées, il se réenregistre en v2 valide avec un rendu identique au pixel.
// Usage : node test/test-format-v2.js
const path = require('path');
const PDFLib = require('@cantoo/pdf-lib');
const Shapes = require('../src/shapes.js');
require('../src/callout.js');
const Measure = require('../src/measure.js');
const PdfEdit = require('../src/pdf-edit.js');
const ES = require('../src/editable-state.js');
const EP = require('../src/editable-pdf.js');
const Dimension = require('../src/dimension.js');
const Retouches = require('../src/retouches.js');
const { validate } = require('./lib/json-schema-lite.js');

const failures = [];
let passed = 0;
const check = (name, cond, detail) => { if (cond) { passed++; console.log('  ok   ', name); } else { failures.push(name); console.log('  ECHEC', name, detail !== undefined ? '→ ' + JSON.stringify(detail).slice(0, 600) : ''); } };
const SCHEMAS = path.join(__dirname, '..', 'docs', 'schemas');
const STATE = require(path.join(SCHEMAS, 'orical-pdf-state-v2.schema.json'));
const RET = require(path.join(SCHEMAS, 'orical-ifcplans-retouches.schema.json'));
const vState = (v) => validate(STATE, v, { dir: SCHEMAS });
const vRet = (v) => validate(RET, v, { dir: SCHEMAS });
const FONTS = path.join(__dirname, '..', 'node_modules', 'pdfjs-dist', 'standard_fonts').split('\\').join('/') + '/';
const { PDFName } = PDFLib;
const clone = (o) => JSON.parse(JSON.stringify(o));

// État brut (JSON du flux) et dictionnaire du flux d'un PDF écrit.
async function rawState(bytes) {
  const doc = await PDFLib.PDFDocument.load(bytes, { updateMetadata: false });
  const ref = doc.catalog.get(PDFName.of(ES.KEY));
  const s = doc.context.lookup(ref);
  const data = s instanceof PDFLib.PDFRawStream ? PDFLib.decodePDFRawStream(s).decode() : s.getContents();
  return { json: JSON.parse(new TextDecoder().decode(data)), V: s.dict.get(PDFName.of('V')), doc, ref };
}
// Contraintes hors schéma (contrat § 12).
function extraState(st) {
  const errs = [];
  const box = (b, w) => { if (!(b[0] < b[2] && b[1] < b[3])) errs.push(`${w} : bbox non ordonnée`); };
  for (const e of st.edits) {
    if (e.page > st.pages) errs.push(`objet ${e.id} : page ${e.page} > ${st.pages}`);
    if (e.type === 'm-dim' && (JSON.stringify(e.points) !== JSON.stringify([e.p1, e.p2]))) errs.push(`cote ${e.id} : points ≠ [p1, p2]`);
  }
  const ids = new Set();
  for (const b of st.blocs) { box(b.bbox, 'bloc ' + b.id); if (b.page > st.pages) errs.push(`bloc ${b.id} : page`); if (ids.has(b.id)) errs.push('bloc en double ' + b.id); ids.add(b.id); }
  return errs;
}
function extraRet(f) {
  const errs = [];
  for (const o of f.ops) for (const k of ['from', 'to']) if (o[k] && o[k].bbox && !(o[k].bbox[0] < o[k].bbox[2] && o[k].bbox[1] < o[k].bbox[3])) errs.push(`${o.op} ${o.id} : bbox ${k}`);
  return errs;
}

(async () => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const { createCanvas } = require('@napi-rs/canvas');
  async function render(bytes) {
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0, standardFontDataUrl: FONTS, isEvalSupported: false }).promise;
    const out = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const vp = page.getViewport({ scale: 1.5 });
      const cv = createCanvas(Math.ceil(vp.width), Math.ceil(vp.height));
      await page.render({ canvasContext: cv.getContext('2d'), viewport: vp, background: 'rgb(255,255,255)' }).promise;
      out.push(cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data);
    }
    await pdf.destroy();
    return out;
  }
  const diffPx = (a, b) => { let n = 0; for (let p = 0; p < a.length; p++) for (let i = 0; i < a[p].length; i += 4) if (Math.abs(a[p][i] - b[p][i]) + Math.abs(a[p][i + 1] - b[p][i + 1]) + Math.abs(a[p][i + 2] - b[p][i + 2]) > 30) n++; return n; };

  // PDF de départ : 2 pages
  const d0 = await PDFLib.PDFDocument.create();
  d0.addPage([595, 842]).drawRectangle({ x: 100, y: 450, width: 300, height: 250, borderWidth: 1, borderColor: PDFLib.rgb(0, 0, 0) });
  d0.addPage([842, 595]);
  const orig = await d0.save();

  console.log('1. État v2 réellement écrit : valide selon le schéma');
  let n = 1;
  const num = (list) => list.map((e) => Object.assign(e, { id: n++ }));
  const dimH = Object.assign(Dimension.create(Measure.defaultsFor('m-dim'), [120, 500], [380, 520], 'horizontal', 14), { page: 0, stableId: 'DIM:egout:panne-P12', blocId: 'D3', lockedText: '263', textOverride: '263' });
  const dimA = Object.assign(Dimension.create(Measure.defaultsFor('m-dim'), [120, 600], [300, 680], 'aligned'), { page: 1, textOffset: [4, -2], tick: 'tick' });
  const cal = Object.assign(Shapes.defaultsFor('callout') || {}, { type: 'callout', page: 0, x: 200, y: 650, tip: [150, 600], text: 'CC1', stableId: 'BUL:CC1:x10.0:y20.0', blocId: 'D3' });
  const rect = Object.assign(Shapes.defaultsFor('rect'), { type: 'rect', page: 1, cx: 500, cy: 300, w: 80, h: 40, rot: 0 });
  const edits = num([dimH, dimA, cal, rect]);
  edits[1].locked = true; edits[3].locked = true; // position verrouillée (cote et rectangle)
  const blocs = [{ id: 'D3', sourceId: 'DET:recouvrement-toles:porte:F1', page: 0, bbox: [100, 450, 400, 700], label: 'Détail 3', kind: 'detail', scale: Measure.scaleFromRatio(5), xobject: 'Fm0', origin: [100, 450] },
    { id: 'CART-1', page: 1, bbox: [600, 20, 820, 120], label: 'Cartouche', kind: 'cartouche' }];
  const ret = Retouches.build({ pdf: '0000-00_Plans.pdf', hash: 'ab'.repeat(32), pages: 2, ops: Retouches.diff({ edits: [], blocs: [] }, { edits, blocs }), affaire: '0000-00' });
  const report = {};
  const out = await PdfEdit.applyEdits(PDFLib, orig, edits, {
    images: {}, measure: { scales: { 0: Object.assign(Measure.scaleFromTwoPoints(100, 1500), {}), 1: Measure.scaleFromRatio(50) }, unit: 'mm', precision: 0, include: true, blocs },
    editable: { numbering: [], nextId: n, retouches: ret }, onEditable: (r) => Object.assign(report, r),
  });
  check('enregistrement modifiable écrit', report.written === true, report);
  const raw = await rawState(out);
  const st = raw.json;
  check('flux d\'état : /V 2 et v = 2', String(raw.V) === '2' && st.v === 2, String(raw.V));
  check('position verrouillée écrite : locked: true sur la cote et le rectangle seulement', st.edits.map((e) => e.locked === true).join() === 'false,true,false,true' && st.edits.filter((e) => 'locked' in e).length === 2, st.edits.map((e) => e.locked));
  const relock = Retouches.diff({ edits, blocs }, { edits: edits.map((e) => { const c = clone(e); if (c.locked) delete c.locked; else c.locked = true; return c; }), blocs });
  check('retouches : verrouiller / déverrouiller n\'est pas une retouche (aucune opération)', relock.length === 0, relock);
  const errs = vState(st);
  check('état écrit valide selon orical-pdf-state-v2.schema.json (retouches comprises, référence externe)', errs.length === 0, errs);
  check('contraintes hors schéma : points = [p1, p2], bbox ordonnées, pages ≤ pages, blocs uniques', extraState(st).length === 0, extraState(st));
  check('pages à partir de 1 (objets, blocs, clés d\'échelle)', st.edits.map((e) => e.page).join() === '1,2,1,2' && st.blocs.map((b) => b.page).join() === '1,2' && Object.keys(st.measure.scales).join() === '1,2', { e: st.edits.map((e) => e.page), s: Object.keys(st.measure.scales) });
  check('échelles : calibrage → source « calibration », ratio, unit mm', st.measure.scales['1'].source === 'calibration' && st.measure.scales['2'].source === 'ratio' && st.measure.scales['2'].ratio === 50 && st.measure.scales['1'].unit === 'mm', st.measure.scales);
  const sd = st.edits.find((e) => e.stableId === 'DIM:egout:panne-P12');
  check('cote v2 : p1 / p2 / orientation / textOverride / style / stableId / blocId', sd && sd.orientation === 'horizontal' && sd.textOverride === '263' && sd.style && sd.style.tick === 'arrow' && sd.blocId === 'D3' && sd.p1.join() === '120,500', sd);
  check('retouches embarquées valides selon orical-ifcplans-retouches.schema.json', st.retouches && vRet(st.retouches).length === 0 && extraRet(st.retouches).length === 0, st.retouches && vRet(st.retouches));
  const back = await EP.read(PDFLib, out);
  check('relu : retouches, blocs (pages à partir de 0), cotes de travail', back.status === 'ok' && back.state.retouches.ops.length === ret.ops.length && back.state.blocs[0].page === 0 && back.state.edits[0].points[0].join() === '120,500', back.status);

  console.log('2. Fichier de retouches : valide selon le schéma');
  const cur = clone({ edits, blocs });
  cur.blocs[0].bbox = [120, 440, 420, 690];
  cur.blocs[1].bbox = [600, 20, 930, 120];
  cur.edits = cur.edits.filter((e) => e.type !== 'rect').map((e) => (e.type === 'callout' ? Object.assign(e, { x: 230 }) : e.type === 'm-dim' && e.page === 1 ? Object.assign(e, { lockedText: 'env. 2 m' }) : e));
  cur.edits.push(Object.assign(Shapes.defaultsFor('rect'), { type: 'rect', page: 0, cx: 50, cy: 50, w: 10, h: 10, rot: 0, id: 99 }));
  const f = Retouches.build({ pdf: 'a.pdf', hash: 'cd'.repeat(32), pages: 2, ops: Retouches.diff({ edits, blocs }, cur) });
  check('les 7 types d\'opération possibles présents ou couverts (moveBloc, scaleBloc, delete, move, edit, add)', ['moveBloc', 'scaleBloc', 'delete', 'move', 'edit', 'add'].every((o) => f.ops.some((x) => x.op === o)), f.ops.map((o) => o.op));
  check('fichier valide selon le schéma + bbox ordonnées', vRet(f).length === 0 && extraRet(f).length === 0, vRet(f));
  const fd = Retouches.build({ pdf: 'a.pdf', hash: 'cd'.repeat(32), pages: 2, ops: Retouches.diff({ edits, blocs }, { edits, blocs: [] }) });
  check('deleteBloc valide', fd.ops.length === 2 && fd.ops.every((o) => o.op === 'deleteBloc') && vRet(fd).length === 0, vRet(fd));

  console.log('3. Les schémas refusent les cas invalides');
  const bad = (mut) => { const s = clone(st); mut(s); return vState(s).length > 0; };
  check('état : v = 3 refusé', bad((s) => { s.v = 3; }));
  check('état : locked autre que true refusé (false, « oui »)', bad((s) => { s.edits[0].locked = false; }) && bad((s) => { s.edits[2].locked = 'oui'; }));
  check('état : cote sans orientation refusée', bad((s) => { delete s.edits.find((e) => e.type === 'm-dim').orientation; }));
  check('état : point à 3 coordonnées refusé', bad((s) => { s.edits.find((e) => e.type === 'm-dim').p1 = [1, 2, 3]; }));
  check('état : mmPerPt ≤ 0 refusé', bad((s) => { s.measure.scales['1'].mmPerPt = 0; }));
  check('état : clé d\'échelle « 0 » (base 0) refusée', bad((s) => { s.measure.scales['0'] = s.measure.scales['1']; }));
  check('état : type de bloc inconnu refusé', bad((s) => { s.blocs[0].kind = 'plan'; }));
  check('état : stableId avec espace refusé', bad((s) => { s.edits[0].stableId = 'DIM egout'; }));
  const badR = (mut) => { const x = clone(f); mut(x); return vRet(x).length > 0; };
  check('retouches : format inexact refusé', badR((x) => { x.format = 'retouches'; }));
  check('retouches : op inconnue refusée', badR((x) => { x.ops.push({ op: 'rotate', id: 1, page: 1 }); }));
  check('retouches : empreinte sans « sha256: » refusée', badR((x) => { x.source.hash = 'cd'.repeat(32); }));
  check('retouches : bbox de 3 nombres refusée', badR((x) => { const o = x.ops.find((y) => y.op === 'moveBloc'); o.to.bbox = [1, 2, 3]; }));
  check('contrainte hors schéma : bbox inversée détectée', extraRet({ ops: [{ op: 'moveBloc', id: 'X', from: { bbox: [10, 10, 5, 20] } }] }).length === 1);

  console.log('4. Rétrocompatibilité : PDF à état v1 (Orical ≤ 1.5)');
  // cotes v1 (sans orientation ni champs v2), dessinées comme Orical ≤ 1.5 ; état v1 réécrit à la place de l'état v2
  const v1dim = (o) => { const x = clone(o); for (const k of ['orientation', 'textOffset', 'tick', 'extGap', 'extOver', 'offset']) delete x[k]; return x; };
  const base1 = Measure.defaultsFor('m-dim');
  const e1 = [
    Object.assign(v1dim(base1), { type: 'm-dim', page: 0, points: [[400, 500], [100, 500]], offset: 20, id: 1 }), // horizontale, tracée vers la gauche
    Object.assign(v1dim(base1), { type: 'm-dim', page: 0, points: [[450, 700], [450, 450]], offset: 20, id: 2, lockedText: '4,4 m' }), // verticale, texte verrouillé
    Object.assign(v1dim(base1), { type: 'm-dim', page: 1, points: [[100, 100], [300, 180]], id: 3 }), // oblique, sans décalage écrit (défaut v1)
    Object.assign(Shapes.defaultsFor('rect'), { type: 'rect', page: 1, cx: 500, cy: 300, w: 80, h: 40, rot: 0, id: 4 }),
  ];
  const sc1 = { 0: Measure.scaleFromTwoPoints(100, 1500), 1: Measure.scaleFromRatio(50) };
  const w1 = await PdfEdit.applyEdits(PDFLib, orig, e1, { images: {}, measure: { scales: sc1, unit: 'm', precision: 2, include: true }, editable: { numbering: [], nextId: 5 } });
  const r1 = await rawState(w1);
  const s1 = r1.json;
  const v1 = { v: 1, app: s1.app, pages: s1.pages, edits: clone(e1), nextId: 5, measure: { scales: { 0: Object.assign({}, sc1[0], { source: 'points' }), 1: sc1[1] }, unit: 'm', precision: 2 }, numbering: [], streams: s1.streams, images: {}, fields: [] };
  r1.doc.context.assign(r1.ref, r1.doc.context.flateStream(JSON.stringify(v1), { Type: ES.TYPE, V: 1 }));
  const fileV1 = await r1.doc.save({ useObjectStreams: false });
  const raw1 = await rawState(fileV1);
  check('fixture : état v1 (/V 1, v = 1, cotes sans p1 / p2 / orientation)', String(raw1.V) === '1' && raw1.json.v === 1 && !raw1.json.edits[0].orientation && !('blocs' in raw1.json));
  const rd = await EP.read(PDFLib, fileV1);
  check('PDF v1 : s\'ouvre en modifiable (status ok), blocs = [], retouches absentes', rd.status === 'ok' && Array.isArray(rd.state.blocs) && rd.state.blocs.length === 0 && !rd.state.retouches, rd.status + ' ' + rd.reason);
  const m = rd.state.edits;
  check('migration : horizontale / verticale exactes reconnues, oblique alignée, texte au-dessus (textAnchor above)', m[0].orientation === 'horizontal' && m[1].orientation === 'vertical' && m[2].orientation === 'aligned' && m.slice(0, 3).every((e) => e.textAnchor === 'above'), m.slice(0, 3).map((e) => [e.orientation, e.textAnchor]));
  check('migration : décalage v1 gardé, défaut v1 (20) quand absent, texte verrouillé → textOverride', m[0].offset === 20 && m[2].offset === 20 && m[1].textOverride === '4,4 m' && m[1].lockedText === '4,4 m', m.slice(0, 3).map((e) => [e.offset, e.textOverride]));
  const ctx1 = { scales: rd.state.measure.scales, unit: 'm', precision: 2 };
  check('migration : valeurs identiques (échelles v1 « points » relues)', [0, 1, 2].every((i) => Math.abs(Measure.valuesOf(m[i], ctx1).length - Measure.valuesOf(e1[i], { scales: sc1, unit: 'm', precision: 2 }).length) < 1e-9));
  // réenregistrement depuis la base restaurée, comme l'application
  const re = await PdfEdit.applyEdits(PDFLib, rd.base, rd.state.edits, { images: {}, measure: { scales: rd.state.measure.scales, unit: 'm', precision: 2, include: true, blocs: rd.state.blocs }, editable: { numbering: [], nextId: rd.state.nextId } });
  const st2 = (await rawState(re)).json;
  check('réenregistré : état v2 valide selon le schéma', st2.v === 2 && vState(st2).length === 0 && extraState(st2).length === 0, vState(st2));
  check('réenregistré : rendu identique au pixel au fichier v1 (2 pages, 1,5 px / pt)', diffPx(await render(fileV1), await render(re)) === 0, diffPx(await render(fileV1), await render(re)));
  const rd2 = await EP.read(PDFLib, re);
  check('réenregistré puis relu : mêmes cotes de travail (aucune dérive)', rd2.status === 'ok' && JSON.stringify(rd2.state.edits.map((e) => [e.points, e.orientation, e.offset, e.textAnchor || null, e.lockedText || null])) === JSON.stringify(m.map((e) => [e.points, e.orientation, e.offset, e.textAnchor || null, e.lockedText || null])), rd2.status);

  console.log('5. Échelle propre des mesures (o.scale) : enregistrée, relue, réenregistrée à l\'identique');
  {
    let k = 1;
    const sA = Measure.scaleFromRatio(50), sB = Measure.scaleFromRatio(10), sC = Measure.scaleFromTwoPoints(100, 1500);
    const ed = [
      Object.assign(Dimension.create(Measure.defaultsFor('m-dim'), [120, 500], [380, 520], 'aligned'), { page: 0, scale: sA }),
      Object.assign(Measure.defaultsFor('m-dist'), { type: 'm-dist', page: 0, points: [[100, 300], [300, 300]], scale: sB }),
      Object.assign(Measure.defaultsFor('m-area'), { type: 'm-area', page: 1, points: [[100, 100], [200, 100], [200, 200]], scale: sC }),
      Object.assign(Measure.defaultsFor('m-dim'), { type: 'm-dim', page: 1, points: [[400, 100], [500, 100]], orientation: 'aligned', offset: 12 }), // suit la page
    ].map((e) => Object.assign(e, { id: k++ }));
    const ctx = { scales: { 0: Measure.scaleFromRatio(100), 1: Measure.scaleFromRatio(100) }, unit: 'mm', precision: 0 };
    const vals = (list) => list.map((e) => Measure.describe(e, ctx));
    const o5 = await PdfEdit.applyEdits(PDFLib, orig, ed, { images: {}, measure: Object.assign({ include: true, blocs: [] }, ctx), editable: { numbering: [], nextId: k } });
    const st5 = (await rawState(o5)).json;
    check('écrit : échelle propre de chaque mesure (cote au format du contrat, unit mm ; distance, surface), suit la page = absente', st5.edits[0].scale && st5.edits[0].scale.ratio === 50 && st5.edits[0].scale.unit === 'mm' && st5.edits[1].scale.ratio === 10 && st5.edits[2].scale.source === 'calibration' && !st5.edits[3].scale, st5.edits.map((e) => e.scale));
    check('écrit : état valide selon le schéma', vState(st5).length === 0 && extraState(st5).length === 0, vState(st5));
    const r5 = await EP.read(PDFLib, o5);
    check('relu : mêmes valeurs affichées (1:50, 1:10, calibrage, page 1:100)', r5.status === 'ok' && JSON.stringify(vals(r5.state.edits)) === JSON.stringify(vals(ed)), { a: vals(ed), b: r5.state.edits && vals(r5.state.edits) });
    const o6 = await PdfEdit.applyEdits(PDFLib, r5.base, r5.state.edits, { images: {}, measure: Object.assign({ include: true, blocs: [] }, { scales: r5.state.measure.scales, unit: 'mm', precision: 0 }), editable: { numbering: [], nextId: r5.state.nextId } });
    const r6 = await EP.read(PDFLib, o6);
    check('réenregistré puis relu : échelles propres identiques (aucune dérive)', r6.status === 'ok' && JSON.stringify(r6.state.edits.map((e) => e.scale ? e.scale.mmPerPt : null)) === JSON.stringify(ed.map((e) => e.scale ? e.scale.mmPerPt : null)) && JSON.stringify(vals(r6.state.edits)) === JSON.stringify(vals(ed)));
  }

  console.log(`\n${passed} vérifications réussies, ${failures.length} échec(s).`);
  if (failures.length) { console.log('Échecs :', failures.join(' | ')); process.exit(1); }
})().catch((e) => { console.log('EXCEPTION', e); process.exit(1); });
