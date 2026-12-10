// Recherche de mise à jour : logique pure (src/update-check.js). Usage : node test/test-update-check.js
const path = require('path');
const U = require(path.join(__dirname, '..', 'src', 'update-check.js'));

const failures = [];
let passed = 0;
const check = (name, cond, detail) => { if (cond) { passed++; console.log('  ok   ', name); } else { failures.push(name); console.log('  ECHEC', name, detail !== undefined ? '→ ' + JSON.stringify(detail) : ''); } };

// Format RÉEL de https://orical.app/orical-pdf/latest.json (généré depuis la Release GitHub). Propriétaire FICTIF : le vrai n'est écrit nulle part.
const OWNER = 'exemple-org';
const GH = (v, owner = OWNER) => {
  const b = `https://github.com/${owner}/OricalPDF/releases`;
  return { release: `${b}/tag/v${v}`, setup: `${b}/download/v${v}/OricalPDF-Setup-${v}.exe`, portable: `${b}/download/v${v}/OricalPDF-Portable-${v}.exe`, sha256: `${b}/download/v${v}/SHA256SUMS.txt` };
};
const real = (v) => Object.assign({ name: 'Orical PDF', version: v, date: '2026-12-03' }, GH(v));
const base = Object.assign(real('1.5.0'), { date: '2026-12-01', notes: ['Nouveautés'] });
const L = GH('1.5.0');
const P = (o) => U.parse(JSON.stringify(Object.assign({}, base, o)));
const reason = (o) => { const r = P(o); return r.ok ? 'accepté' : r.reason; };

console.log('1. Fichier valide');
let r = U.parse(JSON.stringify(base));
check('fichier complet : accepté, champs recopiés', r.ok && r.info.version === '1.5.0' && r.info.date === '2026-12-01' && r.info.release === L.release && r.info.setup === L.setup &&
  r.info.portable === L.portable && r.info.sha256Url === L.sha256 && r.info.notes[0] === 'Nouveautés', r);
const realText = JSON.stringify(real('1.6.0'), null, 2); // forme exacte du fichier réel (sans notes, indenté)
r = U.parse(realText);
check('fichier RÉEL 1.6.0 (propriétaire fictif) : accepté, notes vides', r.ok && r.info.version === '1.6.0' && r.info.date === '2026-12-03' && r.info.notes.length === 0 &&
  r.info.setup === GH('1.6.0').setup && r.info.sha256Url === GH('1.6.0').sha256, r);
check('résultat : exactement { version, date, release, setup, portable, sha256Url, notes }', r.ok && Object.keys(r.info).sort().join() === 'date,notes,portable,release,setup,sha256Url,version', r.ok && Object.keys(r.info));
check('champs inconnus ignorés (absents du résultat)', P({ extra: 1, script: '<b>x</b>', schema: 7, url: 'https://evil.example/' }).ok && !('extra' in P({ extra: 1 }).info) && !('url' in P({ url: 'x' }).info));
check('« name » absent : accepté', (() => { const o = Object.assign({}, base); delete o.name; return U.parse(JSON.stringify(o)).ok; })());
check('« portable » et « sha256 » absents : acceptés (null dans le résultat)', (() => { const o = Object.assign({}, base); delete o.portable; delete o.sha256; const x = U.parse(JSON.stringify(o)); return x.ok && x.info.portable === null && x.info.sha256Url === null; })());
check('« portable » et « sha256 » à null : acceptés comme absents', (() => { const x = P({ portable: null, sha256: null }); return x.ok && x.info.portable === null && x.info.sha256Url === null; })());
check('propriétaire de 39 caractères, chiffres et tirets : accepté', U.parse(JSON.stringify(Object.assign({}, base, GH('1.5.0', 'a1-' + 'b'.repeat(36))))).ok);
check('notes absentes : liste vide', (() => { const o = Object.assign({}, base); delete o.notes; const x = U.parse(JSON.stringify(o)); return x.ok && x.info.notes.length === 0; })());
check('BOM UTF-8 en tête toléré', U.parse('\uFEFF' + JSON.stringify(base)).ok);

