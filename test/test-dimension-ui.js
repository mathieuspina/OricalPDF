// Cote associative dans l'application : pose en 3 clics (orientation automatique, H / V / A, Échap), poignées p1 / p2 / décalage /
// texte, double-clic = texte forcé (et retour à la valeur calculée), valeur à l'échelle de la page. Fenêtre hors écran.
// Usage : node test/test-dimension-ui.js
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
  const d = await PDFLib.PDFDocument.create();
  d.addPage([595, 842]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oricalpdf-dim-'));
  const file = path.join(dir, 'plan-cotes.pdf');
  fs.writeFileSync(file, await d.save());

  const c = await launchApp({ files: [file], userDataFiles: { 'settings.json': { snap: false } } }); // accroches coupées : points exacts
  const J = async (e) => JSON.parse(await c.ev(e));
  try {
    await c.waitFor(`document.querySelectorAll('.docview.active canvas').length>0`);
    await sleep(600);
    await c.ev(`Promise.all([import('./js/ui.js'),import('./js/viewer.js')]).then(([u,V])=>{V.setZoom(u.store.active,0.8);})`);
    await sleep(400);
    await c.ev(`import('./js/ui.js').then(m=>{const d=m.store.active;d.runtime.viewer.scrollTop=0;window.DocModel.setMeasure(d,{scales:{0:window.Measure.scaleFromRatio(20)},unit:'mm',precision:0});})`);
    await sleep(300);
    const S = (x, y) => J(`import('./js/ui.js').then(m=>{const rec=m.store.active.runtime.pages[0];const b=rec.div.getBoundingClientRect();const q=rec.vp.convertToViewportPoint(${x},${y});return JSON.stringify([b.left+q[0],b.top+q[1]]);})`);
    const move = async (x, y) => { const p = await S(x, y); await c.mouse('mouseMoved', p[0], p[1]); await sleep(60); };
    const click = async (x, y, n) => { const p = await S(x, y); await c.mouse('mouseMoved', p[0], p[1]); await c.mouse('mousePressed', p[0], p[1], { clickCount: n || 1 }); await c.mouse('mouseReleased', p[0], p[1], { clickCount: n || 1 }); await sleep(150); };
    const dims = () => J(`import('./js/ui.js').then(m=>JSON.stringify(m.store.active.edits.filter(e=>e.type==='m-dim')))`);
    const texts = () => J(`JSON.stringify([...document.querySelectorAll('.docview.active .objs text')].map(t=>t.textContent))`);
    const tmpText = () => J(`JSON.stringify([...document.querySelectorAll('.docview.active .tmp text')].map(t=>t.textContent))`);
    const near = (a, b, e) => Math.abs(a - b) < (e || 0.75);

    await c.click('#rtab-measure'); await sleep(150);
    await c.click('#rpanel-measure [data-cmd=tool-m-dim]'); await sleep(150);

    console.log('1. Pose en 3 clics, orientation automatique');
    await click(100, 600); await click(300, 620); // ~5,7° : horizontale
    await move(200, 680);
    check('3e clic en attente : aperçu de la cote (valeur 200 pt à 1:20 = 1411 mm)', (await tmpText()).includes('1411 mm'), await tmpText());
    check('2 clics : aucune cote créée', (await dims()).length === 0);
    await click(200, 680);
    let D = await dims();
    let e = D[0];
    check('3e clic : cote créée, horizontale (angle < 15°)', D.length === 1 && e.orientation === 'horizontal', e);
    check('points de définition p1 / p2 exacts', e && near(e.points[0][0], 100) && near(e.points[0][1], 600) && near(e.points[1][0], 300) && near(e.points[1][1], 620), e && e.points);
    check('décalage = position du 3e clic (ligne de cote à y = 680, milieu des points à 610 → 70 pt)', e && near(e.offset, 70, 1), e && e.offset);
    check('valeur affichée : longueur horizontale à l\'échelle de la page', (await texts()).includes('1411 mm'), await texts());

    console.log('2. H / V / A et Échap');
    await click(400, 420); await c.key('v'); await click(450, 440);
    await move(380, 430); await click(380, 430);
    D = await dims();
    check('V : cote verticale imposée malgré un angle de 22°', D.length === 2 && D[1].orientation === 'vertical', D[1]);
    check('V : décalage vers la gauche (positif, sens montant) = 380 → 45 pt', D[1] && near(D[1].offset, 45, 1), D[1] && D[1].offset);
    await click(100, 360); await c.key('a'); await click(200, 365); await click(150, 390);
    D = await dims();
    check('A : cote alignée imposée malgré un angle < 15°', D.length === 3 && D[2].orientation === 'aligned', D.map((x) => [x.orientation, x.points, x.offset]));
    await click(100, 780); await click(200, 780);
    await c.key('Escape'); await sleep(100);
    check('Échap après 2 clics : pose annulée, rien de créé', (await dims()).length === 3 && (await tmpText()).length === 0);
    await c.key('Escape'); await sleep(100); // quitte l'outil

    console.log('3. Poignées après pose');
    const id = e.id;
    await c.ev(`Promise.all([import('./js/ui.js'),import('./js/annotate.js')]).then(([u,A])=>{const d=u.store.active;A.setTool(d,'select');A.selectIds(d,[${id}]);A.renderAll(d);})`);
    await sleep(200);
    const hs = await J(`JSON.stringify([...document.querySelectorAll('.docview.active .sel-handle')].map(h=>h.getAttribute('data-h')))`);
    check('4 poignées : p1, p2, décalage, texte', ['p0', 'p1', 'dimoff', 'dimtxt'].every((h) => hs.includes(h)), hs);
    const drag = async (h, x, y) => {
      const r = await J(`(()=>{const h=document.querySelector('.docview.active .sel-handle[data-h=${h}]').getBoundingClientRect();return JSON.stringify([h.left+h.width/2,h.top+h.height/2]);})()`);
      const t = await S(x, y);
      await c.mouse('mouseMoved', r[0], r[1]); await c.mouse('mousePressed', r[0], r[1]);
      for (let i = 1; i <= 5; i++) { await c.mouse('mouseMoved', r[0] + ((t[0] - r[0]) * i) / 5, r[1] + ((t[1] - r[1]) * i) / 5, { buttons: 1 }); await sleep(25); }
      await c.mouse('mouseReleased', t[0], t[1]); await sleep(200);
      return (await dims()).find((x) => x.id === id);
    };
    e = await drag('p1', 400, 620);
    check('poignée p2 : point déplacé, la valeur suit (300 pt = 2117 mm)', near(e.points[1][0], 400) && (await texts()).includes('2117 mm'), { p: e.points, t: await texts() });
    const off0 = e.offset;
    e = await drag('dimoff', 250, 560);
    check('poignée de décalage : ligne sous les points (décalage négatif), p1 / p2 inchangés', e.offset < 0 && near(e.offset, -50, 1.5) && near(e.points[0][0], 100) && near(e.points[1][0], 400), { off0, off: e.offset, p: e.points });
    await c.ev(`Promise.all([import('./js/ui.js'),import('./js/annotate.js')]).then(([u,A])=>{A.selectIds(u.store.active,[${id}]);A.renderAll(u.store.active);})`);
    await sleep(150);
    const tc = await J(`import('./js/ui.js').then(m=>{const o=m.store.active.edits.find(x=>x.id===${id});return JSON.stringify(window.Measure.dimLayout(o,0).center);})`);
    e = await drag('dimtxt', tc[0] + 30, tc[1] - 10);
    check('poignée du texte : textOffset ≈ [30, −10]', Array.isArray(e.textOffset) && near(e.textOffset[0], 30, 1.5) && near(e.textOffset[1], -10, 1.5), e.textOffset);

    console.log('4. Double-clic : texte forcé');
    const L = await J(`import('./js/ui.js').then(m=>{const o=m.store.active.edits.find(x=>x.id===${id});return JSON.stringify(window.Measure.dimLayout(o,0).mid);})`);
    await click(L[0] + 20, L[1], 1); await click(L[0] + 20, L[1], 2);
    await sleep(300);
    check('double-clic : boîte « Texte de la cote » ouverte, valeur calculée rappelée', await c.ev(`!document.getElementById('pgdlg').hidden && document.getElementById('pgdlg-title').textContent==='Texte de la cote' && /2117 mm/.test(document.getElementById('pgdlg-intro').textContent)`));
    await c.ev(`(()=>{const i=document.getElementById('pgf-text');i.value='env. 2100';i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await c.click('#pgdlg-ok'); await sleep(250);
    e = (await dims()).find((x) => x.id === id);
    check('texte forcé : textOverride = lockedText, affiché à la place de la valeur', e.textOverride === 'env. 2100' && e.lockedText === 'env. 2100' && (await texts()).includes('env. 2100'), { e, t: await texts() });
    e = await drag('p1', 500, 620);
    check('texte forcé : la géométrie suit toujours p1 / p2, le texte reste', near(e.points[1][0], 500) && (await texts()).includes('env. 2100'));
    await click(L[0] + 20, L[1], 1); await click(L[0] + 20, L[1], 2); await sleep(300);
    await c.ev(`(()=>{const i=document.getElementById('pgf-text');i.value='';})()`);
    await c.click('#pgdlg-ok'); await sleep(250);
    e = (await dims()).find((x) => x.id === id);
    check('champ vide : retour à la valeur calculée (400 pt = 2822 mm)', !e.lockedText && !e.textOverride && (await texts()).includes('2822 mm'), { e, t: await texts() });
    await c.key('z', { modifiers: 2 }); await sleep(200);
    check('Ctrl+Z : texte forcé rétabli (une étape d\'historique)', ((await dims()).find((x) => x.id === id) || {}).textOverride === 'env. 2100');
  } catch (err) {
    failures.push('exception : ' + err.message);
    console.log('EXCEPTION', err);
  } finally {
    await c.close();
  }
  console.log(`\n${passed} vérifications réussies, ${failures.length} échec(s).`);
  if (failures.length) { console.log('Échecs :', failures.join(' | ')); process.exit(1); }
})();
