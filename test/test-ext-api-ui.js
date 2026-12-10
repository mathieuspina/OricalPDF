// Extensions signées (lot 2) : façade src/js/ext-api.js et chargement dans la fenêtre (src/js/ext-loader.js), dans l'application RÉELLE hors
// écran. Extensions de test signées par une CLÉ ÉPHÉMÈRE (ORICALPDF_TEST_EXT_PUBKEY, mode test seulement), préinstallées dans le profil de
// test (manifeste, signature, fichiers tels que l'installation les écrit) : la signature est revérifiée par ext-main au démarrage.
// Vérifie : bouton ajouté (groupe propre, groupe existant après un bouton donné, commande cachée épinglée en favori), commande et son état,
// outil de pose, objet posé / annulé / propriétés / correctif / enregistré « Modifiable » / relu, document.add / update / edits (copies,
// types de l'extension seulement), dessin en erreur = cadre barré, événements, réglages ext.<id>, rubrique d'aide, extension en erreur ou
// sans permission isolée (tout ce qu'elle avait enregistré est retiré), extension désactivée non servie, fetch orical-ext refusé, réseau 0.
// Usage : node test/test-ext-api-ui.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const PDFLib = require('@cantoo/pdf-lib');
const { launchApp, sleep } = require('./lib/app');
const Pack = require('../scripts/ext-pack.js');
const Verify = require('../ext-verify.js');

const failures = [];
let passed = 0;
const check = (name, cond, detail) => { if (cond) { passed++; console.log('  ok   ', name); } else { failures.push(name); console.log('  ECHEC', name, detail !== undefined ? '→ ' + JSON.stringify(detail).slice(0, 500) : ''); } };
const FONTS = path.join(__dirname, '..', 'node_modules', 'pdfjs-dist', 'standard_fonts').split('\\').join('/') + '/';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oricalpdf-ext-api-'));
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const PUB = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const ALL = ['ribbon', 'commands', 'tools', 'objects', 'events', 'document.read', 'document.write', 'settings', 'help'];

// Paquet signé → fichiers de userData/extensions/<id>/ (comme ext-main.install les écrit)
function installed(id, manifest, files) {
  const src = path.join(tmp, 'src', id);
  fs.mkdirSync(src, { recursive: true });
  fs.writeFileSync(path.join(src, 'manifest.json'), JSON.stringify(Object.assign({ format: 1, id, name: id, version: '1.0.0', minAppVersion: '1.6.0', apiVersion: 1,
    entitlement: null, private: false, entry: 'entry.js', permissions: ALL }, manifest)));
  for (const [p, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(src, p)), { recursive: true }); fs.writeFileSync(path.join(src, p), c); }
  const r = Pack.pack({ src, key: privateKey, keyId: 'test-key', outDir: path.join(tmp, 'pkg', id) });
  if (!r.ok) throw new Error(id + ' : ' + r.reason);
  const v = Verify.readPackage(fs.readFileSync(r.file), { keys: { 'test-key': PUB }, appVersion: '9.0.0', reservedIds: [] });
  if (!v.ok) throw new Error(id + ' : ' + v.reason);
  const out = { [`extensions/${id}/manifest.json`]: Buffer.from(v.manifestBytes), [`extensions/${id}/signature.json`]: Buffer.from(v.signatureBytes) };
  for (const [p, b] of Object.entries(v.files)) out[`extensions/${id}/${p}`] = Buffer.from(b);
  return out;
}

