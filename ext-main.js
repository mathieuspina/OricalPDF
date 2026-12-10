// Extensions signées : processus principal (découverte, vérification, installation, protocole orical-ext://, IPC). Voir docs/EXTENSIONS.md.
// AUCUNE connexion réseau : installation depuis un fichier local ; le protocole ne sert que des fichiers locaux vérifiés. Aucun code
// d'extension n'est exécuté ici (API v1 = fenêtre seulement).
//   - intégrées : <application>/extensions/<id>/ (dans app.asar), confiance par l'EMPLACEMENT : manifeste et empreintes vérifiés, pas de
//     signature ; toujours actives (non désactivables en v1) ; jamais bloquées par la stratégie ;
//   - installées : <userData>/extensions/<id>/ : signature Ed25519 (src/ext-keys.js ; clé de test seulement en mode test), manifeste,
//     empreintes ; état activé / désactivé dans settings.json (extensions.<id>.enabled) ; réglages propres sous ext.<id> ;
//   - statut : active | disabled | entitlement (droit manquant) | incompatible | invalid | policy (stratégie DisableExtensions) ;
//   - « chargées » = extensions actives au dernier chargement de la fenêtre (ext:loaded) : seules servies par orical-ext:// ; un changement
//     (installation, activation, suppression) prend effet au rechargement de la fenêtre ;
//   - protocole orical-ext://<id>/<chemin> : GET seulement, extension chargée, chemin PRÉSENT dans manifest.files, empreinte recalculée à
//     chaque lecture (fichier modifié après installation = 404), jamais hors du dossier.
// Stratégie d'entreprise : DWORD DisableExtensions = 1 sous HKLM / HKCU\Software\Policies\Orical\OricalPDF → installation refusée,
// extensions installées non chargées (les intégrées restent).
// Tests (mode test seulement : témoin .oricalpdf-test dans ORICALPDF_USER_DATA) : ORICALPDF_TEST_EXT_PUBKEY (« keyId:base64 »),
// ORICALPDF_TEST_ENTITLEMENTS (entitlements.js), ORICALPDF_TEST_POLICY_KEY (HKCU\Software\OricalPDF-Test-…), ORICALPDF_TEST_EXT_BUILTIN
// (dossier des extensions intégrées à la place de celui de l'application).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const M = require('./src/ext-manifest.js');
const V = require('./ext-verify.js');
const Entitlements = require('./entitlements.js');
const PROD_KEYS = require('./src/ext-keys.js');

const SCHEME = 'orical-ext';
const POLICY_KEYS = ['HKLM\\Software\\Policies\\Orical\\OricalPDF', 'HKCU\\Software\\Policies\\Orical\\OricalPDF'];
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8' };
const MAX_SETTINGS = 64 * 1024;

let ctx = null; // { app, electron, readSettings, writeSettings, env, appDir }
let loaded = new Map(); // id → { dir, manifest }
let policyCache = null;
let queue = Promise.resolve(); // installations / suppressions l'une après l'autre

const testMode = (env) => Entitlements.testMode(env);

// Avant « ready » (main.js) : orical-ext est un schéma standard, sûr, avec CORS (la page est en file://, les modules ES sont chargés en CORS)
function registerScheme(protocol) {
  protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, corsEnabled: true } }]);
}

