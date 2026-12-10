// Extensions signées : empaquetage (scripts/ext-pack.js, ext-keygen.js) et vérification (ext-verify.js) avec une CLÉ ÉPHÉMÈRE (aucune clé
// dans le dépôt) ; paquets piégés ; droits d'usage (entitlements.js). Usage : node test/test-ext-pack.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const root = path.join(__dirname, '..');
const V = require(path.join(root, 'ext-verify.js'));
const Pack = require(path.join(root, 'scripts', 'ext-pack.js'));
const Keygen = require(path.join(root, 'scripts', 'ext-keygen.js'));
const Entitlements = require(path.join(root, 'entitlements.js'));
const fflate = require(path.join(root, 'vendor', 'fflate', 'index.cjs'));

const failures = [];
let passed = 0;
const check = (name, cond, detail) => { if (cond) { passed++; console.log('  ok   ', name); } else { failures.push(name); console.log('  ECHEC', name, detail !== undefined ? '→ ' + JSON.stringify(detail).slice(0, 300) : ''); } };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oricalpdf-ext-pack-'));
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const PUB = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const other = crypto.generateKeyPairSync('ed25519');
const KEYS = { 'test-key': PUB };
const APP = '1.6.0';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

// source d'extension de démonstration
const src = path.join(tmp, 'src');
const write = (p, s) => { fs.mkdirSync(path.dirname(path.join(src, p)), { recursive: true }); fs.writeFileSync(path.join(src, p), s); };
write('manifest.json', JSON.stringify({ format: 1, id: 'demo-ext', name: 'Démo', version: '1.2.0', minAppVersion: '1.6.0', apiVersion: 1, entitlement: null, private: false,
  entry: 'entry.js', styles: ['style.css'], permissions: ['ribbon'] }));
write('entry.js', 'export function activate(api) { return 1; }\n');
write('dep.js', 'export const x = 1;\n');
write('style.css', '.x { color: red; }\n');
write('icons/a.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>');
write('.cache/ignored.js', 'ignoré');

// Paquet construit à la main (pour les pièges) : m = manifeste (objet), files = { nom: contenu }, opts : sig, key, keyId, extra, omit, mbytes
function craft(m, files, o = {}) {
  const mb = o.mbytes || Buffer.from(JSON.stringify(m));
  const sig = o.sig !== undefined ? o.sig : JSON.stringify({ alg: 'Ed25519', keyId: o.keyId || 'test-key', sig: crypto.sign(null, mb, o.key || privateKey).toString('base64') });
  const e = { 'manifest.json': mb };
  if (sig !== null) e['signature.json'] = Buffer.from(sig);
  for (const [n, c] of Object.entries(files)) e[n] = Buffer.from(c);
  for (const [n, c] of Object.entries(o.extra || {})) e[n] = Buffer.from(c);
  for (const n of o.omit || []) delete e[n];
  return Buffer.from(fflate.zipSync(e));
}
const F = { 'entry.js': 'export function activate() {}\n', 'style.css': '.y{}' };
const man = (o) => Object.assign({ format: 1, id: 'piege', name: 'Piège', version: '1.0.0', minAppVersion: '1.6.0', apiVersion: 1, entitlement: null, private: false,
  entry: 'entry.js', permissions: [], files: Object.fromEntries(Object.entries(F).map(([n, c]) => [n, sha(Buffer.from(c))])) }, o);
const read = (buf, o) => V.readPackage(buf, Object.assign({ keys: KEYS, appVersion: APP }, o));
const why = (buf, o) => { const r = read(buf, o); return r.ok ? 'accepté' : r.reason; };

