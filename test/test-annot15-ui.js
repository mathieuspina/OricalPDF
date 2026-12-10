// Annotations, lot 1.5.0 (interface, hors écran) :
//   3. angle par défaut des nouveaux textes, notes et légendes (Réglages > Annotations, réglage annotAngle) ;
//   4. édition d'une note de plusieurs lignes : la zone de saisie montre toutes les lignes (aucune troncature) ;
//   5. texte ajouté souligné (panneau Propriétés) : aperçu et PDF enregistré ;
//   6. flèches du clavier sur une page pivotée (0 / 90 / 180 / 270°) : l'objet bouge dans le sens de la flèche À L'ÉCRAN ;
//   7. légende : une seule couleur pour le cadre et la flèche ;
//   9. rangée de pastilles sous chaque choix de couleur du panneau Propriétés (depuis la palette personnelle : Noir, Blanc + 5 couleurs
//      personnelles de départ ; détail de la palette dans test-palette-ui).
// Usage : node test/test-annot15-ui.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launchApp, sleep } = require('./lib/app.js');
const { makeAll } = require('./lib/make-pdfs.js');

const failures = [];
let passed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log('  ok   ', name); }
  else { failures.push(name); console.log('  ECHEC', name, detail !== undefined ? '→ ' + JSON.stringify(detail).slice(0, 500) : ''); }
}