function keyring(env) {
  const keys = Object.assign({}, PROD_KEYS);
  const t = env.ORICALPDF_TEST_EXT_PUBKEY;
  const m = typeof t === 'string' && /^([a-z0-9-]{1,40}):([A-Za-z0-9+/=]{40,200})$/.exec(t);
  if (m && testMode(env)) keys[m[1]] = m[2];
  return keys;
}
function builtinDir(env) {
  const t = env.ORICALPDF_TEST_EXT_BUILTIN;
  if (t && testMode(env) && path.isAbsolute(t)) return t;
  return path.join(ctx.appDir, 'extensions');
}
const userDir = () => path.join(ctx.app.getPath('userData'), 'extensions');
function policyKeys(env) {
  const t = env.ORICALPDF_TEST_POLICY_KEY;
  if (t && testMode(env) && /^HKCU\\Software\\OricalPDF-Test-[A-Za-z0-9-]{1,40}$/.test(t)) return [t];
  return POLICY_KEYS;
}
const regQuery = (key) => new Promise((resolve) => {
  execFile('reg', ['query', key, '/v', 'DisableExtensions'], { timeout: 3000, windowsHide: true }, (_e, stdout) => resolve(String(stdout || '')));
});
async function policyDisabled() {
  if (policyCache && Date.now() - policyCache.t < 60000) return policyCache.v;
  let v = false;
  for (const k of policyKeys(ctx.env)) if (M.policyFlag(await regQuery(k), 'DisableExtensions')) { v = true; break; }
  policyCache = { t: Date.now(), v };
  return v;
}

const settings = () => ctx.readSettings() || {};
const enabledOf = (s, id) => !(s.extensions && s.extensions[id] && s.extensions[id].enabled === false);
const subdirs = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name); } catch { return []; } };

// Toutes les extensions connues, avec leur statut
async function discover() {
  const env = ctx.env, appVersion = ctx.app.getVersion(), s = settings(), policy = await policyDisabled(), keys = keyring(env);
  const out = [];
  const entry = (id, dir, builtin, r) => {
    const m = r.ok ? r.manifest : null;
    const e = { id, dir, builtin, name: m ? m.name : id, version: m ? m.version : null, description: m ? m.description || '' : '', private: m ? m.private : false,
      entitlement: m ? m.entitlement : null, enabled: builtin || enabledOf(s, id), status: 'active', reason: null, manifest: m };
    if (!r.ok) { e.status = 'invalid'; e.reason = r.reason; return e; }
    const c = M.compat(m, appVersion);
    if (c) { e.status = 'incompatible'; e.reason = c; return e; }
    if (!builtin && policy) { e.status = 'policy'; e.reason = 'désactivées par votre administrateur'; return e; }
    if (!Entitlements.has(m.entitlement, env)) { e.status = 'entitlement'; e.reason = 'droit d\'usage manquant'; return e; }
    if (!e.enabled) { e.status = 'disabled'; return e; }
    return e;
  };
  const bdir = builtinDir(env);
  const builtinIds = new Set();
  for (const id of subdirs(bdir)) { builtinIds.add(id); out.push(entry(id, path.join(bdir, id), true, V.verifyDir(path.join(bdir, id), { signed: false, builtin: true }))); }
  for (const id of subdirs(userDir())) {
    const dir = path.join(userDir(), id);
    if (builtinIds.has(id)) { out.push(entry(id, dir, false, { ok: false, reason: 'identifiant réservé à une extension intégrée' })); continue; }
    out.push(entry(id, dir, false, V.verifyDir(dir, { signed: true, keys })));
  }
  return out;
}

const pub = (e) => ({ id: e.id, name: e.name, version: e.version, description: e.description, builtin: e.builtin, private: e.private, entitlement: e.entitlement,
  enabled: e.enabled, status: e.status, reason: e.reason });

// Liste pour l'interface (Réglages > Extensions) ; reload = l'état diffère des extensions chargées dans la fenêtre
async function list() {
  const all = await discover();
  const active = all.filter((e) => e.status === 'active').map((e) => e.id + '@' + e.version).sort().join();
  const now = [...loaded.values()].map((x) => x.manifest.id + '@' + x.manifest.version).sort().join();
  return { extensions: all.map(pub), reload: active !== now, policy: await policyDisabled() };
}