// Extension complète : chaque point de la façade, journal dans window.__extDemo (même fenêtre : observable par le test)
const DEMO = `
const log = (window.__extDemo = { events: [], hello: 0, helloOn: false, errors: [] });
const T = (fn) => { try { return fn(); } catch (e) { log.errors.push(e.message); return null; } };
const segs = (pts) => [...pts.map((p, i) => [i ? 'L' : 'M', p[0], p[1]]), ['Z']];
const corners = (o) => { const a = (o.rot || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [o.cx + (x * o.w / 2) * c - (y * o.h / 2) * s, o.cy + (x * o.w / 2) * s + (y * o.h / 2) * c]); };
export async function activate(api) {
  log.keys = Object.keys(api).sort().join();
  log.frozen = Object.isFrozen(api) && Object.isFrozen(api.ribbon) && Object.isFrozen(api.document);
  const PIN = api.objects.register('pin', {
    label: 'Repère démo', solid: true, aspectLocked: true,
    defaults: () => ({ w: 24, h: 24, color: [0.1, 0.5, 0.2], opacity: 1, mark: 'A' }),
    primitives(o) {
      if (o.mark === 'BOOM') throw new Error('dessin impossible');
      return [{ kind: 'path', segs: segs(corners(o)), fill: { color: o.color, opacity: o.opacity }, stroke: null, blend: null }];
    },
  });
  log.type = PIN;
  api.objects.fields(PIN, ['color', 'opacity', { k: 'mark', label: 'Marque', kind: 'text' }]);
  api.objects.patch(PIN, (o, key, value) => (key === 'mark' ? { mark: String(value).toUpperCase(), type: 'rect', id: 999 } : null));
  log.tool = api.tools.registerPlace('pin', { label: 'Repère', create: (pt, c) => Object.assign({}, c.defaults, { cx: pt[0], cy: pt[1], rot: c.rotation }) });
  log.cmd = api.commands.register('hello', () => { log.hello++; log.helloOn = !log.helloOn; api.ui.toast('Bonjour de l\\'extension'); api.ribbon.refresh(); },
    { state: (doc) => ({ disabled: !doc, active: log.helloOn }) });
  api.commands.register('hidden', () => { log.hidden = (log.hidden || 0) + 1; });
  api.commands.register('addtwo', () => {
    log.added = api.document.add([{ type: PIN, page: 0, cx: 300, cy: 300, w: 30, h: 30, color: [0, 0, 1], opacity: 1, mark: 'X' }, { page: 0, type: 'pin', cx: 350, cy: 300, w: 30, h: 30, color: [0, 0, 1], opacity: 1, mark: 'Y' }]);
    const copy = api.document.edits({ type: PIN }); copy[0].cx = -999;
    log.copyKept = api.document.edits({ type: PIN })[0].cx !== -999;
    T(() => api.document.add({ type: 'rect', page: 0, cx: 1, cy: 1, w: 1, h: 1 }));
    T(() => api.document.add({ type: PIN, page: 99, cx: 1, cy: 1, w: 1, h: 1 }));
    const core = api.document.edits().find((e) => !e.type.startsWith('ext:'));
    if (core) T(() => api.document.update([core.id], () => ({ color: [1, 0, 0] })));
    api.document.update(log.added, (o) => ({ cx: o.cx + 10, type: 'rect' }));
    log.measure = api.document.measure();
    log.active = api.document.active();
  });
  api.commands.register('boom', () => { log.boomIds = api.document.add({ type: PIN, page: 0, cx: 200, cy: 500, w: 40, h: 40, color: [0, 0, 0], opacity: 1, mark: 'BOOM' }); });
  log.prefixed = api.commands.register('tool-select', () => {});
  log.group = api.ribbon.addGroup('annotate', { label: 'Démo', id: 'demo' });
  api.ribbon.addButton({ tab: 'annotate', group: 'demo', cmd: 'hello', label: 'Bonjour', icon: 'stamp', pressable: true, title: 'Commande de démonstration' });
  api.ribbon.addButton({ tab: 'annotate', group: 'Insertion', after: 'tool-note', cmd: 'tool-' + log.tool, label: 'Repère', icon: 'orical-ext://demo-api/pin.svg', pressable: true });
  api.ribbon.addButton({ tab: 'annotate', cmd: 'hidden', label: 'Cachée', icon: 'pin', hidden: true });
  T(() => api.ribbon.addButton({ tab: 'annotate', group: 'Inexistant', cmd: 'hello', label: 'x' }));
  T(() => api.ribbon.addButton({ tab: 'annotate', group: 'demo', cmd: 'hello', label: 'x', icon: 'https://exemple.invalid/x.svg' }));
  T(() => api.ribbon.addGroup('reseau', { label: 'x' }));
  for (const n of ['documentOpened', 'documentClosed', 'editAdded', 'editsChanged', 'toolChanged', 'scaleChanged']) {
    api.events.on(n, (p) => { if (n !== 'editsChanged' || !log.events.includes('editsChanged')) log.events.push(n); if (n === 'editAdded') log.lastAdded = p.edit.type; if (n === 'documentOpened') log.openedName = p.doc.name; });
  }
  T(() => api.events.on('inconnu', () => {}));
  log.helpId = api.help.addTopic({ id: 'aide', title: 'Repère démo (extension)', html: '<p>Rubrique zygomorphe de l\\'extension de démonstration.</p>' });
  const s = await api.settings.get();
  log.settingsSet = await api.settings.set({ runs: (s.runs || 0) + 1 });
}
`;
const BROKEN = `
export function activate(api) {
  api.commands.register('x', () => {});
  api.ribbon.addGroup('home', { label: 'Cassée', id: 'g' });
  api.ribbon.addButton({ tab: 'home', group: 'g', cmd: 'x', label: 'Cassée' });
  api.objects.register('obj', { primitives: () => [] });
  api.help.addTopic({ id: 'aide', title: 'Cassée', html: '<p>cassée</p>' });
  throw new Error('boum à l\\'activation');
}
`;
const NOPERM = `export function activate(api) { api.commands.register('y', () => {}); api.ribbon.addGroup('home', { label: 'Sans permission' }); }\n`;
const OFF = `export function activate(api) { api.commands.register('z', () => {}); api.ribbon.addGroup('home', { label: 'Désactivée' }); }\n`;
const PIN_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="9"/></svg>';

