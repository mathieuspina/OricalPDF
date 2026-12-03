# Journal autonome : cotes associatives, accroches, zoom, blocs, retouches ifcplans

Branche `orical-cotes-accroches-blocs` (depuis `main`, 116a012 = 1.5.0). Rien n'est poussé, aucune release.

## Écarts avec le contrat reçu (à lire en premier)

1. **Anonymat du dépôt public** : dans `docs/FORMAT_ECHANGE_ORICAL_IFCPLANS.md`, le prénom de l'utilisateur (§ 13) est remplacé par
   « l'utilisateur » et le numéro d'affaire d'exemple (§ 9) par `0000-00` (règle du dépôt : aucun nom ni numéro d'affaire réel, même en
   exemple). Aucun autre changement du texte.
2. **Base des numéros de page** : l'état v1 réel d'Orical (1.2 → 1.5) utilise des indices à partir de 0 (`edits[].page`, clés de
   `measure.scales`, `streams[].i`, `images[].page`). Le contrat (§ 2) impose des pages à partir de 1. Choix : en v2, `edits[].page`,
   `blocs[].page`, les clés de `measure.scales` et toutes les pages du fichier de retouches sont écrits **à partir de 1** ; `streams[].i`,
   `images[].page` et les ancres de numérotation restent des indices techniques à partir de 0 (« champs v1 conservés tels quels »). La
   lecture v1 reste à partir de 0. **Question ouverte** : confirmer côté ifcplans (son écrivain v1 doit déjà utiliser 0, sinon Orical se
   serait replié en « aplati » sur la dernière page).

## Étape 0 : exploration (2026-12-03)

- Pile : Electron 33 + JS sans framework, `@cantoo/pdf-lib` (écriture) et pdf.js (rendu, liste d'opérateurs) ; tests Node purs + tests
  d'interface CDP hors écran (`test/lib/app.js`) ; build `npm run dist`.
- État embarqué : `src/editable-state.js` (v1), `src/editable-pdf.js`, `src/pdf-edit.js` (écriture), `src/js/editable-ui.js` (restauration).
- Types d'objets : `add`, `note`, `callout`, `stamp`, `tstamp`, `image`, `sig`, formes (`rect`, `ellipse`, `line`, `arrow`, `polygon`,
  `polyline`, `cloud`, `pen`, `hlrect`), annotations de texte (`highlight`, `underline`, `strike`), `replace`, `field`, `redact`, mesures
  (`m-dist`, `m-poly`, `m-area`, `m-angle`, `m-dim`, `m-circle`).
- `m-dim` v1 : `points [A, B]`, `offset` 20 pt par défaut, toujours aligné sur A-B, valeur figée `lockedText`, échelle par page.
- Aimantation existante (extrémités + intersections des tracés, cache par page) ; zoom Ctrl+molette ×1,1 ancré sur la fraction de
  défilement (inexact).
- Plan : `docs/PLAN_COTES_ACCROCHES_BLOCS.md`. Contrat : `docs/FORMAT_ECHANGE_ORICAL_IFCPLANS.md`. Schémas : `docs/schemas/`.
- Dérogation au protocole du dépôt (« attendre le go » après chaque sous-étape, push après chaque commit) : le prompt de l'utilisateur
  demande d'enchaîner sans validation et interdit tout push : phases enchaînées, un commit par phase, aucun push.
- Le prompt lui-même (`PROMPT_CLAUDE_CODE_ORICAL.md`, à la racine, non suivi) contient le nom de l'utilisateur : il n'est jamais commité.

## Phase 1 : zoom Ctrl+molette ancré sur le curseur

- Cause : `viewer.setZoom` gardait la FRACTION du défilement (`scrollLeft / scrollWidth`) : faux dès qu'il y a des marges fixes (18 px),
  des espaces entre pages (14 px) ou une page centrée plus étroite que la fenêtre.
- `src/zoom-anchor.js` (pur) : `scrollDelta` (le point de la PAGE sous le curseur, mesuré avant / après la mise en page, reste sous le
  curseur), `pickRect` (page sous le curseur, sinon la plus proche), `wheelFactor`, `resolveAxis`.