// Chargement de la fenêtre : fige l'ensemble servi par orical-ext:// et le renvoie (entrée, styles, permissions, legacy)
async function refreshLoaded() {
  const all = await discover();
  loaded = new Map(all.filter((e) => e.status === 'active').map((e) => [e.id, { dir: e.dir, manifest: e.manifest }]));
  return [...loaded.values()].map(({ manifest: m }) => ({ id: m.id, name: m.name, version: m.version, apiVersion: m.apiVersion, permissions: m.permissions.slice(),
    legacy: m.legacy || null, builtin: all.find((e) => e.id === m.id).builtin, entry: `${SCHEME}://${m.id}/${m.entry}`, styles: (m.styles || []).map((p) => `${SCHEME}://${m.id}/${p}`) }));
}

const notFound = () => new Response('', { status: 404 });
function serve(req) {
  if (req.method !== 'GET') return notFound();
  let u;
  try { u = new URL(req.url); } catch { return notFound(); }
  const ext = loaded.get(u.hostname);
  if (!ext || u.username || u.password || u.port || u.search) return notFound();
  let p;
  try { p = decodeURIComponent(u.pathname.slice(1)); } catch { return notFound(); }
  if (!Object.prototype.hasOwnProperty.call(ext.manifest.files, p)) return notFound();
  const f = V.fileIn(ext.dir, p);
  if (!f) return notFound();
  let b;
  try { b = fs.readFileSync(f); } catch { return notFound(); }
  if (V.sha256(b) !== ext.manifest.files[p]) { console.warn(`Extension ${ext.manifest.id} : fichier modifié depuis l'installation (${p}), refusé.`); return notFound(); }
  return new Response(b, { status: 200, headers: { 'Content-Type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' } });
}

const rmrf = (p) => { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* */ } };
function cleanup() {
  let names = [];
  try { names = fs.readdirSync(userDir()); } catch { return; }
  for (const n of names) if (/^\.(staging|old)-/.test(n)) rmrf(path.join(userDir(), n));
}
const serial = (fn) => { const p = queue.then(fn, fn); queue = p.catch(() => {}); return p; };

// opts : { allowDowngrade }. Résultat : { ok, id, name, version, reload } | { ok: false, reason } | { ok: false, needConfirm: 'downgrade', installed, version }
function install(file, opts = {}) {
  return serial(async () => {
    if (await policyDisabled()) return { ok: false, reason: 'Installation des extensions désactivée par votre administrateur.' };
    if (typeof file !== 'string' || !path.isAbsolute(file) || !/\.oricalext$/i.test(file)) return { ok: false, reason: 'Fichier d\'extension attendu (.oricalext).' };
    let st;
    try { st = fs.statSync(file); } catch { return { ok: false, reason: 'Fichier introuvable.' }; }
    if (!st.isFile() || st.size > V.MAX_ARCHIVE) return { ok: false, reason: 'Fichier trop gros ou illisible.' };
    const all = await discover();
    const r = V.readPackage(fs.readFileSync(file), { keys: keyring(ctx.env), appVersion: ctx.app.getVersion(), reservedIds: all.filter((e) => e.builtin).map((e) => e.id) });
    if (!r.ok) return { ok: false, reason: 'Extension refusée : ' + r.reason + '.' };
    const m = r.manifest;
    const prev = all.find((e) => !e.builtin && e.id === m.id && e.version);
    if (prev && M.compareVersions(prev.version, m.version) > 0 && !opts.allowDowngrade) return { ok: false, needConfirm: 'downgrade', id: m.id, installed: prev.version, version: m.version };
    fs.mkdirSync(userDir(), { recursive: true });
    const stage = fs.mkdtempSync(path.join(userDir(), '.staging-'));
    const target = path.join(userDir(), m.id);
    try {
      const dir = path.join(stage, m.id);
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, 'manifest.json'), r.manifestBytes);
      fs.writeFileSync(path.join(dir, 'signature.json'), r.signatureBytes);
      for (const [p, b] of Object.entries(r.files)) { const f = V.fileIn(dir, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); }
      const back = V.verifyDir(dir, { signed: true, keys: keyring(ctx.env) }); // relecture de ce qui a été écrit
      if (!back.ok) return { ok: false, reason: 'Extension refusée après écriture : ' + back.reason + '.' };
      let old = null;
      if (fs.existsSync(target)) { old = path.join(userDir(), '.old-' + crypto.randomBytes(6).toString('hex')); fs.renameSync(target, old); }
      fs.renameSync(dir, target);
      if (old) rmrf(old);
    } finally { rmrf(stage); }
    const s = settings();
    s.extensions = Object.assign({}, s.extensions, { [m.id]: { enabled: true } });
    ctx.writeSettings(s);
    return { ok: true, id: m.id, name: m.name, version: m.version, reload: true };
  });
}

