// Extensions signées : lecture et vérification d'un paquet .oricalext et d'un dossier d'extension (processus principal ET scripts/ext-pack.js :
// le MÊME code vérifie à l'installation et après l'empaquetage). Aucun code d'extension n'est exécuté ici. Voir docs/EXTENSIONS.md § 1.
// Conteneur ZIP lu par fflate (MIT, sans dépendance, copié dans vendor/fflate par scripts/copy-vendor.js) ; signature Ed25519 native (crypto).
// keys : { keyId: clé publique SPKI DER en base64 }.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const M = require('./src/ext-manifest.js');
const fflate = require('./vendor/fflate/index.cjs');

const FULL = 0xffffffff; // taille 32 bits saturée : zip64 sans fin de répertoire zip64 (fflate ne lit pas la vraie taille) → refus
const MAX_ARCHIVE = M.LIMITS.totalBytes + 16 * 1024 * 1024;
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const fail = (reason) => ({ ok: false, reason });

function publicKey(b64) {
  try { return crypto.createPublicKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'spki' }); } catch { return null; }
}

// Signature Ed25519 des octets EXACTS de manifest.json. sigText : contenu de signature.json.
function verifySignature(manifestBytes, sigText, keys) {
  let s;
  try { s = JSON.parse(Buffer.from(sigText).toString('utf8')); } catch { return fail('signature illisible'); }
  if (!s || s.alg !== 'Ed25519' || typeof s.keyId !== 'string' || typeof s.sig !== 'string') return fail('signature : format inconnu');
  if (!keys || !Object.prototype.hasOwnProperty.call(keys, s.keyId)) return fail('signature : clé inconnue');
  const sig = Buffer.from(s.sig, 'base64');
  const key = publicKey(keys[s.keyId]);
  if (sig.length !== 64 || !key || key.asymmetricKeyType !== 'ed25519') return fail('signature : clé ou signature invalide');
  let ok = false;
  try { ok = crypto.verify(null, Buffer.from(manifestBytes), key, sig); } catch { ok = false; }
  return ok ? { ok: true, keyId: s.keyId } : fail('signature invalide');
}

function parseManifest(bytes, ctx) {
  let m;
  try { m = JSON.parse(Buffer.from(bytes).toString('utf8').replace(/^﻿/, '')); } catch { return fail('manifeste : JSON invalide'); }
  return M.validate(m, ctx);
}

