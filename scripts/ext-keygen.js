// Extensions signées : crée une paire de clés Ed25519 de production. La clé PRIVÉE (PKCS#8, PEM) est écrite dans un fichier HORS du dépôt
// (support amovible chiffré, avec une copie de secours séparée ; voir docs/EXTENSIONS.md § 6) ; la clé PUBLIQUE est affichée, à ajouter
// dans src/ext-keys.js. Refus (code 2) : chemin dans le dépôt, dossier ou support absent, fichier déjà existant (jamais d'écrasement).
// Usage : node scripts/ext-keygen.js --out <fichier hors dépôt> --key-id <identifiant, ex. orical-2026>
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const KEY_ID = /^[a-z0-9-]{1,40}$/;

const inRepo = (p) => { const r = path.resolve(p).toLowerCase(), root = ROOT.toLowerCase(); return r === root || r.startsWith(root + path.sep); };

// Contrôles communs aux deux scripts : null si le chemin est utilisable, sinon le message
function keyPathError(p, { mustExist }) {
  if (typeof p !== 'string' || !p) return 'Chemin de la clé manquant.';
  if (inRepo(p)) return 'Refusé : la clé ne doit JAMAIS être dans le dépôt.';
  const root = path.parse(path.resolve(p)).root;
  if (!fs.existsSync(root)) return `Support absent : ${root} (clé amovible branchée et déverrouillée ?).`;
  if (!fs.existsSync(path.dirname(path.resolve(p)))) return `Dossier de la clé introuvable : ${path.dirname(path.resolve(p))}.`;
  if (mustExist && !fs.existsSync(p)) return `Clé introuvable : ${p}.`;
  if (!mustExist && fs.existsSync(p)) return `Refusé : ${p} existe déjà (jamais d'écrasement).`;
  return null;
}

function args(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out') o.out = argv[++i];
    else if (argv[i] === '--key-id') o.keyId = argv[++i];
  }
  return o;
}

function keygen({ out, keyId }) {
  if (!KEY_ID.test(keyId || '')) return { code: 2, message: 'Identifiant de clé invalide (--key-id, [a-z0-9-]).' };
  const e = keyPathError(out, { mustExist: false });
  if (e) return { code: 2, message: e };
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(out, privateKey.export({ type: 'pkcs8', format: 'pem' }), { flag: 'wx', mode: 0o600 });
  const spki = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  return { code: 0, keyId, spki, message: `Clé privée écrite : ${out} (faire la copie de secours séparée).\nLigne à ajouter dans src/ext-keys.js :\n  '${keyId}': '${spki}',` };
}

if (require.main === module) {
  const r = keygen(args(process.argv.slice(2)));
  (r.code ? console.error : console.log)(r.message);
  process.exit(r.code);
}

module.exports = { keygen, keyPathError, inRepo, args, KEY_ID, ROOT };
