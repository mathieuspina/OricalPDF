// Accroches aux objets dans l'application : repères par mode, barre d'état (F3, menu des modes, tolérance, Ortho F8), Alt = libre,
// accroche sur un objet Orical déjà posé, poignée d'extrémité d'une ligne. Fenêtre hors écran. Usage : node test/test-osnap-ui.js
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

(async () => {
  // Plan : deux droites qui se croisent en (200, 600), un segment horizontal (100,300)-(400,300), un segment vertical (500,200)-(500,500),
  // un cercle de centre (450, 650) et de rayon 40.
  const d = await PDFLib.PDFDocument.create();
  const pg = d.addPage([595, 842]);
  pg.drawLine({ start: { x: 100, y: 500 }, end: { x: 300, y: 700 }, thickness: 1 });
  pg.drawLine({ start: { x: 100, y: 700 }, end: { x: 300, y: 500 }, thickness: 1 });
  pg.drawLine({ start: { x: 100, y: 300 }, end: { x: 400, y: 300 }, thickness: 1 });
  pg.drawLine({ start: { x: 500, y: 200 }, end: { x: 500, y: 500 }, thickness: 1 });
  pg.drawCircle({ x: 450, y: 650, size: 40, borderWidth: 1, borderColor: PDFLib.rgb(0, 0, 0) });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oricalpdf-osnap-'));
  const file = path.join(dir, 'plan-accroches.pdf');
  fs.writeFileSync(file, await d.save());

  const c = await launchApp({ files: [file] });
  const J = async (e) => JSON.parse(await c.ev(e));
  try {
    await c.waitFor(`document.querySelectorAll('.docview.active canvas').length>0`);
    await sleep(600);
    await c.ev(`Promise.all([import('./js/ui.js'),import('./js/viewer.js')]).then(([u,V])=>V.setZoom(u.store.active,0.8))`);
    await sleep(500);
    // point PDF → écran (le haut de la page doit être visible : défilement remis en haut)
    await c.ev(`import('./js/ui.js').then(m=>{m.store.active.runtime.viewer.scrollTop=0;})`);
    await sleep(300);
    const S = (x, y) => J(`import('./js/ui.js').then(m=>{const rec=m.store.active.runtime.pages[0];const b=rec.div.getBoundingClientRect();const q=rec.vp.convertToViewportPoint(${x},${y});return JSON.stringify([b.left+q[0],b.top+q[1]]);})`);
    const mark = () => J(`import('./js/ui.js').then(m=>{const k=m.store.active.runtime.osnapMark;const el=document.querySelector('.docview.active .osnap-mark');return JSON.stringify({kind:k?k.snap.kind:null,x:k?k.snap.x:null,y:k?k.snap.y:null,d:k?k.snap.d:null,sc:m.store.active.runtime.pages[0].vp.scale,dom:el?el.dataset.kind:null,tip:el?el.querySelector('text').textContent:null});})`);
    const moveTo = async (x, y, extra) => { const p = await S(x, y); await c.mouse('mouseMoved', p[0], p[1], extra || {}); await sleep(90); };
    const clickAt = async (x, y, extra) => { const p = await S(x, y); await c.mouse('mouseMoved', p[0], p[1], extra || {}); await c.mouse('mousePressed', p[0], p[1], extra || {}); await c.mouse('mouseReleased', p[0], p[1], extra || {}); await sleep(150); };
    const edits = () => J(`import('./js/ui.js').then(m=>JSON.stringify(m.store.active.edits))`);
    const near = (a, x, y) => a && Math.abs(a[0] - x) < 1e-6 && Math.abs(a[1] - y) < 1e-6;

    await c.click('#rtab-measure'); await sleep(150);
    await c.click('#rpanel-measure [data-cmd=tool-m-dist]'); await sleep(200);
    // analyse du plan en tâche de fond : premier survol, puis attente de l'index
    check('analyse des tracés lancée au choix de l\'outil, puis terminée', await c.waitFor(`import('./js/ui.js').then(m=>{const r=m.store.active.runtime;const e=r.mxSnap&&Object.values(r.mxSnap)[0];return !!(e&&e.done&&e.idx);})`, 8000));

    console.log('1. Repères par mode (1 pt de décalage = 1,5 px à l\'écran, tolérance 10 px)');
    await moveTo(202, 601); let m = await mark();
    check('intersection : repère et point exacts', m.kind === 'int' && Math.abs(m.x - 200) < 1e-3 && Math.abs(m.y - 600) < 1e-3 && m.dom === 'int', m);
    check('infobulle : nom du mode', /Intersection/.test(m.tip || ''), m.tip);
    await moveTo(398, 302); m = await mark();
    check('extrémité', m.kind === 'end' && Math.abs(m.x - 400) < 1e-6 && Math.abs(m.y - 300) < 1e-6, m);
    await moveTo(252, 302); m = await mark();
    check('milieu', m.kind === 'mid' && Math.abs(m.x - 250) < 1e-6 && Math.abs(m.y - 300) < 1e-6, m);
    await moveTo(489, 651); m = await mark();
    check('centre du cercle (en survolant le cercle) ou quadrant', (m.kind === 'quad' && Math.abs(m.x - 490) < 1e-3) || (m.kind === 'cen' && Math.abs(m.x - 450) < 1e-3), m);
    await moveTo(150, 400); m = await mark();
    check('dans le vide : aucun repère', m.kind === null && m.dom === null, m);

    console.log('2. Pose d\'une distance accrochée, perpendiculaire depuis le 1er point');
    await clickAt(201, 599);
    await moveTo(502, 401); m = await mark(); // sur le segment vertical x = 500 : pied de la perpendiculaire depuis (200,600) = (500,600) hors segment → prolongement
    check('perpendiculaire depuis le dernier point (sur le prolongement du segment survolé)', m.kind === 'perp' && Math.abs(m.x - 500) < 1e-6 && Math.abs(m.y - 600) < 1e-6, m);
    await clickAt(399, 301);
    let e = (await edits()).filter((o) => o.type === 'm-dist').pop();
    check('distance posée sur les points accrochés (intersection → extrémité)', e && near(e.points[0], 200, 600) && near(e.points[1], 400, 300), e && e.points);

    console.log('3. Accroche sur un objet Orical déjà posé');
    await moveTo(200 + 1, 600 - 2); m = await mark();
    check('extrémité de la distance posée (ou intersection du plan au même point)', (m.kind === 'end' || m.kind === 'int') && Math.abs(m.x - 200) < 1e-3, m);
    await moveTo(301, 451); m = await mark(); // milieu de la distance (200,600)-(400,300) = (300,450)
    check('milieu de la distance posée', m.kind === 'mid' && Math.abs(m.x - 300) < 1e-6 && Math.abs(m.y - 450) < 1e-6, m);

    console.log('4. Barre d\'état : menu des modes, F3, Alt, tolérance');
    await c.click('#osnap-more'); await sleep(200);
    check('menu des modes ouvert (10 modes : 9 + Ortho dans la barre)', await c.ev(`!document.getElementById('osnap-menu').hidden && document.querySelectorAll('#osnap-menu [data-osnap]').length===9`));
    await c.click('#osnap-menu [data-osnap=mid]'); await sleep(150);
    check('mode « Milieu » décoché et mémorisé', await c.ev(`document.querySelector('#osnap-menu [data-osnap=mid]').getAttribute('aria-checked')==='false'`) && (await J(`import('./js/settings.js').then(S=>JSON.stringify(S.get('osnap')))`)).mid === false);
    await c.key('Escape');
    check('Échap ferme le menu', await c.ev(`document.getElementById('osnap-menu').hidden`));
    await moveTo(252, 302); m = await mark();
    check('milieu désactivé : plus de repère « milieu »', m.kind !== 'mid', m);
    await c.click('#osnap-more'); await sleep(150); await c.click('#osnap-menu [data-osnap=mid]'); await sleep(100); await c.key('Escape');
    await c.key('F3'); await sleep(100);
    check('F3 : accroches désactivées (bouton et réglage)', await c.ev(`document.getElementById('osnap-toggle').getAttribute('aria-pressed')==='false'`));
    await moveTo(398, 302); m = await mark();
    check('F3 : plus d\'accroche', m.kind === null, m);
    await c.key('F3'); await sleep(100);
    await moveTo(398, 302, { modifiers: 1 }); m = await mark();
    check('Alt : point libre', m.kind === null, m);
    await c.click('#osnap-more'); await sleep(150);
    await c.ev(`(()=>{const i=document.getElementById('osnap-tol');i.value='3';i.dispatchEvent(new Event('change'));})()`);
    await c.key('Escape');
    check('tolérance enregistrée : 3 px', (await J(`import('./js/settings.js').then(S=>JSON.stringify(S.get('osnapTol')))`)) === 3);
    await moveTo(400, 292); m = await mark(); // extrémité (400,300) à 8 pt = 6,4 px > 3 px ; traits d'extrémité de la distance posée à 6,7 pt et plus
    check('tolérance 3 px : extrémité à 6,4 px ignorée', m.kind === null, m);
    await c.ev(`import('./js/settings.js').then(S=>S.set('osnapTol',10))`);

    console.log('5. Ortho (F8)');
    await c.key('F8'); await sleep(100);
    check('F8 : Ortho activé', await c.ev(`document.getElementById('osnap-ortho').getAttribute('aria-pressed')==='true'`));
    await clickAt(120, 420); // premier point libre (rien d'accrochable)
    await moveTo(220, 440); m = await mark();
    check('Ortho : contraint à l\'horizontale du dernier point', m.kind === 'ortho' && Math.abs(m.y - 420) < 1 && Math.abs(m.x - 220) < 1, m);
    await clickAt(220, 440);
    e = (await edits()).filter((o) => o.type === 'm-dist').pop();
    check('distance posée horizontale', e && Math.abs(e.points[1][1] - e.points[0][1]) < 1e-6, e && e.points);
    await c.key('F8');

    console.log('6. Poignée d\'extrémité d\'une ligne : accrochée');
    await c.key('Escape'); await sleep(100);
    await c.ev(`Promise.all([import('./js/ui.js'),import('./js/annotate.js')]).then(([u,A])=>{const d=u.store.active;const id=window.DocModel.addEdit(d,Object.assign(JSON.parse(JSON.stringify(A.defaultsOf('line'))),{type:'line',page:0,points:[[150,760],[260,780]]}));A.setTool(d,'select');A.selectIds(d,[id]);A.renderAll(d);})`);
    await sleep(200);
    const h = await S(260, 780), t = await S(399, 299);
    await c.mouse('mouseMoved', h[0], h[1]); await c.mouse('mousePressed', h[0], h[1]);
    for (let i = 1; i <= 6; i++) { await c.mouse('mouseMoved', h[0] + ((t[0] - h[0]) * i) / 6, h[1] + ((t[1] - h[1]) * i) / 6, { buttons: 1 }); await sleep(30); }
    m = await mark();
    check('repère pendant le glisser de la poignée (extrémité, ou intersection au même point)', (m.kind === 'end' || m.kind === 'int') && Math.abs(m.x - 400) < 1e-6 && Math.abs(m.y - 300) < 1e-6, m);
    await c.mouse('mouseReleased', t[0], t[1]); await sleep(200);
    e = (await edits()).filter((o) => o.type === 'line').pop();
    check('extrémité de la ligne posée sur l\'extrémité du plan (400, 300)', e && near(e.points[1], 400, 300), e && e.points);
    check('repère retiré à la fin du glisser', (await mark()).kind === null);
  } catch (err) {
    failures.push('exception : ' + err.message);
    console.log('EXCEPTION', err);
  } finally {
    await c.close();
  }
  console.log(`\n${passed} vérifications réussies, ${failures.length} échec(s).`);
  if (failures.length) { console.log('Échecs :', failures.join(' | ')); process.exit(1); }
})();
