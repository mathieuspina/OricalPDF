// Publication (logique, sans réseau ni binaire) : empreintes SHA-256 (format sha256sum, valeurs connues), notes de version extraites du
// CHANGELOG, CHANGELOG à jour pour la version de package.json, RELEASING.md complet, aucun binaire suivi par git, aucun nom réel connu.
// Usage : node test/test-release.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { sha256, writeSums, releaseFiles } = require('../scripts/checksums.js');
const { section, notes } = require('../scripts/release-notes.js');

const failures = [];
let passed = 0;
const check = (name, cond, detail) => { if (cond) { passed++; console.log('  ok   ', name); } else { failures.push(name); console.log('  ECHEC', name, detail !== undefined ? '→ ' + JSON.stringify(detail) : ''); } };
const root = path.join(__dirname, '..');
const version = require('../package.json').version;

// 1. Empreintes
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oricalpdf-release-'));
fs.writeFileSync(path.join(tmp, 'a.exe'), 'abc');
fs.writeFileSync(path.join(tmp, 'b.exe'), Buffer.alloc(3 << 20, 7)); // > 1 Mo : lecture par blocs
check('SHA-256 de « abc » (valeur de référence)', sha256(path.join(tmp, 'a.exe')) === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
const txt = writeSums(tmp, ['a.exe', 'b.exe']);
const lines = fs.readFileSync(path.join(tmp, 'SHA256SUMS.txt'), 'utf8').trim().split('\n');
check('SHA256SUMS.txt : une ligne « empreinte  nom » par fichier', lines.length === 2 && lines.every((l) => /^[0-9a-f]{64} {2}\S+\.exe$/.test(l)) && txt.endsWith('\n'), lines);
check('gros fichier lu par blocs = même empreinte que d\'un coup', lines[1].startsWith(require('crypto').createHash('sha256').update(fs.readFileSync(path.join(tmp, 'b.exe'))).digest('hex')));
check('fichiers de la Release : installeur et portable de la version', JSON.stringify(releaseFiles('1.2.3')) === JSON.stringify(['OricalPDF-Setup-1.2.3.exe', 'OricalPDF-Portable-1.2.3.exe']));
fs.rmSync(tmp, { recursive: true, force: true });

// 2. CHANGELOG et notes de version
const cl = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
check(`CHANGELOG : section de la version courante (${version})`, !!section(cl, version));
check('CHANGELOG : de 0.1.0 à la version courante, sans trou dans les versions publiées du dépôt', ['0.1.0', '0.2.0', '0.3.0', '0.4.0', '0.5.0', '0.6.0', '0.7.0', '0.8.0', '0.9.0', '0.10.0', '0.11.0', '0.12.0', '0.12.1', '0.12.2'].every((v) => !!section(cl, v)));
const n = notes(cl, version);
check('notes de version : section + installation + vérification des empreintes', n && n.includes(section(cl, version)) && n.includes(`OricalPDF-Setup-${version}.exe`) && n.includes('SHA256SUMS.txt') && n.includes('Get-FileHash'));
check('notes : version inconnue → null', notes(cl, '99.0.0') === null);

// 3. RELEASING.md
const rel = fs.readFileSync(path.join(root, 'RELEASING.md'), 'utf8');
const steps = ['npm version', 'npm test', 'npm run test:ui', 'npm run licences', 'npm run dist', 'npm run test:packaged', 'npm run test:update', 'npm run checksums', 'npm run release-notes', 'git tag -a', 'gh release create', '--draft', 'Mettre à jour un poste'];
check('RELEASING.md : toutes les étapes', steps.every((s) => rel.includes(s)), steps.filter((s) => !rel.includes(s)));
const pkg = require('../package.json');
check('package.json : scripts checksums, release-notes, test:update', ['checksums', 'release-notes', 'test:update'].every((s) => pkg.scripts[s]));

// 5. Licences tierces (À propos) : empaquetée = resources/THIRD_PARTY_LICENSES.txt, développement = racine du projet
{
  const AppInfo = require('../app-info.js');
  const dev = fs.mkdtempSync(path.join(os.tmpdir(), 'oricalpdf-lic-dev-'));
  const res = fs.mkdtempSync(path.join(os.tmpdir(), 'oricalpdf-lic-res-'));
  const asarDir = path.join(res, 'app.asar'); // dossier de l'application empaquetée : sans fichier de licences
  fs.mkdirSync(asarDir);
  fs.writeFileSync(path.join(res, 'THIRD_PARTY_LICENSES.txt'), 'licences empaquetées');
  fs.writeFileSync(path.join(dev, 'THIRD_PARTY_LICENSES'), 'licences du projet');
  check('licences : application empaquetée → resources/THIRD_PARTY_LICENSES.txt', AppInfo.readLicenses(asarDir, res) === 'licences empaquetées');
  check('licences : développement → THIRD_PARTY_LICENSES du projet', AppInfo.readLicenses(dev, null) === 'licences du projet');
  check('licences : aucun fichier → message « introuvable »', AppInfo.readLicenses(asarDir, null) === AppInfo.LICENSES_MISSING);
  const about = AppInfo.about({ getVersion: () => version }, asarDir, res);
  check('about() lit les licences depuis resources', about.licenses === 'licences empaquetées');
  check('main.js passe process.resourcesPath à about() quand l\'application est empaquetée', fs.readFileSync(path.join(root, 'main.js'), 'utf8').includes('AppInfo.about(app, __dirname, app.isPackaged ? process.resourcesPath : null)'));
  check('package.json : THIRD_PARTY_LICENSES livré en extraResources sous le nom THIRD_PARTY_LICENSES.txt', (require('../package.json').build.extraResources || []).some((e) => e.from === 'THIRD_PARTY_LICENSES' && e.to === 'THIRD_PARTY_LICENSES.txt'));
  check('test:packaged lance test-about-ui sur l\'application dépaquetée et installée', fs.readFileSync(path.join(root, 'scripts', 'test-packaged.js'), 'utf8').split("'test-about-ui.js'").length - 1 >= 2);
  check('test:packaged lance test-update-ui (serveur local) et test-quit sur l\'application dépaquetée et installée',
    ['test-update-ui.js', 'test-quit.js'].every((t) => fs.readFileSync(path.join(root, 'scripts', 'test-packaged.js'), 'utf8').split(`'${t}'`).length - 1 >= 2));
  const real = path.join(root, 'dist', 'win-unpacked', 'resources');
  if (fs.existsSync(real)) check('build : licences lisibles depuis dist/win-unpacked/resources', AppInfo.readLicenses(path.join(real, 'app.asar'), real).length > 1000);
  fs.rmSync(dev, { recursive: true, force: true }); fs.rmSync(res, { recursive: true, force: true });
}

// 3 bis. Fichier de recherche de mise à jour (dist/latest.json) : produit par scripts/make-latest-json.js, validé par le MÊME parse que l'application
{
  const UpdateCheck = require('../src/update-check.js');
  const LJ = require('../scripts/make-latest-json.js');
  check('package.json : script latest-json', pkg.scripts['latest-json'] === 'node scripts/make-latest-json.js');
  const fake = fs.mkdtempSync(path.join(os.tmpdir(), 'oricalpdf-latest-'));
  fs.writeFileSync(path.join(fake, 'package.json'), JSON.stringify({ version: '9.8.7' }));
  const OWNER = 'exemple-org'; // propriétaire FICTIF (le vrai n'est jamais écrit dans le dépôt)
  const r0 = LJ.main(fake, { owner: OWNER });
  check('latest-json : refus (code 2) si l\'installeur de la version est absent', r0.code === 2 && /Installeur absent/.test(r0.message) && !fs.existsSync(path.join(fake, 'dist', 'latest.json')), r0);
  fs.mkdirSync(path.join(fake, 'dist'));
  fs.writeFileSync(path.join(fake, 'dist', 'OricalPDF-Setup-9.8.7.exe'), 'installeur factice');
  const r1 = LJ.main(fake, { owner: OWNER, date: '2026-12-01' });
  const written = r1.code === 0 ? fs.readFileSync(path.join(fake, 'dist', 'latest.json'), 'utf8') : '';
  const p = UpdateCheck.parse(written);
  const GH = `https://github.com/${OWNER}/OricalPDF/releases`;
  const j1 = written ? JSON.parse(written) : {};
  check('latest-json : fichier écrit au format RÉEL (name, version, date, release, setup), accepté par UpdateCheck.parse',
    r1.code === 0 && p.ok && j1.name === 'Orical PDF' && p.info.version === '9.8.7' && p.info.date === '2026-12-01' && p.info.release === GH + '/tag/v9.8.7' &&
    p.info.setup === GH + '/download/v9.8.7/OricalPDF-Setup-9.8.7.exe' && Object.keys(j1).join() === 'name,version,date,release,setup', { r1, j1 });
  check('latest-json : sans version portable ni SHA256SUMS.txt dans dist : champs « portable » / « sha256 » absents, pas de notes', p.ok && p.info.portable === null && p.info.sha256Url === null && p.info.notes.length === 0, p.info);
  fs.writeFileSync(path.join(fake, 'dist', 'OricalPDF-Portable-9.8.7.exe'), 'portable factice');
  fs.writeFileSync(path.join(fake, 'dist', 'SHA256SUMS.txt'), sha256(path.join(fake, 'dist', 'OricalPDF-Setup-9.8.7.exe')) + '  OricalPDF-Setup-9.8.7.exe\n');
  const r2 = LJ.main(fake, { owner: OWNER, date: '2026-12-01' });
  const p2 = UpdateCheck.parse(r2.code === 0 ? fs.readFileSync(path.join(fake, 'dist', 'latest.json'), 'utf8') : '');
  check('latest-json : avec version portable et SHA256SUMS.txt : « portable » et « sha256 » ajoutés (même propriétaire, même version)',
    p2.ok && p2.info.portable === GH + '/download/v9.8.7/OricalPDF-Portable-9.8.7.exe' && p2.info.sha256Url === GH + '/download/v9.8.7/SHA256SUMS.txt', { r2, p2 });
  check('latest-json : refus si le propriétaire est invalide (syntaxe GitHub)', !LJ.build({ owner: 'ex_org', version: '9.8.7', date: '2026-12-01' }).ok && !LJ.build({ owner: 'a'.repeat(40), version: '9.8.7', date: '2026-12-01' }).ok);
  check('latest-json : refus si le résultat est invalide (date incorrecte)', !LJ.build({ owner: OWNER, version: '9.8.7', date: '2026-13-01' }).ok);
  check('latest-json : arguments « --owner <compte> [racine] »', (() => { const a = LJ.args(['--owner', 'x-y', 'C:/r']); return a.owner === 'x-y' && a.root === 'C:/r'; })());
  const src = fs.readFileSync(path.join(root, 'scripts', 'make-latest-json.js'), 'utf8');
  check('latest-json : propriétaire jamais écrit en dur (argument ou gh repo view)', /nameWithOwner/.test(src) && !/github\.com\/[A-Za-z0-9-]+\/OricalPDF/.test(src));
  fs.rmSync(fake, { recursive: true, force: true });
  const rel = fs.readFileSync(path.join(root, 'RELEASING.md'), 'utf8');
  check('RELEASING : latest.json transmis APRÈS la Release et la page de téléchargement, jamais avant ; retrait = republier l\'ancien',
    /npm run latest-json/.test(rel) && /JAMAIS[^.]*latest\.json[^.]*avant/i.test(rel) && /republier l'ancien latest\.json/.test(rel));
  check('RELEASING : format réel décrit (généré depuis la Release GitHub ; release, setup, portable, sha256)', /Release GitHub/.test(rel) && ['"release"', '"setup"', '"portable"', '"sha256"'].every((k) => rel.includes(k)));
}

// 4. Dépôt : aucun binaire suivi, dist/ ignoré
const tracked = spawnSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).stdout.split('\n');
check('git : aucun .exe / .msi / .7z suivi', !tracked.some((f) => /\.(exe|msi|7z|blockmap)$/i.test(f)), tracked.filter((f) => /\.(exe|msi|7z)$/i.test(f)));
check('git : dist/ ignoré', /^dist\/?$/m.test(fs.readFileSync(path.join(root, '.gitignore'), 'utf8')));

console.log(failures.length ? `\n${failures.length} échec(s) / ${passed + failures.length}` : `\nOK : ${passed} vérifications.`);
process.exit(failures.length ? 1 : 0);
