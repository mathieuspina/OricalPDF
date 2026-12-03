// Blocs (contrat ifcplans § 6-7) : modèle (déplacer / mettre à l'échelle / supprimer, objets rattachés qui suivent, échelles réelles
// gardées), lecture du flux de contenu (Do, matrices, chaînes, images en ligne), réécriture du dessin (Form XObject déclarée : invocation
// transformée ou retirée ; repli : masque blanc + copie), vérifiée au pixel avec pdf.js ; état modifiable v2 (blocs, pages à partir de 1).
// Usage : node test/test-blocs.js
const path = require('path');
const PDFLib = require('@cantoo/pdf-lib');
const Blocs = require('../src/blocs.js');
const BlocPdf = require('../src/bloc-pdf.js');
const Measure = require('../src/measure.js');
const EditableState = require('../src/editable-state.js');
const PageOps = require('../src/page-ops.js');

const failures = [];
let passed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log('  ok   ', name); }
  else { failures.push(name); console.log('  ECHEC', name, detail !== undefined ? '→ ' + JSON.stringify(detail) : ''); }
}
const near = (a, b, e) => Math.abs(a - b) < (e || 1e-6);
const FONTS = path.join(__dirname, '..', 'node_modules', 'pdfjs-dist', 'standard_fonts').split('\\').join('/') + '/';

