// Extensions signées (lot 1) : processus principal RÉEL (ext-main.js) dans l'application, hors écran, avec une CLÉ ÉPHÉMÈRE passée par
// ORICALPDF_TEST_EXT_PUBKEY (mode test seulement) et un dossier d'extensions intégrées de test (ORICALPDF_TEST_EXT_BUILTIN). Vérifie :
// Ed25519 natif du processus principal d'Electron (installation), protocole orical-ext:// (module ES + import relatif, style, image depuis la
// page file:// sous la CSP réelle), seules les extensions CHARGÉES sont servies, fichiers hors liste / « .. » / modifiés après installation
// refusés, droit manquant, rétrogradation (confirmation), désactivation, suppression, réglages ext.<id>, stratégie DisableExtensions (clé de
// TEST sous HKCU\Software\OricalPDF-Test-…), garde réseau : compteur à 0 avec des extensions chargées, https toujours bloqué et compté.
// Usage : node test/test-ext-main-ui.js  (ORICALPDF_EXE = exécutable empaqueté)
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { launchApp, sleep } = require('./lib/app');
const Pack = require('../scripts/ext-pack.js');

const failures = [];
let passed = 0;
const check = (name, cond, detail) => { if (cond) { passed++; console.log('  ok   ', name); } else { failures.push(name); console.log('  ECHEC', name, detail !== undefined ? '→ ' + JSON.stringify(detail).slice(0, 400) : ''); } };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oricalpdf-ext-ui-'));
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const PUB = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

function source(dir, manifest, files) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(Object.assign({ format: 1, name: 'Démo', minAppVersion: '1.6.0', apiVersion: 1, entitlement: null, private: false,
    entry: 'entry.js', permissions: [] }, manifest)));
  for (const [p, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true }); fs.writeFileSync(path.join(dir, p), c); }
}
const packed = (name, manifest, files) => {
  source(path.join(tmp, 'src', name), manifest, files);
  const r = Pack.pack({ src: path.join(tmp, 'src', name), key: privateKey, keyId: 'test-key', outDir: path.join(tmp, 'pkg', name) });
  if (!r.ok) throw new Error(name + ' : ' + r.reason);
  return r.file;
};
const DEMO = { 'entry.js': "import { twice } from './lib/dep.js';\nexport function activate(api) { return 'activé ' + twice(21) + ' ' + import.meta.url; }\n",
  'lib/dep.js': 'export const twice = (x) => x * 2;\n', 'pre.js': 'export const pre = 1;\n', 'late.js': 'export const late = 1;\n', 'style.css': '#ext-probe { color: rgb(1, 2, 3); }\n',
  'icons/a.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="7" height="5"><rect width="7" height="5"/></svg>' };

