// Validateur JSON Schema minimal (draft 2020-12, sous-ensemble utilisé par docs/schemas/*.schema.json) pour les tests, sans dépendance :
// type (dont integer, liste de types), const, enum, required, properties, additionalProperties, propertyNames, items (false ou schéma),
// prefixItems, minItems, maxItems, minimum, maximum, exclusiveMinimum, minLength, pattern, anyOf, oneOf, allOf, not, if / then / else,
// $ref (« #/$defs/… » et fichier voisin « nom.schema.json »). « format » est ignoré (annotation).
// validate(schema, valeur, { dir }) → liste d'erreurs « chemin : message » (vide = valide).
const fs = require('fs');
const path = require('path');

function typeOk(t, v) {
  switch (t) {
    case 'null': return v === null;
    case 'boolean': return typeof v === 'boolean';
    case 'object': return v !== null && typeof v === 'object' && !Array.isArray(v);
    case 'array': return Array.isArray(v);
    case 'string': return typeof v === 'string';
    case 'number': return typeof v === 'number' && Number.isFinite(v);
    case 'integer': return Number.isInteger(v);
    default: return false;
  }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function validate(rootSchema, value, opts) {
  const dir = (opts && opts.dir) || '.';
  const files = new Map();
  const errors = [];
  function resolve(ref, root) {
    const [file, frag] = ref.split('#');
    let doc = root;
    if (file) {
      if (!files.has(file)) files.set(file, JSON.parse(fs.readFileSync(path.join(dir, path.basename(file)), 'utf8')));
      doc = files.get(file);
    }
    let node = doc;
    for (const part of (frag || '').split('/').filter(Boolean)) node = node[part.replace(/~1/g, '/').replace(/~0/g, '~')];
    if (node === undefined) throw new Error('Référence introuvable : ' + ref);
    return { schema: node, root: doc };
  }
  // renvoie true si valide ; err = fonction d'enregistrement (null = essai silencieux)
  function check(s, v, p, root, err) {
    if (s === true) return true;
    if (s === false) { if (err) err(p, 'aucune valeur permise'); return false; }
    let ok = true;
    const fail = (m) => { ok = false; if (err) err(p, m); };
    if (s.$ref) { const r = resolve(s.$ref, root); if (!check(r.schema, v, p, r.root, err)) ok = false; }
    if (s.type !== undefined) { const ts = [].concat(s.type); if (!ts.some((t) => typeOk(t, v))) fail(`type ${ts.join('|')} attendu`); }
    if ('const' in s && !eq(s.const, v)) fail(`valeur ${JSON.stringify(s.const)} attendue`);
    if (s.enum && !s.enum.some((x) => eq(x, v))) fail(`valeur parmi ${JSON.stringify(s.enum)} attendue`);
    if (typeof v === 'number') {
      if (s.minimum !== undefined && v < s.minimum) fail(`≥ ${s.minimum} attendu`);
      if (s.maximum !== undefined && v > s.maximum) fail(`≤ ${s.maximum} attendu`);
      if (s.exclusiveMinimum !== undefined && !(v > s.exclusiveMinimum)) fail(`> ${s.exclusiveMinimum} attendu`);
    }
    if (typeof v === 'string') {
      if (s.minLength !== undefined && v.length < s.minLength) fail(`au moins ${s.minLength} caractère(s)`);
      if (s.pattern && !new RegExp(s.pattern, 'u').test(v)) fail(`motif ${s.pattern}`);
    }
    if (typeOk('object', v)) {
      for (const k of s.required || []) if (!(k in v)) fail(`champ « ${k} » obligatoire`);
      const props = s.properties || {};
      for (const [k, sub] of Object.entries(props)) if (k in v && !check(sub, v[k], `${p}.${k}`, root, err)) ok = false;
      if (s.additionalProperties !== undefined) for (const k of Object.keys(v)) if (!(k in props) && !check(s.additionalProperties, v[k], `${p}.${k}`, root, err)) ok = false;
      if (s.propertyNames) for (const k of Object.keys(v)) if (!check(s.propertyNames, k, `${p}[clé ${k}]`, root, err)) ok = false;
    }
    if (Array.isArray(v)) {
      if (s.minItems !== undefined && v.length < s.minItems) fail(`au moins ${s.minItems} élément(s)`);
      if (s.maxItems !== undefined && v.length > s.maxItems) fail(`au plus ${s.maxItems} élément(s)`);
      const pre = s.prefixItems || [];
      pre.forEach((sub, i) => { if (i < v.length && !check(sub, v[i], `${p}[${i}]`, root, err)) ok = false; });
      if (s.items !== undefined) for (let i = pre.length; i < v.length; i++) if (!check(s.items, v[i], `${p}[${i}]`, root, err)) ok = false;
    }
    if (s.allOf) for (const sub of s.allOf) if (!check(sub, v, p, root, err)) ok = false;
    if (s.anyOf && !s.anyOf.some((sub) => check(sub, v, p, root, null))) fail('aucune variante (anyOf) ne convient');
    if (s.oneOf && s.oneOf.filter((sub) => check(sub, v, p, root, null)).length !== 1) fail('exactement une variante (oneOf) attendue');
    if (s.not && check(s.not, v, p, root, null)) fail('valeur exclue (not)');
    if (s.if !== undefined) {
      if (check(s.if, v, p, root, null)) { if (s.then !== undefined && !check(s.then, v, p, root, err)) ok = false; }
      else if (s.else !== undefined && !check(s.else, v, p, root, err)) ok = false;
    }
    return ok;
  }
  check(rootSchema, value, '$', rootSchema, (p, m) => errors.push(`${p} : ${m}`));
  return errors;
}

module.exports = { validate };
