// Accroches objet (src/osnap.js + SnapGeometry.extract / fromPrims) : calculateurs sur géométries synthétiques, priorité, tolérance,
// cercles / arcs relus dans un vrai PDF (pdf.js), performance de l'index. Usage : node test/test-osnap.js
const PDFLib = require('@cantoo/pdf-lib');
const Snap = require('../src/snap-geometry.js');
const O = require('../src/osnap.js');

const failures = [];
let passed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log('  ok   ', name); }
  else { failures.push(name); console.log('  ECHEC', name, detail !== undefined ? '→ ' + JSON.stringify(detail) : ''); }
}
const at = (r, x, y, kind, e = 1e-6) => !!r && Math.hypot(r.x - x, r.y - y) < e && (!kind || r.kind === kind);
const K = 0.5522847498;
const line = (a, b) => ({ kind: 'path', segs: [['M', a[0], a[1]], ['L', b[0], b[1]]], stroke: { width: 1 } });
const circle = (cx, cy, r, ry) => { const q = ry || r; return { kind: 'path', stroke: { width: 1 }, segs: [['M', cx + r, cy], ['C', cx + r, cy + K * q, cx + K * r, cy + q, cx, cy + q], ['C', cx - K * r, cy + q, cx - r, cy + K * q, cx - r, cy], ['C', cx - r, cy - K * q, cx - K * r, cy - q, cx, cy - q], ['C', cx + K * r, cy - q, cx + r, cy - K * q, cx + r, cy], ['Z']] }; };
const idxOf = (prims) => new O.Index(Snap.fromPrims(prims), { x0: -500, y0: -500, w: 2000, h: 2000 });
const ONLY = (k) => Object.fromEntries(O.MODES.map((m) => [m, m === k]));

