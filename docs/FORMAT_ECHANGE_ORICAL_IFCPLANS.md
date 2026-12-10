# Format d'échange Orical PDF ↔ ifcplans

**Version du document : 1.0** — 2026-12-03. Contrat commun aux dépôts Orical PDF et ifcplans. En cas de conflit avec une ancienne note (`docs/FORMAT_ORICAL.md` v1), ce document prime pour tout ce qui concerne l'état v2, les blocs, les cotes associatives et les retouches.

Les deux outils peuvent être mis à jour **en parallèle** : ifcplans écrit le format v2 seulement si `orical.format: v2` ; tant que la clé vaut `v1` (défaut), les PDF restent lisibles par Orical actuel.

---

## 1. Objet et versions

| Contrat | Champ | Valeur actuelle | Lecture des versions antérieures |
|---|---|---|---|
| État embarqué dans le PDF (catalogue `/OricalPDF`, type `/OricalPDFState`) | `v` | **2** | Orical v2 lit `v: 1` et migre en mémoire. Un Orical v1 ouvrant un PDF `v: 2` se replie en « aplati » (raison `version`), comme aujourd'hui. |
| Fichier (ou bloc) de retouches | `format` + `version` | `"orical-ifcplans-retouches"` **1** | ignorer un fichier dont `format` est inconnu ; refuser une `version` > 1 avec un message clair. |

Noms JSON en **camelCase**, comme l'état v1 (`lockedText`, `nextId`, `mmPerPt`). Pas de copie de code d'un dépôt dans l'autre : seul ce contrat est partagé.

---

## 2. Unités et conventions

- **Coordonnées** : points PDF, origine **en bas à gauche** de la page. 1 pt = 25,4/72 mm (≈ 0,352777… mm papier).
- **Page** : entière, **à partir de 1**.
- **Bbox** : `[x0, y0, x1, y1]` en pt, avec `x0 < x1` et `y0 < y1`.
- **Couleurs** : `[R, G, B]` dans `[0, 1]`.
- **Textes** : WinAnsi (cp1252) uniquement dans le PDF ; pas de ≈, →, ≤ (écrire « env. », « - », « <= »). Fichiers JSON d'échange : UTF-8.
- **Distances affichées** : millimètres réels, précision par défaut **0** (entier, règle ORI-02).
- **Offset d'une cote** : en pt, distance signée de la ligne de cote au segment `p1→p2`. Positif = à gauche en allant de p1 vers p2 (sens trigonométrique).
- **Échelle** : `mmPerPt` = millimètres **réels** par point PDF. Lien avec le rapport classique 1:N : `mmPerPt = N × 25,4 / 72`. Exemples : page 1:100 → `mmPerPt = 35,277…` ; détail 1:20 → `mmPerPt = 7,055…`.
- **Horodatage** du fichier de retouches : ISO 8601 avec décalage (ex. `2026-12-03T08:44:00+01:00`).

---

## 3. Identifiants

Deux identifiants coexistent, ils ne se remplacent pas.

| Champ | Portée | Forme | Rôle |
|---|---|---|---|
| `id` | un PDF, une session Orical | entier (comme `nextId` v1) pour les `edits` ; chaîne courte pour les blocs (`"D3"`, `"VUE-NORD"`, `"CART-1"`) | identifiant de travail dans le document ouvert |
| `stableId` (édits) / `sourceId` (blocs) | **stable d'une génération à l'autre** | chaîne déterministe, voir ci-dessous | appariement des retouches après régénération |

**Construction de `stableId` / `sourceId` (générateur ifcplans)** — déterministe à partir de l'IFC, **jamais** de l'ordre des pages ni du numéro affiché (D1…Dn peut changer) :

- détail : `DET:<clé-fonctionnelle>` — ex. `DET:recouvrement-toles:porte:F1` ou `DET:<guid-ifc>:<type>`
- vue / élévation : `VUE:<façade>:<role>` — ex. `VUE:NORD:elevation`
- coupe de couverture : `COU:<versant>:<role>`
- cartouche : `CART:<role-page>` — ex. `CART:plans:1`
- feuille de calepin : `CAL:<REP>` — ex. `CAL:CC1`
- bulle / texte : `BUL:<REP>:<ancre>` — ex. `BUL:CC1:x112.4:y240.1` (ancre arrondie à 0,1 pt **dans le repère du bloc**, pas de la page)
- cote : `DIM:<nature>:<clé>` — ex. `DIM:egout:panne-P12`, `DIM:recouvrement:about-gauche:D3`