(async () => {
  const f = await makeAll(path.join(os.tmpdir(), 'oricalpdf-ui-pdfs'));
  const saveDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oricalpdf-a15-'));
  const c = await launchApp({ files: [f.a], env: { ORICALPDF_TEST_SAVE_DIR: saveDir } });
  const J = async (e) => JSON.parse(await c.ev(e));
  const edits = () => J(`import('./js/ui.js').then(m=>JSON.stringify(m.store.active.edits))`);
  const lastEdit = async () => { const e = await edits(); return e[e.length - 1]; };
  const key = (k, code, vk, mods = 0) => c.key(k, { code, windowsVirtualKeyCode: vk, modifiers: mods });
  const tool = (t) => c.click(`#rpanel-annotate [data-cmd=tool-${t}]`);
  const SC = 4 / 3;
  const pageRect = (i) => c.rect(`.docview.active .page:nth-child(${i})`);
  const P = async (x, y, i = 1) => { const [l, t] = await pageRect(i); return [l + x * SC, t + y * SC]; };
  const setField = (label, fn) => c.ev(`(()=>{const row=[...document.querySelectorAll('#props .prop-row')].find(r=>r.querySelector('label').textContent===${JSON.stringify(label)}); if(!row) throw new Error('champ absent : '+${JSON.stringify(label)}); ${fn}})()`);
  const propLabels = () => J(`JSON.stringify([...document.querySelectorAll('#props .prop-row > label')].map(l=>l.textContent))`);
  const escape = () => key('Escape', 'Escape', 27);
  const addText = async (x, y, text, t = 'add', page = 1) => {
    await tool(t); await sleep(150);
    const [px, py] = await P(x, y, page); await c.clickXY(px, py); await sleep(300);
    await c.type(text); await sleep(100);
    await key('Enter', 'Enter', 13); await sleep(300);
  };
  try {
    await c.waitFor(`document.querySelectorAll('.docview.active canvas').length>0`, 15000);
    await sleep(800);
    await c.click('#rtab-annotate'); await sleep(200);
    await c.click('#rpanel-annotate [data-cmd=props]'); await sleep(200);

    // ------------------------------------------------------------ 3. angle par défaut
    console.log('3. Angle par défaut des nouveaux textes et légendes');
    await c.click('#btn-settings'); await sleep(250);
    check('Réglages > Annotations : champ « Angle des nouveaux textes » (textes, notes, légendes), 0 par défaut', (await c.ev(`document.getElementById('opt-annotangle').value`)) === '0');
    await c.ev(`(()=>{const i=document.getElementById('opt-annotangle'); i.value='450'; i.dispatchEvent(new Event('change'))})()`); await sleep(150);
    check('valeur ramenée dans ]-180, 180] (450 → 90) et mémorisée', (await c.ev(`document.getElementById('opt-annotangle').value`)) === '90' && (await c.ev(`import('./js/settings.js').then(m=>m.get('annotAngle'))`)) === 90);
    await c.click('#settings-close'); await sleep(200);
    await addText(60, 260, 'Texte 90');
    let e = await lastEdit();
    check('nouveau texte : rot = 90 (page non pivotée)', e && e.type === 'add' && e.text === 'Texte 90' && e.rot === 90, e);
    await addText(140, 240, 'Note 90', 'note');
    e = await lastEdit();
    check('nouvelle note : rot = 90', e && e.type === 'note' && e.rot === 90, e);
    await tool('callout'); await sleep(200);
    { const [x1, y1] = await P(300, 360), [x2, y2] = await P(420, 300);
      await c.mouse('mouseMoved', x1, y1); await c.mouse('mousePressed', x1, y1);
      for (let i = 1; i <= 6; i++) { await c.mouse('mouseMoved', x1 + ((x2 - x1) * i) / 6, y1 + ((y2 - y1) * i) / 6); await sleep(20); }
      await c.mouse('mouseReleased', x2, y2); await sleep(400);
      await c.type('Légende'); await key('Enter', 'Enter', 13); await sleep(300); }
    e = await lastEdit();
    check('nouvelle légende : rot = 90', e && e.type === 'callout' && e.rot === 90, e);
    await escape(); await sleep(100);
    await c.click('#btn-settings'); await sleep(200);
    await c.ev(`(()=>{const i=document.getElementById('opt-annotangle'); i.value='0'; i.dispatchEvent(new Event('change'))})()`);
    await c.click('#settings-close'); await sleep(200);
    await addText(300, 220, 'Texte 0');
    e = await lastEdit();
    check('angle remis à 0 : texte horizontal (rot 0) ; objets existants inchangés', e.rot === 0 && (await edits()).filter((x) => x.rot === 90).length === 3, await edits());
    await escape(); await sleep(100);

    // ------------------------------------------------------------ 4. édition d'une note de plusieurs lignes
    console.log('4. Note de plusieurs lignes : zone d\'édition entière');
    const edBox = () => J(`(()=>{const t=document.querySelector('.docview.active textarea.editor'); if(!t) return 'null'; const lh=parseFloat(t.style.lineHeight); return JSON.stringify({ch:t.clientHeight, sh:t.scrollHeight, lh, lines:t.value.split('\\n').length})})()`);
    await tool('note'); await sleep(150);
    { const [px, py] = await P(330, 120); await c.clickXY(px, py); await sleep(300); }
    await c.type('ligne 1\nligne 2\nligne 3\nligne 4'); await sleep(200); // = Maj+Entrée entre les lignes
    let b = await edBox();
    check('saisie : 4 lignes visibles (hauteur ≥ 4 lignes, rien de masqué)', b && b.lines === 4 && b.ch >= b.sh - 1 && b.ch >= 4 * b.lh - 2, b);
    await key('Enter', 'Enter', 13); await sleep(300);
    e = await lastEdit();
    check('note de 4 lignes créée', e.type === 'note' && e.text.split('\n').length === 4, e);
    await escape(); await sleep(100); await tool('select'); await sleep(150);
    { const [px, py] = await P(345, 140); await c.clickXY(px, py); await sleep(300); await c.clickXY(px, py); await sleep(400); } // 1er clic : sélection ; 2e : édition
    b = await edBox();
    check('rouverte (clic sur la note sélectionnée) : les 4 lignes sont visibles, aucune troncature à 2 lignes', b && b.lines === 4 && b.ch >= b.sh - 1 && b.ch >= 4 * b.lh - 2, b);
    await c.ev(`(()=>{const t=document.querySelector('.docview.active textarea.editor'); t.setSelectionRange(t.value.length, t.value.length)})()`); await c.type(' fin\nligne 5'); await sleep(150);
    b = await edBox();
    check('la zone grandit pendant la saisie (5e ligne visible)', b && b.lines === 5 && b.ch >= b.sh - 1 && b.ch >= 5 * b.lh - 2, b);
    await escape(); await sleep(200); // Échap : abandon de la modification
    await escape(); await sleep(100);

    // ------------------------------------------------------------ 5. texte souligné
    console.log('5. Texte ajouté souligné');
    await addText(60, 300, 'Souligne moi');
    e = await lastEdit();
    const uid = e.id;
    await escape(); await sleep(100); await tool('select'); await sleep(150);
    { const [px, py] = await P(75, 306); await c.clickXY(px, py); await sleep(300); }
    check('panneau Propriétés : case « Souligné » (rubrique Texte)', (await propLabels()).includes('Souligné'), await propLabels());
    const gPaths = (id) => J(`JSON.stringify([...document.querySelectorAll('.docview.active .objs > g[data-id="${id}"] path')].map(p=>p.getAttribute('fill')))`);
    const before5 = await gPaths(uid);
    await setField('Souligné', `const cb=row.querySelector('input[type=checkbox]'); cb.checked=true; cb.dispatchEvent(new Event('change'))`); await sleep(300);
    e = (await edits()).find((x) => x.id === uid);
    const after5 = await gPaths(uid);
    check('objet souligné (underline = true) et une barre ajoutée à l\'aperçu', e.underline === true && after5.length === before5.length + 1, { before5, after5, e });
    await c.clickXY(...(await P(75, 306))); await sleep(400); // 2e clic : édition
    check('édition : texte souligné dans la zone de saisie', (await c.ev(`(document.querySelector('.docview.active textarea.editor')||{style:{}}).style.textDecoration`)) === 'underline');
    await escape(); await sleep(200); await escape(); await sleep(100);
    const out5 = await J(`import('./js/ui.js').then(async (m)=>{const V=await import('./js/viewer.js'); const d=m.store.active; const pdfjs=await import('../vendor/pdfjs/pdf.mjs'); const fills=async (ed)=>{const b=await V.exportBytes(d, undefined, {edits:ed}); const pdf=await pdfjs.getDocument({data:b}).promise; const pg=await pdf.getPage(1); const ops=await pg.getOperatorList(); return ops.fnArray.filter(f=>f===pdfjs.OPS.fill||f===pdfjs.OPS.eoFill).length}; const n1=await fills(d.edits); const n0=await fills(d.edits.map(x=>Object.assign({},x,{underline:false}))); return JSON.stringify({n1,n0})})`).catch((err) => ({ err: String(err) }));
    check('PDF exporté : une barre de soulignement (un remplissage de plus que sans soulignement)', out5 && out5.n1 === out5.n0 + 1, out5);

    // ------------------------------------------------------------ 6. flèches du clavier sur page pivotée
    console.log('6. Flèches du clavier sur une page pivotée (0 / 90 / 180 / 270°)');
    await tool('rect'); await sleep(150);
    { const [x1, y1] = await P(380, 150), [x2, y2] = await P(450, 200);
      await c.mouse('mouseMoved', x1, y1); await c.mouse('mousePressed', x1, y1);
      for (let i = 1; i <= 5; i++) { await c.mouse('mouseMoved', x1 + ((x2 - x1) * i) / 5, y1 + ((y2 - y1) * i) / 5); await sleep(15); }
      await c.mouse('mouseReleased', x2, y2); await sleep(250); }
    const rid = (await lastEdit()).id;
    await escape(); await sleep(100); await tool('select'); await sleep(150);
    // position À L'ÉCRAN du centre de l'objet (px du viewport de la page) et rotation affichée
    const screenPos = () => J(`import('./js/ui.js').then(async (m)=>{const V=await import('./js/viewer.js'); const d=m.store.active; const e=d.edits.find(x=>x.id===${rid}); const rec=V.getPages(d)[e.page]; const p=rec.vp.convertToViewportPoint(e.cx, e.cy); return JSON.stringify({x:p[0], y:p[1], rot:rec.vp.rotation, s:rec.vp.scale})})`);
    const press = async (k, code, vk, mods = 0) => {
      await c.ev(`import('./js/ui.js').then(m=>{const d=m.store.active; d.selection=[${rid}]; document.activeElement && document.activeElement.blur && document.activeElement.blur(); return true})`);
      await key(k, code, vk, mods); await sleep(250);
    };
    for (let turn = 0; turn < 4; turn++) {
      if (turn) { await c.ev(`import('./js/ui.js').then(m=>{m.store.active.selection=[]; return true})`); await c.click('#rtab-home'); await sleep(150); await c.click('#rpanel-home [data-cmd=pg-rot-right]'); await sleep(900); await c.click('#rtab-annotate'); await sleep(150); }
      const p0 = await screenPos();
      await press('ArrowRight', 'ArrowRight', 39, 8); // Maj : 10 pt
      const p1 = await screenPos();
      await press('ArrowUp', 'ArrowUp', 38, 8);
      const p2 = await screenPos();
      await press('ArrowLeft', 'ArrowLeft', 37); await press('ArrowDown', 'ArrowDown', 40);
      const p3 = await screenPos();
      const d = 10 * p0.s;
      check(`page à ${p0.rot}° : → déplace vers la droite à l'écran, ↑ vers le haut, ← et ↓ de 1 pt en sens inverse`,
        Math.abs(p1.x - p0.x - d) < 0.05 && Math.abs(p1.y - p0.y) < 0.05 && Math.abs(p2.y - p1.y + d) < 0.05 && Math.abs(p2.x - p1.x) < 0.05
        && Math.abs(p3.x - p2.x + p0.s) < 0.05 && Math.abs(p3.y - p2.y - p0.s) < 0.05, { p0, p1, p2, p3 });
      if (turn === 0) check('rotation initiale 0°', p0.rot === 0, p0);
    }
    const rots = await c.ev(`import('./js/ui.js').then(m=>m.store.active.pages[0].rot)`);
    check('page 1 pivotée 3 fois (rotation 270° dans l\'onglet Pages)', rots === 270, rots);

    // ------------------------------------------------------------ 7. légende : une couleur pour le cadre et la flèche
    console.log('7. Légende : couleur commune du cadre et de la flèche');
    const cid = (await edits()).find((x) => x.type === 'callout').id;
    const selectId = (id) => c.ev(`import('./js/ui.js').then(m=>{const d=m.store.active; d.selection=[${id}]; m.bus.emit('doc-changed', d); return true})`);
    await selectId(cid); await sleep(300);
    let labs = await propLabels();
    check('panneau : « Couleur du cadre et de la flèche » et « Cadre », plus de « Bordure » ni de « Couleur du repère »', labs.includes('Couleur du cadre et de la flèche') && labs.includes('Cadre') && !labs.includes('Bordure') && !labs.includes('Couleur du repère'), labs);
    await setField('Couleur du cadre et de la flèche', `const i=row.querySelector('input[type=color]'); i.value='#0000ff'; i.dispatchEvent(new Event('change'))`); await sleep(300);
    e = (await edits()).find((x) => x.id === cid);
    check('une couleur : cadre ET flèche en bleu', JSON.stringify(e.lineColor) === '[0,0,1]' && JSON.stringify(e.border) === '[0,0,1]', e);
    const strokes = () => J(`JSON.stringify([...document.querySelectorAll('.docview.active .objs > g[data-id="${cid}"] path')].map(p=>[p.getAttribute('stroke'),p.getAttribute('fill')]))`);
    const st7 = await strokes();
    check('aperçu : repère, pointe et cadre de la même couleur', st7.filter(([s]) => /0,s?0,s?255|#0000ff/i.test(s || '')).length >= 2 && st7.filter(([s, fl]) => (s && s !== 'none') || (fl && fl !== 'none' && fl !== 'rgb(255,255,255)' && fl !== 'rgb(255, 255, 255)')).every(([s, fl]) => [s, fl].filter((v) => v && v !== 'none' && !/255,\s?255,\s?255/.test(v)).every((v) => /^(rgb\(0,\s?0,\s?255\)|#0000ff)$/i.test(v))), st7);
    await setField('Cadre', `const cb=row.querySelector('input[type=checkbox]'); cb.checked=false; cb.dispatchEvent(new Event('change'))`); await sleep(300);
    e = (await edits()).find((x) => x.id === cid);
    check('« Cadre » décoché : plus de cadre, flèche toujours bleue', e.border === null && JSON.stringify(e.lineColor) === '[0,0,1]', e);
    await setField('Cadre', `const cb=row.querySelector('input[type=checkbox]'); cb.checked=true; cb.dispatchEvent(new Event('change'))`); await sleep(300);
    e = (await edits()).find((x) => x.id === cid);
    check('« Cadre » recoché : cadre de la couleur de la flèche', JSON.stringify(e.border) === '[0,0,1]', e);
    await c.ev(`import('./js/ui.js').then(m=>{const d=m.store.active; d.selection=[]; m.bus.emit('doc-changed', d); return true})`); await sleep(150);

    // ------------------------------------------------------------ 9. couleurs standard
    console.log('9. Pastilles (Noir, Blanc, palette personnelle) sous les choix de couleur');
    await selectId(rid); await sleep(300);
    const sw = await J(`JSON.stringify([...document.querySelectorAll('#props .prop-row')].filter(r=>r.querySelector('.swatches')).map(r=>[r.querySelector('label').textContent, [...r.querySelectorAll('.swatch')].map(b=>b.getAttribute('aria-label').split(' (')[0]+'='+b.dataset.color), r.querySelector('label').htmlFor && !!document.getElementById(r.querySelector('label').htmlFor)]))`);
    const want = ['Noir=#000000', 'Blanc=#ffffff', 'Couleur personnelle 1=#0000ff', 'Couleur personnelle 2=#ff0000', 'Couleur personnelle 3=#008000', 'Couleur personnelle 4=#ff8000', 'Couleur personnelle 5=#ffff00'];
    check('rectangle : Noir, Blanc + 5 couleurs personnelles sous « Couleur » et « Remplissage » (libellé toujours relié au sélecteur)', sw.length === 2 && sw.every(([, l, lab]) => JSON.stringify(l) === JSON.stringify(want) && lab), sw);
    await c.click(`#props .prop-row:has(.swatches) .swatch[data-color="#ff0000"]`); await sleep(300);
    e = (await edits()).find((x) => x.id === rid);
    check('clic sur « Rouge » : couleur du trait rouge, sélecteur RVB à jour, pastille marquée', JSON.stringify(e.color) === '[1,0,0]' && (await c.ev(`document.querySelector('#props .prop-row:has(.swatches) input[type=color]').value`)) === '#ff0000' && (await c.ev(`document.querySelector('#props .prop-row:has(.swatches) .swatch[data-color="#ff0000"]').getAttribute('aria-pressed')`)) === 'true', e);
    const fillRow = `[...document.querySelectorAll('#props .prop-row')].find(r=>r.querySelector('label').textContent==='Remplissage')`;
    check('remplissage : « Aucun » coché au départ', (await c.ev(`${fillRow}.querySelector('input[type=checkbox]').checked`)) === true);
    await c.ev(`${fillRow}.querySelector('.swatch[data-color="#ffff00"]').scrollIntoView({block:'center'})`);
    { const [x, y, w, h] = JSON.parse(await c.ev(`(()=>{const r=${fillRow}.querySelector('.swatch[data-color="#ffff00"]').getBoundingClientRect(); return JSON.stringify([r.left,r.top,r.width,r.height])})()`)); await c.clickXY(x + w / 2, y + h / 2); await sleep(300); }
    e = (await edits()).find((x) => x.id === rid);
    check('clic sur « Jaune » du remplissage : remplissage jaune, « Aucun » décoché', JSON.stringify(e.fill) === '[1,1,0]' && (await c.ev(`${fillRow}.querySelector('input[type=checkbox]').checked`)) === false, e);
    await key('z', 'KeyZ', 90, 2); await sleep(300);
    e = (await edits()).find((x) => x.id === rid);
    check('Ctrl+Z : une étape par clic (remplissage annulé, couleur gardée)', e.fill === null && JSON.stringify(e.color) === '[1,0,0]', e);

    check('aucune erreur JavaScript', c.logs.length === 0, c.logs.slice(0, 3));
  } catch (err) {
    check('exécution sans exception', false, String(err && err.stack || err));
  } finally {
    await c.close();
    try { fs.rmSync(saveDir, { recursive: true, force: true }); } catch { /* */ }
  }
  console.log(`\n${passed} vérifications réussies, ${failures.length} échec(s).`);
  process.exit(failures.length ? 1 : 0);
})();
