// Palette personnelle (src/palette.js) et style des objets texte (src/text-style.js) : logique pure.
// Usage : node test/test-palette.js
const Palette = require('../src/palette.js');
const TextStyle = require('../src/text-style.js');

const failures = [];
let passed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log('  ok   ', name); }
  else { failures.push(name); console.log('  ECHEC', name, detail !== undefined ? '→ ' + JSON.stringify(detail).slice(0, 400) : ''); }
}
const J = JSON.stringify;
const DEF = [[0, 0, 1], [1, 0, 0], [0, 0.5, 0], [1, 0.5, 0], [1, 1, 0]];

console.log('1. Palette : normalisation');
check('couleurs de départ : bleu, rouge, vert, orange, jaune', J(Palette.defaults()) === J(DEF));
check('Noir et Blanc fixes', J(Palette.FIXED) === J([['Noir', [0, 0, 0]], ['Blanc', [1, 1, 1]]]));
for (const [name, v] of [['absente (undefined)', undefined], ['null', null], ['nombre', 42], ['texte illisible', '{oups'], ['objet', { a: 1 }],
  ['tableau trop court', [[0, 0, 0]]], ['tableau trop long', DEF.concat([[0, 0, 0]])], ['tableau vide', []]]) {
  check(`valeur ${name} → couleurs de départ`, J(Palette.normalize(v)) === J(DEF), Palette.normalize(v));
}
const mixed = [[0.2, 0.4, 0.6], 'rouge', [1, 2, 0], [0, 0, NaN], [0.123456, 0, 1]];
check('couleur illisible (texte, hors 0..1, NaN) → couleur de départ de SA case, les autres gardées (arrondi 4 décimales)',
  J(Palette.normalize(mixed)) === J([[0.2, 0.4, 0.6], [1, 0, 0], [0, 0.5, 0], [1, 0.5, 0], [0.1235, 0, 1]]), Palette.normalize(mixed));
check('texte JSON (settings.json lu tel quel) et objet de réglages acceptés', J(Palette.normalize(J({ palette: [[0, 0, 0], ...DEF.slice(1)] }))) === J([[0, 0, 0], ...DEF.slice(1)]));
check('normalize ne partage pas les tableaux de départ (modifiable sans effet de bord)', (() => { const p = Palette.normalize(null); p[0][0] = 9; return Palette.DEFAULTS[0][0] === 0 && Palette.defaults()[0][0] === 0; })());
const r1 = Palette.replace(DEF, 2, [0.5, 0.5, 0.5]);
check('replace : case 2 remplacée, le reste inchangé, original intact', J(r1) === J([DEF[0], DEF[1], [0.5, 0.5, 0.5], DEF[3], DEF[4]]) && J(DEF[2]) === J([0, 0.5, 0]));
check('replace : case hors limites ou couleur illisible → palette inchangée', J(Palette.replace(DEF, 5, [0, 0, 0])) === J(DEF) && J(Palette.replace(DEF, 0, [0, 0])) === J(DEF) && J(Palette.replace(DEF, -1, [0, 0, 0])) === J(DEF));
check('isDefault', Palette.isDefault(null) && Palette.isDefault(DEF) && !Palette.isDefault(r1));
check('toHex / fromHex aller-retour', Palette.toHex([1, 0.5, 0]) === '#ff8000' && J(Palette.fromHex('#ff8000')) === J([1, 0.502, 0]) && Palette.fromHex('rouge') === null);

console.log('2. Style des objets texte : copier');
const note = { id: 1, type: 'note', page: 0, x: 10, y: 20, text: 'Bonjour', rot: 30, width: 170, font: 'Times', size: 14, bold: true, italic: false, underline: true,
  color: [0.1, 0.2, 0.3], align: 'center', fill: [1, 0.96, 0.6], border: [0.8, 0.68, 0.2], shadow: true };
