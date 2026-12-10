// Position verrouillée des objets (interface réelle, hors écran) :
//   1. Ctrl+L : verrouille (une étape), cadenas affiché, aucune poignée ; Ctrl+Z / Ctrl+Y ;
//   2. objet verrouillé : glisser, flèches, poignée, Suppr, Ctrl+X, gomme sans effet (message) ; propriétés toujours modifiables ;
//   3. Ctrl+D : copie déverrouillée ; sélection mixte : seuls les objets non verrouillés bougent / sont supprimés ; alignement sur l'objet verrouillé ;
//   4. cote : poignées p0 / p1 / dimoff / dimtxt absentes une fois verrouillée ; bouton « Verrouiller la position » du panneau (plusieurs
//      objets, une étape, puis « Déverrouiller ») ; Ctrl+L dans un champ de saisie non intercepté ; trou refusé dans une surface verrouillée ;
//   5. enregistrement modifiable puis réouverture : objets toujours verrouillés (et toujours immobiles).
// Usage : node test/test-lock-ui.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const PDFLib = require('@cantoo/pdf-lib');
const { launchApp, sleep } = require('./lib/app.js');
const Shapes = require('../src/shapes.js');
const ES = require('../src/editable-state.js');
const EP = require('../src/editable-pdf.js');

const failures = [];
let passed = 0;
const check = (name, cond, detail) => { if (cond) { passed++; console.log('  ok   ', name); } else { failures.push(name); console.log('  ECHEC', name, detail !== undefined ? '→ ' + JSON.stringify(detail).slice(0, 500) : ''); } };
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), 'oricalpdf-lock-' + p + '-'));
const D = (t, o) => Object.assign(Shapes.defaultsFor(t), { type: t, page: 0 }, o);
const OBJS = [
  D('rect', { id: 1, cx: 150, cy: 640, w: 100, h: 60, rot: 0, fill: [0.85, 0.9, 1] }),
  D('stamp', { id: 2, label: 'Approuvé', cx: 330, cy: 730, w: 120, h: 40, rot: 0 }),
  D('note', { id: 3, x: 80, y: 530, text: 'Note de relecture', size: 11, width: 150 }),
  D('m-dim', { id: 4, points: [[260, 520], [400, 520]], orientation: 'aligned', offset: 20, textOffset: [0, 0] }),
  D('arrow', { id: 5, points: [[90, 450], [200, 470]] }),
  D('m-area', { id: 6, points: [[400, 600], [520, 600], [520, 690], [400, 690]], locked: true }),
];

async function a4() {
  const d = await PDFLib.PDFDocument.create(); const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const p = d.addPage([595, 842]); p.drawText('Plan exemple', { x: 60, y: 790, size: 14, font: f });
  return d.save();
}

