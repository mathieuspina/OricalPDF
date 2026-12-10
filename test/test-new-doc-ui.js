// Nouveau PDF (Accueil > Nouveau, Ctrl+N, tuile de l'écran d'accueil), interface réelle hors écran (CDP) :
//   1. écran d'accueil : tuile « Nouveau PDF », bouton du ruban actif sans document ;
//   2. boîte : valeurs de départ (A4, portrait, 1 page), Échap, nombre de pages refusé (0, 101) ;
//   3. onglet « Sans titre 1 » sans chemin, non enregistré, absent des récents ; annotation + mesure à l'échelle 1:50 ; Ctrl+S = « Sans titre.pdf »,
//      relu par pdf.js (format ±0,5 pt, texte de l'annotation et de la mesure), onglet renommé, entrée dans les récents ;
//   4. bouton du ruban : dernier choix mémorisé (settings.json newDoc) ; A3 paysage × 3 ; page vierge ajoutée, page d'un autre PDF insérée,
//      impression (tâche de test), enregistrement en MODIFIABLE relu ;
//   5. Ctrl+N : Lettre paysage, numérotation « Sans titre 1 / 2 » ; fermeture d'un document neuf = question habituelle.
// Usage : node test/test-new-doc-ui.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const PDFLib = require('@cantoo/pdf-lib');
const { launchApp, sleep } = require('./lib/app.js');
const ES = require('../src/editable-state.js');

const failures = [];
let passed = 0;
const check = (name, cond, detail) => { if (cond) { passed++; console.log('  ok   ', name); } else { failures.push(name); console.log('  ECHEC', name, detail !== undefined ? '→ ' + JSON.stringify(detail).slice(0, 400) : ''); } };
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), 'oricalpdf-newdoc-' + p + '-'));
const near = (a, b, tol = 0.5) => Math.abs(a - b) <= tol;
const A4 = [595.28, 841.89], A3 = [841.89, 1190.55], LETTER = [612, 792];

async function pdfInfo(file) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), verbosity: 0 }).promise;
  const sizes = []; let text = '';
  for (let i = 1; i <= pdf.numPages; i++) {
    const p = await pdf.getPage(i);
    const r = p.rotate % 180 ? [p.view[3] - p.view[1], p.view[2] - p.view[0]] : [p.view[2] - p.view[0], p.view[3] - p.view[1]];
    sizes.push(r);
    text += (await p.getTextContent()).items.map((x) => x.str).join(' ') + ' | ';
  }
  await pdf.destroy();
  return { pages: sizes.length, sizes, text };
}
const sizesAre = (sizes, list) => sizes.length === list.length && sizes.every((s, i) => near(s[0], list[i][0]) && near(s[1], list[i][1]));

