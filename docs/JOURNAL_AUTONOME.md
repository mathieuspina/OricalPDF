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

## Phase 3 : cote associative (3 clics)

- `src/dimension.js` (pur) : orientation automatique (seuil 15° avec les axes de la page), géométrie horizontale / verticale / alignée,
  décalage signé (positif = à gauche de p1 → p2 ; ligne horizontale / verticale placée au milieu de p1 / p2 + décalage), `offsetFor`
  (3e clic, poignée), attaches (extGap / extOver), création (décalage par défaut 12 pt). H / V au clavier = axes de l'ÉCRAN (page affichée
  à 90 / 270° : H = verticale du PDF).
- Valeur : longueur PROJETÉE pour une cote horizontale / verticale (|dx| ou |dy|), réelle pour une cote alignée (le contrat écrit
  « distance_pt(p1, p2) » : sur une cote horizontale de points non alignés, la valeur projetée est la seule cohérente avec le dessin ;
  **question ouverte**). Unité et précision : celles du document (Mesure > Unité / Décimales) ; le suffixe d'unité est gardé (« 1411 mm »)
  (**question ouverte** : le contrat parle d'un nombre arrondi). Échelle : cote → bloc (`blocId`) → page → papier « * ».
- Texte : position par défaut du contrat (milieu de la ligne, 0,85 × corps du côté OPPOSÉ au segment) + `textOffset`. **Écart** : une cote
  v1 (sans `orientation`) garde le rendu 1.0.2 (alignée, valeur au-dessus de la ligne pour le lecteur, correctif B3) ; à la migration, elle
  reçoit `textAnchor: "above"` (champ Orical en plus du contrat) : dessin identique au pixel avant / après (vérifié, page pivotée comprise).
  Les nouvelles cotes suivent le contrat ; test-measure-rotate-ui (cotes posées à la souris) mis à jour en conséquence, test-measure-rotate
  (logique) vérifie toujours les cotes v1.
- **Écart** : migration v1 → orientation « horizontal » / « vertical » seulement si la cote l'est EXACTEMENT, sinon « aligned » (le seuil de
  15° du contrat aurait changé la valeur affichée des cotes v1 obliques à la réouverture).
- Interface : outil Cote = 3 clics (aperçu en direct après le 2e), H / V / A (toast), Échap annule ; poignées p1, p2 (accroches), décalage
  (au quart de la ligne : le milieu est sous le texte ; accroches), texte (textOffset) ; double-clic = boîte « Texte de la cote » (champ vide
  = valeur calculée ; textOverride = lockedText) ; propriétés Orientation et Extrémités (flèches / traits obliques / points) ; « Verrouiller
  la valeur » écrit aussi textOverride. Calibrage : source `calibration` (anciens états : `points`, même sens).
- État v2 (`src/editable-state.js`) : écrit `v: 2`, pages des objets / blocs / clés d'échelle à partir de 1, cote = p1 / p2 + points,
  textOverride = lockedText, style + champs plats, échelles `{ mmPerPt, source, ratio, unit: "mm" }`, `blocs`, `retouches` ; relu : v1 et v2,
  ramené en mémoire à la forme de travail (pages à partir de 0, champs plats ; p1 / p2 et style.* priment ; textOverride présent, même
  null, prime sur lockedText). Un Orical antérieur qui lit un état v2 se replie en « aplati » (raison « version ») : attendu.
- Tests : `test-dimension` (40 : orientation, géométrie, texte, échelle cote / bloc / page / papier, extrémités, emprise, état v2 et
  migration v1 au pixel, PDF relu par pdf.js), `test-dimension-ui` (19 : 3 clics, H / V / A, Échap, 4 poignées, double-clic, Ctrl+Z) ;
  test-editable (52, version 2), test-measure, test-measure-render, test-measure-rotate, test-measure-ui, test-measure-rotate-ui,
  test-shapes, test-ribbon verts.