(async () => {
  const dir = tmp('in');
  const A4 = path.join(dir, 'plan-exemple.pdf'); fs.writeFileSync(A4, await a4());
  const S = tmp('save');
  let c = await launchApp({ files: [A4], env: { ORICALPDF_TEST_SAVE_DIR: S }, userDataFiles: { 'settings.json': { saveMode: 'editable' } } });
  const J = async (e) => JSON.parse(await c.ev(e));
  const docJs = (expr) => `import('./js/ui.js').then((m)=>{const d=m.store.active; return d ? (${expr}) : null;})`;
  const edits = () => J(docJs(`JSON.stringify(d.edits)`));
  const get = async (id) => (await edits()).find((e) => e.id === id);
  const undoLen = async () => J(docJs(`JSON.stringify(d.undo.length)`));
  const key = (k, code, vk, mods = 0) => c.key(k, { code, windowsVirtualKeyCode: vk, modifiers: mods });
  const CTRL = 2, SHIFT = 8;
  const select = (ids) => c.ev(`Promise.all([import('./js/ui.js'), import('./js/annot/render.js')]).then(([m, r])=>{const d=m.store.active; d.selection=${JSON.stringify(ids)}; r.renderAll(d); m.bus.emit('doc-changed', d); return true})`);
  const toastText = () => c.ev(`document.getElementById('toast') ? document.getElementById('toast').textContent : ''`);
  const clearToast = () => c.ev(`(()=>{const t=document.getElementById('toast'); if(t) t.textContent=''; return true})()`);
  const handles = () => J(`JSON.stringify([...document.querySelectorAll('.docview.active .sel-handle')].map(h=>h.getAttribute('data-h')))`);
  const padlocks = () => c.ev(`document.querySelectorAll('.docview.active .sel-lock').length`);
  // Point PDF (page 1) → point écran.
  const S1 = (x, y) => J(`Promise.all([import('./js/ui.js'), import('./js/viewer.js')]).then(([m, V])=>{const rec=V.getPages(m.store.active)[0]; const r=rec.div.getBoundingClientRect(); const p=rec.vp.convertToViewportPoint(${x}, ${y}); return JSON.stringify([r.left+p[0], r.top+p[1]]);})`);
  const drag = async (x0, y0, dx, dy) => {
    const [a, b] = await S1(x0, y0);
    await c.mouse('mouseMoved', a, b);
    await c.mouse('mousePressed', a, b);
    for (let k = 1; k <= 6; k++) { await c.mouse('mouseMoved', a + (dx * k) / 6, b + (dy * k) / 6, { buttons: 1 }); await sleep(30); }
    await c.mouse('mouseReleased', a + dx, b + dy); await sleep(250);
  };
  const clickAt = async (x, y) => { const [a, b] = await S1(x, y); await c.clickXY(a, b); await sleep(150); };
  const pos = (e) => JSON.stringify([e.cx, e.cy, e.w, e.h, e.rot, e.x, e.y, e.points]);
  const LOCKED = /Objet verrouillé : déverrouillez-le d'abord/;

  try {
    await c.waitFor(`document.querySelectorAll('.docview.active canvas').length>0`, 15000); await sleep(600);
    await c.ev(`Promise.all([import('./js/ui.js'), import('./js/annot/render.js')]).then(([m, r])=>{const d=m.store.active; window.DocModel.addEdits(d, ${JSON.stringify(OBJS)}); r.renderAll(d); m.bus.emit('doc-changed', d); return d.edits.length;})`);
    await c.click('#rtab-annotate'); await sleep(150);
    await c.click('#rpanel-annotate [data-cmd=props]'); await sleep(200);

    // ------------------------------------------------------------ 1. Ctrl+L
    console.log('1. Ctrl+L : verrouiller, cadenas, poignées, annulation');
    await clickAt(150, 640); // sélection du rectangle au clic
    check('rectangle sélectionné, 9 poignées (8 + rotation), aucun cadenas', (await handles()).length === 9 && (await padlocks()) === 0, await handles());
    const u0 = await undoLen();
    const r0 = await get(1);
    await key('l', 'KeyL', 76, CTRL); await sleep(200);
    let r = await get(1);
    check('Ctrl+L : locked = true, une étape d\'annulation, rien d\'autre ne change', r.locked === true && (await undoLen()) === u0 + 1 && pos(r) === pos(r0), r);
    check('message « Position verrouillée »', /Position verrouillée/.test(await toastText()), await toastText());
    check('cadenas affiché près du cadre, aucune poignée, cadre de sélection toujours là', (await padlocks()) === 1 && (await handles()).length === 0
      && (await c.ev(`document.querySelectorAll('.docview.active .sel-outline').length`)) === 1);
    check('cadenas dans le calque de sélection seulement (écran), jamais parmi les objets dessinés', (await c.ev(`[...document.querySelectorAll('.docview.active .sel-lock')].every(g=>g.parentNode.classList.contains('sel')) && document.querySelectorAll('.docview.active g.objs .sel-lock').length===0`)) === true);
    check('panneau Propriétés : rubrique « Position », bouton « Déverrouiller » (aria-pressed)', (await c.ev(`(()=>{const b=document.getElementById('prop-lock'); return !!b && b.textContent==='Déverrouiller' && b.getAttribute('aria-pressed')==='true'})()`)) === true,
      await c.ev(`document.getElementById('prop-lock') && document.getElementById('prop-lock').textContent`));
    await key('z', 'KeyZ', 90, CTRL); await sleep(250);
    check('Ctrl+Z : déverrouillé (champ absent), poignées revenues', !('locked' in (await get(1))) && (await handles()).length === 9 && (await padlocks()) === 0);
    await key('y', 'KeyY', 89, CTRL); await sleep(250);
    check('Ctrl+Y : de nouveau verrouillé', (await get(1)).locked === true && (await handles()).length === 0);

    // ------------------------------------------------------------ 2. objet verrouillé : rien ne bouge
    console.log('2. Objet verrouillé : glisser, flèches, poignée, Suppr, Ctrl+X, gomme sans effet ; propriétés modifiables');
    const uL = await undoLen();
    await clearToast();
    await drag(150, 640, 80, 40);
    r = await get(1);
    check('glisser à la souris : position inchangée, aucune étape, message', pos(r) === pos(r0) && (await undoLen()) === uL && LOCKED.test(await toastText()), [pos(r), await toastText()]);
    check('toujours sélectionné après le geste', (await J(docJs(`JSON.stringify(d.selection)`))).join() === '1');
    await clearToast();
    for (const [k, code, vk] of [['ArrowRight', 'ArrowRight', 39], ['ArrowUp', 'ArrowUp', 38]]) await key(k, code, vk);
    await key('ArrowLeft', 'ArrowLeft', 37, SHIFT);
    check('flèches (et Maj+flèche) : position inchangée, aucune étape, message', pos(await get(1)) === pos(r0) && (await undoLen()) === uL && LOCKED.test(await toastText()));
    await drag(150 + 50, 640 - 30, 40, -30); // coin bas-droit (poignée « se » quand l'objet n'est pas verrouillé)
    check('glisser depuis l\'emplacement d\'une poignée : ni taille ni position changées', pos(await get(1)) === pos(r0) && (await undoLen()) === uL);
    await clearToast();
    await key('Delete', 'Delete', 46);
    check('Suppr : objet conservé, message « Objet verrouillé : déverrouillez-le d\'abord »', !!(await get(1)) && (await undoLen()) === uL && LOCKED.test(await toastText()), await toastText());
    await key('x', 'KeyX', 88, CTRL); await sleep(150);
    check('Ctrl+X : objet conservé (copié seulement)', !!(await get(1)) && (await undoLen()) === uL);
    await c.click('#rpanel-annotate [data-cmd=tool-eraser]'); await sleep(150);
    await clearToast();
    await clickAt(150, 640);
    check('gomme : objet verrouillé conservé, message', !!(await get(1)) && (await undoLen()) === uL && LOCKED.test(await toastText()), await toastText());
    await key('Escape', 'Escape', 27); await sleep(150); // retour à la sélection
    await clickAt(150, 640);
    // propriétés : couleur et épaisseur via le panneau
    await c.ev(`(()=>{const row=[...document.querySelectorAll('#props .prop-row')].find(r=>r.querySelector('label').textContent==='Couleur'); const i=row.querySelector('input[type=color]'); i.value='#00aa00'; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); return true})()`); await sleep(250);
    await c.ev(`(()=>{const row=[...document.querySelectorAll('#props .prop-row')].find(r=>r.querySelector('label').textContent==='Épaisseur'); const i=row.querySelector('input'); i.value='4'; i.dispatchEvent(new Event('change')); return true})()`); await sleep(250);
    r = await get(1);
    check('propriétés modifiables (couleur, épaisseur), toujours verrouillé, position inchangée', Math.abs(r.color[1] - 0xaa / 255) < 1e-3 && r.width === 4 && r.locked === true && pos(r) === pos(r0), [r.color, r.width, r.locked]);

    // ------------------------------------------------------------ 3. copies, sélection mixte, alignement
    console.log('3. Ctrl+D, sélection mixte, alignement');
    await key('d', 'KeyD', 68, CTRL); await sleep(250);
    let all = await edits();
    const dup = all[all.length - 1];
    check('Ctrl+D : copie DÉVERROUILLÉE (décalée), original verrouillé', all.length === OBJS.length + 1 && dup.type === 'rect' && !('locked' in dup) && dup.cx !== r0.cx && (await get(1)).locked === true, dup);
    await key('z', 'KeyZ', 90, CTRL); await sleep(200);
    const s0 = await get(2);
    await select([1, 2]); await sleep(150);
    await drag(330, 730, 40, 0);
    let s1 = await get(2);
    check('glisser une sélection mixte : le tampon bouge, le rectangle verrouillé non', s1.cx > s0.cx + 20 && pos(await get(1)) === pos(r0), [s0.cx, s1.cx]);
    await key('ArrowDown', 'ArrowDown', 40);
    check('flèche sur sélection mixte : le tampon bouge, le rectangle non', (await get(2)).cy === s1.cy - 1 && pos(await get(1)) === pos(r0), (await get(2)).cy);
    await clearToast();
    const uM = await undoLen();
    await key('Delete', 'Delete', 46);
    check('Suppr sur sélection mixte : tampon supprimé, rectangle conservé, message, une étape', !(await get(2)) && !!(await get(1)) && (await undoLen()) === uM + 1 && LOCKED.test(await toastText()));
    await key('z', 'KeyZ', 90, CTRL); await sleep(200);
    check('Ctrl+Z : tampon rétabli', !!(await get(2)));
    // alignement à gauche : le rectangle verrouillé sert de référence
    await select([2, 1]); await sleep(150);
    await c.click('#rtab-forms'); await sleep(150);
    await c.click('#rpanel-forms [data-cmd=al-left]'); await sleep(250);
    const st = await get(2), rr = await get(1);
    const lStamp = st.cx - st.w / 2, lRect = rr.cx - rr.w / 2;
    check('aligner à gauche : le tampon s\'aligne sur le rectangle verrouillé, qui ne bouge pas', Math.abs(lStamp - lRect) < 0.01 && pos(rr) === pos(r0), [lStamp, lRect]);
    await c.click('#rtab-annotate'); await sleep(150);

    // ------------------------------------------------------------ 4. cote, bouton du panneau, plusieurs objets
    console.log('4. Cote, bouton du panneau, sélection multiple');
    await select([4]); await sleep(200);
    const dimH = await handles();
    check('cote déverrouillée : poignées p0, p1 et décalage présentes', ['p0', 'p1'].every((h) => dimH.includes(h)) && dimH.length >= 3, dimH);
    await key('l', 'KeyL', 76, CTRL); await sleep(200);
    check('cote verrouillée : aucune poignée (ni p0 / p1, ni dimoff / dimtxt), cadenas', (await handles()).length === 0 && (await padlocks()) === 1 && (await get(4)).locked === true);
    const d0 = await get(4);
    await key('ArrowRight', 'ArrowRight', 39);
    check('cote verrouillée : flèche sans effet', JSON.stringify((await get(4)).points) === JSON.stringify(d0.points));
    await select([3, 5]); await sleep(200);
    check('bouton du panneau sur 2 objets non verrouillés : « Verrouiller la position »', (await c.ev(`document.getElementById('prop-lock').textContent`)) === 'Verrouiller la position');
    const uB = await undoLen();
    await c.ev(`document.getElementById('prop-lock').scrollIntoView({block:'center'})`); await sleep(100);
    await c.click('#prop-lock'); await sleep(250);
    check('clic : note et flèche verrouillées en UNE étape, 2 cadenas, bouton « Déverrouiller »', (await get(3)).locked === true && (await get(5)).locked === true && (await undoLen()) === uB + 1
      && (await padlocks()) === 2 && (await c.ev(`document.getElementById('prop-lock').textContent`)) === 'Déverrouiller');
    await select([3, 1, 2]); await sleep(200);
    check('sélection mixte (2 verrouillés + 1 libre) : bouton « Verrouiller la position »', (await c.ev(`document.getElementById('prop-lock').textContent`)) === 'Verrouiller la position');
    await key('l', 'KeyL', 76, CTRL); await sleep(200);
    check('Ctrl+L sur sélection mixte : tous verrouillés', (await get(2)).locked === true && (await get(1)).locked === true && (await get(3)).locked === true);
    await clearToast();
    const uA = await undoLen();
    const al = await c.ev(`Promise.all([import('./js/ui.js'), import('./js/align.js')]).then(([m, a])=>a.align(m.store.active,'left'))`);
    check('aligner une sélection entièrement verrouillée : refusé, message, aucune étape', al === false && (await undoLen()) === uA && LOCKED.test(await toastText()), await toastText());
    await key('l', 'KeyL', 76, CTRL); await sleep(200);
    check('Ctrl+L de nouveau (tous verrouillés) : tous déverrouillés', !('locked' in (await get(1))) && !('locked' in (await get(2))) && !('locked' in (await get(3))));
    await key('z', 'KeyZ', 90, CTRL); await sleep(200);
    check('Ctrl+Z : les 3 de nouveau verrouillés (une seule étape)', (await get(1)).locked === true && (await get(2)).locked === true && (await get(3)).locked === true);
    // Ctrl+L dans un champ : non intercepté
    await select([2]); await sleep(200);
    const uF = await undoLen();
    await c.ev(`(()=>{const row=[...document.querySelectorAll('#props .prop-row')].find(r=>r.querySelector('label').textContent==='Texte du tampon'); row.querySelector('input').focus(); return true})()`);
    await key('l', 'KeyL', 76, CTRL); await sleep(150);
    check('Ctrl+L dans un champ de saisie : rien ne change', (await get(2)).locked === true && (await undoLen()) === uF);
    await c.ev(`document.activeElement && document.activeElement.blur()`);
    // le texte d'une note verrouillée reste modifiable (double-clic)
    check('aucune erreur JavaScript (1)', c.logs.length === 0, c.logs);

    // trou dans une surface verrouillée : refusé (même message)
    await c.click('#rtab-measure'); await sleep(150);
    await c.click('#rpanel-measure [data-cmd=tool-m-hole]'); await sleep(150);
    const uH = await undoLen();
    await clearToast();
    for (const [x, y] of [[430, 670], [480, 670], [480, 620]]) await clickAt(x, y);
    await key('Enter', 'Enter', 13); await sleep(250);
    check('trou dans une surface verrouillée : refusé, message, aucune étape', !((await get(6)).holes || []).length && (await undoLen()) === uH && LOCKED.test(await toastText()), [(await get(6)).holes, await toastText()]);
    await key('Escape', 'Escape', 27); await sleep(100); await key('Escape', 'Escape', 27); await sleep(150);
    await c.click('#rtab-annotate'); await sleep(150);

    // ------------------------------------------------------------ 5. enregistrement modifiable, réouverture
    console.log('5. Enregistrer en modifiable, rouvrir');
    const want = (await edits()).map((e) => [e.id, e.locked === true]);
    await key('s', 'KeyS', 83, CTRL); await sleep(2000);
    const files = fs.readdirSync(S).filter((f) => f.endsWith('.pdf'));
    const bytes = files.length ? fs.readFileSync(path.join(S, files[0])) : Buffer.alloc(0);
    check('fichier écrit en modifiable', files.length === 1 && ES.detect(bytes), files);
    const rd = await EP.read(PDFLib, new Uint8Array(bytes));
    check('état du fichier : mêmes objets verrouillés (locked: true), les autres sans le champ', rd.status === 'ok' && JSON.stringify(rd.state.edits.map((e) => [e.id, e.locked === true])) === JSON.stringify(want)
      && rd.state.edits.every((e) => e.locked === true || !('locked' in e)), rd.status);
    const COPY = path.join(dir, 'copie-verrouillee.pdf'); fs.writeFileSync(COPY, bytes);
    await c.close();
    c = await launchApp({ files: [COPY] });
    await c.waitFor(`document.querySelectorAll('.docview.active canvas').length>0`, 15000);
    await c.waitFor(`(async()=>{const m=await import('./js/ui.js'); const d=m.store.active; return !!d && d.runtime && !d.runtime.restoring && d.editable === true;})()`, 20000); await sleep(600);
    const back = await edits();
    check('réouverture : objets restaurés, mêmes verrouillages', JSON.stringify(back.map((e) => [e.id, e.locked === true])) === JSON.stringify(want), back.map((e) => [e.id, e.locked]));
    const b1 = back.find((e) => e.id === 1);
    await clickAt(150, 640);
    check('réouverture : rectangle sélectionné, cadenas, aucune poignée', (await padlocks()) === 1 && (await handles()).length === 0);
    await drag(150, 640, 60, 30);
    await key('ArrowRight', 'ArrowRight', 39);
    await key('Delete', 'Delete', 46);
    check('réouverture : glisser, flèche et Suppr sans effet', pos(await get(1)) === pos(b1));
    await key('l', 'KeyL', 76, CTRL); await sleep(200);
    await key('ArrowRight', 'ArrowRight', 39);
    check('réouverture : Ctrl+L déverrouille, la flèche déplace de nouveau', !('locked' in (await get(1))) && (await get(1)).cx === b1.cx + 1, (await get(1)).cx);
    check('aucune erreur JavaScript (2)', c.logs.length === 0, c.logs);
  } catch (e) { check('exécution sans exception', false, String(e && e.stack || e)); } finally { await c.close(); }

  console.log(`\n${passed} vérifications réussies, ${failures.length} échec(s).`);
  if (failures.length) { console.log('Échecs :\n - ' + failures.join('\n - ')); process.exit(1); }
  console.log('OK : position verrouillée.');
})().catch((e) => { console.error(e); process.exit(1); });
