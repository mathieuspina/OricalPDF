// Extensions signées : règles PURES du manifeste (ni Electron, ni fichiers, ni réseau). Voir docs/EXTENSIONS.md § 1.
// Utilisé par le processus principal (ext-verify.js, ext-main.js), par scripts/ext-pack.js et par les tests ; UMD comme les autres modules purs.
//   validate(m, ctx) : manifeste (objet déjà lu) → { ok, manifest } ou { ok: false, reason } (raison en français) ;
//   compat(m, appVersion) : null si compatible, sinon la raison ;
//   validPath(p) : nom de fichier relatif autorisé dans un paquet ;
//   policyFlag(sortieReg, nom) : valeur DWORD ≠ 0 dans la sortie de « reg query » (stratégie DisableExtensions).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ExtManifest = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FORMAT = 1;
  const API_VERSIONS = [1];
  const ID = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
  const VERSION = /^(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/;
  const ENTITLEMENT = /^[a-z0-9]+(?:\.[a-z0-9-]+)*$/;
  const SHA = /^[0-9a-f]{64}$/;
  const SEGMENT = /^[A-Za-z0-9._-]+$/;
  const EXTS = ['.js', '.mjs', '.css', '.svg', '.png', '.json', '.txt'];
  const PERMISSIONS = ['ribbon', 'commands', 'tools', 'objects', 'panels', 'events', 'document.read', 'document.write', 'settings', 'help'];
  const RESERVED = ['manifest.json', 'signature.json']; // fichiers du paquet hors de manifest.files
  const LIMITS = { files: 2000, fileBytes: 64 * 1024 * 1024, totalBytes: 256 * 1024 * 1024, metaBytes: 256 * 1024, pathLength: 200 };

  function versionParts(v) {
    const m = typeof v === 'string' && VERSION.exec(v);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
  }
  // -1 / 0 / 1 ; null si une version est invalide
  function compareVersions(a, b) {
    const x = versionParts(a), y = versionParts(b);
    if (!x || !y) return null;
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
    return 0;
  }

  // Nom relatif, séparateur « / », segments [A-Za-z0-9._-] ne commençant pas par « . », extension autorisée (casse ignorée).
  function validPath(p) {
    if (typeof p !== 'string' || !p || p.length > LIMITS.pathLength) return false;
    const segs = p.split('/');
    if (segs.some((s) => !SEGMENT.test(s) || s.startsWith('.'))) return false; // ni « . », ni « .. », ni fichier caché (« .js »)
    const dot = p.lastIndexOf('.');
    return dot > p.lastIndexOf('/') && EXTS.includes(p.slice(dot).toLowerCase());
  }

  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const str = (x, max) => typeof x === 'string' && x.trim().length > 0 && x.length <= max;
  const fail = (reason) => ({ ok: false, reason });

  // ctx : { builtin (extension intégrée : champ legacy permis) }
  function validate(m, ctx = {}) {
    if (!isObj(m)) return fail('manifeste : objet attendu');
    if (m.format !== FORMAT) return fail('manifeste : format inconnu');
    if (typeof m.id !== 'string' || !ID.test(m.id)) return fail('manifeste : identifiant invalide');
    if (!str(m.name, 80)) return fail('manifeste : nom invalide');
    if (!versionParts(m.version)) return fail('manifeste : version invalide');
    if (!versionParts(m.minAppVersion)) return fail('manifeste : version minimale de l\'application invalide');
    if (m.maxAppVersion !== undefined && !versionParts(m.maxAppVersion)) return fail('manifeste : version maximale de l\'application invalide');
    if (!Number.isInteger(m.apiVersion) || m.apiVersion < 1) return fail('manifeste : version d\'API invalide');
    if (m.publisher !== undefined && !str(m.publisher, 80)) return fail('manifeste : éditeur invalide');
    if (m.description !== undefined && (typeof m.description !== 'string' || m.description.length > 500)) return fail('manifeste : description invalide');
    if (m.entitlement !== null && (typeof m.entitlement !== 'string' || !ENTITLEMENT.test(m.entitlement) || m.entitlement.length > 80)) return fail('manifeste : droit d\'usage invalide');
    if (typeof m.private !== 'boolean') return fail('manifeste : « private » doit valoir true ou false');
    if (!isObj(m.files)) return fail('manifeste : liste des fichiers absente');
    const names = Object.keys(m.files);
    if (!names.length || names.length > LIMITS.files) return fail('manifeste : nombre de fichiers invalide');
    const lower = new Set();
    for (const p of names) {
      if (!validPath(p) || RESERVED.includes(p.toLowerCase())) return fail(`manifeste : nom de fichier refusé (${String(p).slice(0, 60)})`);
      if (lower.has(p.toLowerCase())) return fail(`manifeste : fichier en double (${p.slice(0, 60)})`);
      lower.add(p.toLowerCase());
      if (typeof m.files[p] !== 'string' || !SHA.test(m.files[p])) return fail(`manifeste : empreinte invalide (${p.slice(0, 60)})`);
    }
    if (typeof m.entry !== 'string' || !(m.entry in m.files) || !/\.m?js$/.test(m.entry)) return fail('manifeste : module d\'entrée absent de la liste des fichiers');
    const styles = m.styles === undefined ? [] : m.styles;
    if (!Array.isArray(styles) || styles.some((s) => typeof s !== 'string' || !(s in m.files) || !/\.css$/.test(s))) return fail('manifeste : feuilles de style invalides');
    if (!Array.isArray(m.permissions) || m.permissions.some((p) => !PERMISSIONS.includes(p)) || new Set(m.permissions).size !== m.permissions.length) return fail('manifeste : permissions invalides');
    if (m.legacy !== undefined) {
      if (!ctx.builtin) return fail('manifeste : « legacy » réservé aux extensions intégrées');
      const L = m.legacy;
      if (!isObj(L) || ['types', 'commands'].some((k) => L[k] !== undefined && (!Array.isArray(L[k]) || L[k].some((x) => typeof x !== 'string' || !/^[a-z0-9*-]{1,40}$/.test(x))))) return fail('manifeste : « legacy » invalide');
    }
    return { ok: true, manifest: m };
  }

  // null si l'extension peut tourner sur cette application, sinon la raison
  function compat(m, appVersion) {
    if (!API_VERSIONS.includes(m.apiVersion)) return `version d'API ${m.apiVersion} non prise en charge`;
    const c = compareVersions(appVersion, m.minAppVersion);
    if (c === null || c < 0) return `nécessite Orical PDF ${m.minAppVersion} ou plus récent`;
    if (m.maxAppVersion !== undefined && compareVersions(appVersion, m.maxAppVersion) > 0) return `prévue jusqu'à Orical PDF ${m.maxAppVersion}`;
    return null;
  }

  function policyFlag(regOutput, name) {
    const m = new RegExp(name + '\\s+REG_DWORD\\s+0x([0-9a-f]+)', 'i').exec(String(regOutput || ''));
    return !!m && parseInt(m[1], 16) !== 0;
  }

  return { FORMAT, API_VERSIONS, ID, PERMISSIONS, RESERVED, LIMITS, EXTS, versionParts, compareVersions, validPath, validate, compat, policyFlag };
});