## Phase 4 : blocs

- `src/blocs.js` (pur) : modèle (bloc = id, page, bbox, label, kind, scale, xobject, origin), `operate` (déplacer, mettre à l'échelle
  autour de l'origine ou d'un point donné, supprimer) sur { blocs, edits } : les objets `blocId` du bloc suivent (déplacement = règles de
  chaque type, Shapes.translate ; échelle = positions / tailles / décalage et textOffset des cotes ; corps de texte et épaisseurs gardés).
  **Choix** : une mise à l'échelle k divise le mm / pt du bloc (et de ses objets) par k : le dessin rapetisse, les cotes du détail gardent
  leur valeur réelle (une échelle 1:5 devient 1:10 à 50 %).
- `src/bloc-pdf.js` (pur) : lecteur du flux de contenu (chaînes, tableaux, dictionnaires, images en ligne ignorés ; q / Q / cm suivis),
  `rewrite` : chaque « /Nom Do » de la Form XObject déclarée devient « q X cm /Nom Do Q », X = C · T · C⁻¹ (T exprimé dans le repère de la
  page, quelle que soit la matrice courante) ; suppression = invocation retirée. Repli (pas de XObject déclarée, ou absente du flux) :
  masque blanc opaque sur l'ancienne bbox + copie de la région (embedPage découpée) à sa nouvelle place ; signalé à l'utilisateur.
  **Limite** : le repli efface aussi ce qui recouvre la bbox (autres traits) et la copie emporte ce qui est dans la bbox.