(async () => {
  let c = null;
  try {
    const d = await PDFLib.PDFDocument.create();
    d.addPage([595, 842]);
    const pdf = path.join(tmp, 'plan-demo.pdf');
    fs.writeFileSync(pdf, await d.save());
    const saveDir = path.join(tmp, 'save'); fs.mkdirSync(saveDir);
    const files = Object.assign({ '.oricalpdf-test': '', 'settings.json': { saveMode: 'editable', propsAuto: true, favorites: ['ext-demo-api-hidden'], extensions: { 'demo-off': { enabled: false } } } },
      installed('demo-api', { name: 'Démo API', styles: ['style.css'] }, { 'entry.js': DEMO, 'pin.svg': PIN_SVG, 'style.css': '#ext-demo-api-demo .rgroup-label { letter-spacing: 0.5px; }\n' }),
      installed('demo-broken', { name: 'Démo cassée', permissions: ['ribbon', 'commands', 'objects', 'help'] }, { 'entry.js': BROKEN }),
      installed('demo-noperm', { name: 'Démo sans permission', permissions: ['commands'] }, { 'entry.js': NOPERM }),
      installed('demo-off', { name: 'Démo désactivée' }, { 'entry.js': OFF }));
    c = await launchApp({ env: { ORICALPDF_TEST_EXT_PUBKEY: 'test-key:' + PUB, ORICALPDF_TEST_SAVE_DIR: saveDir }, userDataFiles: files, saveMode: null });
    const J = async (e) => JSON.parse(await c.ev(e));
    const L = () => J(`JSON.stringify(window.__extDemo || null)`);
    const state = () => J(`import('./js/ext-loader.js').then((m) => JSON.stringify(m.state))`);
    const exts = () => J(`import('./js/ui.js').then((m) => JSON.stringify(m.store.active ? m.store.active.edits.filter((e) => e.type.startsWith('ext:')) : []))`);
    const run = (cmd) => c.ev(`import('./js/commands.js').then((m) => { m.commands[${JSON.stringify(cmd)}](); return true; })`);
    const key = (k, code, vk, mods = 0) => c.key(k, { code, windowsVirtualKeyCode: vk, modifiers: mods });
    const btn = (cmd) => `#rpanel-annotate [data-cmd="${cmd}"]`;
    await c.waitFor(`!!window.__extDemo && window.__extDemo.settingsSet !== undefined`, 20000);
    await sleep(500);

    console.log('1. Chargement : extension complète active ; en erreur et sans permission isolées ; désactivée non chargée');
    const st = await state();
    const by = (id) => st.find((x) => x.id === id) || {};
    check('état : demo-api active ; demo-broken en erreur (raison de activate) ; demo-noperm en erreur (permission « ribbon ») ; demo-off absente',
      by('demo-api').status === 'active' && by('demo-broken').status === 'error' && /boum à l'activation/.test(by('demo-broken').reason) &&
      by('demo-noperm').status === 'error' && /permission « ribbon » non déclarée/.test(by('demo-noperm').reason) && !st.some((x) => x.id === 'demo-off'), st);
    const brk = await J(`(async () => { const C = await import('./js/commands.js'); const H = await import('./js/help-content.js'); return JSON.stringify({
      cmd: C.has('ext-demo-broken-x') || C.has('ext-demo-noperm-y'), dom: !!document.querySelector('[data-ext="demo-broken"], [data-ext="demo-noperm"], [data-ext="demo-off"]'),
      type: window.Shapes.registered('ext:demo-broken:obj') || window.PdfEdit.knownType('ext:demo-broken:obj'), help: H.SECTIONS.some((s) => s.id.startsWith('ext-demo-broken')) }); })()`);
    check('extension en erreur : commande, groupe, bouton, type d\'objet et rubrique d\'aide RETIRÉS', !brk.cmd && !brk.dom && !brk.type && !brk.help, brk);
    check('toast : extension non chargée signalée', /extensions n'ont pas pu être chargées|n'a pas pu être chargée/.test(await c.ev(`document.getElementById('toast').textContent`)));
    const L0 = await L();
    check('façade : espaces de noms attendus, objet gelé', L0.keys === 'apiVersion,commands,document,events,help,id,objects,ribbon,settings,tools,ui,version' && L0.frozen === true, L0.keys);
    check('noms imposés : type ext:demo-api:pin, outil = type, commande préfixée (« tool-select » → ext-demo-api-tool-select)',
      L0.type === 'ext:demo-api:pin' && L0.tool === 'ext:demo-api:pin' && L0.cmd === 'ext-demo-api-hello' && L0.prefixed === 'ext-demo-api-tool-select', L0);
    check('appels refusés avec une raison : groupe inexistant, icône https, onglet inconnu, événement inconnu', L0.errors.length === 4 &&
      /groupe « Inexistant » introuvable/.test(L0.errors[0]) && /icône/.test(L0.errors[1]) && /onglet « reseau » inconnu/.test(L0.errors[2]) && /événement « inconnu » inconnu/.test(L0.errors[3]), L0.errors);
    check('réglages propres : settings.json ext.demo-api.runs = 1', JSON.parse(fs.readFileSync(path.join(c.userData, 'settings.json'), 'utf8')).ext['demo-api'].runs === 1);
    check('extension désactivée : module non servi ; fetch orical-ext refusé', (await c.ev(`import('orical-ext://demo-off/entry.js').then(() => 'chargé', () => 'refusé')`)) === 'refusé' &&
      (await c.ev(`fetch('orical-ext://demo-api/entry.js').then(() => 'lu', () => 'refusé')`)) === 'refusé');

    console.log('2. Ruban');
    await c.click('#rtab-annotate'); await sleep(250);
    const rb = await J(`(() => { const p = document.getElementById('rpanel-annotate'); const groups = [...p.querySelectorAll(':scope > .rgroup')]; const g = document.getElementById('ext-demo-api-demo');
      const ins = groups.find((x) => x.getAttribute('aria-label') === 'Insertion'); const cmds = [...ins.querySelectorAll('.rgroup-body > [data-cmd]')].map((b) => b.dataset.cmd);
      const pin = p.querySelector('[data-cmd="tool-ext:demo-api:pin"]'); const hid = p.querySelector('[data-cmd="ext-demo-api-hidden"]');
      return JSON.stringify({ last: groups[groups.length - 1] === g, label: g && g.querySelector('.rgroup-label').textContent, hello: !!(g && g.querySelector('.rbtn.big[data-cmd="ext-demo-api-hello"]')),
        after: cmds[cmds.indexOf('tool-note') + 1], mask: pin && pin.querySelector('.ico').style.maskImage, hidden: !!hid && hid.offsetParent === null,
        css: g && getComputedStyle(g.querySelector('.rgroup-label')).letterSpacing, fav: !!document.querySelector('#fav-body [data-cmd="ext-demo-api-hidden"]'),
        over: (() => { const r = g.getBoundingClientRect(), b = g.querySelector('.rbtn').getBoundingClientRect(); return b.right <= r.right + 0.5 && b.bottom <= r.bottom + 0.5; })() }); })()`);
    check('groupe « Démo » en fin d\'onglet Annoter, bouton « Bonjour » (grand), contenu dans le groupe', rb.last && rb.label === 'Démo' && rb.hello && rb.over, rb);
    check('bouton « Repère » inséré dans le groupe existant « Insertion », juste après « Note »', rb.after === 'tool-ext:demo-api:pin', rb.after);
    check('icône de l\'extension (masque orical-ext://demo-api/pin.svg)', /orical-ext:\/\/demo-api\/pin\.svg/.test(rb.mask || ''), rb.mask);
    check('feuille de style de l\'extension appliquée', rb.css === '0.5px', rb.css);
    check('commande cachée (épinglable) : présente, invisible, et épinglée dans les favoris (extensions chargées AVANT les favoris)', rb.hidden && rb.fav, rb);
    check('sans document : commande à état propre grisée', await c.ev(`document.querySelector('${btn('ext-demo-api-hello')}').disabled === true`));

    console.log('3. Document ouvert, commande, événements');
    await c.openMore(pdf);
    await c.waitFor(`document.querySelectorAll('.docview.active canvas').length>0`, 20000); await sleep(800);
    await c.ev(`import('./js/settings.js').then((s) => s.set('propsAuto', true))`);
    check('documentOpened reçu (nom du document)', (await L()).openedName === 'plan-demo.pdf', (await L()).openedName);
    check('avec document : commande active', await c.ev(`document.querySelector('${btn('ext-demo-api-hello')}').disabled === false`));
    await c.click(btn('ext-demo-api-hello')); await sleep(300);
    const L1 = await L();
    check('clic : commande exécutée, toast de l\'extension, état « actif » recalculé (ribbon.refresh)', L1.hello === 1 &&
      /Bonjour de l'extension/.test(await c.ev(`document.getElementById('toast').textContent`)) && (await c.ev(`document.querySelector('${btn('ext-demo-api-hello')}').getAttribute('aria-pressed')`)) === 'true', L1.hello);
    await c.click('#rtab-home'); await sleep(200);
    await c.click('#fav-body [data-cmd="ext-demo-api-hidden"]'); await sleep(200);
    check('favori d\'une commande cachée de l\'extension : exécutée', (await L()).hidden === 1, (await L()).hidden);
    await c.click('#rtab-annotate'); await sleep(200);

    console.log('4. Outil de pose, objet, annuler, propriétés');
    await c.click(btn('tool-ext:demo-api:pin')); await sleep(250);
    const tl = await J(`(async () => { const m = await import('./js/ui.js'); return JSON.stringify({ tool: m.store.active.tool, label: document.getElementById('tool-label').textContent,
      pressed: document.querySelector('${btn('tool-ext:demo-api:pin')}').getAttribute('aria-pressed') }); })()`);
    check('outil choisi par le bouton : doc.tool = ext:demo-api:pin, libellé « Repère », bouton enfoncé, toolChanged reçu',
      tl.tool === 'ext:demo-api:pin' && /Repère/.test(tl.label) && tl.pressed === 'true' && (await L()).events.includes('toolChanged'), tl);
    const SC = 4 / 3;
    const [pl, pt] = await c.rect('.docview.active .page');
    const nBefore = await c.ev(`document.querySelectorAll('.docview.active .page .objs > g').length`);
    await c.clickXY(pl + 150 * SC, pt + 200 * SC); await sleep(400);
    let E = await exts();
    check('clic sur la page : objet posé (type, page 0, centre au point cliqué en coordonnées PDF, réglages par défaut du type)',
      E.length === 1 && E[0].type === 'ext:demo-api:pin' && E[0].page === 0 && Math.abs(E[0].cx - 150) < 1.5 && Math.abs(E[0].cy - (842 - 200)) < 1.5 && E[0].mark === 'A' && E[0].w === 24, E);
    check('objet dessiné dans la page (calque des objets)', (await c.ev(`document.querySelectorAll('.docview.active .page .objs > g').length`)) === nBefore + 1);
    check('editAdded reçu (type de l\'objet)', (await L()).lastAdded === 'ext:demo-api:pin');
    await key('z', 'KeyZ', 90, 2); await sleep(300);
    check('Ctrl+Z : objet retiré (une étape)', (await exts()).length === 0);
    await key('y', 'KeyY', 89, 2); await sleep(300);
    check('Ctrl+Y : objet rétabli', (await exts()).length === 1);
    await c.click('#rpanel-annotate [data-cmd="tool-select"]'); await sleep(200);
    await c.clickXY(pl + 150 * SC, pt + 200 * SC); await sleep(400);
    const rows = await J(`JSON.stringify([...document.querySelectorAll('#props .prop-row > label')].map((l) => l.textContent))`);
    check('sélection : panneau Propriétés avec Couleur, Opacité, Marque (champs déclarés) et titre « Repère démo »',
      rows.includes('Couleur') && rows.includes('Opacité') && rows.includes('Marque') && (await c.ev(`document.getElementById('props-title').textContent`)) === 'Repère démo', rows);
    await c.ev(`(() => { const row = [...document.querySelectorAll('#props .prop-row')].find((r) => r.querySelector('label').textContent === 'Marque'); const i = row.querySelector('input'); i.value = 'b'; i.dispatchEvent(new Event('change')); })()`);
    await sleep(300);
    E = await exts();
    check('correctif de l\'extension appliqué (« b » → « B ») ; clés type / id jamais changées', E.length === 1 && E[0].mark === 'B' && E[0].type === 'ext:demo-api:pin' && E[0].id !== 999, E);
    await key('z', 'KeyZ', 90, 2); await sleep(300);
    check('Ctrl+Z : marque rendue (une étape)', (await exts())[0].mark === 'A');
    await key('y', 'KeyY', 89, 2); await sleep(300);

    console.log('5. API document, dessin en erreur');
    await run('ext-demo-api-addtwo'); await sleep(300);
    const L2 = await L();
    E = await exts();
    check('document.add : 2 objets en une étape ; update de ses objets (type gardé) ; edits = copies', Array.isArray(L2.added) && L2.added.length === 2 && E.length === 3 &&
      E.filter((e) => e.mark === 'X' || e.mark === 'Y').every((e) => e.type === 'ext:demo-api:pin' && (e.cx === 310 || e.cx === 360)) && L2.copyKept === true, { added: L2.added, E });
    check('refusés : type du cœur, page hors du document, modification d\'un objet du cœur (si présent)', L2.errors.some((m) => /seuls les types de l'extension/.test(m)) && L2.errors.some((m) => /page 99 hors du document/.test(m)), L2.errors);
    check('document.active / measure : résumés (pas l\'objet interne)', L2.active && L2.active.name === 'plan-demo.pdf' && L2.active.pageCount === 1 && !('edits' in L2.active) && L2.measure && 'scales' in L2.measure, L2.active);
    await key('z', 'KeyZ', 90, 2); await sleep(200); await key('z', 'KeyZ', 90, 2); await sleep(300);
    check('Ctrl+Z ×2 : modification puis ajout groupé annulés', (await exts()).length === 1, await exts());
    const nObj = await c.ev(`document.querySelectorAll('.docview.active .page .objs > g').length`);
    await run('ext-demo-api-boom'); await sleep(400);
    const boom = await J(`JSON.stringify({ n: document.querySelectorAll('.docview.active .page .objs > g').length, paths: document.querySelectorAll('.docview.active .page .objs > g:last-child path').length, toast: document.getElementById('toast').textContent })`);
    check('primitives qui lèvent : objet affiché en cadre barré (3 tracés), toast, les autres objets restent dessinés', boom.n === nObj + 1 && boom.paths === 3 && /erreur de dessin/.test(boom.toast), boom);
    await key('z', 'KeyZ', 90, 2); await sleep(300);

    console.log('6. Enregistrement « Modifiable » et relecture');
    await key('s', 'KeyS', 83, 2); // réglage saveMode = editable : pas de question
    await c.waitFor(`(async () => { const m = await import('./js/ui.js'); return !m.store.active.dirty; })()`, 15000).catch(() => {});
    const saved = fs.readdirSync(saveDir).filter((f) => f.endsWith('.pdf'));
    check('enregistré sans erreur (type de l\'extension connu de l\'écriture)', saved.length === 1, fs.readdirSync(saveDir));
    if (saved.length) {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(path.join(saveDir, saved[0]))), standardFontDataUrl: FONTS, verbosity: 0 }).promise;
      const ops = await (await doc.getPage(1)).getOperatorList();
      const fills = ops.fnArray.map((f, i) => [f, ops.argsArray[i]]).filter(([f]) => f === pdfjs.OPS.setFillRGBColor).map(([, a]) => (typeof a[0] === 'string' ? a[0] : '#' + [...a].slice(0, 3).map((v) => Math.round(Number(v)).toString(16).padStart(2, '0')).join('')));
      check('PDF écrit : le dessin de l\'objet (remplissage vert 0,1 / 0,5 / 0,2) est dans la page', fills.some((x) => /^#1a(80|7f)33$/.test(x)), fills.slice(0, 6));
      await doc.destroy();
      const copy = path.join(tmp, 'relu.pdf'); // une copie : rouvrir le même chemin ne recharge pas
      fs.copyFileSync(path.join(saveDir, saved[0]), copy);
      await c.openMore(copy);
      await c.waitFor(`(async () => { const m = await import('./js/ui.js'); const d = m.store.active; return !!d && d.name === 'relu.pdf' && d.editable === true && !(d.runtime && d.runtime.restoring); })()`, 20000).catch(() => {});
      await sleep(500);
      E = await exts();
      check('rouvert : objet de l\'extension restauré (type, marque, couleur), modifiable', E.length === 1 && E[0].type === 'ext:demo-api:pin' && E[0].mark === 'B' && JSON.stringify(E[0].color) === '[0.1,0.5,0.2]', E);
    }

    console.log('7. Aide, réseau, erreurs');
    const hp = await J(`(async () => { const H = await import('./js/help-ui.js'); H.open('ext-demo-api-aide'); const n = H.filter('zygomorphe'); const r = JSON.stringify({ sec: !!document.getElementById('aide-ext-demo-api-aide'),
      nav: !!document.querySelector('#help-nav a[data-id="ext-demo-api-aide"]'), n, last: [...document.querySelectorAll('#help-body .help-sec')].pop().id }); H.filter(''); H.close(); return r; })()`);
    check('rubrique d\'aide de l\'extension : après celles du cœur, au sommaire, trouvée par la recherche', hp.sec && hp.nav && hp.n === 1 && hp.last === 'aide-ext-demo-api-aide', hp);
    const net = await J(`window.oricalpdf.netStats().then((r) => JSON.stringify(r))`);
    check('garde réseau : aucune requête bloquée (extensions chargées)', net.blocked === 0, net);
    const L3 = await L();
    check('événements reçus : documentOpened, toolChanged, editAdded, editsChanged', ['documentOpened', 'toolChanged', 'editAdded', 'editsChanged'].every((n) => L3.events.includes(n)), L3.events);
    check('aucune erreur JavaScript (console.error, exception)', c.logs.length === 0, c.logs);
  } catch (e) {
    check('exécution sans exception', false, String(e && e.stack || e));
  } finally {
    if (c) await c.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(`\n${passed} ok, ${failures.length} échec(s)`);
  if (failures.length) { console.log('Échecs :\n - ' + failures.join('\n - ')); process.exit(1); }
  console.log('OK : façade des extensions et chargement dans la fenêtre.');
  process.exit(0);
})();