console.log('2. Refus');
check('JSON invalide', U.parse('{schema:1').reason === 'JSON invalide');
check('texte vide', !U.parse('').ok);
check('non-texte (Buffer, null)', !U.parse(Buffer.from('{}')).ok && !U.parse(null).ok);
check('tableau au lieu d\'objet', U.parse(JSON.stringify([base])).reason === 'objet attendu');
check('null, nombre, chaîne JSON', ['null', '3', '"x"'].every((t) => !U.parse(t).ok));
check('« name » différent (autre produit, casse, espaces, non textuel) : refusé', ['Orical', 'orical pdf', ' Orical PDF', 'Orical PDF ', 'Autre', '', 1, null].every((n) => reason({ name: n }) === 'nom de produit inattendu'));
check('ancien schéma 1 (schema, url orical.app, empreinte hexadécimale) : refusé (pas d\'adresse de Release)', U.parse(JSON.stringify({ schema: 1, version: '1.5.0', date: '2026-12-01', url: 'https://orical.app/orical-pdf/', sha256: 'a'.repeat(64) })).reason === 'adresse de la page de la version absente');
const big = JSON.stringify(Object.assign({}, base, { pad: 'x'.repeat(U.MAX_BYTES) }));
check('réponse > 64 Ko refusée (avant même l\'analyse)', U.parse(big).reason === 'réponse trop grosse', big.length);
check('64 Ko mesurés en octets (caractères accentués = 2 octets)', U.parse(JSON.stringify(Object.assign({}, base, { pad: 'é'.repeat(33000) }))).reason === 'réponse trop grosse');
for (const v of ['1.4', 'v1.4.0', '1.4.0-beta', '1.4.0.1', ' 1.4.0', '1.4.0 ', '1.a.0', '', '1..0', '-1.4.0', '1.4.0\n', '1234567.0.0']) check(`version refusée : ${JSON.stringify(v)}`, reason({ version: v }) === 'version invalide');
check('version non textuelle (nombre 1.4)', reason({ version: 1.4 }) === 'version invalide');
for (const d of ['2026-13-01', '2026-02-30', '2026-2-1', '01-12-2026', '2026-12-01T00:00', '', 'demain', '1999-12-31']) check(`date refusée : ${JSON.stringify(d)}`, reason({ date: d }) === 'date invalide');
check('29 février d\'une année bissextile accepté', P({ date: '2028-02-29' }).ok);
const P_ = '/' + OWNER + '/OricalPDF/releases';
const badRelease = ['http://github.com' + P_ + '/tag/v1.5.0', 'https://objects.githubusercontent.com' + P_ + '/tag/v1.5.0', 'https://gist.github.com' + P_ + '/tag/v1.5.0',
  'https://www.github.com' + P_ + '/tag/v1.5.0', 'https://api.github.com' + P_ + '/tag/v1.5.0', 'https://raw.githubusercontent.com' + P_ + '/tag/v1.5.0',
  'https://github.com.evil.com' + P_ + '/tag/v1.5.0', 'https://github.com@evil.com' + P_ + '/tag/v1.5.0', 'https://user:pw@github.com' + P_ + '/tag/v1.5.0',
  'https://github.com:8443' + P_ + '/tag/v1.5.0', 'https://github.com:443' + P_ + '/tag/v1.5.0', 'https://GitHub.com' + P_ + '/tag/v1.5.0',
  'https://github.com' + P_ + '/tag/v1.5.0?x=1', 'https://github.com' + P_ + '/tag/v1.5.0?', 'https://github.com' + P_ + '/tag/v1.5.0#x', 'https://github.com' + P_ + '/tag/v1.5.0#',
  'https://github.com' + P_ + '/tag/v1.5.0/', 'https://github.com' + P_ + '/tag/v1.5.1', 'https://github.com' + P_ + '/tag/1.5.0', 'https://github.com' + P_ + '/tag/v1.5.0-beta',
  'https://github.com' + P_ + '/latest', 'https://github.com/' + OWNER + '/OricalPDF2/releases/tag/v1.5.0', 'https://github.com/' + OWNER + '/oricalpdf/releases/tag/v1.5.0',
  'https://github.com/' + 'a'.repeat(40) + '/OricalPDF/releases/tag/v1.5.0', 'https://github.com/ex_org/OricalPDF/releases/tag/v1.5.0', 'https://github.com/ex.org/OricalPDF/releases/tag/v1.5.0',
  'https://github.com/x/../' + OWNER + '/OricalPDF/releases/tag/v1.5.0', 'https://github.com' + P_ + '/tag/%761.5.0', 'https://github.com' + P_ + '\\tag/v1.5.0',
  'https://github.com' + P_ + '/tag/v1.5.0 ', 'https://github.com' + P_ + '/tag/v1.5.0\u0000', 'https://github.com' + P_ + '/tag/v1\u202E.5.0', '//github.com' + P_ + '/tag/v1.5.0',
  'github.com' + P_ + '/tag/v1.5.0', 'javascript:alert(1)', 'file:///C:/x', L.setup, ''];
