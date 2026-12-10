// Extensions signées : empaquette et signe une extension (.oricalext). Voir docs/EXTENSIONS.md § 1 et § 6.
// Source : dossier contenant manifest.json SANS « files » (calculé ici : tous les fichiers du dossier, hors manifest.json / signature.json et
// fichiers ou dossiers commençant par « . ») ; empreintes SHA-256 ; manifeste signé (Ed25519, octets exacts) ; ZIP DÉTERMINISTE (ordre trié,
// dates fixes) ; puis le paquet est RELU par ext-verify.readPackage, le MÊME code que l'application. Clé privée lue HORS du dépôt (chemin en
// argument ; support absent = code 2). Pas de zip64 : les paquets plus gros que les limites v1 sont refusés (gros paquets : voir § 1).
// Usage : node scripts/ext-pack.js <dossier source> --key <clé privée PEM> --key-id <identifiant> [--out <dossier, défaut dist-ext>]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const M = require('../src/ext-manifest.js');
const V = require('../ext-verify.js');
const fflate = require('../vendor/fflate/index.cjs');
const { keyPathError, KEY_ID, ROOT } = require('./ext-keygen.js');

const MTIME = new Date(2000, 0, 1, 0, 0, 0); // dates fixes : même source = mêmes octets

function walk(dir, base = '') {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (e.name.startsWith('.')) continue;
    const rel = base ? base + '/' + e.name : e.name;
    if (e.isDirectory()) out.push(...walk(path.join(dir, e.name), rel));
    else if (e.isFile() && !(base === '' && M.RESERVED.includes(e.name))) out.push(rel);
  }
  return out;
}

// { src, key (KeyObject privée Ed25519), keyId, outDir } → { ok, file, manifest, bytes } ou { ok: false, reason }
function pack({ src, key, keyId, outDir }) {
  if (!KEY_ID.test(keyId || '')) return { ok: false, reason: 'identifiant de clé invalide' };
  if (!key || key.asymmetricKeyType !== 'ed25519' || key.type !== 'private') return { ok: false, reason: 'clé privée Ed25519 attendue' };
  let base;
  try { base = JSON.parse(fs.readFileSync(path.join(src, 'manifest.json'), 'utf8')); } catch { return { ok: false, reason: 'manifest.json absent ou invalide dans la source' }; }
  if (base.legacy !== undefined) return { ok: false, reason: '« legacy » réservé aux extensions intégrées (jamais empaquetées)' };
  const names = walk(src);
  const bad = names.find((p) => !M.validPath(p));
  if (bad) return { ok: false, reason: `nom de fichier refusé : ${bad}` };
  const files = {};
  const data = {};
  for (const p of names) { data[p] = fs.readFileSync(path.join(src, ...p.split('/'))); files[p] = V.sha256(data[p]); }
  const m = Object.assign({}, base, { files });
  const v = M.validate(m, { builtin: false });
  if (!v.ok) return { ok: false, reason: v.reason };
  const manifestBytes = Buffer.from(JSON.stringify(m, null, 2) + '\n', 'utf8');
  const sig = crypto.sign(null, manifestBytes, key);
  const pub = crypto.createPublicKey(key).export({ type: 'spki', format: 'der' }).toString('base64');
  const signatureBytes = Buffer.from(JSON.stringify({ alg: 'Ed25519', keyId, sig: sig.toString('base64') }, null, 2) + '\n', 'utf8');
  const entries = { 'manifest.json': [manifestBytes, { level: 9 }], 'signature.json': [signatureBytes, { level: 0 }] };
  for (const p of names) entries[p] = [data[p], { level: 9 }];
  let zip;
  try { zip = Buffer.from(fflate.zipSync(entries, { mtime: MTIME })); } catch (e) { return { ok: false, reason: 'ZIP : ' + e.message }; }
  const back = V.readPackage(zip, { keys: { [keyId]: pub }, appVersion: m.minAppVersion });
  if (!back.ok) return { ok: false, reason: 'relecture du paquet refusée : ' + back.reason };
  const out = path.join(outDir || path.join(ROOT, 'dist-ext'), `${m.id}-${m.version}.oricalext`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, zip);
  return { ok: true, file: out, manifest: m, bytes: zip.length };
}

function args(argv) {
  const o = { src: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--key') o.key = argv[++i];
    else if (argv[i] === '--key-id') o.keyId = argv[++i];
    else if (argv[i] === '--out') o.out = argv[++i];
    else o.src = argv[i];
  }
  return o;
}

function main(o) {
  if (!o.src || !fs.existsSync(path.join(o.src, 'manifest.json'))) return { code: 2, message: 'Dossier source sans manifest.json.' };
  const e = keyPathError(o.key, { mustExist: true });
  if (e) return { code: 2, message: e };
  let key;
  try { key = crypto.createPrivateKey(fs.readFileSync(o.key)); } catch { return { code: 2, message: 'Clé privée illisible.' }; }
  const r = pack({ src: o.src, key, keyId: o.keyId, outDir: o.out });
  if (!r.ok) return { code: 2, message: 'Refusé : ' + r.reason + '.' };
  return { code: 0, message: `Écrit : ${r.file} (${r.manifest.id} ${r.manifest.version}, ${Object.keys(r.manifest.files).length} fichier(s), ${r.bytes} octets ; relu et vérifié).` };
}

if (require.main === module) {
  const r = main(args(process.argv.slice(2)));
  (r.code ? console.error : console.log)(r.message);
  process.exit(r.code);
}

module.exports = { pack, main, args, walk, MTIME };