(async () => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const load = (bytes) => pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0, standardFontDataUrl: FONTS, isEvalSupported: false }).promise;
  // pixels d'une page à 1 px / pt : fonction (x, y PDF) → gris moyen 0-255
  async function pixels(bytes) {
    const pdf = await load(bytes);
    const page = await pdf.getPage(1);
    const vp = page.getViewport({ scale: 1 });
    const cc = pdf.canvasFactory.create(Math.ceil(vp.width), Math.ceil(vp.height));
    await page.render({ canvasContext: cc.context, viewport: vp, canvasFactory: pdf.canvasFactory, background: 'rgb(255,255,255)' }).promise;
    const data = cc.context.getImageData(0, 0, Math.ceil(vp.width), Math.ceil(vp.height)).data;
    const W = Math.ceil(vp.width), H = Math.ceil(vp.height);
    await pdf.destroy();
    return (x, y) => { const px = Math.round(x), py = Math.round(H - y); if (px < 0 || py < 0 || px >= W || py >= H) return 255; const i = (py * W + px) * 4; return (data[i] + data[i + 1] + data[i + 2]) / 3; };
  }

  console.log('1. Matrices');
  const M = [2, 0, 0, 3, 10, 20];
  const Mi = Blocs.inv(M);
  check('inverse : M × M⁻¹ = I', Blocs.mul(M, Mi).every((v, i) => near(v, Blocs.I[i])));
  check('homothétie autour d\'un point : le point est fixe', Blocs.apply(Blocs.scaleAbout(0.5, [100, 50]), [100, 50]).every((v, i) => near(v, [100, 50][i])));

  console.log('2. Opérations sur l\'état (objets rattachés)');
  const scale20 = Measure.scaleFromRatio(20);
  const bloc = { id: 'B1', page: 0, bbox: [100, 100, 300, 250], label: 'Détail 1', kind: 'detail', scale: Object.assign({}, Measure.scaleFromRatio(5), { source: 'calibration' }) };
  const other = { id: 'B2', page: 0, bbox: [350, 100, 500, 250], label: 'Vue', kind: 'vue' };
  const dim = { id: 1, type: 'm-dim', page: 0, blocId: 'B1', points: [[120, 150], [220, 150]], orientation: 'horizontal', offset: 12, textOffset: [0, 0], size: 9, color: [0, 0, 0], width: 1 };
  const txt = { id: 2, type: 'add', page: 0, blocId: 'B1', x: 130, y: 200, text: 'Note', size: 10, color: [0, 0, 0], font: 'Helvetica' };
  const rect = { id: 3, type: 'rect', page: 0, blocId: 'B1', cx: 200, cy: 180, w: 40, h: 20, rot: 0, color: [1, 0, 0], width: 1 };
  const free = { id: 4, type: 'rect', page: 0, cx: 400, cy: 180, w: 40, h: 20, rot: 0, color: [1, 0, 0], width: 1 };
  const st = { blocs: [bloc, other], edits: [dim, txt, rect, free] };
  const ctx = { scales: { 0: scale20 }, unit: 'mm', precision: 1, blocs: st.blocs };
  const val0 = Measure.valuesOf(dim, ctx);
  check('échelle de la cote = celle de son bloc (1:5), pas celle de la page (1:20)', near(Measure.scaleFor(dim, ctx).mmPerPt, bloc.scale.mmPerPt), Measure.scaleFor(dim, ctx));

  const mv = Blocs.operate(st, 'B1', { kind: 'move', dx: 50, dy: -20 });
  check('déplacement : bbox du bloc déplacée', mv.blocs[0].bbox.join() === [150, 80, 350, 230].join(), mv.blocs[0].bbox);
  check('déplacement : cote, texte et rectangle rattachés suivent', mv.edits[0].points[0].join() === '170,130' && mv.edits[1].x === 180 && mv.edits[1].y === 180 && mv.edits[2].cx === 250 && mv.edits[2].cy === 160, mv.edits.slice(0, 3));
  check('déplacement : objet non rattaché et autre bloc inchangés', mv.edits[3] === free && mv.blocs[1] === other);
  check('déplacement : état d\'origine non modifié', st.blocs[0].bbox[0] === 100 && dim.points[0][0] === 120);

  const sc = Blocs.operate(st, 'B1', { kind: 'scale', k: 0.5 });
  check('échelle 50 % autour de l\'origine (coin bas gauche) : bbox [100,100,200,175]', sc.blocs[0].bbox.join() === [100, 100, 200, 175].join(), sc.blocs[0].bbox);
  check('échelle 50 % : mm / pt du bloc doublé (dessin réduit, mêmes dimensions réelles)', near(sc.blocs[0].scale.mmPerPt, bloc.scale.mmPerPt * 2) && near(sc.blocs[0].scale.ratio, 10), sc.blocs[0].scale);
  const ctx2 = Object.assign({}, ctx, { blocs: sc.blocs });
  check('échelle 50 % : la cote rattachée garde sa valeur réelle', near(Measure.valuesOf(sc.edits[0], ctx2).length, val0.length, 1e-6), [Measure.valuesOf(sc.edits[0], ctx2), val0]);
  check('échelle 50 % : points et décalage de la cote réduits', sc.edits[0].points[1].join() === '160,125' && near(sc.edits[0].offset, 6), sc.edits[0]);
  check('échelle 50 % : rectangle réduit autour de l\'origine', near(sc.edits[2].cx, 150) && near(sc.edits[2].w, 20) && near(sc.edits[2].h, 10), sc.edits[2]);
  const sc2 = Blocs.operate(st, 'B1', { kind: 'scale', k: 2, about: [300, 250] });
  check('échelle autour d\'un point donné (coin opposé) : ce coin reste fixe', sc2.blocs[0].bbox[2] === 300 && sc2.blocs[0].bbox[3] === 250 && sc2.blocs[0].bbox[0] === -100, sc2.blocs[0].bbox);

  const del = Blocs.operate(st, 'B1', { kind: 'delete' });
  check('suppression : bloc et objets rattachés retirés, le reste gardé', del.blocs.length === 1 && del.blocs[0].id === 'B2' && del.edits.length === 1 && del.edits[0].id === 4 && del.removed.join() === '1,2,3', del);
  let err = '';
  try { Blocs.operate(st, 'B9', { kind: 'delete' }); } catch (e) { err = e.message; }
  check('bloc inconnu : erreur explicite', /introuvable/.test(err), err);
  check('Blocs.at : le plus petit bloc qui contient le point', Blocs.at([bloc, { id: 'G', page: 0, bbox: [0, 0, 600, 600] }], 0, [150, 150]).id === 'B1' && Blocs.at([bloc], 1, [150, 150]) === null);
  check('validation : identifiant en double, région trop petite, type inconnu', /existe/.test(Blocs.validate({ id: 'B1', bbox: [0, 0, 10, 10], kind: 'detail' }, [bloc])) && /petite/.test(Blocs.validate({ id: 'X', bbox: [0, 0, 0.5, 10], kind: 'detail' }, [])) && /inconnu/.test(Blocs.validate({ id: 'X', bbox: [0, 0, 10, 10], kind: 'zz' }, [])) && Blocs.validate({ id: 'X', bbox: [0, 0, 10, 10], kind: 'vue' }, []) === '');
  check('nextId : premier libre', Blocs.nextId([{ id: 'B1' }, { id: 'B3' }]) === 'B2');

  console.log('3. Opérations de pages : les blocs suivent leur page');
  const pst = { pages: [{ u: 1, src: '0', i: 0, rot: 0 }, { u: 2, src: '0', i: 1, rot: 0 }], edits: [], blocs: [Object.assign({}, bloc, { page: 1 })], scales: {}, nextId: 1, nextUid: 3 };
  const mvp = PageOps.move(pst, [1], 0);
  check('page déplacée en tête : bloc sur la page 0', mvp.blocs.length === 1 && mvp.blocs[0].page === 0, mvp.blocs);
  const rmp = PageOps.remove(pst, [1]);
  check('page supprimée : bloc retiré', rmp.blocs.length === 0);

  console.log('4. Lecture du flux de contenu');
  const enc = (s) => new TextEncoder().encode(s);
  const content = enc('q 1 0 0 1 50 60 cm (texte Do /Fm0 Do) Tj /Fm0 Do Q\n/Fm1 Do\nBI /W 1 /H 1 /BPC 8 /CS /G ID \x00Do EI\nq 2 0 0 2 0 0 cm /Fm0 Do Q');
  const hits = BlocPdf.scanDo(content);
  check('3 invocations trouvées (pas dans la chaîne ni dans l\'image en ligne)', hits.length === 3 && hits.map((h) => h.name).join() === 'Fm0,Fm1,Fm0', hits.map((h) => h.name));
  check('matrice courante au moment de chaque Do (q / cm / Q)', hits[0].ctm.join() === '1,0,0,1,50,60' && hits[1].ctm.join() === '1,0,0,1,0,0' && hits[2].ctm.join() === '2,0,0,2,0,0', hits.map((h) => h.ctm));
  const rw = BlocPdf.rewrite(content, 'Fm0', Blocs.translate(10, 0));
  const txtRw = new TextDecoder().decode(rw.bytes);
  check('réécriture : 2 invocations enveloppées, chaîne et image intactes', rw.count === 2 && txtRw.includes('(texte Do /Fm0 Do)') && txtRw.includes('\x00Do EI') && (txtRw.match(/q [-0-9. ]+ cm \/Fm0 Do Q/g) || []).length === 2, txtRw);
  const h2 = BlocPdf.scanDo(rw.bytes).filter((h) => h.name === 'Fm0');
  check('réécriture : matrice effective = C · T (translation de 10 pt dans le repère de la page)', near(h2[0].ctm[4], 60) && near(h2[0].ctm[5], 60) && near(h2[1].ctm[0], 2) && near(h2[1].ctm[4], 10) && near(h2[1].ctm[5], 0), h2.map((h) => h.ctm));
  const rd = BlocPdf.rewrite(content, 'Fm1', null);
  check('suppression : invocation retirée', rd.count === 1 && !BlocPdf.scanDo(rd.bytes).some((h) => h.name === 'Fm1'));
  check('XObject absente : null (repli masque)', BlocPdf.rewrite(content, 'Fm9', null) === null);

  console.log('5. Réécriture d\'une vraie page (pdf.js, pixels)');
  // page : un détail (carré noir 100 × 100 en (120, 120)) dessiné par une Form XObject, plus un trait libre hors bloc en (400, 400)
  const d0 = await PDFLib.PDFDocument.create();
  const tpl = d0.addPage([200, 200]);
  tpl.drawRectangle({ x: 0, y: 0, width: 100, height: 100, color: PDFLib.rgb(0, 0, 0) });
  const emb = await d0.embedPage(tpl, { left: 0, bottom: 0, right: 100, top: 100 });
  const page = d0.addPage([595, 842]);
  page.drawPage(emb, { x: 120, y: 120 });
  page.drawRectangle({ x: 400, y: 400, width: 50, height: 50, color: PDFLib.rgb(0, 0, 0) });
  d0.removePage(0);
  const srcBytes = await d0.save({ useObjectStreams: false });
  const src = await PDFLib.PDFDocument.load(srcBytes);
  const xoName = src.getPage(0).node.Resources().lookup(PDFLib.PDFName.of('XObject')).keys().map((k) => k.decodeText())[0];
  const blk = { id: 'D1', page: 0, bbox: [110, 110, 230, 230], kind: 'detail', label: 'Détail', xobject: xoName };
  const before = await pixels(srcBytes);
  check('page d\'origine : détail noir en (170, 170), libre en (425, 425)', before(170, 170) < 30 && before(425, 425) < 30 && before(270, 170) > 225);

  let r = await BlocPdf.bake(PDFLib, srcBytes, 0, blk, { kind: 'move', T: Blocs.translate(100, 0) });
  let px = await pixels(r.bytes);
  check('déplacement par XObject : méthode xobject, 1 invocation', r.method === 'xobject' && r.count === 1, r);
  check('déplacement par XObject : détail en (270, 170), plus en (150, 170), libre intact', px(270, 170) < 30 && px(150, 170) > 225 && px(425, 425) < 30, [px(270, 170), px(150, 170), px(425, 425)]);
  r = await BlocPdf.bake(PDFLib, srcBytes, 0, blk, { kind: 'scale', T: Blocs.scaleAbout(0.5, [120, 120]), k: 0.5 });
  px = await pixels(r.bytes);
  check('échelle 50 % par XObject : carré 50 × 50 depuis (120, 120)', px(140, 140) < 30 && px(195, 195) > 225 && px(165, 165) < 30, [px(140, 140), px(195, 195)]);
  r = await BlocPdf.bake(PDFLib, srcBytes, 0, blk, { kind: 'delete' });
  px = await pixels(r.bytes);
  check('suppression par XObject : détail disparu, libre intact', r.method === 'xobject' && px(170, 170) > 225 && px(425, 425) < 30);

  const blkMask = Object.assign({}, blk, { xobject: undefined, bbox: [110, 110, 230, 230] });
  r = await BlocPdf.bake(PDFLib, srcBytes, 0, blkMask, { kind: 'move', T: Blocs.translate(200, 0) });
  px = await pixels(r.bytes);
  check('repli masque : méthode « masque », région copiée en (370, 170), ancienne place blanche', r.method === 'masque' && px(370, 170) < 30 && px(170, 170) > 225 && px(425, 425) < 30, [r.method, px(370, 170), px(170, 170)]);
  r = await BlocPdf.bake(PDFLib, srcBytes, 0, Object.assign({}, blk, { xobject: 'Absente' }), { kind: 'delete' });
  px = await pixels(r.bytes);
  check('XObject déclarée mais absente du flux : repli masque (zone blanche)', r.method === 'masque' && px(170, 170) > 225 && px(425, 425) < 30);

  console.log('6. État modifiable v2 : blocs');
  const built = JSON.parse(JSON.stringify(EditableState.build({ pages: 1, edits: [dim], blocs: [bloc], measure: { scales: { 0: scale20 }, unit: 'mm', precision: 1, include: true }, streams: [], images: {}, numbering: [], fields: [], nextId: 5 })));
  check('écrit : bloc en page 1 (base 1), échelle { mmPerPt, source, ratio, unit }', built.blocs.length === 1 && built.blocs[0].page === 1 && built.blocs[0].scale.source === 'calibration' && built.blocs[0].scale.unit === 'mm' && near(built.blocs[0].scale.ratio, 5), built.blocs);
  check('écrit : blocId de la cote conservé', built.edits[0].blocId === 'B1');
  const parsed = EditableState.parse(JSON.stringify(built));
  const back = parsed.state || {};
  check('relu : bloc en page 0, échelle de travail', parsed.ok && back.blocs[0].page === 0 && near(back.blocs[0].scale.mmPerPt, bloc.scale.mmPerPt), back.blocs);
  const bad = JSON.parse(JSON.stringify(built)); bad.blocs.push(Object.assign({}, bad.blocs[0]));
  const pb = EditableState.parse(JSON.stringify(bad));
  check('relu : identifiants de bloc en double refusés (corrompu)', !pb.ok && pb.reason === 'corrompu', pb);

  console.log(`\n${passed} vérifications réussies, ${failures.length} échec(s).`);
  if (failures.length) { console.log('Échecs :', failures.join(' | ')); process.exit(1); }
})().catch((e) => { console.log('EXCEPTION', e); process.exit(1); });
