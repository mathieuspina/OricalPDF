// Zoom ancré sur le curseur (src/zoom-anchor.js) : le point de la page sous le curseur est invariant. Usage : node test/test-zoom-anchor.js
const Z = require('../src/zoom-anchor.js');

const failures = [];
let passed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log('  ok   ', name); }
  else { failures.push(name); console.log('  ECHEC', name, detail !== undefined ? '→ ' + JSON.stringify(detail) : ''); }
}
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;

// Simulation d'un visionneur : la page a un coin « contenu » c (px, échelle 1 = c0, puis mise en page qui dépend de l'échelle) et un
// défilement sc ; à l'écran, tl = c − sc + v (v = coin de la fenêtre). On vérifie que le point monde sous le curseur ne change pas.
function simulate({ m, v, sc0, s0, s1, layout }) {
  const c0 = layout(s0), c1 = layout(s1);
  const tl0 = [c0[0] - sc0[0] + v[0], c0[1] - sc0[1] + v[1]];
  const tl1 = [c1[0] - sc0[0] + v[0], c1[1] - sc0[1] + v[1]]; // nouvelle mise en page, défilement pas encore corrigé
  const d = Z.scrollDelta(m, tl0, s0, tl1, s1);
  const sc1 = [sc0[0] + d[0], sc0[1] + d[1]];
  const tl1b = [c1[0] - sc1[0] + v[0], c1[1] - sc1[1] + v[1]];
  return { w0: Z.worldAt(m, tl0, s0), w1: Z.worldAt(m, tl1b, s1), sc1 };
}

console.log('1. Point invariant');
// mise en page réaliste : marge fixe 18 px, page centrée quand elle est plus étroite que la fenêtre (1000 px), 3e page d'un document continu
const W = 595, H = 842, GAP = 14, PAD = 18, VW = 1000;
const layout = (s) => [Math.max(PAD, (VW - W * s) / 2), PAD + 2 * (H * s + GAP)];
for (const [label, m, s0, s1] of [
  ['zoom avant au centre', [500, 400], 1, 1.1],
  ['zoom arrière', [300, 250], 2, 2 / 1.1],
  ['zoom avant sur un coin de page (haut-gauche)', [PAD + 1, 60], 1.5, 1.65],
  ['zoom arrière sur un coin de page (bas-droite)', [980, 590], 3, 0.5],
  ['grand saut (×4)', [123, 456], 0.25, 1],
]) {
  const r = simulate({ m, v: [40, 120], sc0: [10, 2 * (H * s0 + GAP)], s0, s1, layout });
  check(`${label} : le point de la page reste sous le curseur`, near(r.w0[0], r.w1[0], 1e-9) && near(r.w0[1], r.w1[1], 1e-9), r);
}
// L'ancienne méthode (fraction du défilement) ne garde PAS le point : contre-épreuve sur le cas du coin de page
{
  const m = [PAD + 1, 60], s0 = 1.5, s1 = 1.65, v = [40, 120];
  const sw = (s) => Math.max(VW, W * s + 2 * PAD);
  const sc0 = [10, 2 * (H * s0 + GAP)];
  const mx = m[0] - v[0], my = m[1] - v[1];
  const fx = (sc0[0] + mx) / sw(s0);
  const old = [fx * sw(s1) - mx];
  const c1 = layout(s1);
  const w1 = (m[0] - (c1[0] - old[0] + v[0])) / s1;
  const c0 = layout(s0);
  const w0 = (m[0] - (c0[0] - sc0[0] + v[0])) / s0;
  check('contre-épreuve : la fraction de défilement (ancienne méthode) décale le point', Math.abs(w1 - w0) > 1, [w0, w1]);
}

console.log('2. Page d\'ancrage');
const rects = [{ left: 0, top: 0, width: 100, height: 100 }, { left: 0, top: 120, width: 100, height: 100 }, { left: 0, top: 0, width: 0, height: 0 }];
check('page sous le curseur', Z.pickRect([50, 150], rects) === 1);
check('dans l\'espace entre deux pages : la plus proche', Z.pickRect([50, 105], rects) === 0 && Z.pickRect([50, 116], rects) === 1);
check('page cachée (taille nulle) ignorée', Z.pickRect([0, 0], [rects[2]]) === -1);

console.log('3. Facteur par cran');
check('un cran vers le haut = +10 %', near(Z.wheelFactor(-100, 0), 1.1));
check('un cran vers le bas = −10 % (inverse)', near(Z.wheelFactor(100, 0), 1 / 1.1));
check('molette à 120 px par cran : un cran = 10 %', near(Z.wheelFactor(-120, 0), 1.1));
check('pavé tactile (petits deltas) : continu, 100 px cumulés = un cran', near(Z.wheelFactor(-10, 0) ** 10, 1.1, 1e-9));
check('lignes (3 par cran)', near(Z.wheelFactor(-3, 1), 1.1));
check('delta nul ou invalide : aucun zoom', Z.wheelFactor(0, 0) === 1 && Z.wheelFactor(NaN, 0) === 1);
check('bornes', Z.clamp(10, 0.25, 5) === 5 && Z.clamp(0.1, 0.25, 5) === 0.25);

console.log('4. Défilement + translation (page plus petite que la fenêtre, bord du document)');
{
  const R = Z.resolveAxis;
  let r = R({ s: 300, t: 0, d: 50, W: 3000, C: 1000, centered: true });
  check('contenu plus long : défilement seul', r.s === 350 && r.t === 0 && r.exact, r);
  r = R({ s: 20, t: 0, d: -100, W: 3000, C: 1000, centered: true });
  check('défilement négatif impossible : translation positive, point gardé', r.s === 0 && r.t === 80 && r.exact, r);
  r = R({ s: 0, t: 80, d: 200, W: 3000, C: 1000, centered: true });
  check('translation reconvertie en défilement dès que possible', r.s === 120 && r.t === 0 && r.exact, r);
  r = R({ s: 0, t: 0, d: 81, W: 700, C: 1000, centered: true });
  check('page centrée plus étroite : translation (−81 px) dans la marge libre', r.s === 0 && r.t === -81 && r.exact, r);
  r = R({ s: 0, t: 0, d: 400, W: 700, C: 1000, centered: true });
  check('page plus étroite : la page reste entièrement visible (borne)', r.t === -150 && r.exact === false, r);
  r = R({ s: 0, t: 0, d: -60, W: 500, C: 900, centered: false });
  check('vertical (calé en haut) : translation vers le bas autorisée', r.t === 60 && r.exact, r);
  r = R({ s: 0, t: 0, d: 60, W: 500, C: 900, centered: false });
  check('vertical : pas de translation vers le haut (haut de page inaccessible)', r.t === 0 && r.exact === false, r);
}

console.log(`\n${passed} vérifications réussies, ${failures.length} échec(s).`);
if (failures.length) { console.log('Échecs :', failures.join(' | ')); process.exit(1); }
