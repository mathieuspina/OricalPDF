// Palette personnelle et copier / coller du style des objets texte (interface, hors écran) :
//   1. pastilles du panneau Propriétés : Noir, Blanc + 5 couleurs personnelles (couleurs de départ) ;
//   2. Réglages > Palette des annotations : changement visible AUSSITÔT dans le panneau ouvert, enregistré dans settings.json ; « Rétablir » ;
//   3. clic droit sur une pastille personnelle → « Remplacer par la couleur actuelle » ;
//   4. copier / coller le style (boutons et Ctrl+Maj+C / Ctrl+Maj+V) : note → texte, plusieurs objets, une étape (Ctrl+Z), texte inchangé,
//      Ctrl+C / Ctrl+V des objets intacts, champ de saisie non intercepté, autre onglet ;
//   5. relance : palette relue ; valeur corrompue → couleurs de départ.
// Usage : node test/test-palette-ui.js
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
const DEF_HEX = ['#0000ff', '#ff0000', '#008000', '#ff8000', '#ffff00'];

(async () => {
  const f = await makeAll(path.join(os.tmpdir(), 'oricalpdf-ui-pdfs'));
  let c = await launchApp({ files: [f.a] });
  const J = async (e) => JSON.parse(await c.ev(e));
  const edits = () => J(`import('./js/ui.js').then(m=>JSON.stringify(m.store.active.edits))`);
  const key = (k, code, vk, mods = 0) => c.key(k, { code, windowsVirtualKeyCode: vk, modifiers: mods });
  const tool = (t) => c.click(`#rpanel-annotate [data-cmd=tool-${t}]`);
  const SC = 4 / 3;
  const P = async (x, y) => { const [l, t] = await c.rect('.docview.active .page:nth-child(1)'); return [l + x * SC, t + y * SC]; };
  const setField = (label, fn) => c.ev(`(()=>{const row=[...document.querySelectorAll('#props .prop-row')].find(r=>r.querySelector('label').textContent===${JSON.stringify(label)}); if(!row) throw new Error('champ absent : '+${JSON.stringify(label)}); ${fn}})()`);
  const select = (ids) => c.ev(`import('./js/ui.js').then(m=>{const d=m.store.active; d.selection=${JSON.stringify(ids)}; m.bus.emit('doc-changed', d); return true})`);
  const addText = async (x, y, text, t = 'add') => {
    await tool(t); await sleep(150);
    const [px, py] = await P(x, y); await c.clickXY(px, py); await sleep(300);
    await c.type(text); await sleep(100);
    await key('Enter', 'Enter', 13); await sleep(300);
    const e = await edits(); return e[e.length - 1];
  };
  const colorRow = (label) => `[...document.querySelectorAll('#props .prop-row')].find(r=>r.querySelector('label').textContent===${JSON.stringify(label)})`;
  const swatchesOf = (label) => J(`JSON.stringify([...${colorRow(label)}.querySelectorAll('.swatch')].map(b=>[b.getAttribute('aria-label'), b.dataset.color, b.dataset.slot===undefined?null:Number(b.dataset.slot)]))`);
  const settingsFile = () => { try { return JSON.parse(fs.readFileSync(path.join(c.userData, 'settings.json'), 'utf8')); } catch { return {}; } };
  const clickIn = async (sel) => { await c.ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({block:'center'})`); await sleep(100); await c.click(sel); };
  const rightClick = async (sel) => {
    await c.ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({block:'center'})`);
    const [x, y, w, h] = await c.rect(sel);
    await c.mouse('mouseMoved', x + w / 2, y + h / 2);
    await c.mouse('mousePressed', x + w / 2, y + h / 2, { button: 'right', buttons: 2 });
    await c.mouse('mouseReleased', x + w / 2, y + h / 2, { button: 'right', buttons: 0 }); await sleep(250);
  };
  try {
    await c.waitFor(`document.querySelectorAll('.docview.active canvas').length>0`, 15000);
    await sleep(800);
    await c.click('#rtab-annotate'); await sleep(200);
    await c.click('#rpanel-annotate [data-cmd=props]'); await sleep(200);

    // ------------------------------------------------------------ 1. pastilles
    console.log('1. Pastilles : Noir, Blanc + 5 couleurs personnelles');
    const note = await addText(80, 250, 'Note modèle', 'note');
    await select([note.id]); await sleep(250);
    let sw = await swatchesOf('Couleur');
    check('note : Noir, Blanc, puis 5 couleurs personnelles de départ (bleu, rouge, vert, orange, jaune)',
      JSON.stringify(sw.map((s) => s[1])) === JSON.stringify(['#000000', '#ffffff', ...DEF_HEX]) && sw[0][0] === 'Noir' && sw[1][0] === 'Blanc' && sw[2][0] === 'Couleur personnelle 1 (#0000ff)' && sw.slice(2).every((s, i) => s[2] === i), sw);
    const rows = await J(`JSON.stringify([...document.querySelectorAll('#props .prop-row')].filter(r=>r.querySelector('.swatches')).map(r=>[r.querySelector('label').textContent, r.querySelectorAll('.swatch').length]))`);
    check('mêmes 7 pastilles sous chaque choix de couleur (Couleur, Fond du texte, Bordure du texte)', rows.length === 3 && rows.every((r) => r[1] === 7), rows);
    check('sélecteur RVB du système toujours présent', (await c.ev(`!!${colorRow('Couleur')}.querySelector('input[type=color]')`)) === true);
    check('aucun réglage palette écrit tant qu\'on ne le change pas', settingsFile().palette === undefined);

    // ------------------------------------------------------------ 2. Réglages
    console.log('2. Réglages > Palette des annotations');
    await c.click('#btn-settings'); await sleep(250);
    const opt = await J(`JSON.stringify([0,1,2,3,4].map(i=>document.getElementById('opt-pal-'+i).value))`);
    check('5 sélecteurs aux couleurs de départ, « Rétablir » grisé', JSON.stringify(opt) === JSON.stringify(DEF_HEX) && (await c.ev(`document.getElementById('opt-palette-reset').disabled`)) === true, opt);
    await c.ev(`(()=>{const i=document.getElementById('opt-pal-1'); i.value='#00ffff'; i.dispatchEvent(new Event('change'))})()`); await sleep(300);
    sw = await swatchesOf('Couleur');
    check('case 2 changée : pastille du panneau ouvert à jour sans redémarrage', sw[3][1] === '#00ffff' && sw[3][0] === 'Couleur personnelle 2 (#00ffff)', sw);
    check('palette enregistrée dans settings.json', JSON.stringify(settingsFile().palette) === JSON.stringify([[0, 0, 1], [0, 1, 1], [0, 0.5, 0], [1, 0.5, 0], [1, 1, 0]]), settingsFile().palette);
    check('« Rétablir les couleurs de départ » actif', (await c.ev(`document.getElementById('opt-palette-reset').disabled`)) === false);
    await c.click('#opt-palette-reset'); await sleep(300);
    sw = await swatchesOf('Couleur');
    check('« Rétablir » : couleurs de départ dans les sélecteurs, le panneau et le fichier', JSON.stringify(sw.slice(2).map((s) => s[1])) === JSON.stringify(DEF_HEX)
      && (await c.ev(`document.getElementById('opt-pal-1').value`)) === '#ff0000' && JSON.stringify(settingsFile().palette) === JSON.stringify([[0, 0, 1], [1, 0, 0], [0, 0.5, 0], [1, 0.5, 0], [1, 1, 0]]), sw);
    await c.ev(`(()=>{const i=document.getElementById('opt-pal-4'); i.value='#804020'; i.dispatchEvent(new Event('change'))})()`); await sleep(200);
    await c.click('#settings-close'); await sleep(200);

    // ------------------------------------------------------------ 3. clic droit
    console.log('3. Clic droit sur une pastille personnelle');
    await setField('Couleur', `const i=row.querySelector('input[type=color]'); i.value='#123456'; i.dispatchEvent(new Event('change'))`); await sleep(300);
    const swSel = `#props .prop-row:has(.swatches) .swatch[data-slot="0"]`;
    await rightClick(swSel);
    check('menu « Remplacer par la couleur actuelle » ouvert', (await c.ev(`!document.getElementById('palmenu').hidden && document.querySelector('#palmenu [data-pal=replace]').textContent`)) === 'Remplacer par la couleur actuelle');
    await clickIn('#palmenu [data-pal=replace]'); await sleep(300);
    sw = await swatchesOf('Couleur');
    check('case 1 = couleur actuelle de la note (#123456), menu fermé, réglage enregistré', sw[2][1] === '#123456' && (await c.ev(`document.getElementById('palmenu').hidden`)) === true && Math.abs(settingsFile().palette[0][2] - 0x56 / 255) < 1e-3, sw);
    await setField('Bordure du texte', `const cb=row.querySelector('input[type=checkbox]'); cb.checked=true; cb.dispatchEvent(new Event('change'))`); await sleep(300);
    await c.ev(`${colorRow('Bordure du texte')}.dataset.t='bord'`);
    await rightClick(`#props [data-t=bord] .swatch[data-slot="2"]`);
    check('« Aucun » coché : entrée grisée (pas de couleur actuelle)', (await c.ev(`!document.getElementById('palmenu').hidden && document.querySelector('#palmenu [data-pal=replace]').disabled`)) === true);
    await key('Escape', 'Escape', 27); await sleep(200);
    check('Échap ferme le menu, la note reste sélectionnée', (await c.ev(`document.getElementById('palmenu').hidden`)) === true && (await J(`import('./js/ui.js').then(m=>JSON.stringify(m.store.active.selection))`)).length === 1);
    await key('z', 'KeyZ', 90, 2); await sleep(250); // bordure rétablie

    // ------------------------------------------------------------ 4. copier / coller le style
    console.log('4. Copier / coller le style');
    await setField('Police', `const s=row.querySelector('select'); s.value='Times'; s.dispatchEvent(new Event('change'))`); await sleep(150);
    await setField('Taille', `const i=row.querySelector('input'); i.value='17'; i.dispatchEvent(new Event('change'))`); await sleep(150);
    await setField('Gras', `const i=row.querySelector('input'); i.checked=true; i.dispatchEvent(new Event('change'))`); await sleep(150);
    await setField('Souligné', `const i=row.querySelector('input'); i.checked=true; i.dispatchEvent(new Event('change'))`); await sleep(150);
    await setField('Alignement', `const s=row.querySelector('select'); s.value='center'; s.dispatchEvent(new Event('change'))`); await sleep(150);
    const model = (await edits()).find((x) => x.id === note.id);
    const t1 = await addText(300, 300, 'Texte un');
    const t2 = await addText(300, 380, 'Texte deux');
    const n2 = await addText(330, 170, 'Autre note', 'note');
    check('objets de l\'essai : 2 textes et 1 note distincts', t1.type === 'add' && t2.type === 'add' && n2.type === 'note' && new Set([note.id, t1.id, t2.id, n2.id]).size === 4, [t1, t2, n2].map((o) => [o.id, o.type, o.text]));
    await select([note.id]); await sleep(250);
    check('rubrique « Style » : « Copier le style », « Coller le style » grisé tant que rien n\'est copié',
      (await c.ev(`!!document.getElementById('prop-style-copy') && document.getElementById('prop-style-paste').disabled`)) === true);
    await clickIn('#prop-style-copy'); await sleep(200);
    check('après « Copier le style » : « Coller » disponible', (await c.ev(`document.getElementById('prop-style-paste').disabled`)) === false);
    const before = await edits();
    await select([t1.id]); await sleep(200);
    await key('V', 'KeyV', 86, 10); await sleep(300); // Ctrl+Maj+V
    let e = (await edits()).find((x) => x.id === t1.id);
    const b1 = before.find((x) => x.id === t1.id);
    check('Ctrl+Maj+V sur un texte : police, taille, gras, souligné, couleur, alignement, fond, bordure de la note',
      e.font === 'Times' && e.size === 17 && e.bold === true && e.underline === true && e.align === 'center' && JSON.stringify(e.color) === JSON.stringify(model.color)
      && JSON.stringify(e.fill) === JSON.stringify(model.fill) && JSON.stringify(e.border) === JSON.stringify(model.border), e);
    check('texte, position, rotation, largeur et type inchangés ; pas d\'ombre sur un texte', e.text === 'Texte un' && e.x === b1.x && e.y === b1.y && e.rot === b1.rot && e.width === b1.width && e.type === 'add' && e.shadow === undefined, e);
    check('les autres objets n\'ont pas changé', JSON.stringify((await edits()).filter((x) => x.id !== t1.id)) === JSON.stringify(before.filter((x) => x.id !== t1.id)));
    await key('z', 'KeyZ', 90, 2); await sleep(300);
    check('Ctrl+Z : collage annulé en une étape', JSON.stringify(await edits()) === JSON.stringify(before));
    await select([t1.id, t2.id, n2.id]); await sleep(250);
    await clickIn('#prop-style-paste'); await sleep(300);
    const after = await edits();
    const g = (id) => after.find((x) => x.id === id);
    check('« Coller le style » sur 3 objets (2 textes + 1 note) : tous mis à jour', [t1.id, t2.id, n2.id].every((id) => g(id).font === 'Times' && g(id).size === 17) && g(n2.id).text === 'Autre note', [g(t1.id), g(n2.id)]);
    await key('z', 'KeyZ', 90, 2); await sleep(300);
    check('Ctrl+Z : les 3 objets reviennent ensemble (une étape)', JSON.stringify(await edits()) === JSON.stringify(before));
    // Ctrl+Maj+C au clavier
    await select([t2.id]); await sleep(200);
    await key('C', 'KeyC', 67, 10); await sleep(200);
    await select([n2.id]); await sleep(200);
    await key('V', 'KeyV', 86, 10); await sleep(300);
    e = (await edits()).find((x) => x.id === n2.id);
    check('Ctrl+Maj+C sur un texte puis Ctrl+Maj+V sur une note : style du texte (Helvetica 12)', e.font === 'Helvetica' && e.size === 12 && e.text === 'Autre note', e);
    await key('z', 'KeyZ', 90, 2); await sleep(300);
    // champ de saisie : non intercepté
    await select([t1.id]); await sleep(200);
    await setField('Taille', `row.querySelector('input').focus()`);
    const snap = JSON.stringify(await edits());
    await key('V', 'KeyV', 86, 10); await sleep(300);
    check('Ctrl+Maj+V dans un champ de saisie du panneau : aucun collage de style', JSON.stringify(await edits()) === snap);
    await c.ev(`document.activeElement.blur()`);
    // Ctrl+C / Ctrl+V des objets intacts
    await select([note.id]); await sleep(200);
    const nBefore = (await edits()).length;
    await key('c', 'KeyC', 67, 2); await sleep(150); await key('v', 'KeyV', 86, 2); await sleep(400);
    check('Ctrl+C / Ctrl+V des objets toujours actifs (un objet de plus)', (await edits()).length === nBefore + 1);
    // autre onglet
    await c.openMore(f.b); await sleep(1800);
    const t3 = await addText(200, 300, 'Ailleurs');
    await select([t3.id]); await sleep(200);
    await key('V', 'KeyV', 86, 10); await sleep(300);
    e = (await edits()).find((x) => x.id === t3.id);
    check('autre onglet : le style copié (texte Helvetica 12) s\'applique', e && e.font === 'Helvetica' && e.size === 12 && e.text === 'Ailleurs', e);
    await clickIn('#prop-style-copy'); await sleep(100);
    check('aucune erreur JavaScript', c.logs.length === 0, c.logs.slice(0, 3));

    // ------------------------------------------------------------ 5. relance
    console.log('5. Relance');
    const saved = settingsFile();
    await c.close();
    c = await launchApp({ files: [f.a], userDataFiles: { 'settings.json': saved } });
    await c.waitFor(`document.querySelectorAll('.docview.active canvas').length>0`, 15000); await sleep(600);
    await c.click('#rtab-annotate'); await sleep(200);
    await tool('note'); await sleep(250);
    sw = await swatchesOf('Couleur');
    check('relance (Propriétés restées ouvertes) : palette relue (case 1 #123456, case 5 #804020)', sw[2][1] === '#123456' && sw[6][1] === '#804020' && sw.length === 7, sw);
    await c.close();
    c = await launchApp({ files: [f.a], userDataFiles: { 'settings.json': { propsAuto: true, palette: [[0, 0, 0], 'abîmé', [2, 0, 0]] } } });
    await c.waitFor(`document.querySelectorAll('.docview.active canvas').length>0`, 15000); await sleep(600);
    await c.click('#rtab-annotate'); await sleep(200);
    await tool('note'); await sleep(250);
    sw = await swatchesOf('Couleur');
    check('palette corrompue dans settings.json → couleurs de départ', JSON.stringify(sw.slice(2).map((s) => s[1])) === JSON.stringify(DEF_HEX), sw);
    check('aucune erreur JavaScript (relances)', c.logs.length === 0, c.logs.slice(0, 3));
  } catch (err) {
    check('exécution sans exception', false, String(err && err.stack || err));
  } finally {
    if (c) await c.close();
  }
  console.log(`\n${passed} vérifications réussies, ${failures.length} échec(s).`);
  process.exit(failures.length ? 1 : 0);
})();