for (const u of badRelease) check(`page de la version refusée : ${JSON.stringify(u).slice(0, 110)}`, reason({ release: u }) === 'adresse de la page de la version refusée');
check('page de la version non textuelle', reason({ release: [L.release] }) === 'adresse de la page de la version refusée');
const badSetup = [L.setup.replace('Setup-1.5.0', 'Setup-1.5.1'), L.setup.replace('/v1.5.0/', '/v1.5.1/'), L.setup.replace('.exe', '.msi'), L.setup.replace('OricalPDF-Setup', 'Orical-Setup'),
  L.portable, L.release, L.setup + '?download=1', L.setup.replace('https:', 'http:'), L.setup.replace('github.com', 'objects.githubusercontent.com')];
for (const u of badSetup) check(`installeur refusé : …${u.slice(-46)}`, reason({ setup: u }) === 'adresse de l\'installeur refusée');
check('version portable : nom de fichier ≠ version refusé', reason({ portable: L.portable.replace('Portable-1.5.0', 'Portable-1.4.0') }) === 'adresse de la version portable refusée');
check('version portable : installeur à la place refusé', reason({ portable: L.setup }) === 'adresse de la version portable refusée');
check('empreintes : autre fichier ou tag ≠ version refusé', reason({ sha256: L.sha256.replace('SHA256SUMS', 'sha256sums') }) === 'adresse des empreintes SHA-256 refusée' &&
  reason({ sha256: L.sha256.replace('/v1.5.0/', '/v1.5.1/') }) === 'adresse des empreintes SHA-256 refusée' && reason({ sha256: 'a'.repeat(64) }) === 'adresse des empreintes SHA-256 refusée');
check('« release » ou « setup » absent : refusé', reason({ release: undefined }) === 'adresse de la page de la version absente' && reason({ setup: null }) === 'adresse de l\'installeur absente');
const other = GH('1.5.0', 'autre-compte');
for (const k of ['setup', 'portable', 'sha256']) check(`propriétaire différent (${k}) : refusé`, reason({ [k]: other[k] }) === 'propriétaire différent entre les adresses');
check('propriétaire différent seulement par la casse : refusé', reason({ setup: GH('1.5.0', 'Exemple-Org').setup }) === 'propriétaire différent entre les adresses');
check('notes non tableau', reason({ notes: 'texte' }) === 'notes invalides');
check('notes avec un élément non textuel', reason({ notes: ['ok', 3] }) === 'notes invalides');

console.log('3. Notes : nettoyage et troncature');
r = P({ notes: ['a\u0000b\u0007c\u001b[31m', 'ligne\r\ncoupée', 'x\u202Eevil\u202C', '   ', '\u0085'] });
check('caractères de contrôle et de direction retirés, lignes vides écartées', r.ok && r.info.notes.length === 3 && r.info.notes.every((n) => !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e]/.test(n)), r.info && r.info.notes);
check('texte HTML gardé tel quel (affiché en texte, jamais interprété)', P({ notes: ['<img src=x onerror=alert(1)>'] }).info.notes[0] === '<img src=x onerror=alert(1)>');
r = P({ notes: Array.from({ length: 30 }, (_, i) => 'n' + i) });
check('plus de 20 lignes : les 20 premières', r.info.notes.length === 20 && r.info.notes[19] === 'n19');
r = P({ notes: ['é'.repeat(500)] });
check('ligne de plus de 200 caractères : tronquée à 200 avec « … »', r.info.notes[0].length === 200 && r.info.notes[0].endsWith('…'), r.info.notes[0].length);