const s = TextStyle.copy(note);
check('style d\'une note : apparence seulement (ni texte, position, largeur, rotation, type)',
  J(Object.keys(s).sort()) === J(['align', 'bold', 'border', 'color', 'fill', 'font', 'from', 'italic', 'shadow', 'size', 'underline']) && s.from === 'note', s);
check('copie indépendante de l\'objet', (s.color[0] = 0.1, note.color !== s.color));
check('objet non texte (rectangle, tampon) → pas de style', TextStyle.copy({ type: 'rect', color: [0, 0, 0] }) === null && TextStyle.copy(null) === null);
check('booléens absents (ancien objet) = false', TextStyle.copy({ type: 'add', text: 'a' }).underline === false);
const call = { type: 'callout', text: 'L', tip: [0, 0], x: 0, y: 0, rot: 0, font: 'Courier', size: 9, color: [0, 0, 1], fill: null, border: true, borderWidth: 2, lineColor: [0, 0.5, 0], lineWidth: 3, opacity: 0.5, tipStyle: 'dot', elbow: true };
const cs = TextStyle.copy(call);
check('style d\'une légende : cadre « true » résolu en couleur de la flèche ; pointe et coude non copiés',
  J(cs.border) === J([0, 0.5, 0]) && J(cs.lineColor) === J([0, 0.5, 0]) && cs.borderWidth === 2 && cs.lineWidth === 3 && cs.opacity === 0.5 && !('tipStyle' in cs) && !('elbow' in cs) && !('tip' in cs) && !('text' in cs), cs);

console.log('3. Style des objets texte : coller');
const add = { type: 'add', text: 'x', x: 1, y: 2, rot: 45, width: null, font: 'Helvetica', size: 12, color: [0, 0, 0], fill: null, border: null };
const pa = TextStyle.patch(add, s);
check('note → texte : champs du texte seulement (pas d\'ombre), jamais texte / position / rotation / largeur',
  J(Object.keys(pa).sort()) === J(['align', 'bold', 'border', 'color', 'fill', 'font', 'italic', 'size', 'underline']) && pa.font === 'Times' && pa.size === 14 && pa.underline === true, pa);
check('note → note : ombre comprise', TextStyle.patch({ type: 'note' }, s).shadow === true);
const pc = TextStyle.patch({ type: 'callout', border: null, lineColor: [1, 0, 0] }, s);
check('note → légende : bordure = couleur commune du cadre ET de la flèche', J(pc.border) === J([0.8, 0.68, 0.2]) && J(pc.lineColor) === J([0.8, 0.68, 0.2]), pc);
const pcn = TextStyle.patch({ type: 'callout', border: [1, 0, 0], lineColor: [1, 0, 0] }, TextStyle.copy(add));
check('texte sans bordure → légende : cadre retiré, couleur de la flèche gardée', pcn.border === null && !('lineColor' in pcn), pcn);
const pn = TextStyle.patch({ type: 'note' }, cs);
check('légende → note : bordure = couleur du cadre, sans champs propres à la légende', J(pn.border) === J([0, 0.5, 0]) && !('lineColor' in pn) && !('opacity' in pn) && !('borderWidth' in pn) && !('shadow' in pn), pn);
const pcc = TextStyle.patch({ type: 'callout' }, cs);
check('légende → légende : épaisseurs, opacité, couleur de flèche', pcc.borderWidth === 2 && pcc.lineWidth === 3 && pcc.opacity === 0.5 && J(pcc.lineColor) === J([0, 0.5, 0]) && J(pcc.border) === J([0, 0.5, 0]), pcc);
check('type cible non texte → rien', TextStyle.patch({ type: 'rect' }, s) === null && TextStyle.patch(add, null) === null);
check('coller ne partage pas les tableaux du style', (() => { const p = TextStyle.patch({ type: 'add' }, s); p.fill[0] = 0; return s.fill[0] === 1; })());

console.log(`\n${passed} vérifications réussies, ${failures.length} échec(s).`);
process.exit(failures.length ? 1 : 0);