// Paquet .oricalext (octets) → { ok, manifest, manifestBytes, signatureBytes, files: { chemin: Buffer } } ou { ok: false, reason }.
// opts : { keys, appVersion, reservedIds (identifiants des extensions intégrées) }. Ordre : répertoire (noms, tailles) → manifeste et signature
// → signature → manifeste → compatibilité → ensemble exact des fichiers → décompression → empreintes. Rien n'est écrit sur le disque.
function readPackage(buf, opts = {}) {
  if (!buf || buf.length < 22) return fail('paquet vide ou tronqué');
  if (buf.length > MAX_ARCHIVE) return fail('paquet trop gros');
  const data = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const entries = [];
  let bad = null, total = 0;
  const lower = new Set();
  const scan = (f) => {
    if (bad) return false;
    const name = f.name;
    const isMeta = M.RESERVED.includes(name);
    if (!isMeta && !M.validPath(name)) bad = `nom de fichier refusé dans le paquet (${String(name).slice(0, 60)})`;
    else if (lower.has(name.toLowerCase())) bad = `fichier en double dans le paquet (${name.slice(0, 60)})`;
    else if (f.originalSize === FULL || f.size === FULL) bad = 'paquet zip64 non pris en charge';
    else if (f.originalSize > (isMeta ? M.LIMITS.metaBytes : M.LIMITS.fileBytes)) bad = `fichier trop gros (${name.slice(0, 60)})`;
    else if ((total += f.originalSize) > M.LIMITS.totalBytes) bad = 'contenu décompressé trop gros';
    else if (entries.length >= M.LIMITS.files + 2) bad = 'trop de fichiers';
    else if (f.compression !== 0 && f.compression !== 8) bad = 'compression non prise en charge';
    lower.add(String(name).toLowerCase());
    entries.push({ name, size: f.originalSize });
    return false; // premier passage : rien n'est décompressé
  };
  try { fflate.unzipSync(data, { filter: scan }); } catch { return fail('paquet illisible (ZIP invalide)'); }
  if (bad) return fail(bad);
  let meta;
  try { meta = fflate.unzipSync(data, { filter: (f) => M.RESERVED.includes(f.name) }); } catch { return fail('paquet illisible (ZIP invalide)'); }
  if (!meta['manifest.json']) return fail('manifeste absent');
  if (!meta['signature.json']) return fail('paquet non signé');
  const sig = verifySignature(meta['manifest.json'], meta['signature.json'], opts.keys);
  if (!sig.ok) return sig;
  const v = parseManifest(meta['manifest.json'], { builtin: false });
  if (!v.ok) return v;
  const m = v.manifest;
  if ((opts.reservedIds || []).includes(m.id)) return fail('identifiant réservé à une extension intégrée');
  if (opts.appVersion) { const c = M.compat(m, opts.appVersion); if (c) return fail(c); }
  const listed = Object.keys(m.files);
  const inZip = entries.map((e) => e.name).filter((n) => !M.RESERVED.includes(n));
  if (inZip.length !== listed.length || inZip.some((n) => !(n in m.files))) return fail('fichiers du paquet différents de la liste signée');
  let all;
  try { all = fflate.unzipSync(data, { filter: (f) => !M.RESERVED.includes(f.name) }); } catch { return fail('paquet illisible (décompression)'); }
  const files = {};
  for (const p of listed) {
    if (!all[p] || sha256(all[p]) !== m.files[p]) return fail(`empreinte différente (${p.slice(0, 60)})`);
    files[p] = Buffer.from(all[p]);
  }
  return { ok: true, manifest: m, keyId: sig.keyId, manifestBytes: Buffer.from(meta['manifest.json']), signatureBytes: Buffer.from(meta['signature.json']), files };
}

// Chemin disque d'un fichier listé, jamais hors du dossier (validPath déjà exigé ; contrôle de préfixe en plus).
function fileIn(dir, p) {
  if (!M.validPath(p)) return null;
  const root = path.resolve(dir);
  const f = path.resolve(root, ...p.split('/'));
  return f.startsWith(root + path.sep) ? f : null;
}

// Dossier d'extension (installée : signée ; intégrée : confiance par l'emplacement, sans signature) → { ok, manifest } ou { ok: false, reason }.
// opts : { signed, keys, builtin, hashes (recalculer les empreintes de tous les fichiers ; défaut true) }.
function verifyDir(dir, opts = {}) {
  let mb, sb = null;
  try { mb = fs.readFileSync(path.join(dir, 'manifest.json')); } catch { return fail('manifeste absent'); }
  if (mb.length > M.LIMITS.metaBytes) return fail('manifeste trop gros');
  if (opts.signed) {
    try { sb = fs.readFileSync(path.join(dir, 'signature.json')); } catch { return fail('signature absente'); }
    const s = verifySignature(mb, sb, opts.keys);
    if (!s.ok) return s;
  }
  const v = parseManifest(mb, { builtin: !!opts.builtin });
  if (!v.ok) return v;
  const m = v.manifest;
  if (path.basename(dir) !== m.id) return fail('dossier et identifiant différents');
  for (const p of Object.keys(m.files)) {
    const f = fileIn(dir, p);
    if (!f) return fail(`chemin refusé (${p.slice(0, 60)})`);
    let b;
    try { b = fs.readFileSync(f); } catch { return fail(`fichier absent (${p.slice(0, 60)})`); }
    if (opts.hashes !== false && sha256(b) !== m.files[p]) return fail(`empreinte différente (${p.slice(0, 60)})`);
  }
  return { ok: true, manifest: m };
}

module.exports = { readPackage, verifyDir, verifySignature, parseManifest, fileIn, sha256, publicKey, MAX_ARCHIVE };
