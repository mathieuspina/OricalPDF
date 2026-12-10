// Extensions signées : règles pures du manifeste (src/ext-manifest.js). Usage : node test/test-ext-manifest.js
const path = require('path');
const M = require(path.join(__dirname, '..', 'src', 'ext-manifest.js'));

const failures = [];
let passed = 0;
const check = (name, cond, detail) => { if (cond) { passed++; console.log('  ok   ', name); } else { failures.push(name); console.log('  ECHEC', name, detail !== undefined ? '→ ' + JSON.stringify(detail) : ''); } };

const H = 'a'.repeat(64);
const base = { format: 1, id: 'demo-ext', name: 'Démo', version: '1.0.0', minAppVersion: '1.6.0', apiVersion: 1, entitlement: null, private: false,
  entry: 'entry.js', styles: ['style.css'], permissions: ['ribbon', 'document.read'], files: { 'entry.js': H, 'style.css': H, 'icons/a.svg': H } };
const V = (o, ctx) => M.validate(Object.assign({}, base, o), ctx);
const reason = (o, ctx) => { const r = V(o, ctx); return r.ok ? 'accepté' : r.reason; };

console.log('1. Manifeste valide');
check('manifeste complet accepté', V({}).ok, V({}));
check('facultatifs : maxAppVersion, publisher, description, sans styles', V({ maxAppVersion: '2.0.0', publisher: 'Orical', description: 'x', styles: undefined }).ok);
check('pack métier privé (entitlement null + private true, décision Q2) et droit « metier.client-exemple »', V({ private: true }).ok && V({ entitlement: 'metier.client-exemple' }).ok && V({ entitlement: 'ia.local' }).ok);

console.log('2. Refus');
check('non-objet, tableau, null', [null, [], 'x', 3].every((x) => !M.validate(x).ok));
check('format ≠ 1', reason({ format: 2 }) === 'manifeste : format inconnu');
for (const id of ['', 'Demo', 'demo_ext', '-demo', 'demo-', 'a'.repeat(41), 'démo', 'demo.ext', 3]) check(`identifiant refusé : ${JSON.stringify(id)}`, reason({ id }) === 'manifeste : identifiant invalide');
check('identifiant de 40 caractères accepté', V({ id: 'a' + 'b'.repeat(38) + 'c' }).ok);
for (const v of ['1.0', 'v1.0.0', '1.0.0-beta', '']) check(`version refusée : ${JSON.stringify(v)}`, reason({ version: v }) === 'manifeste : version invalide');
check('version minimale / maximale invalides', /minimale/.test(reason({ minAppVersion: '1.6' })) && /maximale/.test(reason({ maxAppVersion: 'x' })));
check('apiVersion non entière ou < 1', [0, 1.5, '1', null].every((a) => /API/.test(reason({ apiVersion: a }))));
check('nom vide ou trop long', /nom/.test(reason({ name: ' ' })) && /nom/.test(reason({ name: 'x'.repeat(81) })));
check('droit d\'usage invalide (majuscules, espace, vide, nombre)', ['IA.local', 'ia local', '', 3, undefined].every((e) => /droit/.test(reason({ entitlement: e }))));
check('« private » non booléen', /private/.test(reason({ private: 'oui' })) && /private/.test(reason({ private: undefined })));
for (const p of ['../x.js', 'a/../x.js', './x.js', '/x.js', 'a\\x.js', 'a//x.js', 'x.exe', 'x', 'C:/x.js', 'a b.js', 'x.js/', '.js', 'ïcone.svg', 'x.html'])
  check(`nom de fichier refusé : ${p}`, /nom de fichier refusé/.test(reason({ files: { 'entry.js': H, [p]: H } })), reason({ files: { 'entry.js': H, [p]: H } }));
check('« manifest.json » / « signature.json » dans files refusés', /refusé/.test(reason({ files: { 'entry.js': H, 'manifest.json': H } })) && /refusé/.test(reason({ files: { 'entry.js': H, 'Signature.json': H } })));
check('doublon de casse (Windows) refusé', /double/.test(reason({ files: { 'entry.js': H, 'A.svg': H, 'a.svg': H } })));
check('empreinte invalide (majuscules, courte)', /empreinte/.test(reason({ files: { 'entry.js': H.toUpperCase() } })) && /empreinte/.test(reason({ files: { 'entry.js': 'ab' } })));
check('entrée absente de files, ou non .js', /entrée/.test(reason({ entry: 'autre.js' })) && /entrée/.test(reason({ entry: 'style.css' })));
check('style absent de files ou non .css', /style/.test(reason({ styles: ['x.css'] })) && /style/.test(reason({ styles: ['entry.js'] })));
check('permission inconnue ou en double', /permissions/.test(reason({ permissions: ['reseau'] })) && /permissions/.test(reason({ permissions: ['ribbon', 'ribbon'] })) && /permissions/.test(reason({ permissions: 'ribbon' })));
check('liste des fichiers vide ou absente', /fichiers/.test(reason({ files: {} })) && /fichiers/.test(reason({ files: undefined })));
check('« legacy » refusé pour une extension installée, accepté pour une intégrée', /legacy/.test(reason({ legacy: { types: ['tstamp'] } })) && V({ legacy: { types: ['tstamp'], commands: ['tech-menu', 'tst-*'] } }, { builtin: true }).ok);
check('« legacy » mal formé refusé même intégrée', /legacy/.test(reason({ legacy: { types: 'tstamp' } }, { builtin: true })));

console.log('3. Compatibilité');
check('application ≥ minAppVersion : compatible', M.compat(base, '1.6.0') === null && M.compat(base, '1.10.0') === null);
check('application plus ancienne : « nécessite Orical PDF 1.6.0 ou plus récent »', M.compat(base, '1.5.9') === 'nécessite Orical PDF 1.6.0 ou plus récent');
check('maxAppVersion dépassée', /jusqu'à Orical PDF 1.6.5/.test(M.compat(Object.assign({}, base, { maxAppVersion: '1.6.5' }), '1.7.0')));
check('apiVersion 2 non prise en charge', /API 2/.test(M.compat(Object.assign({}, base, { apiVersion: 2 }), '9.0.0')));
check('compareVersions : 1.10.0 > 1.9.9, invalide = null', M.compareVersions('1.10.0', '1.9.9') === 1 && M.compareVersions('1.0', '1.0.0') === null);

console.log('4. Stratégie DisableExtensions');
check('REG_DWORD 0x1 → désactivée ; 0x0, absente, autre valeur → non', M.policyFlag('    DisableExtensions    REG_DWORD    0x1', 'DisableExtensions') &&
  !M.policyFlag('    DisableExtensions    REG_DWORD    0x0', 'DisableExtensions') && !M.policyFlag('', 'DisableExtensions') &&
  !M.policyFlag('    DisableUpdateCheck    REG_DWORD    0x1', 'DisableExtensions') && !M.policyFlag('    DisableExtensions    REG_SZ    1', 'DisableExtensions'));

console.log(`\n${passed} ok, ${failures.length} échec(s)`);
if (failures.length) process.exit(1);
console.log('OK : manifeste des extensions.');
