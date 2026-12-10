// Cote associative dans l'application : pose en 3 clics (toujours alignée ; touches H / V / A sans effet ; Ortho F8 pour une cote
// horizontale ; Échap), poignées p1 / p2 / décalage / texte, double-clic = texte forcé (et retour à la valeur calculée), valeur à
// l'échelle de la page, ancienne cote H convertie en alignée par le panneau Propriétés (Ctrl+Z). Fenêtre hors écran.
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
    const mm = (dx, dy) => Math.round(Math.hypot(dx, dy) * 20 * 25.4 / 72) + ' mm'; // longueur réelle à 1:20
    const tool = () => c.ev(`import('./js/ui.js').then(m=>m.store.active.tool)`);
    const pending = () => c.ev(`import('./js/ui.js').then(m=>!!m.store.active.runtime.mx)`);

    await c.click('#rtab-measure'); await sleep(150);
    await c.click('#rpanel-measure [data-cmd=tool-m-dim]'); await sleep(150);

    console.log('1. Pose en 3 clics : toujours alignée');
    await click(100, 600); await click(300, 620); // ~5,7° : alignée (plus d'orientation automatique à 15°)
    await move(200, 680);
    check(`3e clic en attente : aperçu de la cote alignée (longueur réelle 201 pt à 1:20 = ${mm(200, 20)})`, (await tmpText()).includes(mm(200, 20)), await tmpText());
    check('2 clics : aucune cote créée', (await dims()).length === 0);
    await click(200, 680);
    let D = await dims();
    let e = D[0];
    check('3e clic : cote créée ALIGNÉE malgré un angle < 15°', D.length === 1 && e.orientation === 'aligned', e);
    check('points de définition p1 / p2 exacts', e && near(e.points[0][0], 100) && near(e.points[0][1], 600) && near(e.points[1][0], 300) && near(e.points[1][1], 620), e && e.points);
    const n1 = [-20 / Math.hypot(200, 20), 200 / Math.hypot(200, 20)]; // normale à gauche de p1 → p2
    check('décalage = distance du 3e clic à la droite p1-p2 (≈ 69,7 pt)', e && near(e.offset, 100 * n1[0] + 80 * n1[1], 1), e && e.offset);
    check('valeur affichée : longueur réelle p1 → p2 à l\'échelle de la page', (await texts()).includes(mm(200, 20)), await texts());
    const A1 = await J(`import('./js/ui.js').then(m=>{const o=m.store.active.edits.find(x=>x.type==='m-dim');return JSON.stringify(window.Dimension.geometry(o));})`);
    check('ligne de cote parallèle à p1-p2', Math.abs((A1.B2[1] - A1.A2[1]) / (A1.B2[0] - A1.A2[0]) - 0.1) < 1e-6, A1);

    console.log('2. Touches H / V / A sans effet, Ortho (F8), Échap');
    await c.key('h'); await c.key('v'); await c.key('a'); await sleep(100);
    check('H / V / A avant le 1er clic : rien en cours, outil Cote gardé, aucune cote ajoutée', !(await pending()) && (await tool()) === 'm-dim' && (await dims()).length === 1);
    await click(400, 420); await c.key('v'); await c.key('h'); await click(450, 440);
    check('H / V pendant la pose : outil Cote gardé, pose toujours en cours', (await tool()) === 'm-dim' && (await pending()));
    await c.key('a'); await move(380, 430); await click(380, 430);
    D = await dims();
    check('cote posée après H / V / A : alignée (angle de 22°, aucune orientation imposée)', D.length === 2 && D[1].orientation === 'aligned', D[1]);
    check('valeur : longueur réelle (54 pt), pas la projection verticale', (await texts()).includes(mm(50, 20)), await texts());
    await c.key('F8'); await sleep(100);
    check('F8 : Ortho activé', await c.ev(`document.getElementById('osnap-ortho').getAttribute('aria-pressed')==='true'`));
    await click(100, 360); await click(200, 368); await click(198, 400); // 2e clic rabattu à l'horizontale de p1, 3e clic à la verticale de p2
    D = await dims();
    check('Ortho : cote alignée, p2 à l\'horizontale de p1 (cote horizontale de fait)', D.length === 3 && D[2].orientation === 'aligned' && near(D[2].points[1][1], 360) && near(D[2].points[1][0], 200), D[2]);
    check('Ortho : décalage = 40 pt au-dessus, valeur 100 pt', D[2] && near(D[2].offset, 40, 1) && (await texts()).includes(mm(100, 0)), D[2]);
    await c.key('F8'); await sleep(100);
    check('F8 : Ortho désactivé', await c.ev(`document.getElementById('osnap-ortho').getAttribute('aria-pressed')==='false'`));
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
    check(`poignée p2 : point déplacé, la valeur suit (${mm(300, 20)})`, near(e.points[1][0], 400) && (await texts()).includes(mm(300, 20)), { p: e.points, t: await texts() });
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
    check('double-clic : boîte « Texte de la cote » ouverte, valeur calculée rappelée', await c.ev(`!document.getElementById('pgdlg').hidden && document.getElementById('pgdlg-title').textContent==='Texte de la cote' && /${mm(300, 20)}/.test(document.getElementById('pgdlg-intro').textContent)`));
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
    check(`champ vide : retour à la valeur calculée (${mm(400, 20)})`, !e.lockedText && !e.textOverride && (await texts()).includes(mm(400, 20)), { e, t: await texts() });
    await c.key('z', { modifiers: 2 }); await sleep(200);
    check('Ctrl+Z : texte forcé rétabli (une étape d\'historique)', ((await dims()).find((x) => x.id === id) || {}).textOverride === 'env. 2100');

    console.log('5. Panneau Propriétés : Orientation seulement pour une ancienne cote H / V, conversion en alignée');
    const oriRow = () => J(`JSON.stringify((()=>{const r=[...document.querySelectorAll('#props-body .prop-row')].find(x=>(x.querySelector('label')||{}).textContent==='Orientation');if(!r)return null;const s=r.querySelector('select');return {value:s.value,options:[...s.options].map(o=>[o.value,o.textContent])};})())`);
    const sel = async (i) => { await c.ev(`Promise.all([import('./js/ui.js'),import('./js/annotate.js')]).then(([u,A])=>{const d=u.store.active;A.setTool(d,'select');A.selectIds(d,[${i}]);A.renderAll(d);})`); await sleep(250); };
    await c.click('#props-toggle'); await sleep(300);
    await sel(id);
    check('cote alignée : pas de champ Orientation (Extrémités seulement)', (await oriRow()) === null && await c.ev(`[...document.querySelectorAll('#props-body .prop-row label')].some(l=>l.textContent==='Extrémités')`));
    const ids = await J(`import('./js/ui.js').then(m=>{const d=m.store.active;const D=window.DocModel,Me=window.Measure,Di=window.Dimension;
      const h=D.addEdit(d,Object.assign(Di.create(Me.defaultsFor('m-dim'),[120,200],[320,230],'horizontal',30),{page:0}));
      const v1=D.addEdit(d,{type:'m-dim',page:0,points:[[350,150],[500,150]],size:10,color:[0,0.45,0.8],width:1.2});
      return JSON.stringify([h,v1]);})`);
    await sel(ids[1]);
    check('cote v1 (sans orientation) : pas de champ Orientation', (await oriRow()) === null);
    await sel(ids[0]);
    let row = await oriRow();
    check('ancienne cote horizontale : choix « Horizontale (ancienne) » / « Alignée » seulement', row && row.value === 'horizontal' && JSON.stringify(row.options) === JSON.stringify([['horizontal', 'Horizontale (ancienne)'], ['aligned', 'Alignée']]), row);
    const before = await J(`import('./js/ui.js').then(m=>{const o=m.store.active.edits.find(x=>x.id===${ids[0]});const g=window.Dimension.geometry(o);return JSON.stringify({o,mid:[(g.A2[0]+g.B2[0])/2,(g.A2[1]+g.B2[1])/2]});})`);
    check('ancienne cote H : longueur projetée affichée (200 pt)', (await texts()).includes(mm(200, 0)), await texts());
    await c.ev(`(()=>{const r=[...document.querySelectorAll('#props-body .prop-row')].find(x=>x.querySelector('label').textContent==='Orientation');const s=r.querySelector('select');s.value='aligned';s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(250);
    const after = await J(`import('./js/ui.js').then(m=>{const o=m.store.active.edits.find(x=>x.id===${ids[0]});const g=window.Dimension.geometry(o);const n=g.n;return JSON.stringify({o,dist:(before=>((before[0]-g.A2[0])*n[0]+(before[1]-g.A2[1])*n[1]))(${JSON.stringify(before.mid)})});})`);
    check('conversion : cote alignée, points inchangés, valeur = longueur réelle', after.o.orientation === 'aligned' && JSON.stringify(after.o.points) === JSON.stringify(before.o.points) && (await texts()).includes(mm(200, 30)), { o: after.o, t: await texts() });
    check('conversion : la ligne de cote passe par le milieu de l\'ancienne', Math.abs(after.dist) < 0.05, after);
    check('conversion : champ Orientation retiré du panneau (pas de retour vers H / V)', (await oriRow()) === null);
    await c.ev('document.activeElement && document.activeElement.blur()');
    await c.key('z', { modifiers: 2 }); await sleep(250);
    const undone = (await dims()).find((x) => x.id === ids[0]);
    check('Ctrl+Z : cote horizontale d\'origine rétablie en UNE étape (orientation et décalage)', undone.orientation === 'horizontal' && undone.offset === before.o.offset && (await texts()).includes(mm(200, 0)), undone);
    await c.key('y', { modifiers: 2 }); await sleep(250);
    check('Ctrl+Y : conversion rétablie', ((await dims()).find((x) => x.id === ids[0]) || {}).orientation === 'aligned');
  } catch (err) {
    failures.push('exception : ' + err.message);
    console.log('EXCEPTION', err);
  } finally {
    await c.close();
  }
  console.log(`\n${passed} vérifications réussies, ${failures.length} échec(s).`);
  if (failures.length) { console.log('Échecs :', failures.join(' | ')); process.exit(1); }
})();
