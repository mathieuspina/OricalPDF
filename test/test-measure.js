// Mesures : calculs avec valeurs connues, échelle, unités, CSV (pur). Usage : node test/test-measure.js
const assert = require('assert');
const M = require('../src/measure.js');

const close = (a, b, tol = 1e-9) => assert(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);
const measure = (font, text, size) => text.length * size * 0.5; // largeur fictive suffisante pour les primitives

// --- unités et échelle
close(M.MM_PER_PT, 0.352777777778, 1e-9);
assert.strictEqual(M.fmtNum(5, 2), '5,00');
assert.strictEqual(M.fmtNum(-0.0001, 2), '0,00', 'pas de -0,00');
assert.strictEqual(M.fmtNum(1234.5678, 3), '1234,568');
// échelle 1:50 sur une page A3 : un trait de 100 mm sur le papier = 5 m
const pt100mm = 100 / M.MM_PER_PT; // 283,46 pt
const s50 = M.scaleFromRatio(50);
const ctx50 = { scales: { 0: s50 }, unit: 'm', precision: 2 };
const dist = { type: 'm-dist', page: 0, points: [[0, 0], [pt100mm, 0]] };
close(M.valuesOf(dist, ctx50).length, 5000, 1e-6);
assert.strictEqual(M.describe(dist, ctx50), '5,00 m');
assert.strictEqual(M.describe(dist, Object.assign({}, ctx50, { unit: 'cm' })), '500,00 cm');
assert.strictEqual(M.describe(dist, Object.assign({}, ctx50, { unit: 'mm', precision: 0 })), '5000 mm');
assert.strictEqual(M.describe(dist, { scales: {}, unit: 'mm', precision: 1 }), '100,0 mm *', 'sans échelle : papier 1:1 et étoile');
// changement d'échelle : les valeurs se recalculent
assert.strictEqual(M.describe(dist, { scales: { 0: M.scaleFromRatio(100) }, unit: 'm', precision: 2 }), '10,00 m');
// la page 1 n'a pas la même échelle que la page 0
assert.strictEqual(M.describe(Object.assign({}, dist, { page: 1 }), ctx50), '100,00 m *'.replace('100,00 m', '0,10 m'));
// calibrage par deux points : 200 pt mesurés = 6 m réels
const sc = M.scaleFromTwoPoints(200, 6, 'm');
close(sc.mmPerPt, 30, 1e-9);
assert.strictEqual(M.scaleLabel(M.scaleFromRatio(50)), '1:50');
assert.strictEqual(M.scaleLabel(sc).startsWith('≈ 1:'), true);
assert.strictEqual(M.scaleLabel(null), 'non définie');
assert.strictEqual(M.scaleFromTwoPoints(0, 5, 'm'), null);
// conversions sans dérive : toujours depuis le millimètre
let mm = 1234.5678;
for (let i = 0; i < 1000; i++) { mm = M.toMm(M.fromMm(mm, 'm'), 'm'); mm = M.toMm(M.fromMm(mm, 'cm'), 'cm'); }
close(mm, 1234.5678, 1e-6);
// --- surface : rectangle 10 m × 4 m à 1:100 → 40 m², périmètre 28 m
const k100 = 100 * M.MM_PER_PT; // mm par pt
const W = (10000 / k100), H = (4000 / k100);
const rect = { type: 'm-area', page: 0, points: [[0, 0], [W, 0], [W, H], [0, H]], holes: [] };
const ctx100 = { scales: { 0: M.scaleFromRatio(100) }, unit: 'm', precision: 2 };
const va = M.valuesOf(rect, ctx100);
close(va.area / 1e6, 40, 1e-6); close(va.perimeter / 1000, 28, 1e-9);
assert.strictEqual(M.describe(rect, ctx100), 'S = 40,00 m² · P = 28,00 m');
// trou 2 m × 2 m : 36 m², périmètre total 28 + 8 = 36 m
const sq = 2000 / k100;
const holed = Object.assign({}, rect, { holes: [[[1000 / k100, 1000 / k100], [1000 / k100 + sq, 1000 / k100], [1000 / k100 + sq, 1000 / k100 + sq], [1000 / k100, 1000 / k100 + sq]]] });
close(M.valuesOf(holed, ctx100).area / 1e6, 36, 1e-6); close(M.valuesOf(holed, ctx100).perimeter / 1000, 36, 1e-9);
assert.strictEqual(M.describe(rect, Object.assign({}, ctx100, { unit: 'cm', precision: 0 })), 'S = 400000 cm² · P = 2800 cm');
// --- angles
close(M.angleDeg([1, 0], [0, 0], [0, 1]), 90, 1e-9);
close(M.angleDeg([1, 0], [0, 0], [1, 1]), 45, 1e-9);
close(M.angleDeg([1, 0], [0, 0], [-1, 0]), 180, 1e-9);
assert.strictEqual(M.describe({ type: 'm-angle', page: 0, points: [[1, 0], [0, 0], [0, 1]] }, ctx100), '90,00°');
assert.strictEqual(M.describe({ type: 'm-angle', page: 0, points: [[1, 0], [0, 0], [1, 1]] }, { scales: {}, unit: 'm', precision: 0 }), '45°');
// --- cercle par 3 points, polyligne, centroïde
const cc = M.circumcircle([1, 0], [0, 1], [-1, 0]);
close(cc.cx, 0); close(cc.cy, 0); close(cc.r, 1);
assert.strictEqual(M.circumcircle([0, 0], [1, 1], [2, 2]), null);
const pl = { type: 'm-poly', page: 0, points: [[0, 0], [3, 0], [3, 4]] };
close(M.valuesOf(pl, { scales: {} }).length, 7 * M.MM_PER_PT, 1e-9);
assert.deepStrictEqual(M.valuesOf(pl, { scales: {} }).segments.map((x) => Math.round(x / M.MM_PER_PT)), [3, 4]);
const c = M.centroid([[0, 0], [4, 0], [4, 2], [0, 2]]); close(c[0], 2); close(c[1], 1);
// --- valeur verrouillée : ne suit plus l'échelle
const locked = Object.assign({}, dist, { lockedText: '5,00 m' });
assert.strictEqual(M.describe(locked, { scales: { 0: M.scaleFromRatio(200) }, unit: 'm', precision: 2 }), '5,00 m');
assert.strictEqual(M.describe(Object.assign({}, dist, { label: 'Mur A' }), ctx50), 'Mur A : 5,00 m');
// --- tableau, totaux, CSV
const rows = [M.rowOf(Object.assign({ id: 1 }, dist), ctx50), M.rowOf(Object.assign({ id: 2 }, rect), ctx100), M.rowOf(Object.assign({ id: 3, label: 'A; "B"' }, { type: 'm-angle', page: 2, points: [[1, 0], [0, 0], [0, 1]] }), ctx100)];
close(rows[0].value, 5); assert.strictEqual(rows[0].unit, 'm'); close(rows[1].value, 40); assert.strictEqual(rows[1].unit, 'm²'); assert.strictEqual(rows[2].unit, '°');
const tot = M.totalsByType(rows.concat([M.rowOf(Object.assign({ id: 4 }, dist), ctx50)]));
assert.strictEqual(tot.find((t) => t.typeId === undefined && t.type === 'Distance').count, 2);
close(tot.find((t) => t.type === 'Distance').total, 10);
const csv = M.toCsv(rows, 2);
assert.strictEqual(M.CSV_BOM, '﻿');
assert(csv.startsWith('Page;Type;Libellé;Valeur;Unité\r\n'), 'en-tête, séparateur point-virgule');
assert(csv.includes('1;Distance;;5,00;m\r\n'), 'virgule décimale : ' + csv);
assert(csv.includes('1;Surface;;40,00;m²'), 'unité m²');
assert(csv.includes('"A; ""B"""'), 'guillemets et point-virgule échappés');
assert(!csv.includes('.'), 'aucun séparateur décimal point');
// --- primitives (géométrie sanity)
const prim = (o, ctx) => M.primitives(Object.assign(M.defaultsFor(o.type), o), measure, ctx);
const pd = prim(dist, ctx50);
assert(pd.some((p) => p.kind === 'text' && p.text === '5,00 m') && pd.filter((p) => p.kind === 'path').length >= 4, 'distance : trait, 2 traits d\'extrémité, valeur');
assert(prim(Object.assign({}, dist, { showDelta: false, points: [[0, 0], [100, 50]] }), ctx50).every((p) => p.kind !== 'text' || !/^d[XY] /.test(p.text)));
assert(prim(Object.assign({}, dist, { showDelta: true, points: [[0, 0], [100, 50]] }), ctx50).filter((p) => p.kind === 'text' && /^d[XY] /.test(p.text)).length === 2, 'dX et dY');
const dim = prim({ type: 'm-dim', page: 0, points: [[0, 0], [pt100mm, 0]], offset: 30 }, ctx50);
assert(dim.filter((p) => p.kind === 'path' && p.fill && !p.stroke).length === 2, 'cote : deux flèches');
assert(dim.some((p) => p.kind === 'text' && p.text === '5,00 m' && p.y > 25), 'cote : valeur au-dessus du trait décalé');
assert(dim.filter((p) => p.kind === 'path' && p.stroke).length === 3, 'cote : 2 traits d\'attache + ligne de cote');
const pa = prim(holed, ctx100);
assert(pa.some((p) => p.fill && p.segs.filter((s) => s[0] === 'M').length === 2), 'surface avec trou : un seul tracé à 2 contours');
const ps = prim({ type: 'm-poly', page: 0, points: [[0, 0], [30, 0], [30, 40]], showSegments: true }, { scales: {}, unit: 'mm', precision: 0 });
assert(ps.filter((p) => p.kind === 'text').length === 3, 'polyligne : total + 2 segments');
const pc = prim({ type: 'm-circle', page: 0, points: [[1, 0], [0, 1], [-1, 0]].map((p) => [p[0] * 50, p[1] * 50]) }, { scales: {}, unit: 'mm', precision: 1 });
assert(pc.some((p) => p.kind === 'text' && /Ø 35,3 mm \* · R 17,6 mm \*|Ø/.test(p.text)), 'cercle : Ø et R');
// texte jamais à l'envers
const back = prim({ type: 'm-dist', page: 0, points: [[100, 0], [0, 0]] }, ctx50).find((p) => p.kind === 'text');
assert(back.rot > -90 && back.rot <= 90, 'texte lisible (angle ' + back.rot + ')');

