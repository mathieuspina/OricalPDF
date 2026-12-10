// Cote associative (contrat ifcplans § 4, 5, 8) : création toujours alignée (orientationOf / screenOrientation réservés, encore vérifiés),
// anciennes cotes H / V relues au pixel, géométrie horizontale / verticale / alignée,
// décalage signé (à gauche de p1 → p2), position du texte (défaut du contrat, textOffset, cote v1 inchangée), texte forcé, résolution
// de l'échelle (cote → bloc → page → « * »), extrémités, état v2 (p1 / p2, style, pages à partir de 1) et migration v1, écriture PDF
// relue par pdf.js (texte et ligne de cote au bon endroit). Usage : node test/test-dimension.js
const path = require('path');
const PDFLib = require('@cantoo/pdf-lib');
const Dimension = require('../src/dimension.js');
const Measure = require('../src/measure.js');
const Shapes = require('../src/shapes.js');
const PdfEdit = require('../src/pdf-edit.js');
const ES = require('../src/editable-state.js');

const failures = [];
let passed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log('  ok   ', name); }
  else { failures.push(name); console.log('  ECHEC', name, detail !== undefined ? '→ ' + JSON.stringify(detail) : ''); }
}
const near = (a, b, e = 1e-6) => Array.isArray(a) && a.every((v, i) => Math.abs(v - b[i]) < e);
const fake = (f, t, s) => t.length * s * 0.5;
const dim = (p1, p2, extra) => Object.assign(Shapes.defaultsFor('m-dim'), { id: 1, page: 0, type: 'm-dim', points: [p1, p2] }, extra || {});
const MMPT = Measure.MM_PER_PT;

