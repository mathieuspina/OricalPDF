// Fichier de recherche de mise à jour : écrit dist/latest.json dans le format RÉEL servi par https://orical.app/orical-pdf/latest.json (généré
// en production par le site depuis la dernière Release GitHub publiée ; ce script sert aux tests locaux et de secours) :
//   {"name":"Orical PDF","version","date","release","setup","portable"?,"sha256"?} (adresses github.com de la Release, voir src/update-check.js)
// Version = package.json, date du jour ; "portable" / "sha256" seulement si dist/OricalPDF-Portable-<version>.exe / dist/SHA256SUMS.txt existent.
// Propriétaire du dépôt : argument --owner <compte>, sinon `gh repo view --json nameWithOwner` (JAMAIS écrit en dur dans le dépôt).
// Le résultat est validé par le MÊME UpdateCheck.parse que l'application : échec (code 2) si invalide, si l'installeur est absent ou si le
// propriétaire est introuvable. Ordre de publication : Release publiée AVANT latest.json (voir RELEASING.md § 9).
// Usage : npm run latest-json [-- --owner <compte>] [racine]
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const UpdateCheck = require('../src/update-check.js');

const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Propriétaire lu par gh (dépôt de la racine) : « compte/OricalPDF » → compte ; null si gh manque ou si le dépôt n'est pas OricalPDF
function ghOwner(root) {
  const r = spawnSync('gh', ['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner'], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 30000 });
  const m = r.status === 0 && /^([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]+)\s*$/.exec(r.stdout || '');
  return m && m[2] === UpdateCheck.REPO ? m[1] : null;
}

// { ok, json, info } ou { ok: false, reason }
function build({ owner, version, date, portable = true, sha256 = true }) {
  const base = `https://github.com/${owner}/${UpdateCheck.REPO}/releases`;
  const draft = { name: UpdateCheck.PRODUCT, version, date, release: `${base}/tag/v${version}`, setup: `${base}/download/v${version}/OricalPDF-Setup-${version}.exe` };
  if (portable) draft.portable = `${base}/download/v${version}/OricalPDF-Portable-${version}.exe`;
  if (sha256) draft.sha256 = `${base}/download/v${version}/SHA256SUMS.txt`;
  const json = JSON.stringify(draft, null, 2) + '\n';
  const p = UpdateCheck.parse(json);
  if (!p.ok) return { ok: false, reason: 'fichier refusé par UpdateCheck.parse : ' + p.reason };
  if (p.info.version !== version || p.info.setup !== draft.setup) return { ok: false, reason: 'relecture incohérente' };
  return { ok: true, json, info: p.info };
}

function main(root = path.join(__dirname, '..'), opts = {}) {
  const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  const dist = path.join(root, 'dist');
  if (!fs.existsSync(path.join(dist, `OricalPDF-Setup-${version}.exe`))) return { code: 2, message: `Installeur absent : dist/OricalPDF-Setup-${version}.exe (lancer « npm run dist » d'abord).` };
  const owner = opts.owner || ghOwner(root);
  if (!owner) return { code: 2, message: 'Propriétaire du dépôt introuvable : passer --owner <compte> (ou connecter gh au dépôt OricalPDF).' };
  const r = build({ owner, version, date: opts.date || today(), portable: fs.existsSync(path.join(dist, `OricalPDF-Portable-${version}.exe`)), sha256: fs.existsSync(path.join(dist, 'SHA256SUMS.txt')) });
  if (!r.ok) return { code: 2, message: r.reason };
  fs.writeFileSync(path.join(dist, 'latest.json'), r.json);
  return { code: 0, message: `Écrit : dist/latest.json (version ${version}${r.info.portable ? ', portable' : ''}${r.info.sha256Url ? ', SHA256SUMS.txt' : ''})`, info: r.info };
}

function args(argv) {
  const o = { root: path.join(__dirname, '..'), owner: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--owner') o.owner = argv[++i] || null;
    else o.root = argv[i];
  }
  return o;
}

if (require.main === module) {
  const a = args(process.argv.slice(2));
  const r = main(a.root, { owner: a.owner });
  (r.code ? console.error : console.log)(r.message);
  process.exit(r.code);
}

module.exports = { build, main, args, ghOwner, today };