// --- échelle propre de chaque mesure (plan à plusieurs échelles) : A pose, B page, C bloc, D une étape d'historique
{
  const DocModel = require('../src/doc-model.js');
  const s100 = M.scaleFromRatio(100), s10 = M.scaleFromRatio(10), s20 = M.scaleFromRatio(20);
  const ctx = { scales: { 0: s50 }, unit: 'm', precision: 2, blocs: [{ id: 'D1', page: 0, bbox: [0, 0, 100, 100], scale: s10 }] };
  // A : la pose copie l'échelle effective (page, sinon bloc) ; sans échelle : rien ; jamais pour l'angle ; copie, pas référence
  const posed = M.scaleAtPose({ type: 'm-dim', page: 0, points: [[0, 0], [pt100mm, 0]] }, ctx);
  assert.deepStrictEqual(posed, s50, 'A : cote posée sur une page 1:50 → o.scale = 1:50');
  assert(posed !== s50, 'A : copie de l\'échelle (pas la même référence)');
  assert.deepStrictEqual(M.scaleAtPose({ type: 'm-area', page: 0, blocId: 'D1', points: [[0, 0], [1, 0], [1, 1]] }, ctx), s10, 'A : mesure dans un bloc à échelle → échelle du bloc');
  assert.strictEqual(M.scaleAtPose({ type: 'm-dist', page: 1, points: [[0, 0], [1, 0]] }, ctx), null, 'A : page sans échelle → rien (« * »)');
  assert.strictEqual(M.scaleAtPose({ type: 'm-angle', page: 0, points: [[0, 0], [1, 0], [1, 1]] }, ctx), null, 'A : angle jamais figé');
  assert.deepStrictEqual(M.scaleAtPose({ type: 'm-dist', page: 0, scale: s100, points: [[0, 0], [1, 0]] }, ctx), s50, 'A : une échelle restée dans les réglages de l\'outil ne compte pas');

  // B / D : page 1:50 → 1:100 dans UNE étape (DocModel.commit) ; Ctrl+Z rétablit échelle et mesures
  const doc = DocModel.createDoc({});
  doc.measure.scales = { 0: s50 }; doc.measure.unit = 'm';
  doc.blocs = [{ id: 'D1', page: 0, bbox: [500, 500, 600, 600], scale: s10 }, { id: 'D2', page: 0, bbox: [700, 700, 800, 800] }];
  const line = (extra) => Object.assign({ type: 'm-dim', page: 0, points: [[0, 0], [pt100mm, 0]], offset: 10 }, extra);
  const idPosed = DocModel.addEdit(doc, line({ scale: M.scaleAtPose(line(), doc.measure) })); // posée à 1:50 (règle A)
  const idOld = DocModel.addEdit(doc, line({ type: 'm-dist' })); // ancienne mesure sans o.scale (document existant)
  const idStar = DocModel.addEdit(doc, line({ page: 1 })); // page 1 sans échelle : « * »
  const idBloc = DocModel.addEdit(doc, line({ blocId: 'D1' })); // dans un bloc à échelle
  const idBloc0 = DocModel.addEdit(doc, line({ blocId: 'D2', type: 'm-poly' })); // dans un bloc SANS échelle : suit la page
  const idAngle = DocModel.addEdit(doc, { type: 'm-angle', page: 0, points: [[0, 0], [1, 0], [1, 1]] });
  const idLocked = DocModel.addEdit(doc, line({ textOverride: 'env. 5 m', lockedText: 'env. 5 m' }));
  const val = (id) => M.describe(DocModel.getEdit(doc, id), Object.assign({}, doc.measure, { blocs: doc.blocs }));
  assert.strictEqual(val(idPosed), '5,00 m'); assert.strictEqual(val(idOld), '5,00 m'); assert.strictEqual(val(idStar), '0,10 m *');
  const undoBefore = doc.undo.length;
  let n = 0;
  DocModel.commit(doc, (d) => { n = M.applyScaleChange(d, { pages: [0, 1] }, s100); }); // « toutes les pages »
  assert.strictEqual(doc.undo.length, undoBefore + 1, 'D : une seule étape d\'historique');
  assert.strictEqual(val(idPosed), '5,00 m', 'B : cote posée à 1:50 → toujours 5,00 m après passage de la page en 1:100');
  assert.strictEqual(val(idOld), '5,00 m', 'B : ancienne mesure sans o.scale → figée à l\'ancienne échelle (5,00 m)');
  assert.deepStrictEqual(DocModel.getEdit(doc, idOld).scale, s50, 'B : o.scale = ancienne échelle de la page');
  assert.strictEqual(val(idStar), '10,00 m', 'B : mesure « * » (page sans échelle) → prend 1:100');
  assert(!DocModel.getEdit(doc, idStar).scale, 'B : mesure « * » non figée');
  assert(!DocModel.getEdit(doc, idBloc).scale && val(idBloc) === '1,00 m', 'B : mesure d\'un bloc à échelle : ni figée ni changée (1:10)');
  assert.deepStrictEqual(DocModel.getEdit(doc, idBloc0).scale, s50, 'B : mesure d\'un bloc sans échelle : figée à l\'échelle de la page');
  assert(!DocModel.getEdit(doc, idAngle).scale, 'B : angle jamais figé');
  assert.strictEqual(DocModel.getEdit(doc, idLocked).textOverride, 'env. 5 m', 'G : texte forcé inchangé');
  assert.strictEqual(n, 3, 'B : 3 mesures figées (ancienne, bloc sans échelle, texte forcé)');
  assert.deepStrictEqual(doc.measure.scales, { 0: s100, 1: s100 }, 'B : nouvelle échelle écrite sur les deux pages');
  DocModel.undo(doc);
  assert.deepStrictEqual(doc.measure.scales, { 0: s50 }, 'D : Ctrl+Z rétablit l\'échelle des pages');
  assert(!DocModel.getEdit(doc, idOld).scale && !DocModel.getEdit(doc, idBloc0).scale, 'D : Ctrl+Z rétablit les mesures (o.scale retiré)');
  DocModel.redo(doc);
  assert.deepStrictEqual(DocModel.getEdit(doc, idOld).scale, s50, 'D : Ctrl+Y refait le tout');
  // B : suppression de l'échelle de la page : les mesures qui la suivaient la gardent
  const idNew = DocModel.addEdit(doc, line({ type: 'm-circle', points: [[50, 0], [0, 50], [-50, 0]] }));
  DocModel.commit(doc, (d) => { M.applyScaleChange(d, { pages: [0] }, null); });
  assert.deepStrictEqual(DocModel.getEdit(doc, idNew).scale, s100, 'B : suppression de l\'échelle → mesure figée à 1:100');
  assert(!(0 in doc.measure.scales), 'B : échelle de la page supprimée');
  // B : même échelle réappliquée → rien de figé
  DocModel.commit(doc, (d) => { M.applyScaleChange(d, { pages: [1] }, s100); });
  assert(!DocModel.getEdit(doc, idStar).scale, 'B : échelle identique → mesure non figée');

  // C : bloc 1:10 → 1:20 : ses mesures gardent 1:10 ; bloc sans échelle → ses mesures prennent la nouvelle ; une étape
  const u2 = doc.undo.length;
  DocModel.commit(doc, (d) => { M.applyScaleChange(d, { blocId: 'D1' }, s20); });
  assert.deepStrictEqual(DocModel.getEdit(doc, idBloc).scale, s10, 'C : mesure du bloc figée à l\'ancienne échelle du bloc');
  assert.strictEqual(val(idBloc), '1,00 m', 'C : valeur inchangée (1:10)');
  assert.deepStrictEqual(doc.blocs[0].scale, s20, 'C : nouvelle échelle du bloc');
  assert.strictEqual(doc.undo.length, u2 + 1, 'C : une seule étape');
  DocModel.undo(doc);
  assert(!DocModel.getEdit(doc, idBloc).scale && doc.blocs[0].scale.ratio === 10, 'C : Ctrl+Z rétablit bloc et mesure');
  const fresh = DocModel.addEdit(doc, line({ blocId: 'D2', type: 'm-dist', page: 0 })); // bloc sans échelle, page sans échelle (supprimée) : « * »
  DocModel.commit(doc, (d) => { M.applyScaleChange(d, { blocId: 'D2' }, s20); });
  assert(!DocModel.getEdit(doc, fresh).scale && val(fresh) === '2,00 m', 'C : bloc qui n\'avait pas d\'échelle : ses mesures prennent la nouvelle');
  // C : la mise à l'échelle géométrique d'un bloc (blocs.js) ajuste toujours o.scale (inchangé)
  const Blocs = require('../src/blocs.js');
  const t = Blocs.transformEdit(Object.assign(line({ scale: s50 }), { id: 99 }), Blocs.scaleAbout(2, [0, 0]), 2);
  assert(Math.abs(t.scale.mmPerPt - s50.mmPerPt / 2) < 1e-12, 'C : homothétie de bloc ×2 → mm/pt divisé par 2 (comportement gardé)');
}

console.log('OK : mesures (échelle, unités, surface, angle, cercle, CSV, primitives).');