- Le résultat est une nouvelle source de page `bkN` (comme le caviardage `rdN`) : une seule étape d'historique (pages, blocs, objets) ;
  Ctrl+Z rétablit tout ; texte reconnu (OCR) de la page retiré (positions périmées). Les blocs suivent leur page dans les opérations de
  pages (page-ops.remap ; une copie de page n'en reçoit pas : identifiants uniques), sont dans l'historique (DocModel.setBlocs), écrits
  dans l'état v2 (pages à partir de 1) et relus à la restauration.
- Interface `src/js/bloc-ui.js`, bouton « Blocs » (onglet Mesure, groupe Échelle) : blocs en pointillés avec l'outil actif ; clic =
  sélection, glisser = déplacer (Maj : horizontal / vertical), coins = échelle autour du coin opposé (Maj : pas de 5 %), Suppr = supprimer
  avec les objets rattachés, Entrée ou double-clic = propriétés (libellé, type, Form XObject, échelle en %), Échap = désélectionner (puis
  quitter l'outil), glisser dans le vide = créer un bloc (boîte « Nouveau bloc »), objets contenus rattachés. Objet créé ou collé dans un
  bloc : rattaché automatiquement (DocModel.hooks.onAdd).
- Calibrage par bloc : boîte Échelle, liste « Appliquer à » (page ou bloc ; présélection du bloc qui contient les 2 points du calibrage) ;
  échelle écrite sur le bloc (`source: "calibration"` ou `ratio`), « Toutes les pages » désactivé dans ce cas.
- Crochets ajoutés : `hooks.pageExtra` (calque `rec.gBlocs`), `escape(doc)` d'un outil (Échap distinct de `cancel`, appelé aussi au zoom).
- Tests : `test-blocs` (37 : matrices, opérations, échelles réelles, page-ops, lecteur de flux, réécriture XObject et repli au pixel avec
  pdf.js, état v2), `test-blocs-ui` (24 : création, rattachement, échelle du bloc, déplacement réécrit vérifié dans le PDF exporté, échelle
  50 %, Suppr, Ctrl+Z, Échap).

## Phase 5 : retouches pour ifcplans

- `src/retouches.js` (pur) : `diff(base, courant)` compare l'état à l'OUVERTURE (premier instantané de l'historique, jamais tronqué ;
  sinon l'état courant) et l'état courant, par `id` d'objet et de bloc → deleteBloc, moveBloc (taille gardée : delta + origin), scaleBloc
  (facteurs x / y + point fixe calculé), delete, move (champs de position du contrat : m-dim p1 / p2 / offset / textOffset, callout
  x / y / tip, texte x / y / rot, autres : cx, cy, w, h, rot, points…), edit (autres champs modifiés seulement ; m-dim : textOverride =
  lockedText), add (objet complet au format v2). Pages à partir de 1, `stableId` / `sourceId` / `blocId` portés. Zones de caviardage
  jamais exportées. Ordre : blocs, suppressions, déplacements, modifications, ajouts.
- **Choix** : l'export est un écart d'ÉTAT (pas un journal d'actions) : un objet déplacé trois fois donne un seul « move » (de la position
  d'ouverture à la position finale), ce que le contrat autorise (« dernière position gagne »). Les objets d'un bloc déplacé reçoivent aussi
  leur « move » (positions absolues cohérentes avec le delta du bloc).
- Sessions successives : les retouches embarquées dans l'état sont relues à la restauration (`doc.retouchesPrev`) ; l'export et
  l'enregistrement suivants AJOUTENT les nouvelles opérations à la suite et gardent `source` d'origine (nom, empreinte du PDF ouvert la
  première fois). `source.hash` = SHA-256 du fichier tel qu'ouvert (`fileBytes`, sinon les octets d'origine).
- Interface : Document > Exporter > « Retouches ifcplans » (`ifc-retouches`) → `<nom>_retouches.json` (UTF-8, indenté) ; enregistrement
  « Modifiables » : `OricalPDFState.retouches` (null s'il n'y a ni écart ni retouche antérieure). Une copie (Ctrl+D, collage, page
  dupliquée) perd son `stableId` (ce n'est plus l'objet du générateur, elle part en « add »).
- `source.affaire` : omise (aucune métadonnée d'affaire lue à ce stade ; `doc.affaire` prévu). **Question ouverte** : où ifcplans place
  l'affaire dans le PDF (Info / XMP / état) pour qu'Orical la reprenne.
- Tests : `test-retouches` (23 : chaque type d'opération, ordre, aucun écart, format, horodatage, validation, nom, sessions),
  `test-retouches-ui` (18 : 3 sessions, export par le bouton, empreinte, copie sans stableId, retouches embarquées relues puis complétées).

## Phase 6 : vérification, documentation, build

- Schémas : `test/lib/json-schema-lite.js` (validateur draft 2020-12 minimal, sans dépendance : sous-ensemble utilisé par docs/schemas,
  références locales et vers le schéma voisin). `test-format-v2` (32) : état RÉELLEMENT écrit dans un PDF valide (flux /V 2, retouches
  comprises), contraintes hors schéma (points = [p1, p2], bbox ordonnées, pages), fichier de retouches valide, 12 cas invalides refusés.
- Rétrocompatibilité (même test) : PDF à état v1 fabriqué comme Orical ≤ 1.5 (cotes sans champs v2, échelle « points », sans décalage
  écrit) → s'ouvre en modifiable, cotes migrées, valeurs identiques, réenregistré en v2 valide, rendu IDENTIQUE au pixel (2 pages,
  1,5 px / pt), relu sans dérive. Aucune modification des schémas nécessaire.
- Aide intégrée : rubriques « Cotes associatives », « Accroches et Ortho », « Blocs », « Retouches pour ifcplans », raccourcis F3, F8,
  H / V / A, Ctrl+molette ; « Distance ou Cote ? » corrigée (texte du côté opposé aux points pour les nouvelles cotes). README (fonctions,
  architecture, limites), CHANGELOG (section « Non publié »), contrat § 15 (écarts d'implémentation à valider avec ifcplans).
- Version de package.json NON changée (1.5.0) à ce stade ; publiée ensuite en 1.6.0 (2026-12-03, sur demande de l'utilisateur).
