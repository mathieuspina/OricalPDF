// Retouches pour ifcplans (contrat § 9) : écarts entre l'état à l'ouverture et l'état courant → opérations deleteBloc / moveBloc /
// scaleBloc / delete / move / edit / add (pages à partir de 1, cote en p1 / p2, stableId / sourceId portés), seulement les écarts,
// fichier complet (format, version, source.hash « sha256: »), sessions successives (merge), nom proposé.
// Usage : node test/test-retouches.js
const Retouches = require('../src/retouches.js');
const Blocs = require('../src/blocs.js');
require('../src/callout.js'); // la légende s'enregistre dans Shapes (pointe déplacée avec la boîte)

const failures = [];
let passed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log('  ok   ', name); }
  else { failures.push(name); console.log('  ECHEC', name, detail !== undefined ? '→ ' + JSON.stringify(detail) : ''); }
}
const clone = (o) => JSON.parse(JSON.stringify(o));
const byOp = (ops, op) => ops.filter((o) => o.op === op);

const B1 = { id: 'D3', sourceId: 'DET:recouvrement-toles:porte:F1', page: 1, bbox: [40, 80, 220, 260], label: 'Détail 3', kind: 'detail' };
const B2 = { id: 'D7', sourceId: 'DET:angle-sortant:B-6:AGP1', page: 3, bbox: [300, 300, 400, 400], label: 'Détail 7', kind: 'detail' };
const B3 = { id: 'V1', page: 0, bbox: [0, 0, 100, 100], label: 'Vue', kind: 'vue' };
const dim = { id: 44, type: 'm-dim', stableId: 'DIM:egout:panne-P12', page: 1, blocId: 'D3', points: [[50, 100], [120, 100]], orientation: 'horizontal', offset: 14, textOffset: [0, 0], size: 9, color: [0, 0, 0], width: 1 };
const dim2 = { id: 45, type: 'm-dim', stableId: 'DIM:recouvrement:about-L:D3', page: 1, blocId: 'D3', points: [[50, 150], [120, 150]], orientation: 'aligned', offset: 12, textOffset: [0, 0], size: 9, color: [0, 0, 0], width: 1 };
const callout = { id: 12, type: 'callout', stableId: 'BUL:CC1:x10.0:y20.0', page: 1, blocId: 'D3', x: 100, y: 200, tip: [80, 160], text: 'CC1', size: 10, color: [0, 0, 0] };
const txt = { id: 13, type: 'add', page: 0, x: 300, y: 500, text: 'Remarque', size: 10, color: [0, 0, 0], font: 'Helvetica', rot: 0 };
const stamp = { id: 14, type: 'rect', page: 2, cx: 200, cy: 200, w: 40, h: 20, rot: 0, color: [1, 0, 0], width: 1 };
const zone = { id: 15, type: 'redact', page: 2, cx: 50, cy: 50, w: 10, h: 10 };
const base = { blocs: [B1, B2, B3], edits: [dim, dim2, callout, txt, stamp, zone] };

console.log('1. Aucun écart');
check('état identique : aucune opération', Retouches.diff(base, clone(base)).length === 0);