console.log('4. Versions');
const cmp = U.compareVersions;
check('1.10.0 > 1.9.9', cmp('1.10.0', '1.9.9') === 1);
check('1.4.0 = 1.4.0, 1.4.0 < 1.4.1, 2.0.0 > 1.99.99', cmp('1.4.0', '1.4.0') === 0 && cmp('1.4.0', '1.4.1') === -1 && cmp('2.0.0', '1.99.99') === 1);
check('version invalide : null', cmp('1.4', '1.4.0') === null && cmp('v1.4.0', '1.4.0') === null && cmp('1.4.0-beta', '1.4.0') === null);
check('isNewer : strictement plus récente seulement', U.isNewer('1.4.1', '1.4.0') && !U.isNewer('1.4.0', '1.4.0') && !U.isNewer('1.3.9', '1.4.0') && !U.isNewer('1.5', '1.4.0'));
const info = P({ version: '1.5.0' }).info;
check('offer : plus récente et non ignorée', U.offer(info, '1.4.0', null) && !U.offer(info, '1.4.0', '1.5.0') && !U.offer(info, '1.5.0', null) && !U.offer(info, '1.6.0', null) && !U.offer(null, '1.4.0', null));
const r160 = U.parse(realText).info, r161 = U.parse(JSON.stringify(real('1.6.1'))).info;
check('fichier réel 1.6.0, version installée 1.6.0 : « à jour » (rien proposé)', !U.isNewer(r160.version, '1.6.0') && !U.offer(r160, '1.6.0', null));
check('fichier réel 1.6.1, version installée 1.6.0 : proposée', U.isNewer(r161.version, '1.6.0') && U.offer(r161, '1.6.0', null));
check('ignored : seulement la version ignorée exacte', U.ignored(info, '1.5.0') && !U.ignored(info, '1.5.1') && !U.ignored(info, null));

console.log('5. Une fois par jour');
const now = Date.UTC(2026, 10, 24, 12);
check('jamais recherché : oui', U.shouldCheck(now, null) && U.shouldCheck(now, undefined) && U.shouldCheck(now, 'x') && U.shouldCheck(now, NaN));
check('il y a 23 h 59 : non ; il y a 24 h : oui', !U.shouldCheck(now, now - U.DAY + 60000) && U.shouldCheck(now, now - U.DAY));
check('horloge qui recule (dernière recherche dans le futur) : oui', U.shouldCheck(now, now + 3600000));

console.log('6. Adresse fixe et stratégie');
check('adresse fixe : https://orical.app/orical-pdf/latest.json, acceptée par safeUrl', U.URL === 'https://orical.app/orical-pdf/latest.json' && U.safeUrl(U.URL) === U.URL);
check('safeReleaseUrl : adresse valide rendue telle quelle ; type ou version inconnus → null', U.safeReleaseUrl(L.setup, '1.5.0', 'setup') === L.setup &&
  U.safeReleaseUrl(L.setup, '1.5.0', 'autre') === null && U.safeReleaseUrl(L.setup, '1.5', 'setup') === null && U.safeReleaseUrl(L.setup, '1.5.0', 'release') === null);
check('safeUrl (orical.app) conservé : github.com refusé', U.safeUrl(L.release) === null && U.safeUrl('https://www.orical.app/orical-pdf/') === 'https://www.orical.app/orical-pdf/');
check('downloadKind : installée → installeur ; portable → version portable, ou page de la version si absente', U.downloadKind(r160, false) === 'setup' &&
  U.downloadKind(r160, true) === 'portable' && U.downloadKind(Object.assign({}, r160, { portable: null }), true) === 'release');
check('stratégie : DisableUpdateCheck REG_DWORD 0x1 → désactivée', U.policyDisabled('\r\nHKEY_CURRENT_USER\\Software\\Policies\\Orical\\OricalPDF\r\n    DisableUpdateCheck    REG_DWORD    0x1\r\n'));
check('stratégie : 0x0, absente, texte vide, autre type → autorisée', !U.policyDisabled('    DisableUpdateCheck    REG_DWORD    0x0') && !U.policyDisabled('') && !U.policyDisabled(null) &&
  !U.policyDisabled('ERREUR : le système n\'a pas trouvé la clé') && !U.policyDisabled('    DisableUpdateCheck    REG_SZ    1'));

console.log(`\n${passed} ok, ${failures.length} échec(s)`);
if (failures.length) process.exit(1);
console.log('OK : recherche de mise à jour (logique).');