Caractères autorisés : `A-Z a-z 0-9 _ : . -`. Pas d'espace. Même entrée IFC ⇒ même identifiant, toujours.

Le fichier de retouches porte **les deux** (`id` + `stableId`/`sourceId`) dès qu'ils existent. ifcplans apparie d'abord sur `stableId`/`sourceId`, puis se rabat sur l'heuristique v1 (page + type + texte normalisé + ancre ±4 pt, table de renumérotation des détails).

---

## 4. Échelles

Une page de plan peut contenir **plusieurs détails à des échelles différentes**. L'échelle d'une mesure se résout dans cet ordre (le premier défini gagne) :

1. `scale` porté par la cote elle-même ;
2. `scale` du bloc nommé par `blocId` ;
3. `measure.scales[<page>]` (comportement v1, une échelle par page) ;
4. sinon : afficher la distance papier en pt convertie en mm papier, avec le suffixe `*` (comme aujourd'hui sans calibration).

Objet `scale` :

```json
{ "mmPerPt": 7.0555555556, "source": "bloc", "ratio": 20, "unit": "mm" }
```

- `mmPerPt` (nombre, obligatoire) : voir §2.
- `source` : `"ratio"` | `"calibration"` | `"bloc"` | `"page"`.
- `ratio` : N du 1:N, si connu (optionnel si seule une calibration a fourni `mmPerPt`).
- `unit` : toujours `"mm"` pour ce contrat.

Outil de calibration (Orical) : l'utilisateur clique deux points, saisit la distance réelle en mm, assigne le résultat à la page **ou** à un bloc / une région. Cela écrit un objet `scale` avec `source: "calibration"`.

Valeur affichée d'une cote **sans** texte forcé :

`texte = arrondi( distance_pt(p1, p2) × mmPerPt , precision )`  
avec `precision` = `measure.precision` (défaut 0). Le séparateur décimal, s'il apparaît, est la virgule.

---

## 5. Cote associative (`type: "m-dim"`)

Le type v1 `m-dim` est **conservé et étendu**. Pas de nouveau nom de type : un Orical v2 qui relit un `m-dim` v1 le migre en mémoire (§8).

```json
{
  "type": "m-dim",
  "id": 142,
  "stableId": "DIM:egout:panne-P12",
  "page": 2,
  "p1": [120.5, 300.0],
  "p2": [220.5, 300.0],
  "points": [[120.5, 300.0], [220.5, 300.0]],
  "offset": 14.0,
  "orientation": "horizontal",
  "scale": { "mmPerPt": 7.0555555556, "source": "bloc", "ratio": 20, "unit": "mm" },
  "textOverride": null,
  "lockedText": null,
  "textOffset": [0, 0],
  "style": { "size": 7, "color": [0, 0.45, 0.8], "width": 0.8, "tick": "arrow", "extGap": 2, "extOver": 4 },
  "size": 7,
  "color": [0, 0.45, 0.8],
  "width": 0.8,
  "label": "",
  "blocId": "D3"
}
```

| Champ | Obligatoire | Description |
|---|---|---|
| `type` | oui | `"m-dim"` |
| `id` | oui | entier de session |
| `stableId` | si vient d'ifcplans | voir §3 |
| `page` | oui | page 1-based |
| `p1`, `p2` | oui en v2 | points de définition, pt PDF. Ce sont eux que l'utilisateur déplace ; la cote se recalcule en direct |
| `points` | oui à l'écriture | `[p1, p2]` — **toujours émis** pour rester lisible si un lecteur ne connaît que la v1 |
| `offset` | oui | voir §2, défaut 12 |
| `orientation` | oui en v2 | `"horizontal"` \| `"vertical"` \| `"aligned"` |
| `scale` | non | override d'échelle ; sinon résolution §4 |
| `textOverride` | non | si chaîne non nulle, c'est le texte affiché (la géométrie continue de suivre p1/p2). `null` ou absent = valeur calculée |
| `lockedText` | écriture | **alias v1** de `textOverride` : à la lecture, `textOverride` prime, sinon `lockedText`. À l'écriture v2, émettre les deux avec la même valeur (ou `null`) |
| `textOffset` | non | `[tx, ty]` en pt, déplacement du texte par rapport à sa position par défaut (milieu de la ligne de cote, décalé de 0,85 × `size` du côté opposé au segment p1-p2) |
| `style` | non | `size`, `color`, `width`, `tick` (`"arrow"` \| `"tick"` \| `"dot"`, défaut `"arrow"`), `extGap` (défaut 2), `extOver` (défaut 4). Si présent, `style.*` prime sur les champs plats |
| `size`, `color`, `width`, `label` | v1 | conserver à la racine pour compatibilité |
| `blocId` | non | id court du bloc parent (§6) |
| `locked` | non | `true` = position verrouillée dans l'éditeur Orical (ni déplacement, ni poignées, ni suppression ; propriétés modifiables). Absent = déverrouillé. Commun à TOUS les objets de l'état v2 ; sans effet sur le dessin ; jamais émis comme modification (`edit`) dans les retouches. Un lecteur qui ne le connaît pas l'ignore |

**Pose en 3 clics (Orical, comme Tekla)** : clic 1 = p1, clic 2 = p2, clic 3 = placement de la ligne de cote (fixe `offset`). Orical ne crée plus que des cotes `"aligned"` (parallèles à p1-p2 ; une cote horizontale ou verticale se pose avec Ortho, F8, qui rend p1-p2 horizontal ou vertical) : ni seuil de 15°, ni touches H / V / A à la création. Orical LIT toujours les trois orientations (`"horizontal"`, `"vertical"`, `"aligned"`) à l'identique (rendu, écriture PDF, état v2, retouches) ; une cote `"horizontal"` / `"vertical"` existante (fichier antérieur ou produite par ifcplans) peut être convertie en `"aligned"` depuis le panneau Propriétés (pas de retour vers H / V). **Échap** annule la pose en cours.

**Édition après pose** : poignées sur p1 et p2 (la valeur, la ligne, les attaches et le texte suivent), poignée d'offset (seule la ligne de cote et le texte se déplacent, p1/p2 restent), glisser le texte (écrit `textOffset`). Double-clic sur le texte : saisie d'un `textOverride` (champ vide = revenir au calcul).

**Rendu** : lignes d'attache depuis p1 et p2 vers la ligne de cote, départ à `extGap` pt du point, dépassement `extOver` pt au-delà de la ligne de cote ; flèches ou ticks aux deux extrémités (longueur min(7, d/3) pt, comme v1) ; texte WinAnsi.

**Hors périmètre de cette version** : cotes en chaîne (une série qui partage des points). Prévoir le modèle pour ne pas se fermer la porte (une cote = toujours deux points), mais ne pas les implémenter maintenant.

---

## 6. Bloc

Un bloc est un objet sélectionnable qui groupe une **région de dessin** (détail, vue, cartouche, feuille de calepin) et les annotations qui lui sont liées.

```json
{
  "id": "D3",
  "sourceId": "DET:recouvrement-toles:porte:F1",
  "page": 2,
  "bbox": [40.0, 80.0, 220.0, 260.0],
  "label": "Détail D3 — Recouvrement toles",
  "kind": "detail",
  "scale": { "mmPerPt": 7.0555555556, "source": "ratio", "ratio": 20, "unit": "mm" },
  "xobject": "XO-D3",
  "origin": [40.0, 80.0]
}
```

| Champ | Obligatoire | Description |
|---|---|---|
| `id` | oui | identifiant court, unique dans le PDF |
| `sourceId` | si vient d'ifcplans | identifiant stable §3 |
| `page` | oui | |
| `bbox` | oui | emprise en coordonnées **page** |
| `label` | oui | libellé affiché (WinAnsi) |
| `kind` | oui | `"detail"` \| `"vue"` \| `"coupe"` \| `"cartouche"` \| `"calepin"` \| `"autre"` |
| `scale` | non | échelle de la région ; recommandée pour tout `detail`, `vue`, `coupe`, `calepin` |
| `xobject` | non | nom de la Form XObject PDF qui contient le dessin du bloc (sans le préfixe `/` ou avec, mais toujours la même convention dans un PDF : recommander sans `/`, ex. `"XO-D3"`) |
| `origin` | non | point d'insertion de la XObject en coordonnées page (défaut : `[bbox[0], bbox[1]]`) |

Tableau `blocs` à la racine de l'état v2 (tableau vide si aucun).

**Comportement dans Orical** :

- sélection, déplacement, suppression, mise à l'échelle du bloc ;
- toutes les annotations et cotes dont `blocId` vaut `id` **suivent** (translation ou scale autour de l'origine du bloc) ;
- à la suppression : retirer ou masquer le contenu vectoriel du bloc **et** les annotations liées. Si une Form XObject est déclarée, il suffit de ne plus l'invoquer (et, si elle n'est plus référencée, de pouvoir la laisser dans les ressources). Sinon, repli : rectangle de masque opaque (couleur de fond de page) sur la `bbox`, clairement inférieur — le générateur est encouragé à fournir la XObject ;
- le déplacement écrit une translation de `origin` / `bbox` et des objets liés, pas une copie aplatie.

---

## 7. Liaison des annotations

Tout objet de `edits[]` (`add`, `callout`, `m-dim`, et les types déjà existants) peut porter :

- `blocId` : rattachement au bloc (suit déplacement / suppression / scale) ;
- `stableId` : appariement inter-générations.

Un objet sans `blocId` est lié à la page seulement (comportement v1). Déplacer un bloc ne le déplace pas.

---

## 8. OricalPDFState v2

Catalogue PDF inchangé dans son principe : `/OricalPDF` → flux Flate `/Type /OricalPDFState /V 2` (le `/V` PDF suit `v` JSON). JSON :

```json
{
  "v": 2,
  "app": "Orical PDF",
  "pages": 7,
  "edits": [],
  "blocs": [],
  "nextId": 142,
  "measure": {
    "scales": { "1": { "mmPerPt": 35.28, "source": "ratio", "ratio": 100 } },
    "unit": "mm",
    "precision": 0
  },
  "numbering": [],
  "streams": [],
  "images": {},
  "fields": [],
  "retouches": null
}
```

Champs v1 conservés tels quels (`edits`, `nextId`, `measure`, `numbering`, `streams`, `images`, `fields`, `app`, `pages`). Ajouts v2 : `blocs`, `retouches` (null ou objet §9, pour embarquer les retouches dans le PDF).

**Migration v1 → v2** (à l'ouverture, sans réécrire le fichier tant que l'utilisateur n'enregistre pas) :

- `v` devient 2 ;
- chaque `m-dim` : remplir `p1` / `p2` depuis `points` ; `orientation` déduite (seuil 15°) ; `textOverride` copié depuis `lockedText` s'il existe ; `scale` laissé vide (résolution §4 via la page) ;
- `blocs: []` — ne pas inventer de blocs ;
- le reste est inchangé.

**Écriture v2** : émettre `points` et `p1`/`p2`, `lockedText` et `textOverride`, champs de style à la racine et dans `style` si `style` est utilisé. Relecture : le lecteur Orical v2 doit continuer à vérifier le nombre de pages, les empreintes `streams[].hash`, retirer l'enveloppe `q`/`Q` et les ressources ajoutées, comme en v1. En cas d'échec : même repli aplati (`version`, `corrompu`, `pages`, `flux`, `empreinte`).

---

## 9. Fichier de retouches (`orical-ifcplans-retouches` v1)

Exporté par le menu Orical **« Exporter les retouches pour ifcplans »** (nom proposé : `<nom-du-pdf>_retouches.json`, UTF-8) et/ou embarqué dans `OricalPDFState.retouches` (même objet, sans obligation de dupliquer `source.pdf` si on est déjà dans le PDF).

```json
{
  "format": "orical-ifcplans-retouches",
  "version": 1,
  "app": "Orical PDF",
  "exportedAt": "2026-12-03T08:44:00+01:00",
  "source": {
    "pdf": "0000-00_Plans_de_pose.pdf",
    "hash": "sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    "pages": 10,
    "stateVersion": 2,
    "affaire": "0000-00"
  },
  "ops": []
}
```

`source.hash` : SHA-256 hex du fichier PDF exporté, préfixé par `sha256:`. `source.affaire` si elle est connue (métadonnée, sinon omise). `ops` est une liste ordonnée. Types d'opération :

**Bloc**

```json
{ "op": "deleteBloc", "id": "D7", "sourceId": "DET:angle-sortant:B-6:AGP1", "page": 4 }
{ "op": "moveBloc", "id": "D3", "sourceId": "DET:recouvrement-toles:porte:F1", "page": 2,
  "from": { "bbox": [40, 80, 220, 260], "origin": [40, 80] },
  "to":   { "bbox": [60, 70, 240, 250], "origin": [60, 70] },
  "delta": [20, -10] }
{ "op": "scaleBloc", "id": "D3", "sourceId": "DET:recouvrement-toles:porte:F1", "page": 2,
  "from": { "bbox": [40, 80, 220, 260] },
  "to":   { "bbox": [40, 80, 310, 260] },
  "factor": [1.5, 1.0], "around": [40, 80] }
```

**Annotation ou cote** (`kind` : `"add"` \| `"callout"` \| `"m-dim"` …)

```json
{ "op": "delete", "kind": "callout", "id": 12, "stableId": "BUL:CC1:x10.0:y20.0", "page": 2, "blocId": "D3" }
{ "op": "move", "kind": "callout", "id": 12, "stableId": "BUL:CC1:x10.0:y20.0", "page": 2, "blocId": "D3",
  "from": { "x": 100, "y": 200, "tip": [80, 160] },
  "to":   { "x": 130, "y": 210, "tip": [80, 160] } }
{ "op": "move", "kind": "m-dim", "id": 44, "stableId": "DIM:egout:panne-P12", "page": 2, "blocId": "D3",
  "from": { "p1": [10, 10], "p2": [80, 10], "offset": 14, "textOffset": [0, 0] },
  "to":   { "p1": [10, 12], "p2": [80, 12], "offset": 18, "textOffset": [4, 0] } }
{ "op": "edit", "kind": "m-dim", "id": 45, "stableId": "DIM:recouvrement:about-L:D3", "page": 2,
  "changes": { "textOverride": "263", "lockedText": "263" } }
{ "op": "add", "kind": "callout", "id": 200, "stableId": null, "page": 2, "blocId": "D3",
  "object": { } }
```

Pour `move` : `from` / `to` portent les champs de position utiles au type (`add` : `x`, `y`, `rot` ; `callout` : `x`, `y`, `tip` ; `m-dim` : `p1`, `p2`, `offset`, `textOffset`). Pour `edit` : seulement les champs modifiés (texte, style, orientation…). Pour `add` : `object` est l'objet `edits[]` complet (ifcplans peut l'ignorer s'il ne resaisit pas les annotations créées à la main ; il doit au moins les consigner dans les points à vérifier).

Exporter **uniquement les écarts** par rapport à l'état à l'ouverture du PDF (pas une copie de tout l'état). Plusieurs ops sur le même objet restent dans l'ordre chronologique ; un lecteur peut les réduire (dernière position gagne, `delete` annule les `move`/`edit` précédents du même id).

---

## 10. Comment le générateur (ifcplans) déclare les blocs

Recommandé (format v2) :

1. Dessiner chaque détail / vue / coupe / cartouche / feuille de calepin dans une **Form XObject** dédiée.
2. L'invoquer sur la page à `origin`.
3. Ajouter une entrée dans `blocs[]` (`id`, `sourceId`, `bbox`, `label`, `kind`, `scale`, `xobject`, `origin`).
4. Poser les annotations et cotes dans `edits[]` avec `blocId` = `id` du bloc et `stableId` déterministe. Les cotes sont des `m-dim` v2 (`p1`, `p2`, `offset`, `orientation`, `scale` ou héritage du bloc, `textOverride` si la valeur est figée par règle métier).

Repli acceptable si la XObject n'est pas encore en place : renseigner quand même `blocs[]` avec la `bbox` et `scale`, laisser `xobject` absent. Orical pourra déplacer/supprimer le groupe d'annotations, mais le dessin sous-jacent ne suivra que via le masque de suppression (§6) — à éviter dès que le mode v2 est activé.

`id` court (ex. `"D3"`) peut suivre la numérotation affichée. `sourceId` ne doit **pas** changer si le détail est renuméroté D3 → D2.

---

## 11. Relecture par ifcplans (ORI-05 étendu)

Entrées possibles, dans cet ordre de préférence : (1) PDF Orical dont l'état v2 contient `retouches`, (2) le même PDF + un fichier `*_retouches.json` passé en CLI `--retouches` ou détecté à côté du PDF / dans `jobs/`, (3) ancien comportement v1 si aucune op n'est disponible (appariement flou).

Application dans `jobs/<affaire>.yaml`, section `retouches:` (créée si besoin, ne pas écraser le reste du fichier) :

```yaml
retouches:
  source_hash: "sha256:…"
  details:
    exclus: ["DET:angle-sortant:B-6:AGP1"]    # deleteBloc → sourceId
  annotations:
    exclus: ["BUL:…", "DIM:…"]                 # delete
    positions:                                 # move / edit, clé = stableId ou sourceId
      "BUL:CC1:x10.0:y20.0":
        page: 2
        x: 130
        y: 210
        tip: [80, 160]
      "DIM:egout:panne-P12":
        page: 2
        p1: [10, 12]
        p2: [80, 12]
        offset: 18
        textOffset: [4, 0]
        textOverride: null
  blocs:
    positions:
      "DET:recouvrement-toles:porte:F1":
        page: 2
        delta: [20, -10]
```

À la régénération : après le placement automatique, réappliquer ces positions par `stableId`/`sourceId`. Si un objet a disparu de la nouvelle génération, l'ignorer et le noter dans Points à vérifier. Si une bulle reportée **chevauche** une autre, conserver la position automatique (règle ORI-05 déjà posée) et le noter. Les `details.exclus` existants (liste de libellés ou d'id) restent valides ; y ajouter les `sourceId` issus de `deleteBloc` sans dupliquer. Un `scaleBloc` est consigné mais n'a pas à être rejoué tant que le générateur impose l'échelle du détail (le noter en question ouverte si le cas se présente).

---

## 12. Schéma JSON (contrat)

Les dépôts publient une copie de ces schémas :

- Orical et ifcplans : `docs/schemas/orical-pdf-state-v2.schema.json`
- Orical et ifcplans : `docs/schemas/orical-ifcplans-retouches.schema.json`

JSON Schema draft 2020-12. Extraire les types du présent document. Contraintes minimales à faire respecter par les tests :

- `OricalPDFState` v2 : `v` = 2, `edits` et `blocs` tableaux, `nextId` entier ≥ 1, chaque `m-dim` a `p1`, `p2`, `points` (cohérents), `offset`, `page`, `orientation` ∈ {horizontal, vertical, aligned} ;
- retouches : `format` exact, `version` = 1, `ops` tableau, chaque op a `op` ∈ {deleteBloc, moveBloc, scaleBloc, delete, move, edit, add} ;
- coordonnées : tableaux de 2 nombres finis ; bbox de 4 nombres avec x0 < x1, y0 < y1 ;
- `mmPerPt` : nombre fini > 0.

---

## 13. Config ifcplans

```yaml
orical:
  format: v1          # v1 (défaut, PDF lisibles par Orical actuel) | v2 (blocs + cotes associatives)
  mode: auto          # auto | orical | python (inchangé)
```

Écrire le format v2 dès que le code est prêt, mais laisser le **défaut à v1** jusqu'à ce que l'utilisateur bascule la clé, après mise à jour d'Orical. Les tests du writer v2 passent `orical.format: v2` explicitement.

---

## 14. Hors périmètre (cette version)

- Cotes en chaîne (prévoir le modèle, ne pas livrer l'outil).
- Recréation par ifcplans des annotations entièrement **ajoutées** à la main dans Orical (`op: add` sans `stableId`) : consignées, pas rejouées.
- Changement du dessin IFC sous un bloc déplacé (le dessin est régénéré ; seule la position du bloc / des annotations est rejouée).

---

## 15. Implémentation Orical (état au 2026-12-03, branche `orical-cotes-accroches-blocs`)

Précisions et écarts de la mise en œuvre, à valider côté ifcplans (détail des choix : `docs/JOURNAL_AUTONOME.md`) :

- **Cotes v1 migrées** : orientation `horizontal` / `vertical` seulement si la cote v1 l'est exactement, sinon `aligned` (le seuil de 15°
  aurait changé la valeur affichée des cotes obliques). Champ Orical supplémentaire `textAnchor: "above"` : texte au-dessus de la ligne
  pour le lecteur (rendu ≤ 1.5, identique au pixel). Les cotes créées depuis suivent le § 5 (texte du côté opposé au segment).
- **Valeur d'une cote horizontale / verticale** : longueur projetée sur l'axe (|dx| ou |dy|), cohérente avec le dessin ; le § 5 écrit
  `distance_pt(p1, p2)`. Le texte affiché garde le suffixe d'unité (« 1411 mm »).
- **Échelles** : `source: "points"` des états v1 est relu et réécrit `"calibration"`.
- **Mise à l'échelle d'un bloc** d'un facteur k : `mmPerPt` (et `ratio`) du bloc divisés par k, les cotes du bloc gardent leur valeur réelle.
- **Retouches** : écart d'état entre l'ouverture et l'enregistrement (un objet déplacé plusieurs fois = un seul `move`) ; les objets d'un
  bloc déplacé reçoivent aussi leur `move`. Sessions successives : opérations ajoutées à la suite, `source` de la première ouverture
  gardée. Une copie (Ctrl+D, collage, page dupliquée) perd son `stableId` (elle part en `add`). `source.affaire` : omise (non lue).