console.log('2. Écarts');
const cur = clone(base);
// bloc D3 déplacé (+20, −10) avec ses objets (opération réelle de blocs.js)
const mv = Blocs.operate({ blocs: cur.blocs, edits: cur.edits }, 'D3', { kind: 'move', dx: 20, dy: -10 });
cur.blocs = mv.blocs; cur.edits = mv.edits;
// bloc D7 supprimé ; bloc V1 mis à l'échelle 150 % en x seulement (cas du contrat : factor [1.5, 1])
cur.blocs = cur.blocs.filter((b) => b.id !== 'D7').map((b) => (b.id === 'V1' ? Object.assign({}, b, { bbox: [0, 0, 150, 100] }) : b));
// cote 45 : texte forcé ; texte 13 supprimé ; rectangle 14 recoloré ; ajout d'une note ; la zone de caviardage est supprimée (jamais exportée)
cur.edits = cur.edits.map((e) => (e.id === 45 ? Object.assign({}, e, { lockedText: '263', textOverride: '263' }) : e.id === 14 ? Object.assign({}, e, { color: [0, 0, 1] }) : e)).filter((e) => e.id !== 13 && e.id !== 15);
cur.edits.push({ id: 200, type: 'callout', page: 1, blocId: 'D3', x: 60, y: 60, tip: [50, 50], text: 'Ajout', size: 10, color: [0, 0, 0] });
const ops = Retouches.diff(base, cur);
const kinds = ops.map((o) => o.op);
check('ordre : blocs (suppression, déplacement, échelle), suppressions, déplacements, modifications, ajouts', JSON.stringify(kinds) === JSON.stringify(['deleteBloc', 'moveBloc', 'scaleBloc', 'delete', 'move', 'move', 'move', 'edit', 'edit', 'add']), kinds);
const mb = byOp(ops, 'moveBloc')[0];
check('moveBloc : id, sourceId, page 2 (base 1), from / to bbox + origin, delta [20, −10]', mb.id === 'D3' && mb.sourceId === B1.sourceId && mb.page === 2 && mb.from.bbox.join() === '40,80,220,260' && mb.to.bbox.join() === '60,70,240,250' && mb.from.origin.join() === '40,80' && mb.to.origin.join() === '60,70' && mb.delta.join() === '20,-10', mb);
const sb = byOp(ops, 'scaleBloc')[0];
check('scaleBloc : facteurs [1.5, 1], point fixe [0, 0], pas de sourceId inventé', sb.id === 'V1' && sb.factor.join() === '1.5,1' && sb.around.join() === '0,0' && !('sourceId' in sb) && sb.page === 1, sb);
const db = byOp(ops, 'deleteBloc')[0];
check('deleteBloc : id, sourceId, page 4', db.id === 'D7' && db.sourceId === B2.sourceId && db.page === 4, db);
const dl = byOp(ops, 'delete');
check('delete : texte 13 (kind add, page 1, stableId null) ; zone de caviardage ignorée', dl.length === 1 && dl[0].id === 13 && dl[0].kind === 'add' && dl[0].page === 1 && dl[0].stableId === null, dl);
const mvs = byOp(ops, 'move');
const mDim = mvs.find((o) => o.id === 44), mCal = mvs.find((o) => o.id === 12);
check('move m-dim : p1 / p2 / offset / textOffset, stableId, blocId', mDim && mDim.kind === 'm-dim' && mDim.stableId === dim.stableId && mDim.blocId === 'D3' && mDim.from.p1.join() === '50,100' && mDim.to.p1.join() === '70,90' && mDim.to.p2.join() === '140,90' && mDim.to.offset === 14 && Array.isArray(mDim.to.textOffset) && !('points' in mDim.to), mDim);
check('move callout : x / y / tip seulement', mCal && JSON.stringify(Object.keys(mCal.to).sort()) === '["tip","x","y"]' && mCal.to.x === 120 && mCal.to.tip.join() === '100,150' && mCal.from.tip.join() === '80,160', mCal);
const eds = byOp(ops, 'edit');
const eDim = eds.find((o) => o.id === 45), eRect = eds.find((o) => o.id === 14);
check('edit m-dim : changes = { textOverride, lockedText } = « 263 »', eDim && eDim.changes.textOverride === '263' && eDim.changes.lockedText === '263' && Object.keys(eDim.changes).length === 2, eDim);
check('edit rect : seulement la couleur changée, page 3', eRect && JSON.stringify(eRect.changes) === '{"color":[0,0,1]}' && eRect.page === 3, eRect);
const ad = byOp(ops, 'add')[0];
check('add : objet complet (page 2 en base 1), stableId null', ad.id === 200 && ad.kind === 'callout' && ad.stableId === null && ad.object.page === 2 && ad.object.text === 'Ajout', ad);
const added = clone(cur);
added.edits.push(Object.assign(clone(dim), { id: 201, stableId: undefined, page: 0 }));
const adDim = byOp(Retouches.diff(base, added), 'add').find((o) => o.id === 201);
check('add m-dim : objet au format v2 (p1 / p2 / points / orientation)', adDim && Array.isArray(adDim.object.p1) && Array.isArray(adDim.object.p2) && adDim.object.points && adDim.object.orientation === 'horizontal' && adDim.object.page === 1, adDim && adDim.object);
const relock = clone(base); relock.edits[1] = Object.assign({}, dim2, { lockedText: '263' });
const back = clone(relock); back.edits[1] = Object.assign({}, dim2, { lockedText: null });
const un = byOp(Retouches.diff(relock, back), 'edit')[0];
check('edit m-dim : texte forcé retiré → textOverride null', un && un.changes.textOverride === null && un.changes.lockedText === null, un);
// changement d'échelle propre d'une cote (panneau Propriétés, ou figée par un changement d'échelle de la page) : op « edit » avec scale
const S50 = { mmPerPt: 50 * 25.4 / 72, source: 'ratio', ratio: 50 }, S100 = { mmPerPt: 100 * 25.4 / 72, source: 'ratio', ratio: 100 };
const scaled = clone(base); scaled.edits[1] = Object.assign({}, dim2, { scale: S50 });
const rescaled = clone(scaled); rescaled.edits[1] = Object.assign({}, dim2, { scale: S100 });
const eSc = byOp(Retouches.diff(scaled, rescaled), 'edit')[0];
check('edit m-dim : échelle changée → changes = { scale } seulement (au format du contrat, 1:100)', eSc && JSON.stringify(Object.keys(eSc.changes)) === '["scale"]' && eSc.changes.scale.ratio === 100 && Math.abs(eSc.changes.scale.mmPerPt - S100.mmPerPt) < 1e-9 && eSc.id === 45 && byOp(Retouches.diff(scaled, rescaled), 'move').length === 0, eSc);
const eSc0 = byOp(Retouches.diff(base, scaled), 'edit')[0];
check('edit m-dim : échelle figée (absente → 1:50) → changes.scale', eSc0 && eSc0.changes.scale && eSc0.changes.scale.ratio === 50, eSc0);
const unSc = byOp(Retouches.diff(scaled, base), 'edit')[0];
check('edit m-dim : « Suivre la page » (o.scale retiré) → changes.scale = null', unSc && unSc.changes.scale === null, unSc);
check('posKeys : texte (x, y, rot), rectangle (cx, cy, w, h, rot)', Retouches.posKeys(txt).join() === 'x,y,rot' && Retouches.posKeys(stamp).join() === 'cx,cy,w,h,rot');

