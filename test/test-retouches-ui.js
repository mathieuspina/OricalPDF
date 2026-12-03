// Retouches ifcplans dans l'application : session 1 = état « généré » (bloc + cote + légende, enregistré en Modifiables) ; session 2 =
// réouverture, bloc déplacé, cote à texte forcé, légende supprimée, texte ajouté, copie (Ctrl+D) sans stableId ; « Retouches ifcplans »
// (Document > Exporter) écrit <nom>_retouches.json avec les seuls écarts ; enregistrement Modifiables : retouches embarquées dans l'état,
// relues à la session 3 (doc.retouchesPrev). Fenêtre hors écran. Usage : node test/test-retouches-ui.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const PDFLib = require('@cantoo/pdf-lib');
const { launchApp, sleep } = require('./lib/app.js');

const failures = [];
let passed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log('  ok   ', name); }
  else { failures.push(name); console.log('  ECHEC', name, detail !== undefined ? '→ ' + JSON.stringify(detail) : ''); }
}
const sha = (b) => require('crypto').createHash('sha256').update(b).digest('hex');
const waitRestored =(c, ms = 20000) => c.waitFor(`(async()=>{const m=await import('./js/ui.js'); const d=m.store.active; return !!d && d.runtime && !d.runtime.restoring && d.editable === true;})()`, ms);