(async () => {
  let c = null;
  const policyKey = 'HKCU\\Software\\OricalPDF-Test-' + process.pid + '-' + Date.now().toString(36);
  try {
    const demo1 = packed('demo1', { id: 'demo-ext', version: '1.0.0', styles: ['style.css'] }, DEMO);
    const demo2 = packed('demo2', { id: 'demo-ext', version: '1.1.0', styles: ['style.css'] }, Object.assign({}, DEMO, { 'entry.js': "export function activate() { return 'v1.1.0'; }\n" }));
    const paid = packed('paid', { id: 'pack-ia', version: '1.0.0', entitlement: 'ia.local' }, { 'entry.js': 'export function activate() {}\n' });
    // dossier « intégré » : confiance par l'emplacement, pas de signature, manifeste et empreintes vérifiés
    const bdir = path.join(tmp, 'builtin', 'builtin-demo');
    const bfiles = { 'entry.js': "export function activate() { return 'intégrée'; }\n" };
    fs.mkdirSync(bdir, { recursive: true });
    fs.writeFileSync(path.join(bdir, 'entry.js'), bfiles['entry.js']);
    fs.writeFileSync(path.join(bdir, 'manifest.json'), JSON.stringify({ format: 1, id: 'builtin-demo', name: 'Intégrée', version: '1.0.0', minAppVersion: '1.6.0', apiVersion: 1,
      entitlement: null, private: false, entry: 'entry.js', permissions: [], legacy: { types: ['tstamp'] }, files: { 'entry.js': sha(Buffer.from(bfiles['entry.js'])) } }));

    c = await launchApp({ env: { ORICALPDF_TEST_EXT_PUBKEY: 'test-key:' + PUB, ORICALPDF_TEST_EXT_BUILTIN: path.join(tmp, 'builtin'), ORICALPDF_TEST_POLICY_KEY: policyKey },
      userDataFiles: { '.oricalpdf-test': '' } });
    const api = async (expr) => JSON.parse(await c.ev(`(${expr}).then((r) => JSON.stringify(r === undefined ? null : r))`));
    const imp = (u) => c.ev(`import(${JSON.stringify(u)}).then((m) => 'chargé : ' + (m.activate ? m.activate({}) : Object.keys(m).join()), (e) => 'refusé')`);
    const img = (u) => c.ev(`new Promise((res) => { const i = new Image(); i.onload = () => res('chargée ' + i.naturalWidth); i.onerror = () => res('refusée'); i.src = ${JSON.stringify(u)}; setTimeout(() => res('délai'), 3000); })`);

    console.log('1. Découverte, installation (signature Ed25519 vérifiée dans le processus principal d\'Electron)');
    let L = await api(`window.oricalpdf.extList()`);
    const b = L.extensions.find((e) => e.id === 'builtin-demo');
    check('extension intégrée (sans signature, empreintes vérifiées) : active, intégrée', b && b.status === 'active' && b.builtin === true && b.enabled === true, L);
    check('rien d\'installé au départ ; aucun dossier extensions créé', L.extensions.length === 1 && !fs.existsSync(path.join(c.userData, 'extensions')), L);
    const r1 = await api(`window.oricalpdf.extInstall(${JSON.stringify(demo1)})`);
    check('installation d\'un paquet signé : ok, rechargement demandé', r1.ok && r1.id === 'demo-ext' && r1.version === '1.0.0' && r1.reload === true, r1);
    check('installée dans <userData>/extensions/demo-ext (manifeste, signature, fichiers) ; aucun dossier temporaire laissé', fs.existsSync(path.join(c.userData, 'extensions', 'demo-ext', 'lib', 'dep.js')) &&
      fs.existsSync(path.join(c.userData, 'extensions', 'demo-ext', 'signature.json')) && fs.readdirSync(path.join(c.userData, 'extensions')).join() === 'demo-ext');
    L = await api(`window.oricalpdf.extList()`);
    check('liste : demo-ext active, « recharger » demandé (pas encore chargée dans la fenêtre)', L.extensions.some((e) => e.id === 'demo-ext' && e.status === 'active') && L.reload === true, L);
    check('settings.json : extensions.demo-ext.enabled = true', JSON.parse(fs.readFileSync(path.join(c.userData, 'settings.json'), 'utf8')).extensions['demo-ext'].enabled === true);
    const bad = path.join(tmp, 'pkg', 'altered.oricalext');
    const altered = fs.readFileSync(demo1); altered[altered.length - 30] ^= 0xff; fs.writeFileSync(bad, altered);
    const rb = await api(`window.oricalpdf.extInstall(${JSON.stringify(bad)})`);
    check('paquet altéré : refusé avec une raison en français, installation précédente intacte', !rb.ok && /^Extension refusée : /.test(rb.reason) && fs.existsSync(path.join(c.userData, 'extensions', 'demo-ext', 'entry.js')), rb);
    const rp = await api(`window.oricalpdf.extInstall(${JSON.stringify(path.join(tmp, 'absent.oricalext'))})`);
    const rx = await api(`window.oricalpdf.extInstall('relatif.oricalext')`);
    const rz = await api(`window.oricalpdf.extInstall(${JSON.stringify(path.join(tmp, 'x.zip'))})`);
    check('fichier absent, chemin relatif, autre extension de fichier : refusés', !rp.ok && /introuvable/.test(rp.reason) && !rx.ok && !rz.ok, [rp, rx, rz]);
    const rpaid = await api(`window.oricalpdf.extInstall(${JSON.stringify(paid)})`);
    L = await api(`window.oricalpdf.extList()`);
    check('extension payante (ia.local) sans droit : installée mais statut « entitlement » (non chargée)', rpaid.ok && L.extensions.find((e) => e.id === 'pack-ia').status === 'entitlement', L.extensions);

    console.log('2. Protocole orical-ext:// (fenêtre file://, CSP réelle)');
    // fichier à part : Chromium garde en mémoire l'échec d'un module pour la page (l'application appelle ext:loaded avant tout import)
    check('avant chargement : module d\'une extension non chargée refusé', (await imp('orical-ext://demo-ext/pre.js')) === 'refusé');
    const loadedList = await api(`window.oricalpdf.extLoaded()`);
    check('ext:loaded : extensions actives seulement (intégrée + demo-ext ; payante sans droit exclue), adresses d\'entrée et de style',
      loadedList.map((x) => x.id).sort().join() === 'builtin-demo,demo-ext' && loadedList.find((x) => x.id === 'demo-ext').entry === 'orical-ext://demo-ext/entry.js' &&
      loadedList.find((x) => x.id === 'demo-ext').styles[0] === 'orical-ext://demo-ext/style.css' && loadedList.find((x) => x.id === 'builtin-demo').legacy.types[0] === 'tstamp', loadedList);
    check('module ES chargé depuis la page file:// + import relatif (lib/dep.js)', (await imp('orical-ext://demo-ext/entry.js')) === 'chargé : activé 42 orical-ext://demo-ext/entry.js');
    check('extension intégrée servie', (await imp('orical-ext://builtin-demo/entry.js')) === 'chargé : intégrée');
    const css = await c.ev(`new Promise((res) => { const d = document.createElement('div'); d.id = 'ext-probe'; document.body.appendChild(d); const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'orical-ext://demo-ext/style.css';
      l.onload = () => { const v = getComputedStyle(d).color; d.remove(); l.remove(); res(v); }; l.onerror = () => res('erreur'); document.head.appendChild(l); })`);
    check('feuille de style de l\'extension appliquée (style-src orical-ext:)', css === 'rgb(1, 2, 3)', css);
    check('image de l\'extension (img-src orical-ext:)', (await img('orical-ext://demo-ext/icons/a.svg')) === 'chargée 7');
    check('fichier hors de la liste signée (manifest.json, signature.json) : refusé', (await img('orical-ext://demo-ext/manifest.json')) === 'refusée' && (await img('orical-ext://demo-ext/signature.json')) === 'refusée');
    check('« .. » normalisé ou encodé : jamais hors du dossier', (await imp('orical-ext://demo-ext/../builtin-demo/entry.js')) === 'refusé' && (await imp('orical-ext://demo-ext/%2e%2e/%2e%2e/%2e%2e/ext-main.js')) === 'refusé' &&
      (await imp('orical-ext://demo-ext/lib%2f..%2fentry.js')) === 'refusé');
    check('extension payante sans droit : non servie', (await imp('orical-ext://pack-ia/entry.js')) === 'refusé');
    fs.appendFileSync(path.join(c.userData, 'extensions', 'demo-ext', 'late.js'), '\nwindow.__evil = 1;\n');
    check('fichier modifié APRÈS l\'installation : refusé (empreinte recalculée à chaque lecture)', (await imp('orical-ext://demo-ext/late.js')) === 'refusé' && (await c.ev('window.__evil === undefined')));
    const net = await api(`window.oricalpdf.netStats()`);
    check('garde réseau : compteur à 0 avec des extensions chargées (orical-ext n\'est pas du réseau)', net.blocked === 0, net);

    console.log('3. Garde réseau : https toujours bloqué et compté (CSP contournée par CDP pour atteindre la garde)');
    // depuis le lot 2, la fenêtre appelle elle-même ext:loaded à chaque chargement : late.js remis intact (sinon demo-ext, invalide, n'est plus chargée)
    fs.writeFileSync(path.join(c.userData, 'extensions', 'demo-ext', 'late.js'), DEMO['late.js']);
    await c.send('Page.setBypassCSP', { enabled: true });
    await c.send('Page.reload', {}); await sleep(2500); // le contournement ne vaut qu'au chargement suivant
    await c.waitFor(`!!window.oricalpdf`, 15000);
    await c.waitFor(`import('./js/ext-loader.js').then((m) => m.state.some((x) => x.id === 'demo-ext'))`, 15000).catch(() => {});
    const st = JSON.parse(await c.ev(`import('./js/ext-loader.js').then((m) => JSON.stringify(m.state))`));
    check('rechargement de la fenêtre : extensions actives rechargées par la fenêtre elle-même (intégrée + demo-ext)', st.map((x) => x.id + ':' + x.status).sort().join() === 'builtin-demo:active,demo-ext:active', st);
    const f1 = await c.ev(`fetch('https://example.invalid/x').then(() => 'passé', () => 'bloqué')`);
    const f2 = await img('orical-ext://demo-ext/icons/a.svg');
    const net2 = await api(`window.oricalpdf.netStats()`);
    check('sans CSP : https bloqué PAR LA GARDE (compté) ; orical-ext non compté', f1 === 'bloqué' && f2 === 'chargée 7' && net2.blocked === 1 && net2.schemes.https === 1 && !net2.schemes['orical-ext'], { f1, f2, net2 });
    await c.send('Page.setBypassCSP', { enabled: false });

    console.log('4. Rétrogradation, désactivation, réglages, suppression');
    const r2 = await api(`window.oricalpdf.extInstall(${JSON.stringify(demo2)})`);
    check('mise à jour 1.0.0 → 1.1.0 : ok', r2.ok && r2.version === '1.1.0', r2);
    const r3 = await api(`window.oricalpdf.extInstall(${JSON.stringify(demo1)})`);
    check('retour à 1.0.0 : refusé sans confirmation explicite (needConfirm « downgrade »)', !r3.ok && r3.needConfirm === 'downgrade' && r3.installed === '1.1.0' && r3.version === '1.0.0', r3);
    const r4 = await api(`window.oricalpdf.extInstall(${JSON.stringify(demo1)}, { allowDowngrade: true })`);
    check('retour à 1.0.0 avec confirmation : ok', r4.ok && r4.version === '1.0.0', r4);
    const d1 = await api(`window.oricalpdf.extSetEnabled('demo-ext', false)`);
    L = await api(`window.oricalpdf.extList()`);
    check('désactiver : statut « disabled », rechargement demandé', d1.ok && L.extensions.find((e) => e.id === 'demo-ext').status === 'disabled' && L.reload === true, L);
    const d2 = await api(`window.oricalpdf.extSetEnabled('builtin-demo', false)`);
    check('extension intégrée : non désactivable', !d2.ok && /intégrée/.test(d2.reason), d2);
    await api(`window.oricalpdf.extLoaded()`);
    check('après rechargement : extension désactivée non servie', (await imp('orical-ext://demo-ext/late.js')) === 'refusé');
    const s1 = await api(`window.oricalpdf.extSettingsSet('demo-ext', { a: 1 })`);
    await api(`window.oricalpdf.extSettingsSet('pack-ia', { b: 2 })`);
    const s2 = await api(`window.oricalpdf.extSettingsSet('demo-ext', { c: 3 })`);
    const sj = JSON.parse(fs.readFileSync(path.join(c.userData, 'settings.json'), 'utf8'));
    check('réglages propres sous ext.<id>, fusionnés, sans écraser une autre extension', s1.ok && s2.ok && sj.ext['demo-ext'].a === 1 && sj.ext['demo-ext'].c === 3 && sj.ext['pack-ia'].b === 2 &&
      JSON.stringify(await api(`window.oricalpdf.extSettingsGet('demo-ext')`)) === '{"a":1,"c":3}', sj.ext);
    check('réglages trop gros refusés', !(await api(`window.oricalpdf.extSettingsSet('demo-ext', { x: 'y'.repeat(70000) })`)).ok);
    const rm = await api(`window.oricalpdf.extRemove('demo-ext')`);
    const sj2 = JSON.parse(fs.readFileSync(path.join(c.userData, 'settings.json'), 'utf8'));
    check('supprimer : dossier retiré, état retiré, réglages propres gardés', rm.ok && !fs.existsSync(path.join(c.userData, 'extensions', 'demo-ext')) && !('demo-ext' in sj2.extensions) && sj2.ext['demo-ext'].a === 1, sj2);
    check('supprimer une intégrée ou une inconnue : refusé', !(await api(`window.oricalpdf.extRemove('builtin-demo')`)).ok && !(await api(`window.oricalpdf.extRemove('../x')`)).ok);

    console.log('5. Stratégie DisableExtensions (clé de test)');
    const add = spawnSync('reg', ['add', policyKey, '/v', 'DisableExtensions', '/t', 'REG_DWORD', '/d', '1', '/f'], { encoding: 'utf8' });
    check('clé de stratégie de TEST créée', add.status === 0, add.stderr);
    await c.close(); c = null;
    c = await launchApp({ env: { ORICALPDF_TEST_EXT_PUBKEY: 'test-key:' + PUB, ORICALPDF_TEST_EXT_BUILTIN: path.join(tmp, 'builtin'), ORICALPDF_TEST_POLICY_KEY: policyKey, ORICALPDF_TEST_ENTITLEMENTS: 'ia.local' },
      userDataFiles: { '.oricalpdf-test': '' } });
    const ri = JSON.parse(await c.ev(`window.oricalpdf.extInstall(${JSON.stringify(demo1)}).then((r) => JSON.stringify(r))`));
    check('stratégie : installation refusée (« désactivée par votre administrateur »)', !ri.ok && /administrateur/.test(ri.reason), ri);
    L = JSON.parse(await c.ev(`window.oricalpdf.extList().then((r) => JSON.stringify(r))`));
    check('stratégie : intégrée active ; installées non chargées (statut « policy »)', L.policy === true && L.extensions.find((e) => e.id === 'builtin-demo').status === 'active', L);
    await c.close(); c = null;
    spawnSync('reg', ['delete', policyKey, '/f'], { stdio: 'ignore' });

    console.log('6. Droit d\'usage (surcharge de test) et clé de test hors mode test');
    c = await launchApp({ env: { ORICALPDF_TEST_EXT_PUBKEY: 'test-key:' + PUB, ORICALPDF_TEST_EXT_BUILTIN: path.join(tmp, 'builtin'), ORICALPDF_TEST_ENTITLEMENTS: 'ia.local' },
      userDataFiles: { '.oricalpdf-test': '' } });
    const rI = JSON.parse(await c.ev(`window.oricalpdf.extInstall(${JSON.stringify(paid)}).then((r) => JSON.stringify(r))`));
    L = JSON.parse(await c.ev(`window.oricalpdf.extList().then((r) => JSON.stringify(r))`));
    check('droit « ia.local » accordé (surcharge de test) : extension payante active', rI.ok && L.extensions.find((e) => e.id === 'pack-ia').status === 'active', L.extensions);
    await c.close(); c = null;
    c = await launchApp({ env: { ORICALPDF_TEST_EXT_PUBKEY: 'test-key:' + PUB } }); // sans le témoin .oricalpdf-test
    const rN = JSON.parse(await c.ev(`window.oricalpdf.extInstall(${JSON.stringify(demo1)}).then((r) => JSON.stringify(r))`));
    check('sans témoin de test : clé de test ignorée → paquet refusé (clé inconnue)', !rN.ok && /clé inconnue/.test(rN.reason), rN);
    check('aucune erreur JavaScript', c.logs.length === 0, c.logs);
  } catch (e) {
    check('exécution sans exception', false, String(e && e.stack || e));
  } finally {
    if (c) await c.close();
    spawnSync('reg', ['delete', policyKey, '/f'], { stdio: 'ignore' });
    if (spawnSync('reg', ['query', policyKey], { stdio: 'ignore' }).status === 0) check('clé de stratégie de test supprimée', false, policyKey);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(`\n${passed} ok, ${failures.length} échec(s)`);
  if (failures.length) { console.log('Échecs :\n - ' + failures.join('\n - ')); process.exit(1); }
  console.log('OK : extensions (processus principal, protocole, garde réseau).');
  process.exit(0);
})();