async function installedOnly(id) {
  if (typeof id !== 'string' || !M.ID.test(id)) return { ok: false, reason: 'Identifiant invalide.' };
  const e = (await discover()).find((x) => x.id === id && !x.builtin);
  if (!e) return { ok: false, reason: (await discover()).some((x) => x.id === id && x.builtin) ? 'Extension intégrée : toujours active.' : 'Extension inconnue.' };
  return { ok: true, e };
}

function remove(id) {
  return serial(async () => {
    const r = await installedOnly(id);
    if (!r.ok) return r;
    const old = path.join(userDir(), '.old-' + crypto.randomBytes(6).toString('hex'));
    try { fs.renameSync(r.e.dir, old); } catch { return { ok: false, reason: 'Suppression impossible (fichier en cours d\'utilisation ?).' }; }
    rmrf(old);
    const s = settings();
    if (s.extensions) { delete s.extensions[id]; ctx.writeSettings(s); } // réglages propres (ext.<id>) gardés pour une réinstallation
    return { ok: true, reload: true };
  });
}

async function setEnabled(id, on) {
  const r = await installedOnly(id);
  if (!r.ok) return r;
  const s = settings();
  s.extensions = Object.assign({}, s.extensions, { [id]: { enabled: on === true } });
  ctx.writeSettings(s);
  return { ok: true, reload: true };
}

function settingsGet(id) {
  if (typeof id !== 'string' || !M.ID.test(id)) return {};
  const s = settings();
  return Object.assign({}, s.ext && s.ext[id]);
}
function settingsSet(id, patch) {
  if (typeof id !== 'string' || !M.ID.test(id) || !patch || typeof patch !== 'object' || Array.isArray(patch)) return { ok: false };
  const s = settings();
  const next = Object.assign({}, s.ext && s.ext[id], patch);
  if (Buffer.byteLength(JSON.stringify(next)) > MAX_SETTINGS) return { ok: false, reason: 'Réglages trop gros.' };
  s.ext = Object.assign({}, s.ext, { [id]: next });
  ctx.writeSettings(s);
  return { ok: true };
}

function init(c) {
  ctx = Object.assign({ env: process.env, appDir: __dirname }, c);
  const { ipcMain } = ctx.electron;
  ipcMain.handle('ext:list', () => list());
  ipcMain.handle('ext:loaded', () => refreshLoaded());
  ipcMain.handle('ext:install', (_e, file, opts) => install(file, { allowDowngrade: !!(opts && opts.allowDowngrade === true) }));
  ipcMain.handle('ext:set-enabled', (_e, id, on) => setEnabled(id, on));
  ipcMain.handle('ext:remove', (_e, id) => remove(id));
  ipcMain.handle('ext:settings-get', (_e, id) => settingsGet(id));
  ipcMain.handle('ext:settings-set', (_e, id, patch) => settingsSet(id, patch));
}

// Après « ready » : nettoyage des restes d'installation, protocole
function start() {
  cleanup();
  ctx.electron.protocol.handle(SCHEME, serve);
}

module.exports = { SCHEME, registerScheme, init, start, discover, list, refreshLoaded, install, remove, setEnabled, settingsGet, settingsSet, keyring, POLICY_KEYS };