try {
  console.log('1. Empaquetage et relecture');
  const out = path.join(tmp, 'dist');
  const r = Pack.pack({ src, key: privateKey, keyId: 'test-key', outDir: out });
  check('pack : paquet écrit « demo-ext-1.2.0.oricalext », relu par le code de l\'application', r.ok && path.basename(r.file) === 'demo-ext-1.2.0.oricalext', r);
  check('files calculé : tous les fichiers, sauf manifeste / signature / dossiers cachés', r.ok && Object.keys(r.manifest.files).sort().join() === 'dep.js,entry.js,icons/a.svg,style.css', r.manifest && r.manifest.files);
  const buf = fs.readFileSync(r.file);
  const ok = read(buf);
  check('readPackage : signature, manifeste, empreintes valides ; fichiers rendus', ok.ok && ok.keyId === 'test-key' && ok.files['icons/a.svg'].toString().includes('<svg'), ok.reason);
  const r2 = Pack.pack({ src, key: privateKey, keyId: 'test-key', outDir: path.join(tmp, 'dist2') });
  check('ZIP déterministe : même source = mêmes octets', r2.ok && Buffer.compare(fs.readFileSync(r2.file), buf) === 0);
  check('« legacy » refusé à l\'empaquetage (réservé aux intégrées)', (() => { const s2 = path.join(tmp, 'src-legacy'); fs.cpSync(src, s2, { recursive: true });
    const m = JSON.parse(fs.readFileSync(path.join(s2, 'manifest.json'), 'utf8')); m.legacy = { types: ['tstamp'] }; fs.writeFileSync(path.join(s2, 'manifest.json'), JSON.stringify(m));
    return /legacy/.test(Pack.pack({ src: s2, key: privateKey, keyId: 'test-key', outDir: out }).reason); })());
  check('clé non Ed25519 refusée', /Ed25519/.test(Pack.pack({ src, key: crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey, keyId: 'test-key', outDir: out }).reason));

  console.log('2. Signature');
  check('clé inconnue (keyId absent du trousseau)', why(buf, { keys: { autre: PUB } }) === 'signature : clé inconnue');
  check('mauvaise clé publique pour ce keyId', why(buf, { keys: { 'test-key': other.publicKey.export({ type: 'spki', format: 'der' }).toString('base64') } }) === 'signature invalide');
  check('trousseau vide (production sans clé) : refusé', why(buf, { keys: {} }) === 'signature : clé inconnue');
  check('paquet non signé', why(craft(man(), F, { sig: null })) === 'paquet non signé');
  check('signature faite par une autre clé', why(craft(man(), F, { key: other.privateKey })) === 'signature invalide');
  check('signature.json illisible ou d\'un autre algorithme', why(craft(man(), F, { sig: '{x' })) === 'signature illisible' && why(craft(man(), F, { sig: JSON.stringify({ alg: 'RSA', keyId: 'test-key', sig: 'x' }) })) === 'signature : format inconnu');
  const mb = Buffer.from(JSON.stringify(man()));
  const goodSig = JSON.stringify({ alg: 'Ed25519', keyId: 'test-key', sig: crypto.sign(null, mb, privateKey).toString('base64') });
  check('manifeste modifié après signature (une espace ajoutée)', why(craft(null, F, { mbytes: Buffer.concat([mb, Buffer.from(' ')]), sig: goodSig })) === 'signature invalide');
  check('manifeste signé intact : accepté (témoin)', why(craft(null, F, { mbytes: mb, sig: goodSig })) === 'accepté');

  console.log('3. Contenu');
  check('fichier modifié (empreinte différente)', /empreinte différente \(entry\.js\)/.test(why(craft(man(), Object.assign({}, F, { 'entry.js': 'alert(1)' })))));
  check('fichier ajouté hors de la liste signée', why(craft(man(), F, { extra: { 'evil.js': 'x' } })) === 'fichiers du paquet différents de la liste signée');
  check('fichier de la liste manquant', why(craft(man(), F, { omit: ['style.css'] })) === 'fichiers du paquet différents de la liste signée');
  for (const n of ['../evil.js', 'a/../../evil.js', '..\\evil.js', 'C:/evil.js', '/evil.js', '.hidden.js', 'evil.exe'])
    check(`nom piégé dans l'archive refusé : ${n}`, /nom de fichier refusé/.test(why(craft(man(), F, { extra: { [n]: 'x' } }))), why(craft(man(), F, { extra: { [n]: 'x' } })));
  check('doublon de casse dans l\'archive', /double/.test(why(craft(man(), F, { extra: { 'ENTRY.js': 'x' } }))));
  const bombM = man({ files: Object.assign({}, man().files, { 'big.txt': 'b'.repeat(64) }) });
  check('« bombe » : fichier décompressé > 64 Mo refusé avant décompression', /fichier trop gros \(big\.txt\)/.test(why(craft(bombM, Object.assign({}, F, { 'big.txt': Buffer.alloc(65 * 1024 * 1024) })))));
  check('paquet vide, tronqué ou non ZIP', why(Buffer.alloc(0)) === 'paquet vide ou tronqué' && why(Buffer.from('PK\u0003\u0004 pas un zip'.padEnd(40, 'x'))) === 'paquet illisible (ZIP invalide)');
  check('manifeste absent', why(Buffer.from(fflate.zipSync({ 'entry.js': Buffer.from('x') }))) === 'manifeste absent');

  console.log('4. Manifeste, compatibilité, identifiant réservé');
  check('apiVersion 2 : « version d\'API 2 non prise en charge »', why(craft(man({ apiVersion: 2 }), F)) === 'version d\'API 2 non prise en charge');
  check('minAppVersion supérieure à l\'application', why(craft(man({ minAppVersion: '9.0.0' }), F)) === 'nécessite Orical PDF 9.0.0 ou plus récent');
  check('identifiant d\'une extension intégrée', why(craft(man({ id: 'tech-stamps' }), F), { reservedIds: ['tech-stamps'] }) === 'identifiant réservé à une extension intégrée');
  check('« legacy » dans un paquet installable', /legacy/.test(why(craft(man({ legacy: { types: ['tstamp'] } }), F))));
  check('manifeste invalide (identifiant)', why(craft(man({ id: 'Piege' }), F)) === 'manifeste : identifiant invalide');

  console.log('5. Dossier installé (verifyDir) et chemins');
  const dir = path.join(tmp, 'installed', 'demo-ext');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), ok.manifestBytes); fs.writeFileSync(path.join(dir, 'signature.json'), ok.signatureBytes);
  for (const [p, b] of Object.entries(ok.files)) { fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true }); fs.writeFileSync(path.join(dir, p), b); }
  check('dossier installé : signature et empreintes valides', V.verifyDir(dir, { signed: true, keys: KEYS }).ok);
  fs.appendFileSync(path.join(dir, 'dep.js'), '//');
  check('fichier modifié après installation : refusé', /empreinte différente \(dep\.js\)/.test(V.verifyDir(dir, { signed: true, keys: KEYS }).reason));
  fs.writeFileSync(path.join(dir, 'dep.js'), ok.files['dep.js']);
  fs.rmSync(path.join(dir, 'signature.json'));
  check('signature retirée : refusé (installée) ; accepté sans signature seulement pour une intégrée', V.verifyDir(dir, { signed: true, keys: KEYS }).reason === 'signature absente' && V.verifyDir(dir, { signed: false, builtin: true }).ok);
  const ren = path.join(tmp, 'installed', 'autre-nom'); fs.renameSync(dir, ren);
  check('dossier et identifiant différents : refusé', V.verifyDir(ren, { signed: false, builtin: true }).reason === 'dossier et identifiant différents');
  check('fileIn : jamais hors du dossier', V.fileIn(ren, 'icons/a.svg') === path.join(ren, 'icons', 'a.svg') && V.fileIn(ren, '../x.js') === null && V.fileIn(ren, 'a/../../x.js') === null);

  console.log('6. Scripts : clés hors du dépôt, support absent');
  const absent = 'QRSTUVWXYZ'.split('').map((l) => l + ':\\').find((d) => !fs.existsSync(d));
  const kOut = path.join(tmp, 'keys', 'orical-test.pem');
  check('keygen : chemin dans le dépôt refusé', /JAMAIS être dans le dépôt/.test(Keygen.keygen({ out: path.join(root, 'cle.pem'), keyId: 'orical-test' }).message));
  check(`keygen : support absent (${absent}) → code 2, message clair`, (() => { const x = Keygen.keygen({ out: absent + 'OricalPDF-keys\\k.pem', keyId: 'orical-test' }); return x.code === 2 && /Support absent/.test(x.message); })());
  check('keygen : dossier absent → code 2', /Dossier de la clé introuvable/.test(Keygen.keygen({ out: kOut, keyId: 'orical-test' }).message));
  fs.mkdirSync(path.dirname(kOut));
  const kg = Keygen.keygen({ out: kOut, keyId: 'orical-test' });
  check('keygen : clé privée PEM écrite, ligne publique à copier', kg.code === 0 && /BEGIN PRIVATE KEY/.test(fs.readFileSync(kOut, 'utf8')) && kg.message.includes(`'orical-test': '${kg.spki}'`), kg.message);
  check('keygen : jamais d\'écrasement', /existe déjà/.test(Keygen.keygen({ out: kOut, keyId: 'orical-test' }).message));
  check('keygen : identifiant de clé invalide', Keygen.keygen({ out: kOut + '2', keyId: 'Orical 2026' }).code === 2);
  const m1 = Pack.main({ src, key: kOut, keyId: 'orical-test', out: path.join(tmp, 'dist3') });
  check('ext-pack (ligne de commande) : clé lue hors du dépôt, paquet écrit et vérifié', m1.code === 0 && /relu et vérifié/.test(m1.message), m1.message);
  check('ext-pack : paquet vérifiable avec la clé publique affichée par keygen', read(fs.readFileSync(path.join(tmp, 'dist3', 'demo-ext-1.2.0.oricalext')), { keys: { 'orical-test': kg.spki } }).ok);
  check('ext-pack : clé dans le dépôt refusée', /JAMAIS être dans le dépôt/.test(Pack.main({ src, key: path.join(root, 'package.json'), keyId: 'orical-test' }).message));
  check(`ext-pack : support absent (${absent}) → code 2`, (() => { const x = Pack.main({ src, key: absent + 'OricalPDF-keys\\k.pem', keyId: 'orical-test' }); return x.code === 2 && /Support absent/.test(x.message); })());
  check('.gitignore : *.oricalext, *.pem, *.key, dist-ext/', ['*.oricalext', '*.pem', '*.key', 'dist-ext/'].every((p) => fs.readFileSync(path.join(root, '.gitignore'), 'utf8').split(/\r?\n/).includes(p)));
  check('src/ext-keys.js : aucune clé privée', !/PRIVATE KEY/.test(fs.readFileSync(path.join(root, 'src', 'ext-keys.js'), 'utf8')));

  console.log('7. Droits d\'usage (Entitlements.has)');
  check('gratuite (null) : oui ; payante sans module de licence : non', Entitlements.has(null, {}) && !Entitlements.has('ia.local', {}) && !Entitlements.has('metier.exemple', {}));
  const ud = path.join(tmp, 'ud');
  fs.mkdirSync(ud);
  const env = { ORICALPDF_USER_DATA: ud, ORICALPDF_TEST_ENTITLEMENTS: 'ia.local' };
  check('surcharge de test ignorée sans le témoin .oricalpdf-test', !Entitlements.has('ia.local', env));
  fs.writeFileSync(path.join(ud, '.oricalpdf-test'), '');
  check('surcharge de test avec le témoin : seulement les droits listés', Entitlements.has('ia.local', env) && !Entitlements.has('metier.exemple', env) && Entitlements.has(null, env));
} catch (e) {
  check('exécution sans exception', false, String(e && e.stack || e));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(`\n${passed} ok, ${failures.length} échec(s)`);
if (failures.length) process.exit(1);
console.log('OK : empaquetage et vérification des extensions.');