- Quand le défilement ne suffit pas (page plus petite que la fenêtre, ex. plan A0 en « page entière » ; point près du bord du document), le
  contenu est translaté (`transform` du conteneur des pages) : page plus petite que la fenêtre → elle reste entièrement visible (borne,
  point gardé tant que possible) ; jamais de partie haute / gauche inaccessible ; translation reconvertie en défilement dès que l'on défile
  et remise à zéro par « Largeur » / « Page entière » et les changements de mode.
- Facteur : 10 % par cran (inchangé) ; molette à 120 px par cran = un cran ; pavé tactile (pincement, que Chromium envoie comme Ctrl+molette
  à petits deltas) : continu, 100 px = un cran ; bornes inchangées 25 % - 500 % (MIN_SCALE / MAX_SCALE du visionneur). Pas de geste tactile
  d'écran dédié (non présent dans l'application).
- Tests : `test-zoom-anchor` (23, dont une contre-épreuve sur l'ancienne méthode), `test-zoom-ui` (16 : molette réelle CDP, continu, coin de
  page, page par page, zoom arrière, boutons « Largeur » / « Zoom avant », borne) ; `test-pan-ui` (36) vert. Ajoutés à `npm test` / `test:ui`.

## Phase 2 : accroches aux objets

- `src/snap-geometry.js` : extraction enrichie (segments, courbes aplaties, cercles / ellipses d'axes parallèles, arcs de cercle, centres
  des rectangles fermés `re` ou m / l / h) ; `fromPrims` : géométrie des objets Orical de la page (accroche sur une cote, une ligne… déjà
  posées). Un cercle n'a pas d'« extrémités » (départ et jonctions des Bézier retirés : ce sont des quadrants).
- `src/osnap.js` (pur) : 9 modes + Ortho, index en grille par page, priorité int > end > mid > cen / quad > perp > ext > par > near (à
  égalité : le plus proche). Parallèle n'est pas classé par le cahier des charges : placé juste avant « Le plus proche ». Intersection
  ignorée au sommet commun de deux segments (coin de rectangle, polyligne : c'est une extrémité). Perpendiculaire et Parallèle seulement
  depuis un point déjà posé (sinon elles doublonnent « Le plus proche »).
- Par défaut : Extrémité, Milieu, Intersection, Perpendiculaire, Centre, Quadrant actifs ; Le plus proche, Parallèle, Prolongement
  inactifs (bruyants : à activer dans le menu). Tolérance 10 px écran (3 à 40), constante quel que soit le zoom.
- Interface `src/js/osnap-ui.js` : barre d'état (« Accroches » F3, menu des modes avec tolérance, « Ortho » F8), repère par mode (glyphe
  CAO) + infobulle (mode, et distance réelle depuis le dernier point si l'échelle est connue), ligne guide pour Perpendiculaire /
  Parallèle / Prolongement. Alt = point libre, Maj = pas de 15° (inchangé). Réglages mémorisés : `snap`, `osnap`, `osnapTol`, `ortho`.
- Branché sur : tous les outils de mesure (dont la future cote 3 clics), la pointe de la légende, les poignées d'extrémité des lignes /
  flèches / mesures (glisser), avec l'objet déplacé exclu de ses propres accroches. L'analyse du plan démarre dès le choix d'un outil.
- Correctif annexe (phase 1) : « Ajuster à la largeur / la page » laissait une translation résiduelle de 0,01 px (test-layout-ui) → aucun
  ajustement ne garde de translation.
- Tests : `test-osnap` (34 : calculateurs, priorité, tolérance, cercle / ellipse / arc / rectangle relus par pdf.js, 20 000 segments
  indexés en ~30 ms, requête 0,02 ms), `test-osnap-ui` (26 : repères réels à la souris, pose accrochée, objet Orical, menu, F3, Alt,
  tolérance, F8, poignée). Verts aussi : test-snap, test-measure-ui, test-callout-ui, test-callout-fix-ui, test-click-ui,
  test-measure-rotate-ui, test-layout-ui, test-props-layout-ui, test-zoom-ui.
