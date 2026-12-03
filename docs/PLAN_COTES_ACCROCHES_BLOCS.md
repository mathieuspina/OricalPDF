# Plan : zoom ancré, accroches objet, cotes associatives, blocs, retouches pour ifcplans

Branche `orical-cotes-accroches-blocs` (depuis `main` = 1.5.0, 116a012). Contrat d'échange : `docs/FORMAT_ECHANGE_ORICAL_IFCPLANS.md`.
Journal des décisions : `docs/JOURNAL_AUTONOME.md`.

## État des lieux (code réel, 1.5.0)

- Pile : Electron 33, JavaScript sans framework, modules purs UMD (testés sous Node) + modules d'interface ES (`src/js/`).
  Écriture PDF : `@cantoo/pdf-lib` (copié dans `vendor/pdf-lib`) ; rendu et analyse : pdf.js (`pdfjs-dist`). Tests : `node test/test-*.js`
  (logique) et `test/test-*-ui.js` (interface par CDP, fenêtres hors écran, harnais `test/lib/app.js`). Build : `npm run dist` (electron-builder).
- État embarqué : `src/editable-state.js` (format v1 : `{ v, app, pages, edits, nextId, measure, numbering, streams, images, fields }`),
  écrit / relu par `src/editable-pdf.js` (flux `/Type /OricalPDFState`, clé `/OricalPDF` du catalogue, flux de contenu dédié `/OricalPDF BMC`),
  appelé par `src/pdf-edit.js` (`applyEdits`, `assets.editable`) ; restauration : `src/js/editable-ui.js` + `editable-worker.js`.
  **Dans l'état v1, `edits[].page`, les clés de `measure.scales`, `streams[].i` et `images[].page` sont des indices à partir de 0.**
- Mesures : `src/measure.js` (types `m-dist`, `m-poly`, `m-area`, `m-angle`, `m-dim`, `m-circle` ; tous à `points`), interface
  `src/js/measure-ui.js` (outils en 2 ou n clics, échelle par page `doc.measure.scales[indice] = { mmPerPt, source: 'ratio' | 'points', ratio }`,
  calibrage `m-calib` à deux points + boîte `#mcdlg`, valeur figée `lockedText`). `m-dim` v1 : `points [A, B]`, `offset` (défaut 20 pt),
  cote toujours alignée sur A-B, valeur « toujours au-dessus » de la ligne de cote.
- Aimantation : `src/snap-geometry.js` (segments des tracés par `getOperatorList`, extrémités + intersections, grille), cache par page
  (`runtime.mxSnap[uid]`), réglage `snap`, Alt = libre, Maj = 15°. Utilisée par les outils de mesure et la pointe de la légende.
- Zoom : `viewer.setZoom(doc, z, ev)` ; Ctrl+molette ×1,1 par cran (bornes MIN_SCALE / MAX_SCALE) ; l'ancrage garde la **fraction de défilement**
  (`scrollLeft / scrollWidth`), faux avec les marges fixes, les espaces entre pages et une page centrée : d'où le zoom « au pif ».
- Objets : `src/shapes.js` (géométrie, primitives communes aperçu / écriture), poignées `src/js/annot/select.js` (`handlesOf`) et
  `drag.js` (`startHandleDrag`), historique `src/doc-model.js`, pages `src/page-ops.js` (sources de pages remplaçables : précédent du caviardage).

## Phases

1. **Zoom ancré** : module pur `src/zoom-anchor.js` (point de page sous le curseur invariant ; facteur par cran / pincement) ;
   `viewer.setZoom` repère la page sous le curseur et recalcule le défilement après la mise en page. Tests : `test-zoom-anchor` (pur),
   `test-zoom-ui` (Ctrl+molette réelle par CDP, point de la page sous le curseur avant / après).
2. **Accroches** : module pur `src/osnap.js` (10 modes, priorité, tolérance en pixels écran, acquisition de segments pour Parallèle /
   Prolongement, Ortho) ; `snap-geometry.extract` enrichi (courbes aplaties, cercles / ellipses, rectangles) ; géométrie des objets Orical
   de la page (cache par état du document). Barre d'accroches dans la barre d'état, F3 (accroches), F8 (Ortho), réglage de tolérance.
   Branchées sur tous les outils de mesure, la pointe de la légende et les poignées de points. Tests : `test-osnap`.
3. **Cote associative** : module pur `src/dimension.js` (orientation auto 15°, géométrie H / V / alignée, valeur, offset au 3ᵉ clic,
   texte par défaut / `textOffset`, ticks, migration v1) ; outil `m-dim` en 3 clics (H / V / A, Échap) ; poignées p1, p2, décalage, texte ;
   double-clic = texte forcé ; calibration assignable à la page, à toutes les pages ou au bloc. Tests : `test-dimension`, `test-dim-ui`.
4. **Blocs** : `doc.blocs` (historique), module pur `src/blocs.js` (transformations, enfants liés) + `src/bloc-pdf.js` (réécriture du contenu de
   la page : invocation de la Form XObject déplacée / mise à l'échelle / retirée, ou masque blanc sur la bbox) ; la page modifiée devient une
   source de pages (même mécanisme que le caviardage : aperçu = écriture). Tests : `test-blocs`.
5. **Retouches** : module pur `src/retouches.js` (écarts entre l'état à l'ouverture et l'état courant, ops réduites, cumul avec les
   retouches déjà embarquées) ; menu « Exporter les retouches pour ifcplans » ; `OricalPDFState.retouches` à l'enregistrement. Tests : `test-retouches`.
6. **Format, schémas, rétrocompat, doc, build** : `docs/schemas/*.schema.json`, validateur minimal sans dépendance (`test/lib/json-schema-lite.js`),
   `test-format-v2` (v1 migré, v2 écrit, retouches), README / aide, suite complète, `npm run dist`.

## État v2 (lecture / écriture)

- Écriture toujours en v2 (`v: 2`, `/V 2`) ; lecture v1 migrée en mémoire (aucune réécriture tant que l'utilisateur n'enregistre pas).
- Conversion des indices de page **à la frontière** (contrat § 2 : pages à partir de 1) : `edits[].page`, `blocs[].page` et les clés de
  `measure.scales` sont écrits à partir de 1 en v2 et relus en indices internes à partir de 0 ; `streams[].i`, `images[].page` et les ancres
  de numérotation restent des indices techniques à partir de 0 (« champs v1 conservés tels quels »). Décision consignée au journal.
- En mémoire, une cote garde `points` (tout le moteur d'objets s'appuie dessus) ; `p1` / `p2`, `textOverride` / `lockedText`, `style` sont
  produits à l'écriture et relus (v2 : `p1` / `p2` priment, `textOverride` prime sur `lockedText`, `style.*` prime sur les champs plats).

## Risques

- Rétrocompatibilité v1 : les PDF « Modifiables » 1.2 → 1.5 doivent se rouvrir (migration testée) ; un Orical 1.5 qui ouvre un PDF v2 se
  replie en « aplati » (raison `version`), comme prévu par le contrat.
- Base des numéros de page (0 en v1 réel, 1 dans le contrat) : à confirmer côté ifcplans (question ouverte).
- Pages multi-échelles : résolution cote → bloc → page → `*` ; le panneau Mesures et le CSV suivent la même résolution.
- Déplacement d'un bloc : la page devient une page reconstruite (comme après une opération de pages) : signets / liens internes du PDF
  d'origine non conservés à l'écriture (limite déjà connue des opérations de pages).
- Changement visible : position par défaut du texte d'une cote = côté opposé au segment p1-p2 (contrat § 5) au lieu de « toujours au-dessus ».