(async () => {
  const S = tmp('save'), P = tmp('print'), IN = tmp('in');
  // PDF externe pour « Insérer des pages d'un PDF » (ORICALPDF_TEST_OPEN remplace la boîte « Ouvrir »)
  const src = await PDFLib.PDFDocument.create();
  const font = await src.embedFont(PDFLib.StandardFonts.Helvetica);
  src.addPage([595, 842]).drawText('SOURCE-INSEREE', { x: 60, y: 760, size: 18, font });
  const SRC = path.join(IN, 'source-exemple.pdf'); fs.writeFileSync(SRC, await src.save());

  const c = await launchApp({ env: { ORICALPDF_TEST_SAVE_DIR: S, ORICALPDF_TEST_PRINT_DIR: P, ORICALPDF_TEST_OPEN: JSON.stringify([SRC]) } });
  const J = async (e) => JSON.parse(await c.ev(e));
  const key = (k, code, vk, mods = 0) => c.key(k, { code, windowsVirtualKeyCode: vk, modifiers: mods });
  const visible = (id) => c.ev(`(()=>{const e=document.getElementById('${id}'); return !!e && !e.hidden && e.getClientRects().length>0})()`);
  const doc = (expr) => J(`import('./js/ui.js').then(m=>{const d=m.store.active; return JSON.stringify(d ? (${expr}) : null)})`);
  const tabs = () => c.ev(`[...document.querySelectorAll('.doctab-name')].map(e=>e.textContent).join(',')`);
  const recents = async () => JSON.stringify(await J(`(async()=>JSON.stringify(await window.oricalpdf.listRecents()))()`));
  const setField = (id, v) => c.ev(`(()=>{const r=document.querySelector('input[name=pgf-${id}][value="${v}"]'); if(r){r.checked=true; r.dispatchEvent(new Event('input',{bubbles:true})); return true} const e=document.getElementById('pgf-${id}'); e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event('input',{bubbles:true})); return true})()`);
  const form = () => J(`JSON.stringify({title:document.getElementById('pgdlg-title').textContent, format:document.getElementById('pgf-format').value, orient:(document.querySelector('input[name=pgf-orient]:checked')||{}).value, count:document.getElementById('pgf-count').value, formats:[...document.getElementById('pgf-format').options].map(o=>o.value), ok:document.getElementById('pgdlg-ok').textContent})`);
  const create = async (format, orient, count) => { await setField('format', format); await setField('orient', orient); await setField('count', count); await c.click('#pgdlg-ok'); await sleep(1500); };
  const waitDocs = (n) => c.waitFor(`document.querySelectorAll('.doctab').length===${n} && document.querySelectorAll('.docview.active canvas').length>0`, 15000);
  const addText = (page, text) => c.ev(`import('./js/ui.js').then(async m=>{const A=await import('./js/annotate.js'); const d=m.store.active; window.DocModel.addEdit(d,Object.assign(window.Shapes.defaultsFor('add'),{type:'add',page:${page},x:80,y:500,text:${JSON.stringify(text)},font:'Helvetica',size:18,rot:0})); A.changed(d); return 1})`);
  const settingsFile = () => { try { return JSON.parse(fs.readFileSync(path.join(c.userData, 'settings.json'), 'utf8')); } catch { return {}; } };
  const saved = (name) => path.join(S, name);
  try {
    // ------------------------------------------------------------------ 1. écran d'accueil
    console.log('1. Écran d\'accueil et ruban sans document');
    await c.waitFor(`!document.getElementById('welcome').hidden`, 15000); await sleep(500);
    check('tuile « Nouveau PDF » visible à côté de « Ouvrir un PDF »', (await visible('welcome-new')) && (await visible('welcome-open')) && /Nouveau PDF/.test(await c.ev(`document.getElementById('welcome-new').textContent`)));
    check('ruban : « Nouveau » actif sans document, avant « Ouvrir » ; « Imprimer » grisé',
      (await c.ev(`(()=>{const b=document.querySelector('#rpanel-home [data-cmd=new]'); const all=[...document.querySelectorAll('#rpanel-home [data-cmd]')].map(x=>x.dataset.cmd); return !b.disabled && all.indexOf('new')===all.indexOf('open')-1 && document.querySelector('#rpanel-home [data-cmd=print]').disabled})()`)) === true);

    // ------------------------------------------------------------------ 2. boîte
    console.log('2. Boîte « Nouveau PDF »');
    await c.click('#welcome-new'); await sleep(300);
    let f = await form();
    check('tuile → boîte « Nouveau PDF » : A4, portrait, 1 page ; formats A4 A3 A2 A1 A0 Lettre ; bouton « Créer »', (await visible('pgdlg')) && f.title === 'Nouveau PDF' && f.format === 'A4' && f.orient === 'portrait' && f.count === '1'
      && f.formats.join() === 'A4,A3,A2,A1,A0,Letter' && f.ok === 'Créer', f);
    await key('Escape', 'Escape', 27); await sleep(250);
    check('Échap : boîte fermée, aucun document', !(await visible('pgdlg')) && (await tabs()) === '' && (await visible('welcome')));
    await c.click('#welcome-new'); await sleep(300);
    for (const n of [0, 101]) {
      await setField('count', n); await c.click('#pgdlg-ok'); await sleep(200);
      check(`${n} pages refusé : message, la boîte reste ouverte`, (await visible('pgdlg')) && /entre 1 et 100/.test(await c.ev(`document.getElementById('pgdlg-err').textContent`)));
    }

    // ------------------------------------------------------------------ 3. document neuf : annotation, mesure, enregistrement
    console.log('3. Sans titre 1 : A4 portrait × 2, annotation, mesure, Ctrl+S');
    await create('A4', 'portrait', 2); await waitDocs(1); await sleep(600);
    let d = await doc('({name:d.name, path:d.path, dirty:d.dirty, pages:d.pages.length, untitled:d.untitled})');
    check('onglet « Sans titre 1 » : sans chemin, non enregistré (pastille), 2 pages', (await tabs()) === 'Sans titre 1' && d.name === 'Sans titre 1' && d.path === null && d.dirty === true && d.pages === 2 && d.untitled === true
      && (await c.ev(`!!document.querySelector('.doctab[aria-selected=true] .doctab-dot') && document.title.startsWith('Sans titre 1')`)), d);
    check('aucune entrée dans les récents avant l\'enregistrement', (await recents()) === '[]', await recents());
    check('« Imprimer » actif sur le document neuf', (await c.ev(`!document.querySelector('#rpanel-home [data-cmd=print]').disabled`)) === true);
    await addText(0, 'ANNOTATION-NOUVEAU');
    // mesure : échelle 1:50 par la boîte, puis Distance de 200 pt sur la page 1
    await c.click('#rtab-measure'); await sleep(200);
    await c.click('#scale-label'); await sleep(250);
    await c.ev(`(()=>{const s=document.getElementById('mc-preset');s.value='50';s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await c.click('#mc-ok'); await sleep(300);
    check('échelle 1:50 appliquée au document neuf', (await c.ev(`document.getElementById('scale-label').textContent`)).includes('1:50'));
    await c.click('#rpanel-measure [data-cmd=tool-m-dist]'); await sleep(200);
    await c.ev(`import('./js/ui.js').then(m=>{m.store.active.runtime.viewer.scrollTop=0; return 1})`); await sleep(300);
    const [pl, pt, pw] = await c.rect('.docview.active .page');
    const k = pw / A4[0];
    const clickPt = async (x, y) => { const sx = pl + x * k, sy = pt + (A4[1] - y) * k; await c.mouse('mouseMoved', sx, sy); await c.mouse('mousePressed', sx, sy, { clickCount: 1 }); await c.mouse('mouseReleased', sx, sy, { clickCount: 1 }); await sleep(150); };
    await clickPt(150, 700); await clickPt(350, 700); await sleep(300);
    const m = await doc(`d.edits.filter(e=>e.type==='m-dist').map(e=>Math.round(Math.hypot(e.points[1][0]-e.points[0][0], e.points[1][1]-e.points[0][1])))`);
    check('Distance tracée sur la page neuve (200 pt)', m.length === 1 && near(m[0], 200, 2), m);
    await key('Escape', 'Escape', 27);
    await key('s', 'KeyS', 83, 2); await sleep(2000);
    check('Ctrl+S : « Sans titre.pdf » proposé et écrit', fs.existsSync(saved('Sans titre.pdf')), fs.readdirSync(S));
    let info = fs.existsSync(saved('Sans titre.pdf')) ? await pdfInfo(saved('Sans titre.pdf')) : { pages: 0, sizes: [], text: '' };
    check('relu par pdf.js : 2 pages A4 portrait (±0,5 pt)', sizesAre(info.sizes, [A4, A4]), info.sizes);
    check('annotation écrite (texte relu)', info.text.includes('ANNOTATION-NOUVEAU'), info.text.slice(0, 200));
    check('mesure écrite avec l\'échelle 1:50 (200 pt = 3,53 m)', /3,53\s*m/.test(info.text), info.text.slice(0, 200));
    d = await doc('({name:d.name, path:d.path, dirty:d.dirty, untitled:d.untitled})');
    check('après enregistrement : onglet « Sans titre.pdf », chemin, enregistré', d.name === 'Sans titre.pdf' && d.path === saved('Sans titre.pdf') && d.dirty === false && d.untitled === false
      && !(await c.ev(`!!document.querySelector('.doctab[aria-selected=true] .doctab-dot')`)), d);
    check('entrée dans les récents après le premier enregistrement', (await recents()).includes('Sans titre.pdf'));
    fs.renameSync(saved('Sans titre.pdf'), saved('a4-relu.pdf')); // le mode test écrit sans boîte : on libère le nom

    // ------------------------------------------------------------------ 4. bouton du ruban, dernier choix, pages, impression, modifiable
    console.log('4. Ruban : dernier choix mémorisé, A3 paysage × 3, pages, impression, modifiable');
    await c.click('#rtab-home'); await sleep(150);
    await c.click('#rpanel-home [data-cmd=new]'); await sleep(300);
    f = await form();
    check('dernier choix proposé (A4, portrait, 2) et mémorisé dans settings.json', f.format === 'A4' && f.orient === 'portrait' && f.count === '2'
      && JSON.stringify(settingsFile().newDoc) === JSON.stringify({ format: 'A4', orient: 'portrait', count: 2 }), [f, settingsFile().newDoc]);
    await create('A3', 'landscape', 3); await waitDocs(2); await sleep(600);
    check('2e onglet « Sans titre 1 » (le 1er a été enregistré) : 3 pages', (await tabs()) === 'Sans titre.pdf,Sans titre 1' && (await doc('d.pages.length')) === 3, await tabs());
    check('réglage mis à jour : A3 paysage × 3', JSON.stringify(settingsFile().newDoc) === JSON.stringify({ format: 'A3', orient: 'landscape', count: 3 }), settingsFile().newDoc);
    await c.click('#rtab-pages'); await sleep(150);
    await c.click('#rpanel-pages [data-cmd=pg-blank]'); await sleep(300);
    await setField('size', 'A4'); await setField('orient', 'portrait'); await setField('where', 'end');
    await c.click('#pgdlg-ok'); await sleep(600);
    await c.click('#rpanel-pages [data-cmd=pg-insert]'); await sleep(500);
    await setField('range', '1'); await setField('where', 'end');
    await c.click('#pgdlg-ok'); await sleep(800);
    check('page vierge A4 puis page d\'un autre PDF ajoutées : 5 pages', (await doc('d.pages.map(p=>p.src)')).join() === '0,0,0,' + (await doc('d.pages[3].src')) + ',s1'
      && /^blank:/.test(await doc('d.pages[3].src')), await doc('d.pages.map(p=>p.src)'));
    await addText(0, 'MODIFIABLE-NOUVEAU');
    // impression (tâche de test, rien n'est imprimé)
    await c.ev(`document.body.click()`);
    await key('p', 'KeyP', 80, 2); await sleep(1500);
    check('Ctrl+P : boîte d\'impression ouverte', await visible('printdlg'));
    check('bouton Imprimer actif', (await c.ev(`!document.getElementById('pr-ok').disabled`)) === true, await c.ev(`document.getElementById('pr-warn') ? document.getElementById('pr-warn').textContent : ''`));
    await c.click('#pr-ok');
    let jobs = null;
    for (let t = 0; t < 40 && !jobs; t++) { await sleep(500); try { jobs = JSON.parse(fs.readFileSync(path.join(P, 'jobs.json'), 'utf8')); } catch { /* pas encore */ } }
    if (!jobs) console.log('  diagnostic :', JSON.stringify(c.logs.slice(0, 5)), fs.readdirSync(P), await c.ev(`document.getElementById('printdlg').hidden + ' | ' + (document.getElementById('toast')||{}).textContent + ' | ' + document.getElementById('printq').textContent`));
    check('impression : une tâche de 5 feuilles, au nom du document', !!jobs && jobs.jobs.length === 1 && jobs.jobs[0].sheets === 5 && /Sans titre 1/.test(jobs.jobs[0].title), jobs && jobs.jobs);
    // enregistrement en modifiable
    await c.ev(`import('./js/settings.js').then(m=>{m.set('saveMode','editable'); return 1})`);
    await key('s', 'KeyS', 83, 2); await sleep(2500);
    const ed = saved('Sans titre.pdf');
    info = fs.existsSync(ed) ? await pdfInfo(ed) : { pages: 0, sizes: [], text: '' };
    check('relu : 3 × A3 paysage, A4 portrait, page insérée (±0,5 pt)', sizesAre(info.sizes, [[A3[1], A3[0]], [A3[1], A3[0]], [A3[1], A3[0]], A4, [595, 842]]), info.sizes);
    check('annotation et page insérée présentes', info.text.includes('MODIFIABLE-NOUVEAU') && info.text.includes('SOURCE-INSEREE'), info.text.slice(0, 200));
    check('enregistré en MODIFIABLE (état Orical PDF dans le fichier)', fs.existsSync(ed) && ES.detect(fs.readFileSync(ed)) && (await doc('d.editable')) === true);
    fs.renameSync(ed, saved('a3-modifiable.pdf'));

    // ------------------------------------------------------------------ 5. Ctrl+N, numérotation, fermeture
    console.log('5. Ctrl+N : Lettre paysage, « Sans titre 1 / 2 », fermeture');
    await c.ev(`import('./js/settings.js').then(m=>{m.set('saveMode','flat'); return 1})`);
    await c.ev(`document.body.click()`);
    await key('n', 'KeyN', 78, 2); await sleep(300);
    f = await form();
    check('Ctrl+N ouvre la boîte (dernier choix : A3, paysage, 3)', (await visible('pgdlg')) && f.title === 'Nouveau PDF' && f.format === 'A3' && f.orient === 'landscape' && f.count === '3', f);
    await create('Letter', 'landscape', 1); await waitDocs(3);
    await key('n', 'KeyN', 78, 2); await sleep(300);
    await create('Letter', 'landscape', 1); await waitDocs(4); await sleep(500);
    check('onglets « Sans titre 1 », « Sans titre 2 »', (await tabs()) === 'Sans titre.pdf,Sans titre.pdf,Sans titre 1,Sans titre 2', await tabs());
    await key('s', 'KeyS', 83, 2); await sleep(1800);
    info = fs.existsSync(saved('Sans titre.pdf')) ? await pdfInfo(saved('Sans titre.pdf')) : { sizes: [] };
    check('Lettre paysage relue : 792 × 612 pt (±0,5 pt)', sizesAre(info.sizes, [[LETTER[1], LETTER[0]]]), info.sizes);
    // fermeture de « Sans titre 1 » (neuf, jamais enregistré) : question habituelle
    await c.ev(`[...document.querySelectorAll('.doctab')].find(t=>t.querySelector('.doctab-name').textContent==='Sans titre 1').click()`); await sleep(400);
    check('onglet « Sans titre 1 » actif', (await doc('d.name')) === 'Sans titre 1');
    await key('w', 'KeyW', 87, 2); await sleep(400);
    check('Ctrl+W : question « Modifications non enregistrées »', await visible('unsaved'));
    await c.click('#unsaved-cancel'); await sleep(300);
    check('Annuler : le document reste ouvert', !(await visible('unsaved')) && (await tabs()).includes('Sans titre 1'));
    await key('w', 'KeyW', 87, 2); await sleep(400);
    await c.click('#unsaved-discard'); await sleep(500);
    check('Ne pas enregistrer : onglet fermé, rien d\'écrit', (await tabs()) === 'Sans titre.pdf,Sans titre.pdf,Sans titre.pdf' && fs.readdirSync(S).sort().join() === 'Sans titre.pdf,a3-modifiable.pdf,a4-relu.pdf', [await tabs(), fs.readdirSync(S)]);
    await key('n', 'KeyN', 78, 2); await sleep(300);
    await create('A4', 'portrait', 1); await waitDocs(4);
    check('numéro libéré réutilisé : « Sans titre 1 »', (await doc('d.name')) === 'Sans titre 1');
    check('aucune erreur JavaScript', c.logs.length === 0, c.logs.slice(0, 3));
  } catch (err) {
    failures.push('exception : ' + (err && err.stack || err));
    console.log(err);
  } finally {
    await c.close();
  }
  console.log(`\n${passed} vérifications réussies, ${failures.length} échec(s).`);
  if (failures.length) { console.log('Échecs :\n - ' + failures.join('\n - ')); process.exit(1); }
  console.log('OK : Nouveau PDF.');
})();