(async () => {
  console.log('1. Fonctions réservées (seuil 15°, H / V sur page pivotée) : plus utilisées à la pose, gardées pour la lecture');
  const O = Dimension.orientationOf;
  check('0° et 180° : horizontale', O([0, 0], [100, 0]) === 'horizontal' && O([100, 0], [0, 0]) === 'horizontal');
  check('15° pile : horizontale ; 15,5° : alignée', O([0, 0], [100, 100 * Math.tan(15 * Math.PI / 180)]) === 'horizontal' && O([0, 0], [100, 100 * Math.tan(15.5 * Math.PI / 180)]) === 'aligned');
  check('80° et −95° : verticale', O([0, 0], [10, 100 * Math.tan(80 * Math.PI / 180) / 10]) === 'vertical' || O([0, 0], [Math.cos(80 * Math.PI / 180), Math.sin(80 * Math.PI / 180)]) === 'vertical');
  check('−95° : verticale ; 45° : alignée', O([0, 0], [Math.cos(-95 * Math.PI / 180), Math.sin(-95 * Math.PI / 180)]) === 'vertical' && O([0, 0], [1, 1]) === 'aligned');
  check('H sur page à 90° = verticale du PDF ; A inchangé', Dimension.screenOrientation('horizontal', 90) === 'vertical' && Dimension.screenOrientation('vertical', 270) === 'horizontal'
    && Dimension.screenOrientation('horizontal', 180) === 'horizontal' && Dimension.screenOrientation('aligned', 90) === 'aligned');

  console.log('2. Géométrie');
  let g = Dimension.geometry(dim([100, 100], [200, 110], { orientation: 'horizontal', offset: 30 }));
  check('horizontale : ligne à y = milieu + décalage, longueur projetée |dx|', near(g.A2, [100, 135]) && near(g.B2, [200, 135]) && Math.abs(g.len - 100) < 1e-9, g);
  g = Dimension.geometry(dim([200, 100], [100, 110], { orientation: 'horizontal', offset: 30 }));
  check('horizontale tracée vers la gauche : décalage positif = à gauche du sens = vers le bas', near(g.A2, [200, 75]) && near(g.B2, [100, 75]), g);
  g = Dimension.geometry(dim([100, 100], [110, 300], { orientation: 'vertical', offset: 20 }));
  check('verticale : ligne à x = milieu − décalage (gauche du sens montant), longueur |dy|', near(g.A2, [85, 100]) && near(g.B2, [85, 300]) && Math.abs(g.len - 200) < 1e-9, g);
  g = Dimension.geometry(dim([0, 0], [30, 40], { orientation: 'aligned', offset: 10 }));
  check('alignée : parallèle à p1-p2, décalée de 10 à gauche, longueur réelle', near(g.A2, [-8, 6]) && near(g.B2, [22, 46]) && Math.abs(g.len - 50) < 1e-9, g);
  const o3 = dim([100, 100], [200, 100], { orientation: 'horizontal', offset: 0 });
  check('3e clic : décalage = distance signée du point au segment (au-dessus +, en dessous −)', Math.abs(Dimension.offsetFor(o3, [150, 140]) - 40) < 1e-9 && Math.abs(Dimension.offsetFor(o3, [10, 70]) + 30) < 1e-9);
  const oa = dim([0, 0], [30, 40], { orientation: 'aligned', offset: 0 });
  check('3e clic, alignée : décalage le long de la normale', Math.abs(Dimension.offsetFor(oa, [-8 + 15, 6 + 20]) - 10) < 1e-9);
  check('cote neuve : décalage par défaut 12 pt, ALIGNÉE (pas d\'orientation déduite à 3°), textOffset nul', (() => { const c = Dimension.create({}, [0, 0], [100, 5]); return c.offset === 12 && c.orientation === 'aligned' && near(c.textOffset, [0, 0]); })());
  const angles = [0, 3, 5, 14.9, 15, 30, 45, 75, 85, 90, 95, 180, -90, -170];
  check('cote neuve : toujours alignée quel que soit l\'angle (0° à ±180°, seuil 15° sans effet)', angles.every((a) => { const r = a * Math.PI / 180; return Dimension.create({}, [10, 10], [10 + 100 * Math.cos(r), 10 + 100 * Math.sin(r)]).orientation === 'aligned'; }));
  check('cote neuve : orientation inconnue → alignée ; explicite (reconstruction, tests) gardée', Dimension.create({}, [0, 0], [100, 0], 'diagonal').orientation === 'aligned' && Dimension.create({}, [0, 0], [100, 0], 'horizontal').orientation === 'horizontal');
  check('ORIENTATIONS : horizontal / vertical / aligned toujours lus', Dimension.ORIENTATIONS.join() === 'horizontal,vertical,aligned');

  console.log('3. Texte (position, valeur, texte forcé, échelle)');
  const ctx = { scales: { 0: Measure.scaleFromRatio(20) }, unit: 'mm', precision: 0 };
  let o = dim([100, 100], [200, 100], { orientation: 'horizontal', offset: 20, size: 10 });
  let L = Measure.dimLayout(o, 0);
  check('position par défaut : milieu de la ligne + 0,85 × corps du côté opposé au segment', near(L.center, [150, 128.5]), L.center);
  L = Measure.dimLayout(Object.assign({}, o, { offset: -20 }), 0);
  check('ligne sous le segment : texte sous la ligne (côté opposé au segment)', near(L.center, [150, 71.5]), L.center);
  L = Measure.dimLayout(Object.assign({}, o, { textOffset: [5, -3] }), 0);
  check('textOffset : déplacement depuis la position par défaut', near(L.center, [155, 125.5]) && near(L.base, [150, 128.5]));
  const v1 = { id: 1, page: 0, type: 'm-dim', points: [[200, 100], [100, 100]], size: 10, color: [0, 0.45, 0.8], width: 1.2 }; // v1 : sans orientation, offset 20 implicite
  L = Measure.dimLayout(v1, 0);
  check('cote v1 (sans orientation) : décalage 20 et texte AU-DESSUS de la ligne pour le lecteur (rendu 1.0.2)', near(L.g.A2, [200, 80]) && near(L.center, [150, 88.5]), L);
  const val = (x) => Shapes.primitives(x, fake, { measure: ctx, pageRot: 0 }).filter((p) => p.kind === 'text').map((p) => p.text).join('|');
  const len100 = 100 / MMPT * 0 + 100; // 100 pt
  check('valeur = distance × mm/pt de la page (1:20), précision 0, mm', val(o) === Math.round(len100 * Measure.scaleFromRatio(20).mmPerPt) + ' mm', val(o));
  check('horizontale sur points non alignés : valeur = longueur projetée', val(dim([100, 100], [200, 120], { orientation: 'horizontal' })) === Math.round(100 * Measure.scaleFromRatio(20).mmPerPt) + ' mm');
  check('textOverride prime sur la valeur (et sur lockedText)', val(Object.assign({}, o, { textOverride: '≈ voir D3', lockedText: 'x' })) === '≈ voir D3');
  check('textOverride vide : valeur calculée', val(Object.assign({}, o, { textOverride: '' })) === val(o));
  const blocs = [{ id: 'D3', page: 0, bbox: [0, 0, 300, 300], scale: Measure.scaleFromRatio(5) }];
  const c2 = Object.assign({}, ctx, { blocs });
  const vv = (x) => Shapes.primitives(x, fake, { measure: c2, pageRot: 0 }).filter((p) => p.kind === 'text').map((p) => p.text).join('|');
  check('échelle : celle de la cote d\'abord', vv(Object.assign({}, o, { scale: { mmPerPt: 1, source: 'ratio', ratio: 2.83, unit: 'mm' }, blocId: 'D3' })) === '100 mm');
  check('échelle : puis celle du bloc (blocId)', vv(Object.assign({}, o, { blocId: 'D3' })) === Math.round(100 * Measure.scaleFromRatio(5).mmPerPt) + ' mm');
  check('échelle : puis celle de la page (bloc sans échelle ou inconnu)', vv(Object.assign({}, o, { blocId: 'ZZ' })) === val(o));
  check('échelle : sinon papier avec « * »', Shapes.primitives(o, fake, { measure: { scales: {}, unit: 'mm', precision: 0 } }).find((p) => p.kind === 'text').text === '35 mm *');

  console.log('4. Extrémités et attaches');
  const prims = (x) => Shapes.primitives(x, fake, { measure: ctx, pageRot: 0 });
  const filled = (x) => prims(x).filter((p) => p.kind === 'path' && p.fill && p.fill.opacity === 1).length;
  check('flèches : 2 triangles pleins ; points : 2 disques ; traits : aucun remplissage', filled(o) === 2 && filled(Object.assign({}, o, { tick: 'dot' })) === 2 && filled(Object.assign({}, o, { tick: 'tick' })) === 0);
  const ext = prims(Object.assign({}, o, { extGap: 3, extOver: 6 })).filter((p) => p.kind === 'path' && p.stroke)[0].segs;
  check('attache : départ à extGap du point, dépassement extOver au-delà de la ligne', near([ext[0][1], ext[0][2]], [100, 103]) && near([ext[1][1], ext[1][2]], [100, 126]), ext);
  check('emprise et clic : la ligne de cote et le texte comptent', (() => { const b = Shapes.bounds(o, fake); return b.y1 > 128 && Shapes.hitTest(o, 150, 120, 1, fake) && Shapes.hitTest(o, 150, 129, 1, fake) && !Shapes.hitTest(o, 150, 110, 1, fake); })());

  console.log('5. État v2 (pages à partir de 1, p1 / p2, style) et migration v1');
  const mem = [Object.assign(dim([100, 100], [200, 100], { orientation: 'horizontal', offset: 14, textOffset: [2, 3], tick: 'tick', stableId: 'DIM:egout:panne-P12', blocId: 'D3' }), { id: 7, page: 1, textOverride: 'env. 1200', lockedText: 'env. 1200' }), { id: 8, page: 0, type: 'rect', cx: 1, cy: 1, w: 2, h: 2 }];
  const st = ES.build({ pages: 2, edits: mem, nextId: 9, measure: { scales: { 1: Measure.scaleFromRatio(20), 0: Measure.scaleFromTwoPoints(100, 2, 'm') }, unit: 'mm', precision: 0 }, blocs: [{ id: 'D3', page: 1, bbox: [40, 80, 220, 260], label: 'Détail D3', kind: 'detail' }] });
  const w = st.edits[0];
  check('écrit : v 2, pages des objets et des blocs à partir de 1, clés d\'échelle à partir de 1', st.v === 2 && w.page === 2 && st.edits[1].page === 1 && st.blocs[0].page === 2 && Object.keys(st.measure.scales).sort().join() === '1,2' && st.retouches === null);
  check('écrit : p1 / p2 ET points, textOverride = lockedText, style + champs plats, échelle « calibration » en mm', near(w.p1, [100, 100]) && near(w.p2, [200, 100]) && near(w.points[1], [200, 100])
    && w.textOverride === 'env. 1200' && w.lockedText === 'env. 1200' && w.style.tick === 'tick' && w.style.size === w.size && st.measure.scales[1].source === 'calibration' && st.measure.scales[2].unit === 'mm', w);
  const back = ES.parse(ES.serialize(st));
  const b0 = back.state.edits[0];
  check('relu : mémoire = forme de travail (pages 0, points, pas de p1 / p2 / style)', back.ok && b0.page === 1 && back.state.blocs[0].page === 1 && !('p1' in b0) && !('style' in b0) && b0.tick === 'tick'
    && b0.stableId === 'DIM:egout:panne-P12' && b0.blocId === 'D3' && near(b0.textOffset, [2, 3]) && back.state.measure.scales[1].ratio === 20, b0);
  const v2in = JSON.parse(ES.serialize(st));
  v2in.edits[0].p1 = [110, 100]; v2in.edits[0].style.size = 7; v2in.edits[0].size = 12; v2in.edits[0].textOverride = null; v2in.edits[0].lockedText = 'ancien';
  const r2 = ES.parse(JSON.stringify(v2in)).state.edits[0];
  check('relu : p1 / p2 priment sur points, style.* sur les champs plats', near(r2.points[0], [110, 100]) && r2.size === 7);
  check('relu : textOverride présent (même null) prime sur lockedText', r2.lockedText === null && !('textOverride' in r2));
  // état v1 réel (1.2 → 1.5) : pages à partir de 0, cote sans orientation
  const v1state = { v: 1, app: 'Orical PDF', pages: 2, nextId: 3, edits: [{ id: 1, type: 'm-dim', page: 1, points: [[300, 100], [100, 100]], offset: 25, lockedText: '4 m', size: 10, color: [0, 0.45, 0.8], width: 1.2, label: '' },
    { id: 2, type: 'm-dim', page: 0, points: [[0, 0], [100, 30]], size: 10 }], measure: { scales: { 1: { mmPerPt: 17.6, source: 'points', ratio: null } }, unit: 'm', precision: 2 }, numbering: [], streams: [], images: {}, fields: [] };
  const m1 = ES.parse(JSON.stringify(v1state));
  const e1 = m1.state.edits[0], e2 = m1.state.edits[1];
  check('migration v1 : lisible, pages inchangées (déjà à partir de 0), blocs vides, v 2', m1.ok && m1.state.v === 2 && m1.state.from === 1 && e1.page === 1 && m1.state.blocs.length === 0 && m1.state.measure.scales[1].mmPerPt === 17.6);
  check('migration v1 : cote horizontale exacte → horizontale, oblique → alignée (valeur inchangée), texte figé → textOverride', e1.orientation === 'horizontal' && e2.orientation === 'aligned' && e1.textOverride === '4 m' && e1.offset === 25 && e2.offset === 20);
  const before = Shapes.primitives(v1state.edits[1], fake, { measure: { scales: {}, unit: 'm', precision: 2 }, pageRot: 90 });
  const after = Shapes.primitives(e2, fake, { measure: { scales: {}, unit: 'm', precision: 2 }, pageRot: 90 });
  check('migration v1 : dessin IDENTIQUE avant / après (texte au-dessus pour le lecteur, page pivotée comprise)', JSON.stringify(before) === JSON.stringify(after));
  const before1 = Shapes.primitives(v1state.edits[0], fake, { measure: { scales: {}, unit: 'm', precision: 2 }, pageRot: 0 });
  check('migration v1 : cote tracée vers la gauche, dessin identique', JSON.stringify(before1) === JSON.stringify(Shapes.primitives(e1, fake, { measure: { scales: {}, unit: 'm', precision: 2 }, pageRot: 0 })));
  const reW = ES.build({ pages: 2, edits: m1.state.edits, measure: m1.state.measure });
  check('cote v1 réenregistrée en v2 : textAnchor « above » gardé (rendu identique à la relecture)', reW.edits[1].textAnchor === 'above' && reW.edits[1].orientation === 'aligned');

  console.log('5b. Anciennes cotes H / V (fichier antérieur, ifcplans) : relues à l\'identique');
  const oldH = dim([100, 300], [260, 322], { id: 11, orientation: 'horizontal', offset: 18, textOffset: [3, -1], size: 9 });
  const oldV = Object.assign(dim([400, 200], [412, 380], { id: 12, orientation: 'vertical', offset: -25, size: 9 }), { page: 1 });
  const rt = ES.parse(ES.serialize(ES.build({ pages: 2, edits: [oldH, oldV], nextId: 13, measure: ctx }))).state.edits;
  check('relu : orientation horizontal / vertical gardée (aucune migration vers aligned)', rt[0].orientation === 'horizontal' && rt[1].orientation === 'vertical' && rt[0].offset === 18 && rt[1].offset === -25, rt.map((x) => [x.orientation, x.offset]));
  for (const rot of [0, 90]) {
    const pr = (x) => JSON.stringify(Shapes.primitives(x, fake, { measure: ctx, pageRot: rot }));
    check(`relu (page à ${rot}°) : dessin IDENTIQUE des cotes H et V (primitives au pixel)`, pr(rt[0]) === pr(oldH) && pr(Object.assign({}, rt[1], { page: 1 })) === pr(oldV));
  }
  const gH = Dimension.geometry(rt[0]), gV = Dimension.geometry(rt[1]);
  check('relu : H mesure la longueur projetée |dx| = 160, V |dy| = 180 ; lignes de cote axiales', Math.abs(gH.len - 160) < 1e-9 && Math.abs(gV.len - 180) < 1e-9 && Math.abs(gH.A2[1] - gH.B2[1]) < 1e-9 && Math.abs(gV.A2[0] - gV.B2[0]) < 1e-9);

  console.log('6. Écriture PDF relue par pdf.js');
  const d = await PDFLib.PDFDocument.create();
  d.addPage([595, 842]);
  const src = await d.save();
  const ob = dim([100, 400], [400, 420], { id: 1, orientation: 'horizontal', offset: 40, size: 10, textOffset: [0, 0] });
  const out = await PdfEdit.applyEdits(PDFLib, src, [ob], { measure: ctx });
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const fontDir = path.join(__dirname, '..', 'node_modules', 'pdfjs-dist', 'standard_fonts').split('\\').join('/') + '/';
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(out), standardFontDataUrl: fontDir, verbosity: 0 }).promise;
  const page = await pdf.getPage(1);
  const it = (await page.getTextContent()).items.find((i) => /mm/.test(i.str));
  const exp = Math.round(300 * Measure.scaleFromRatio(20).mmPerPt) + ' mm';
  const Lw = Measure.dimLayout(ob, 0);
  const tp = Shapes.primitives(ob, (f, t, s) => PDFLib.StandardFonts && 0 || t.length * s * 0.5, { measure: ctx, pageRot: 0 }).find((p) => p.kind === 'text');
  check(`texte écrit « ${exp} » (longueur projetée 300 pt à 1:20)`, it && it.str === exp, it && it.str);
  check('texte écrit au-dessus de la ligne de cote (y > 450), centré sur sa ligne à ±0,2 mm près en hauteur', it && Math.abs(it.transform[5] - tp.y) < 0.2 / MMPT && it.transform[5] > 450 && Math.abs(Lw.g.A2[1] - 450) < 1e-9, it && it.transform);
  const ops = await page.getOperatorList();
  const segs = require('../src/snap-geometry.js').extract(ops, pdfjs.OPS).segs;
  let line = false;
  for (let i = 0; i < segs.length; i += 4) if (Math.abs(segs[i + 1] - 450) < 0.01 && Math.abs(segs[i + 3] - 450) < 0.01 && Math.abs(Math.abs(segs[i + 2] - segs[i]) - 300) < 0.01) line = true;
  check('ligne de cote écrite horizontale à y = 450 entre x = 100 et 400', line);

  console.log(`\n${passed} vérifications réussies, ${failures.length} échec(s).`);
  if (failures.length) { console.log('Échecs :', failures.join(' | ')); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(1); });
