// Blocs dans l'application (outil « Blocs » de l'onglet Mesure) : création par rectangle (objets contenus rattachés), objet ajouté
// ensuite rattaché automatiquement, déplacement à la souris (dessin réécrit par la Form XObject, objets qui suivent, PDF enregistré vérifié
// au pixel), échelle par la boîte de propriétés (Entrée), échelle propre du bloc (boîte Échelle « Appliquer à »), suppression (Suppr),
// Ctrl+Z. Fenêtre hors écran. Usage : node test/test-blocs-ui.js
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
const near = (a, b, e) => Math.abs(a - b) < (e || 1);
const FONTS = path.join(__dirname, '..', 'node_modules', 'pdfjs-dist', 'standard_fonts').split('\\').join('/') + '/';

(async () => {
  // page : détail (carré noir 100 × 100 en (120, 500)) dessiné par une Form XObject, carré libre en (420, 500)
  const d0 = await PDFLib.PDFDocument.create();
  const tpl = d0.addPage([200, 200]);
  tpl.drawRectangle({ x: 0, y: 0, width: 100, height: 100, color: PDFLib.rgb(0, 0, 0) });
  const emb = await d0.embedPage(tpl, { left: 0, bottom: 0, right: 100, top: 100 });
  const page = d0.addPage([595, 842]);
  page.drawPage(emb, { x: 120, y: 500 });
  page.drawRectangle({ x: 420, y: 500, width: 50, height: 50, color: PDFLib.rgb(0, 0, 0) });
  d0.removePage(0);
  const bytes = await d0.save({ useObjectStreams: false });
  const xo = (await PDFLib.PDFDocument.load(bytes)).getPage(0).node.Resources().lookup(PDFLib.PDFName.of('XObject')).keys().map((k) => k.decodeText())[0];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oricalpdf-blocs-'));
  const file = path.join(dir, 'plan-blocs.pdf');
  fs.writeFileSync(file, bytes);

  const c = await launchApp({ files: [file], userDataFiles: { 'settings.json': { snap: false } } });
  const J = async (e) => JSON.parse(await c.ev(e));
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  async function pixels(b) {
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(b), verbosity: 0, standardFontDataUrl: FONTS, isEvalSupported: false }).promise;
    const pg = await pdf.getPage(1);
    const vp = pg.getViewport({ scale: 1 });
    const W = Math.ceil(vp.width), H = Math.ceil(vp.height);
    const cc = pdf.canvasFactory.create(W, H);
    await pg.render({ canvasContext: cc.context, viewport: vp, canvasFactory: pdf.canvasFactory, background: 'rgb(255,255,255)' }).promise;
    const data = cc.context.getImageData(0, 0, W, H).data;
    await pdf.destroy();
    return (x, y) => { const i = (Math.round(H - y) * W + Math.round(x)) * 4; return (data[i] + data[i + 1] + data[i + 2]) / 3; };
  }
  try {
    await c.waitFor(`document.querySelectorAll('.docview.active canvas').length>0`);
    await sleep(600);
    await c.ev(`Promise.all([import('./js/ui.js'),import('./js/viewer.js')]).then(([u,V])=>{V.setZoom(u.store.active,0.8);})`);
    await sleep(400);
    await c.ev(`import('./js/ui.js').then(m=>{const d=m.store.active;d.runtime.viewer.scrollTop=0;window.DocModel.setMeasure(d,{scales:{0:window.Measure.scaleFromRatio(20)},unit:'mm',precision:0});})`);
    await sleep(300);
    const S = (x, y) => J(`import('./js/ui.js').then(m=>{const rec=m.store.active.runtime.pages[0];const b=rec.div.getBoundingClientRect();const q=rec.vp.convertToViewportPoint(${x},${y});return JSON.stringify([b.left+q[0],b.top+q[1]]);})`);
    const dragPdf = async (a, b, mods) => {
      const p = await S(a[0], a[1]), q = await S(b[0], b[1]);
      await c.mouse('mouseMoved', p[0], p[1]); await c.mouse('mousePressed', p[0], p[1], { modifiers: mods || 0 });
      for (let i = 1; i <= 6; i++) { await c.mouse('mouseMoved', p[0] + ((q[0] - p[0]) * i) / 6, p[1] + ((q[1] - p[1]) * i) / 6, { buttons: 1, modifiers: mods || 0 }); await sleep(25); }
      await c.mouse('mouseReleased', q[0], q[1], { modifiers: mods || 0 }); await sleep(250);
    };
    const state = () => J(`import('./js/ui.js').then(m=>{const d=m.store.active;return JSON.stringify({blocs:d.blocs,edits:d.edits,pages:d.pages,sel:d.runtime.blocSel,last:d.runtime.blocLast||null});})`);
    const exported = async () => Buffer.from(await J(`Promise.all([import('./js/ui.js'),import('./js/viewer.js')]).then(async([u,V])=>JSON.stringify(Array.from(await V.exportBytes(u.store.active))))`));

    // une cote dans la future région (objet existant avant le bloc)
    await c.ev(`import('./js/ui.js').then(m=>{const d=m.store.active;window.DocModel.addEdit(d,Object.assign(window.Dimension.create(window.Measure.defaultsFor('m-dim'),[120,520],[220,520],'horizontal',12),{page:0}));})`);
    await c.click('#rtab-measure'); await sleep(150);
    await c.click('#rpanel-measure [data-cmd=tool-bloc]'); await sleep(150);

    console.log('1. Création par rectangle');
    await dragPdf([110, 490], [230, 610]);
    check('boîte « Nouveau bloc » ouverte, identifiant B1 proposé', await c.ev(`!document.getElementById('pgdlg').hidden && document.getElementById('pgdlg-title').textContent==='Nouveau bloc' && document.getElementById('pgf-id').value==='B1'`));
    await c.ev(`(()=>{document.getElementById('pgf-label').value='Détail 1';document.getElementById('pgf-xobject').value=${JSON.stringify(xo)};})()`);
    await c.click('#pgdlg-ok'); await sleep(300);
    let s = await state();
    check('bloc B1 créé, bbox [110,490,230,610], Form XObject retenue', s.blocs.length === 1 && s.blocs[0].id === 'B1' && s.blocs[0].xobject === xo && near(s.blocs[0].bbox[0], 110) && near(s.blocs[0].bbox[3], 610), s.blocs);
    check('cote déjà dans la région : rattachée (blocId B1)', s.edits[0].blocId === 'B1', s.edits[0]);
    check('bloc affiché (cadre + libellé) et sélectionné', await c.ev(`document.querySelectorAll('.docview.active .blocs .bloc-box.sel').length===1 && /B1 · Détail 1/.test(document.querySelector('.docview.active .blocs .bloc-label').textContent)`) && s.sel === 'B1');
    await c.ev(`import('./js/ui.js').then(m=>{window.DocModel.addEdit(m.store.active,{type:'rect',page:0,cx:200,cy:590,w:20,h:10,rot:0,color:[1,0,0],width:1});})`);
    s = await state();
    check('objet ajouté ensuite dans la région : rattaché automatiquement', s.edits[1].blocId === 'B1', s.edits[1]);
    await c.ev(`import('./js/ui.js').then(m=>{window.DocModel.addEdit(m.store.active,{type:'rect',page:0,cx:440,cy:700,w:20,h:10,rot:0,color:[1,0,0],width:1});})`);
    s = await state();
    check('objet hors région : non rattaché', !s.edits[2].blocId, s.edits[2]);

    console.log('2. Échelle propre du bloc (boîte Échelle, « Appliquer à »)');
    await c.click('#scale-label'); await sleep(250);
    check('boîte Échelle : choix « Appliquer à » avec la page et le bloc', await c.ev(`!document.getElementById('mc-target-row').hidden && [...document.getElementById('mc-target').options].map(o=>o.value).join()===',B1'`));
    await c.ev(`(()=>{const t=document.getElementById('mc-target');t.value='B1';t.dispatchEvent(new Event('change',{bubbles:true}));const s=document.getElementById('mc-preset');s.value='5';s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(100);
    check('cible bloc : titre « Échelle du bloc B1 », « Toutes les pages » désactivé', await c.ev(`document.getElementById('mcdlg-title').textContent==='Échelle du bloc B1' && document.getElementById('mc-all').disabled`));
    await c.click('#mc-ok'); await sleep(300);
    s = await state();
    check('échelle 1:5 enregistrée sur le bloc (page inchangée en 1:20)', s.blocs[0].scale && near(s.blocs[0].scale.ratio, 5, 1e-6) && await c.ev(`import('./js/ui.js').then(m=>Math.round(1/m.store.active.measure.scales[0].mmPerPt*0.3528*10)/10)`) > 0, s.blocs[0].scale);
    const texts = () => J(`JSON.stringify([...document.querySelectorAll('.docview.active .objs text')].map(t=>t.textContent))`);
    check('cote du bloc : valeur à 1:5 (100 pt = 176 mm)', (await texts()).includes('176 mm'), await texts());

    console.log('3. Déplacement à la souris (dessin réécrit)');
    await dragPdf([170, 560], [320, 560]);
    await c.waitFor(`import('./js/ui.js').then(m=>/^bk/.test(m.store.active.pages[0].src))`, 15000);
    s = await state();
    check('bloc déplacé de 150 pt, méthode xobject', near(s.blocs[0].bbox[0], 260) && s.last && s.last.method === 'xobject', { bbox: s.blocs[0].bbox, last: s.last });
    check('cote et rectangle rattachés déplacés, objet libre immobile', near(s.edits[0].points[0][0], 270) && near(s.edits[1].cx, 350) && near(s.edits[2].cx, 440), s.edits.map((e) => e.points || [e.cx, e.cy]));
    check('page remplacée par une nouvelle source (bk…), une étape d\'historique', /^bk/.test(s.pages[0].src) && s.pages[0].i === 0);
    let px = await pixels(await exported());
    check('PDF enregistré : détail en (320, 550), ancienne place blanche, carré libre intact', px(320, 550) < 40 && px(170, 550) > 220 && px(445, 525) < 40, [px(320, 550), px(170, 550), px(445, 525)]);

    console.log('4. Échelle par les propriétés (Entrée) ; 5. Suppression ; 6. Ctrl+Z');
    await c.key('Enter'); await sleep(250);
    check('Entrée : boîte « Bloc B1 »', await c.ev(`!document.getElementById('pgdlg').hidden && document.getElementById('pgdlg-title').textContent==='Bloc B1'`));
    await c.ev(`(()=>{document.getElementById('pgf-pct').value='50';})()`);
    await c.click('#pgdlg-ok');
    await c.waitFor(`import('./js/ui.js').then(m=>{const b=m.store.active.blocs[0];return b.bbox[2]-b.bbox[0]<70;})`, 15000);
    s = await state();
    check('échelle 50 % : bbox 60 × 60, échelle réelle du bloc 1:10', near(s.blocs[0].bbox[2] - s.blocs[0].bbox[0], 60) && near(s.blocs[0].scale.ratio, 10, 1e-6), s.blocs[0]);
    check('échelle 50 % : la cote garde sa valeur réelle (176 mm)', (await texts()).includes('176 mm'), await texts());
    px = await pixels(await exported());
    check('PDF enregistré : détail réduit (noir en (280, 510), blanc en (340, 570))', px(280, 510) < 40 && px(340, 570) > 220, [px(280, 510), px(340, 570)]);

    await c.key('Delete'); await sleep(200);
    await c.waitFor(`import('./js/ui.js').then(m=>m.store.active.blocs.length===0)`, 15000);
    s = await state();
    check('Suppr : bloc et objets rattachés supprimés, objet libre gardé', s.blocs.length === 0 && s.edits.length === 1 && !s.edits[0].blocId, s.edits);
    px = await pixels(await exported());
    check('PDF enregistré : détail supprimé (invocation retirée), carré libre intact', px(280, 510) > 220 && px(445, 525) < 40);

    await c.key('z', { modifiers: 2 }); await sleep(600);
    s = await state();
    check('Ctrl+Z : bloc, objets et page rétablis', s.blocs.length === 1 && s.edits.length === 3 && near(s.blocs[0].bbox[2] - s.blocs[0].bbox[0], 60));
    await c.ev(`import('./js/ui.js').then(m=>{m.store.active.runtime.blocSel='B1';})`);
    await c.key('Escape'); await sleep(150);
    check('Échap : bloc désélectionné, outil Blocs gardé', await c.ev(`import('./js/ui.js').then(m=>m.store.active.runtime.blocSel===null&&m.store.active.tool==='bloc')`));
    await c.key('Escape'); await sleep(150);
    check('Échap de nouveau : retour à la sélection', await c.ev(`import('./js/ui.js').then(m=>m.store.active.tool==='select'&&document.querySelectorAll('.docview.active .blocs .bloc-box').length===0)`));
    check('aucune erreur JavaScript', c.logs.length === 0, c.logs);
  } catch (err) {
    failures.push('exception : ' + err.message);
    console.log('EXCEPTION', err);
  } finally {
    await c.close();
  }
  console.log(`\n${passed} vérifications réussies, ${failures.length} échec(s).`);
  if (failures.length) { console.log('Échecs :', failures.join(' | ')); process.exit(1); }
})();
