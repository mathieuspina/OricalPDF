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