(async () => {
  console.log('1. Calculateurs (géométries synthétiques)');
  const ix = idxOf([line([0, 0], [100, 0]), line([50, -50], [50, 50]), line([200, 0], [200, 80]), circle(400, 400, 50), {
    kind: 'path', stroke: { width: 1 }, segs: [['M', 600, 100], ['L', 700, 100], ['L', 700, 160], ['L', 600, 160], ['Z']],
  }]);
  check('extrémité', at(O.find([ix], 98, 2, { tol: 5, modes: ONLY('end') }), 100, 0, 'end'));
  check('milieu', at(O.find([ix], 26, 1, { tol: 5, modes: ONLY('mid') }), 25, 0, 'mid') === false
    && at(O.find([ix], 51, 2, { tol: 5, modes: ONLY('mid') }), 50, 0, 'mid'), 'milieu du segment (0,0)-(100,0) = (50,0)');
  check('intersection réelle de deux segments', at(O.find([ix], 52, 3, { tol: 5, modes: ONLY('int') }), 50, 0, 'int'));
  check('pas d\'intersection fictive au sommet d\'un rectangle (sommet commun)', !at(O.find([ix], 701, 101, { tol: 5, modes: ONLY('int') }), 700, 100));
  check('perpendiculaire depuis le dernier point, sur le segment survolé', at(O.find([ix], 201, 40, { tol: 5, modes: ONLY('perp'), from: [0, 30] }), 200, 30, 'perp'));
  check('perpendiculaire sur le PROLONGEMENT du segment survolé', at(O.find([ix], 201, 40, { tol: 5, modes: ONLY('perp'), from: [0, -20] }), 200, -20, 'perp'));
  check('perpendiculaire sans point posé : rien (« Le plus proche » donne la projection du curseur)', O.find([ix], 203, 40, { tol: 5, modes: ONLY('perp') }) === null);
  check('le plus proche (segment)', at(O.find([ix], 30, 3, { tol: 5, modes: ONLY('near') }), 30, 0, 'near'));
  const near = O.find([ix], 400 + 50 * Math.cos(1) + 2, 400 + 50 * Math.sin(1), { tol: 5, modes: ONLY('near') });
  check('le plus proche (cercle)', !!near && Math.abs(Math.hypot(near.x - 400, near.y - 400) - 50) < 1e-3, near);
  check('centre d\'un cercle en survolant le cercle', at(O.find([ix], 452, 401, { tol: 5, modes: ONLY('cen') }), 400, 400, 'cen'));
  check('centre d\'un rectangle fermé (chemin m / l / h)', at(O.find([ix], 651, 131, { tol: 5, modes: ONLY('cen') }), 650, 130, 'cen'));
  check('quadrant 0°', at(O.find([ix], 448, 402, { tol: 5, modes: ONLY('quad') }), 450, 400, 'quad'));
  check('quadrant 90°', at(O.find([ix], 401, 448, { tol: 5, modes: ONLY('quad') }), 400, 450, 'quad'));
  check('quadrant 270°', at(O.find([ix], 399, 353, { tol: 5, modes: ONLY('quad') }), 400, 350, 'quad'));
  check('parallèle à un segment acquis (depuis le dernier point)', at(O.find([ix], 60, 63, { tol: 5, modes: ONLY('par'), from: [10, 10], acquired: [[0, 0, 100, 100]] }), 61.5, 61.5, 'par'));
  check('prolongement d\'un segment acquis', at(O.find([ix], 140, 2, { tol: 5, modes: ONLY('ext'), acquired: [[0, 0, 100, 0]] }), 140, 0, 'ext'));
  check('pas de prolongement à l\'intérieur du segment', O.find([ix], 40, 2, { tol: 5, modes: ONLY('ext'), acquired: [[0, 0, 100, 0]] }) === null);
  check('ortho : horizontal', JSON.stringify(O.ortho([10, 10], [50, 14])) === '[50,10]');
  check('ortho : vertical', JSON.stringify(O.ortho([10, 10], [13, -40])) === '[10,-40]');
  check('acquisition du segment survolé', JSON.stringify(O.acquire([ix], 199, 70, 5)) === '[200,0,200,80]');

  console.log('2. Priorité et tolérance');
  // près de (50,0) : intersection, milieu et le plus proche dans la tolérance → intersection
  check('intersection > milieu > le plus proche', at(O.find([ix], 51, 1, { tol: 8 }), 50, 0, 'int'));
  // extrémité à 1 pt et intersection à 4 pt (tolérance 6) : l'intersection gagne (priorité, pas distance)
  const ix2 = idxOf([line([0, 0], [100, 0]), line([4, -50], [4, 50])]);
  check('intersection prioritaire sur une extrémité plus proche', at(O.find([ix2], 1, 0.5, { tol: 6 }), 4, 0, 'int'));
  check('extrémité > milieu', at(O.find([idxOf([line([0, 0], [10, 0])])], 1, 1, { tol: 6 }), 0, 0, 'end'));
  check('hors tolérance : rien', O.find([ix], 300, 300, { tol: 5 }) === null);
  check('mode désactivé : ignoré', O.find([ix], 98, 2, { tol: 5, modes: Object.assign({}, O.DEFAULTS, { end: false, int: false, perp: false, mid: false }) }) === null);
  check('modes enregistrés normalisés (valeurs inconnues ignorées)', O.normalizeModes({ end: false, foo: true, mid: 'x' }).end === false && O.normalizeModes(null).mid === true && !('foo' in O.normalizeModes({ foo: 1 })));

  console.log('3. Vrai PDF (pdf-lib → pdf.js) : cercle, ellipse, arc, rectangle');
  const d = await PDFLib.PDFDocument.create();
  const pg = d.addPage([600, 600]);
  pg.drawCircle({ x: 150, y: 150, size: 40, borderWidth: 1, borderColor: PDFLib.rgb(0, 0, 0) });
  pg.drawEllipse({ x: 400, y: 150, xScale: 60, yScale: 30, borderWidth: 1, borderColor: PDFLib.rgb(0, 0, 0) });
  pg.drawRectangle({ x: 100, y: 400, width: 80, height: 40, borderWidth: 1, borderColor: PDFLib.rgb(0, 0, 0) });
  pg.drawSvgPath('M 0 0 C 0 27.6 22.4 50 50 50', { x: 400, y: 450, borderWidth: 1, borderColor: PDFLib.rgb(0, 0, 0) }); // quart de cercle R50
  pg.drawLine({ start: { x: 80, y: 150 }, end: { x: 220, y: 150 }, thickness: 1 });
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: await d.save(), verbosity: 0 }).promise;
  const g = Snap.extract(await (await doc.getPage(1)).getOperatorList(), pdfjs.OPS);
  const pix = new O.Index(g, { x0: 0, y0: 0, w: 600, h: 600 });
  check('cercle reconnu (centre)', at(O.find([pix], 190, 151, { tol: 4, modes: ONLY('cen') }), 150, 150, 'cen', 1e-3), g.circles);
  check('ellipse reconnue (quadrant 90° = demi-petit axe)', at(O.find([pix], 401, 178, { tol: 4, modes: ONLY('quad') }), 400, 180, 'quad', 1e-3));
  check('centre du rectangle (PDF)', at(O.find([pix], 141, 419, { tol: 4, modes: ONLY('cen') }), 140, 420, 'cen', 1e-3));
  check('centre d\'un arc de cercle', g.arcs.some((a) => Math.hypot(a[0] - 450, a[1] - 450) < 0.5 && Math.abs(a[2] - 50) < 0.5), g.arcs);
  check('intersection droite / cercle (courbe aplatie)', at(O.find([pix], 191, 150, { tol: 4, modes: ONLY('int') }), 190, 150, 'int', 0.2));
  check('courbe : pas d\'extrémité au milieu des morceaux aplatis', O.find([pix], 150 + 40 * Math.cos(0.3), 150 + 40 * Math.sin(0.3), { tol: 2, modes: ONLY('end') }) === null);

  console.log('4. Performance (index par page)');
  const many = [];
  for (let i = 0; i < 20000; i++) { const x = (i * 37) % 2000, y = (i * 91) % 2800; many.push(line([x, y], [x + 15, y + 9])); }
  const t0 = Date.now();
  const big = new O.Index(Snap.fromPrims(many), { x0: 0, y0: 0, w: 2400, h: 3400 });
  const tb = Date.now() - t0;
  const t1 = Date.now();
  for (let k = 0; k < 500; k++) O.find([big], (k * 13) % 2000, (k * 29) % 2800, { tol: 6, from: [100, 100], acquired: [[0, 0, 10, 10]], modes: Object.fromEntries(O.MODES.map((m) => [m, true])) });
  const tq = (Date.now() - t1) / 500;
  check(`index de 20 000 segments construit en ${tb} ms (< 1 500)`, tb < 1500);
  check(`requête moyenne ${tq.toFixed(2)} ms (< 4, tous modes)`, tq < 4);

  console.log(`\n${passed} vérifications réussies, ${failures.length} échec(s).`);
  if (failures.length) { console.log('Échecs :', failures.join(' | ')); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(1); });