(async () => {
  const d0 = await PDFLib.PDFDocument.create();
  const tpl = d0.addPage([200, 200]);
  tpl.drawRectangle({ x: 0, y: 0, width: 100, height: 100, color: PDFLib.rgb(0, 0, 0) });
  const emb = await d0.embedPage(tpl, { left: 0, bottom: 0, right: 100, top: 100 });
  const pg = d0.addPage([595, 842]);
  pg.drawPage(emb, { x: 120, y: 500 });
  d0.removePage(0);
  const bytes = await d0.save({ useObjectStreams: false });
  const xo = (await PDFLib.PDFDocument.load(bytes)).getPage(0).node.Resources().lookup(PDFLib.PDFName.of('XObject')).keys().map((k) => k.decodeText())[0];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oricalpdf-ret-'));
  const S1 = fs.mkdtempSync(path.join(os.tmpdir(), 'oricalpdf-ret-s1-'));
  const S2 = fs.mkdtempSync(path.join(os.tmpdir(), 'oricalpdf-ret-s2-'));
  const file = path.join(dir, '0000-00_Plans.pdf');
  fs.writeFileSync(file, bytes);
  const ud = { 'settings.json': { snap: false, saveMode: 'editable' } };
  const state = (c) => c.ev(`import('./js/ui.js').then(m=>{const d=m.store.active;return JSON.stringify({blocs:d.blocs,edits:d.edits,prev:d.retouchesPrev||null});})`).then(JSON.parse);

  // ------------------------------------------------------------------ session 1 : état « généré »
  let c = await launchApp({ files: [file], env: { ORICALPDF_TEST_SAVE_DIR: S1 }, userDataFiles: ud });
  try {
    await c.waitFor(`document.querySelectorAll('.docview.active canvas').length>0`); await sleep(500);
    await c.ev(`import('./js/ui.js').then(m=>{const d=m.store.active;
      window.DocModel.setBlocs(d,[{id:'D3',sourceId:'DET:recouvrement-toles:porte:F1',page:0,bbox:[110,490,230,610],label:'Détail 3',kind:'detail',xobject:${JSON.stringify(xo)}}]);
      window.DocModel.addEdit(d,Object.assign(window.Dimension.create(window.Measure.defaultsFor('m-dim'),[120,520],[220,520],'horizontal',12),{page:0,stableId:'DIM:egout:panne-P12'}));
      window.DocModel.addEdit(d,{type:'callout',page:0,x:150,y:580,tip:[130,560],text:'CC1',size:10,color:[0,0,0],font:'Helvetica',lineColor:[0,0,0],lineWidth:1,tipStyle:'arrow',stableId:'BUL:CC1:x40.0:y90.0'});
    })`);
    await sleep(200);
    const s = await state(c);
    check('session 1 : objets créés dans le bloc rattachés (blocId D3)', s.edits.length === 2 && s.edits.every((e) => e.blocId === 'D3'), s.edits);
    await c.key('s', { code: 'KeyS', windowsVirtualKeyCode: 83, modifiers: 2 });
    await c.waitFor(`true`); await sleep(2500);
  } catch (e) { check('session 1 sans exception', false, String(e && e.stack || e)); } finally { await c.close(); }
  const E1 = path.join(S1, fs.readdirSync(S1).find((f) => f.endsWith('.pdf')) || 'absent.pdf');
  check('session 1 : PDF modifiable enregistré', fs.existsSync(E1));

  // ------------------------------------------------------------------ session 2 : retouches
  c = await launchApp({ files: [E1], env: { ORICALPDF_TEST_SAVE_DIR: S2 }, userDataFiles: ud });
  let exported = null;
  try {
    await c.waitFor(`document.querySelectorAll('.docview.active canvas').length>0`); await waitRestored(c); await sleep(600);
    let s = await state(c);
    check('session 2 : bloc, cote (stableId) et légende restaurés', s.blocs.length === 1 && s.blocs[0].sourceId === 'DET:recouvrement-toles:porte:F1' && s.edits.some((e) => e.stableId === 'DIM:egout:panne-P12'), s);
    // la session 1 a elle-même créé les objets : ce sont ses retouches (2 ajouts), embarquées avec l'empreinte du PDF ouvert en session 1
    check('session 2 : retouches de la session 1 relues (2 ajouts, empreinte du PDF d\'origine)', s.prev && s.prev.ops.length === 2 && s.prev.ops.every((o) => o.op === 'add') && s.prev.source.hash === 'sha256:' + sha(bytes), s.prev);
    const prevN = s.prev ? s.prev.ops.length : 0;
    const dimId = s.edits.find((e) => e.type === 'm-dim').id, calId = s.edits.find((e) => e.type === 'callout').id;
    check('aucun écart à l\'ouverture : aucune opération ajoutée', (await c.ev(`import('./js/retouches-ui.js').then(async R=>{const m=await import('./js/ui.js');return (await R.compute(m.store.active)).ops.length;})`)) === prevN);
    await c.ev(`Promise.all([import('./js/ui.js'),import('./js/bloc-ui.js')]).then(async([m,B])=>{const d=m.store.active;
      await B.applyOp(d,'D3',{kind:'move',dx:20,dy:-10});
      window.DocModel.updateEdit(d,${dimId},{lockedText:'263',textOverride:'263'});
      window.DocModel.removeEdit(d,${calId});
      window.DocModel.addEdit(d,{type:'add',page:0,x:400,y:700,text:'Vu chantier',size:10,color:[0,0,0],font:'Helvetica',rot:0});
    })`);
    await sleep(300);
    // copie de la cote : ce n'est plus l'objet du générateur
    await c.ev(`Promise.all([import('./js/ui.js'),import('./js/annotate.js')]).then(([m,A])=>{const d=m.store.active;A.setTool(d,'select');A.selectIds(d,[${dimId}]);})`);
    await c.key('d', { code: 'KeyD', windowsVirtualKeyCode: 68, modifiers: 2 }); await sleep(300);
    s = await state(c);
    const copy = s.edits.find((e) => e.type === 'm-dim' && e.id !== dimId);
    check('Ctrl+D d\'une cote générée : la copie n\'a pas de stableId', copy && !copy.stableId && s.edits.find((e) => e.id === dimId).stableId === 'DIM:egout:panne-P12', copy);

    await c.click('#rtab-document'); await sleep(150);
    await c.click('#rpanel-document [data-cmd=ifc-retouches]'); await sleep(1200);
    const jf = fs.readdirSync(S2).find((f) => f.endsWith('_retouches.json'));
    check('fichier <nom>_retouches.json écrit', !!jf, fs.readdirSync(S2));
    if (jf) {
      exported = JSON.parse(fs.readFileSync(path.join(S2, jf), 'utf8'));
      const ops = exported.ops.slice(prevN).map((o) => o.op + ':' + (o.kind || '') + ':' + o.id);
      check('format / version / source = PDF d\'origine, opérations de la session 1 en tête', exported.format === 'orical-ifcplans-retouches' && exported.version === 1 && exported.source.hash === 'sha256:' + sha(bytes) && exported.source.pages === 1 && exported.source.stateVersion === 2 && exported.ops.slice(0, prevN).every((o) => o.op === 'add'), exported.source);
      const mb = exported.ops.find((o) => o.op === 'moveBloc');
      check('moveBloc D3 (sourceId, delta [20, −10], page 1)', mb && mb.sourceId === 'DET:recouvrement-toles:porte:F1' && mb.delta.join() === '20,-10' && mb.page === 1, mb);
      const mv = exported.ops.find((o) => o.op === 'move' && o.kind === 'm-dim');
      check('move m-dim : stableId, p1 déplacé de (20, −10)', mv && mv.stableId === 'DIM:egout:panne-P12' && mv.to.p1[0] - mv.from.p1[0] === 20 && mv.to.p1[1] - mv.from.p1[1] === -10, mv);
      const ed = exported.ops.find((o) => o.op === 'edit' && o.kind === 'm-dim');
      check('edit m-dim : textOverride « 263 »', ed && ed.changes.textOverride === '263', ed);
      check('delete callout (stableId BUL:…)', exported.ops.some((o) => o.op === 'delete' && o.kind === 'callout' && o.stableId === 'BUL:CC1:x40.0:y90.0'), ops);
      const adds = exported.ops.slice(prevN).filter((o) => o.op === 'add');
      check('add : texte ajouté et copie de cote (stableId null)', adds.length === 2 && adds.every((o) => o.stableId === null) && adds.some((o) => o.kind === 'add' && o.object.text === 'Vu chantier'), adds);
      check('session 2 : seulement ses écarts (6 opérations ; la légende supprimée n\'est pas aussi « déplacée »)', exported.ops.length - prevN === 6, ops);
    }
    await c.key('s', { code: 'KeyS', windowsVirtualKeyCode: 83, modifiers: 2 }); await sleep(2500);
  } catch (e) { check('session 2 sans exception', false, String(e && e.stack || e)); } finally { await c.close(); }

  // ------------------------------------------------------------------ session 3 : retouches embarquées relues
  const E2 = path.join(S2, fs.readdirSync(S2).find((f) => f.endsWith('.pdf')) || 'absent.pdf');
  check('session 2 : PDF modifiable enregistré', fs.existsSync(E2));
  c = await launchApp({ files: [E2], userDataFiles: ud });
  try {
    await c.waitFor(`document.querySelectorAll('.docview.active canvas').length>0`); await waitRestored(c); await sleep(500);
    const s = await state(c);
    check('session 3 : retouches embarquées relues (mêmes opérations, même source)', s.prev && exported && s.prev.ops.length === exported.ops.length && s.prev.source.hash === exported.source.hash, s.prev && s.prev.ops.map((o) => o.op));
    const f3 = await c.ev(`import('./js/retouches-ui.js').then(async R=>{const m=await import('./js/ui.js');const d=m.store.active;window.DocModel.addEdit(d,{type:'add',page:0,x:400,y:650,text:'Session 3',size:10,color:[0,0,0],font:'Helvetica',rot:0});return JSON.stringify(await R.compute(d));})`).then(JSON.parse);
    check('session 3 : nouvelles opérations ajoutées à la suite, source d\'origine gardée', f3.ops.length === exported.ops.length + 1 && f3.ops[f3.ops.length - 1].object.text === 'Session 3' && f3.source.hash === exported.source.hash, f3.ops.map((o) => o.op));
    check('aucune erreur JavaScript', c.logs.length === 0, c.logs);
  } catch (e) { check('session 3 sans exception', false, String(e && e.stack || e)); } finally { await c.close(); }

  console.log(`\n${passed} vérifications réussies, ${failures.length} échec(s).`);
  if (failures.length) { console.log('Échecs :', failures.join(' | ')); process.exit(1); }
})();