console.log('3. Fichier');
const f = Retouches.build({ pdf: '0000-00_Plans_de_pose.pdf', hash: 'ab'.repeat(32), pages: 10, ops, affaire: '0000-00', now: new Date(2026, 11, 3, 8, 44, 0) });
check('format / version / app', f.format === 'orical-ifcplans-retouches' && f.version === 1 && f.app === 'Orical PDF');
check('source : pdf, hash « sha256: » + 64 hex, pages, stateVersion 2, affaire', f.source.pdf === '0000-00_Plans_de_pose.pdf' && f.source.hash === 'sha256:' + 'ab'.repeat(32) && f.source.pages === 10 && f.source.stateVersion === 2 && f.source.affaire === '0000-00', f.source);
check('exportedAt : horodatage local avec décalage', /^2026-12-03T08:44:00[+-]\d\d:\d\d$/.test(f.exportedAt), f.exportedAt);
check('validation : fichier valide', Retouches.check(f) === '', Retouches.check(f));
check('validation : op inconnue refusée', /inconnue/.test(Retouches.check(Object.assign({}, f, { ops: [{ op: 'rotate' }] }))));
check('affaire absente : champ omis', !('affaire' in Retouches.build({ pdf: 'a.pdf', hash: '0'.repeat(64), pages: 1, ops: [] }).source));
check('nom proposé : <nom>_retouches.json', Retouches.fileName('0000-00_Plans_de_pose.pdf') === '0000-00_Plans_de_pose_retouches.json' && Retouches.fileName('Plan.PDF') === 'Plan_retouches.json');

console.log('4. Sessions successives');
const second = Retouches.build({ pdf: 'renomme.pdf', hash: 'cd'.repeat(32), pages: 10, ops: [{ op: 'delete', kind: 'add', id: 300, stableId: null, page: 1 }] });
const merged = Retouches.merge(f, second);
check('merge : source d\'origine (nom, empreinte) gardée, opérations à la suite', merged.source.hash === f.source.hash && merged.source.pdf === f.source.pdf && merged.ops.length === ops.length + 1 && merged.ops[merged.ops.length - 1].id === 300);
check('merge sans session précédente : inchangé', Retouches.merge(null, second) === second);

console.log(`\n${passed} vérifications réussies, ${failures.length} échec(s).`);
if (failures.length) { console.log('Échecs :', failures.join(' | ')); process.exit(1); }
