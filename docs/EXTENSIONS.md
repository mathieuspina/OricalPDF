# Extensions signées — étude (lot 0)

État : lot 0 (étude) ; lot 1 (processus principal) et lot 2 (façade et chargement dans la fenêtre, § 3 bis) FAITS. Ce document fixe le format, le chargement, l'API et le plan des lots 1 à 4. Décisions déjà prises (non
rediscutées ici) : seules les extensions d'Orical existent, signées Ed25519 ; tout paquet non signé ou mal signé est refusé ; tout ce qui est
payant sera une extension ; l'application reste hors ligne (installation depuis un fichier local `.oricalext`) ; le droit d'usage passe par
`Entitlements.has(id)` (processus principal), qui renvoie `true` pour `entitlement: null` et `false` sinon tant que le module de licence
n'existe pas.

Principe de confiance : une extension signée est du code d'Orical, **de confiance**, exécuté dans la fenêtre avec les mêmes droits que
l'application (pas de bac à sable multi-éditeurs). La signature est la seule barrière ; `permissions` est une déclaration contrôlée par la
façade (garde-fou contre les erreurs, pas une frontière de sécurité). Le processus principal ne lit que des données (manifeste, fichiers)
et n'exécute **jamais** de code d'extension (API v1 = rendu seulement).

## 1. Format du paquet `.oricalext`

**Conteneur : ZIP**, produit uniquement par `scripts/ext-pack.js`, lu par **fflate** (MIT, aucune dépendance, déjà présent : dépendance de
`@cantoo/pdf-lib`, déjà dans THIRD_PARTY_LICENSES ; à copier dans `vendor/fflate/` par copy-vendor, car `node_modules` n'est pas
embarqué). Justification :
- ZIP : inspectable par le support (Explorateur Windows), outillage existant, compression ; un format maison n'apporterait que du code à
  maintenir (la sécurité vient de la signature, pas du conteneur).
- fflate plutôt que yauzl : yauzl (MIT) a 2 dépendances (fd-slicer, buffer-crc32) ; fflate n'en a aucune, est déjà livré (licence déjà
  inventoriée) et son `filter` donne la taille décompressée déclarée de chaque entrée **avant** décompression (refus des « bombes »).
- zip64 (VÉRIFIÉ au lot 1, fflate 0.8.3) : lu correctement si l'archive a sa **fin de répertoire zip64** (EOCD64 : taille exacte d'une
  entrée de 4,4 Go, 65 538 entrées) et par le lecteur en flux (`Unzip` : 4,4 Go décompressés à l'octet près en 5,8 s) ; SANS fin de
  répertoire zip64, la taille d'une entrée > 4 Go est annoncée 0xFFFFFFFF → refusée par ext-verify (« paquet zip64 non pris en charge »).
  **Pour les gros paquets (pack IA), ext-pack DEVRA écrire la fin de répertoire zip64** (fflate n'écrit pas le zip64) et la lecture passera
  au lecteur en flux. En v1 (limites ci-dessous, ≤ 256 Mo), le zip64 n'est jamais nécessaire.
- Signature : `crypto.verify(null, octets, cléPublique, signature)` natif (Ed25519), aucune dépendance. VÉRIFIÉ au lot 1 dans le processus
  principal d'Electron 33.4.11 (Node 20.18.3) : signature faite par Node 24 vérifiée dans Electron et inversement, bit modifié refusé.

Contenu de l'archive :
```
manifest.json        (signé : octets EXACTS, pas de canonicalisation)
signature.json       { "alg": "Ed25519", "keyId": "orical-2026", "sig": "<64 octets en base64>" }
entry.js, … , icons/…, style.css   (tous listés dans manifest.files)
```

`manifest.json` :
```
{
  "format": 1,
  "id": "tech-stamps",                 // ^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$
  "name": "Tampons techniques",
  "version": "1.0.0",                  // x.y.z (même règle que la recherche de mise à jour)
  "minAppVersion": "1.7.0",            // maxAppVersion facultatif
  "apiVersion": 1,
  "publisher": "Orical",
  "description": "…",
  "entitlement": null,                 // null | "ia.local" | "metier.<client>" (^[a-z0-9]+(\.[a-z0-9-]+)*$)
  "private": false,                    // true = pack remis à un client, jamais listé dans une future bibliothèque
  "entry": "entry.js",                 // module ES du rendu, doit exporter activate(api) (deactivate facultatif)
  "styles": ["style.css"],             // facultatif
  "permissions": ["ribbon", "tools", "objects", "document.read", "document.write", "settings", "help"],
  "files": { "entry.js": "<sha256 hex>", "tech-stamps.js": "…", "style.css": "…" }
}
```

Règles de refus (toutes, avec une raison en français) :
- noms d'entrée : relatifs, séparateur `/`, segments `[A-Za-z0-9._-]+`, ni `..`, ni `.` seul, ni `/` initial, ni `\`, ni `:`, ni
  doublon (casse ignorée, Windows) ; ni lien symbolique, ni entrée chiffrée ; extensions autorisées : `.js .mjs .css .svg .png .json .txt`
  (`.wasm`, `.woff2` ajoutés quand un lot en aura besoin) ;
- l'ensemble des fichiers de l'archive (hors manifeste et signature) = EXACTEMENT les clés de `files` (ni fichier en plus, ni en moins) ;
- limites v1 (constantes) : manifeste et signature ≤ 256 Ko, ≤ 2 000 fichiers, ≤ 64 Mo par fichier, ≤ 256 Mo décompressés au total ;
- `keyId` inconnu, signature invalide, manifeste invalide, `apiVersion` non prise en charge, `minAppVersion` > version de l'application,
  identifiant d'une extension intégrée (sauf l'extension intégrée elle-même), empreinte différente.

Ordre de vérification à l'installation (rien n'est écrit dans le dossier final ni exécuté avant la fin) : répertoire central → noms et
tailles → `manifest.json` + `signature.json` décompressés → signature → manifeste → compatibilité → ensemble des fichiers → décompression
dans `extensions/.staging-<aléa>/` avec empreinte calculée au fil de l'écriture → comparaison → bascule (ancien dossier renommé, nouveau
renommé, ancien supprimé). Échec à n'importe quelle étape = dossier temporaire supprimé, installation précédente intacte.

## 2. Chargement dans le rendu (CSP stricte, sandbox)

- `protocol.registerSchemesAsPrivileged([{ scheme: 'orical-ext', privileges: { standard: true, secure: true, corsEnabled: true } }])`
  **avant** `ready` (main.js, à côté de `app.setPath('userData', …)`), puis `protocol.handle('orical-ext', …)` sur la session de la fenêtre.
- Adresse : `orical-ext://<id>/<chemin>`. Le gestionnaire (ext-main.js) ne répond qu'à **GET**, seulement si `<id>` est une extension
  **chargée** (signée, active, compatible, droit accordé) ; chemin décodé UNE fois, refusé s'il contient `\`, `%2f`, `..` ou un segment
  vide, normalisé (`path.posix.normalize`) et **présent dans `manifest.files`** (liste blanche exacte, pas seulement « dans le dossier ») ;
  fichier lu, **empreinte recalculée à chaque lecture** et comparée (fichier modifié après installation = 404 + journal) ; réponse avec
  le type MIME de l'extension, `X-Content-Type-Options: nosniff`, `Access-Control-Allow-Origin: *` (nécessaire : la page est en `file://`,
  origine opaque, et les modules ES sont chargés en mode CORS). Tout le reste : 404.
- CSP de `src/index.html` SEULEMENT (print-worker.html inchangé : il ne reçoit que des PDF composés) :
  `script-src 'self' orical-ext:` ; `style-src 'self' orical-ext:` ; `img-src 'self' data: blob: orical-ext:`. Inchangés : `connect-src
  'self'`, `worker-src`, `font-src`, `default-src 'none'`, pas de `unsafe-eval`. Conséquence voulue : une extension ne peut pas `fetch`
  (ses données sont des modules JS) ni importer les modules `file://` du cœur (origine différente) : elle passe par la façade.
- **installNetGuard** : `orical-ext:` n'est pas un réseau, mais `webRequest.onBeforeRequest` VOIT ces requêtes (vérifié au lot 1) :
  `orical-ext` est ajouté à la liste des schémas LOCAUX de app-info.js (décision de l'utilisateur du 2026-12-10, option A ; seul écart à
  « installNetGuard inchangé »). Test : compteur à 0 avec des extensions chargées ; https toujours bloqué ET compté par la garde (CSP
  contournée par CDP, `Page.setBypassCSP` + `Page.reload`, pour atteindre la garde). Aucune connexion réseau ajoutée.
- Privilège `supportFetchAPI` NON accordé : `fetch('orical-ext://…')` échoue (en plus de `connect-src 'self'`) ; une extension lit ses
  données par `import`. Chromium garde en mémoire l'échec d'un module pour la page : l'application appelle `ext:loaded` AVANT tout import.
- Chargement : `import('orical-ext://<id>/<entry>')` depuis le rendu, styles par `<link rel="stylesheet">`.

## 3. Façade `src/js/ext-api.js` (apiVersion 1)

`activate(api)` reçoit un objet propre à l'extension (identifiant et permissions liés). Points de branchement actuels :

| API | Branchement actuel | Changement nécessaire |
|---|---|---|
| `commands.register(id, fn, { state })` | `commands` (src/js/app.js l. 428) + clic du ruban (l. 474) ; état actif / grisé dans `refreshRibbon` (l. 283, cas codés en dur, ex. `tech-menu`) | sortir `commands` dans `src/js/commands.js` (registre importé par app.js) + table `state[id](doc) → {active, disabled}` lue par refreshRibbon. Identifiants imposés `ext-<id>-…` (anciens identifiants permis pour une extension intégrée, voir § 7) |
| `ribbon.addGroup(tab, { label, id })` / `ribbon.addButton({ tab, group, after, cmd, label, icon, title, size, menu, pressable, hidden })` | panneaux `#rpanel-<onglet>`, groupes `.rgroup[aria-label]`, boutons `.rbtn[data-cmd]` (index.html) | **point d'injection** : un groupe ajouté va en fin d'onglet (avant `#fav-group` sur Accueil) ; un bouton va dans un groupe existant désigné par son libellé, après un `data-cmd` donné. Le balisage est généré par une seule fonction (mêmes classes que les 114 boutons existants, qui ne sont pas réécrits). Icône : nom Lucide déjà livré (`data-icon`) ou `orical-ext://…svg` ou `data:` (masque CSS). Boutons cachés (`hidden`) = commandes épinglables (favoris). Chaque ajout repasse test-ribbon-layout-ui / test-click-ui |
| `tools.register(name, label, handlers)` | `registerTool` (annot/common.js l. 19 : `extTools`, `TOOLS`, `TOOL_LABELS`) | existe ; ajouter `tools.registerPlace(type, { create })` : `PLACE_TOOLS` (common.js l. 14), `case` d'events.js (l. 64) et branches de place.js (l. 24, l. 82) sont codés pour `tstamp` → table de poseurs |
| `objects.register(type, impl)` | `Shapes.register` + `Shapes.FRAME / SOLID / ASPECT_LOCKED` (shapes.js l. 36) ; `PdfEdit.registerType` (pdf-edit.js l. 107 : liste codée en dur avec `drawShape`) | exporter `PdfEdit.registerShapeType(type)` (draw = primitives partagées aperçu / écriture) ; type imposé `ext:<id>:<nom>` |
| `objects.fields(type, [...])` / `objects.patch(type, fn)` | `FIELDS` (annot/props-model.js l. 16 : listes `types` codées, ex. Opacité), `ALL` (l. 14), `propHooks` (l. 81), cas `tstamp`/`label` dans le correctif (l. 102) | `addTypeTo(champCommun, type)` ; `propHooks[type].patch(e, clé, valeur, measure)` à la place du cas codé |
| `panels.register({ id, title })` | panneaux flottants (props.js, panneau Mesures) | hôte générique (conteneur, ouvrir / fermer, position mémorisée) ; inutile pour les tampons |
| `events.on(nom, fn)` | bus `bus.on(...)` d'app.js (`doc-changed`, `pages`, `tool`, `zoom`, `view`) ; `DocModel.hooks.onAdd` (existe) | `documentOpened` / `documentClosed` à émettre dans `openFiles` / `openBytesTab` / fermeture ; `editAdded` = `DocModel.hooks.onAdd` ; `editsChanged` = `doc-changed` ; `scaleChanged` à émettre dans `Measure.applyScaleChange` / `DocModel.setMeasure` ; `toolChanged` = `tool` |
| `document.active()` / `.edits()` / `.add(o)` / `.update(ids, fn)` / `.measure()` | `DocModel.addEdit`, `DocModel.updateEdits` (une étape d'historique chacun), `store.active` | copies profondes en lecture (`document.read`) ; écriture (`document.write`) limitée aux types de l'extension |
| `settings.get()` / `.set(patch)` | `settings:get` / `settings:set` (main.js l. 328 : fusion au 1er niveau seulement) | IPC dédié `ext:settings-get/set(id, patch)` qui fusionne sous `ext.<id>` (sinon deux extensions s'écraseraient) |
| `help.addTopic({ id, title, html })` | `src/js/help-content.js` (tableau de rubriques), help-ui | ajout d'une rubrique après les rubriques du cœur |
| `ui.toast`, `ui.ask` | ui.js | ré-export |

Ordre au démarrage (app.js `init`, l. 686) : chargement des extensions **après** l'initialisation des modules du cœur (`TechUI.initTechStamps`
actuel) et **avant** `FavUI.initFavorites` (les favoris doivent voir les commandes des extensions) et avant `getInitialFiles` (un document
ouvert au lancement doit trouver ses types d'objets). Une extension qui lève une exception dans `activate` est marquée « en erreur »,
le reste démarre. Activer / désactiver / installer / supprimer prend effet au **redémarrage de la fenêtre** (bouton « Redémarrer
maintenant » après la question habituelle sur les documents non enregistrés) : pas de déchargement à chaud.

## 3 bis. Lot 2 livré (API v1 telle qu'implémentée)

Fichiers : `src/js/commands.js` (registre data-cmd → fonction + table d'état lue par refreshRibbon AVANT les cas du cœur),
`src/js/ext-api.js` (façade), `src/js/ext-loader.js` (chargement) ; crochets ajoutés au cœur : `Shapes.registered / unregister`,
`PdfEdit.registerShapeType / unregisterType / knownType`, `annot/common.unregisterTool`, `annot/place.placeObjects`,
`help-ui.addSection / removeSection`, événements de bus `doc-opened` / `doc-closed` (app.js).
- Démarrage : `ExtLoader.requestList()` (ext:loaded) au tout début de `init` (en parallèle), `loadAll` après les modules du cœur, avant
  `FavUI.initFavorites` et `getInitialFiles` ; une extension à la fois (ordre stable du ruban) ; styles (`<link>`), `import()` de l'entrée,
  `activate(api)` (10 s au plus). Erreur (version d'API, style, import, `activate` absent / qui lève / trop long) : TOUT ce que l'extension
  a enregistré est retiré (commandes, boutons, groupes, outils, types d'objets, champs, correctifs, événements, rubriques d'aide, styles),
  statut `error` + raison dans `ExtLoader.state`, un toast, le reste démarre. `deactivate` n'est jamais appelé (pas de déchargement à chaud).
- Noms imposés : types d'objets et outils `ext:<id>:<nom>` (nom court accepté et préfixé ; un outil porte le nom du type qu'il crée :
  réglages de l'outil = valeurs par défaut du type au panneau Propriétés) ; commandes, groupes, rubriques `ext-<id>-<nom>` ; bouton d'un
  outil : `tool-<outil>` ; extension INTÉGRÉE seulement : `legacy.types` tels quels, `legacy.commands` (« tst-* » = préfixe).
- Permissions (sinon exception « permission « x » non déclarée dans le manifeste ») : `commands` ou `ribbon` pour commands.register ;
  `ribbon` ; `tools` ; `objects` ; `events` ; `document.read` (ou `document.write`) pour active / edits / measure ; `document.write` pour
  add / update ; `settings` ; `help`. `ui.toast` / `ui.ask` sans permission. `panels` : NON livré (lot ultérieur, inutile aux tampons).
- `commands.register(id, fn(btn), { state(doc) → { active, disabled } })` → identifiant complet ; une commande sans état est grisée sans
  document. `ribbon.addGroup(tab, { label, id, layout: 'stack' })` (fin d'onglet, avant les favoris) ; `ribbon.addButton({ tab, group,
  after, cmd, label, icon, title, size, menu, pressable, hidden })` : group = identifiant d'un groupe de l'extension ou LIBELLÉ d'un groupe
  existant, after = data-cmd, icon = nom Lucide livré, `orical-ext://<id>/…` ou `data:image` svg / png, size big | small, hidden = conteneur
  caché `#ext-cmds-<id>-<tab>` (commande épinglable en favori) ; `ribbon.refresh()`. Onglets : home, annotate, pages, document, forms,
  measure, view.
- `tools.register(nom, libellé, { down, move?, cancel?, finish?, escape?, keepSelection? })` (= registerTool, gestionnaires isolés par
  try / catch) ; `tools.registerPlace(nom, { label, create(pt, { page, rotation, defaults, measure }) → objet(s) })` : pose par clic, une
  étape, objets vérifiés (type de l'extension, page existante).
- `objects.register(nom, { label, primitives(o, measure, ctx), defaults?(), kind: 'frame' (seul genre en v1 : cx, cy, w, h, rot), solid?,
  aspectLocked?, noRotate?, bounds?, hit? })` : Shapes (cadre / plein / proportions) + écriture par les MÊMES primitives
  (registerShapeType). Primitives qui lèvent ou ne renvoient pas une liste : cadre barré rouge (écran ET PDF : jamais de perte silencieuse)
  + un toast. `objects.fields(type, ['color' | 'opacity' | 'width' | 'dash' | 'fill' | { k, label, kind, options, min, max, step, def,
  empty, when, get, group }])` (clés id / type / page refusées ; listes du cœur jamais mutées : nouveau tableau) ; `objects.patch(type,
  fn(copie, clé, valeur, measure) → clés | null)` (= propPatch ; id / type / page retirés du résultat).
- `events.on(nom, fn) → off` : documentOpened / documentClosed / toolChanged ({ doc, tool }) / editAdded ({ doc, edit }) / editsChanged /
  scaleChanged ({ doc, measure } : signature des échelles de page et de bloc comparée à chaque doc-changed, donc aussi après annuler).
  Charges utiles = copies ; `doc` = résumé { id, name, page, pageCount, tool, selection, dirty } (jamais l'objet interne).
- `document.active() / edits({ type }) / measure()` : copies ; `document.add(objet | liste)` (une étape, renvoie les ids) et
  `update(ids, fn(copie) → clés)` (une étape) : objets de l'extension seulement. `settings.get() / set(patch)` : IPC ext:settings-*
  (sous `ext.<id>`). `help.addTopic({ id, title, html })` : rubrique `ext-<id>-<id>` après celles du cœur. L'objet `api` est gelé.
- Test : `test-ext-api-ui` (39 ; extensions signées par clé éphémère préinstallées dans le profil de test, revérifiées au démarrage).

## 4. Objets d'une extension dans les documents

Type `ext:<id>:<nom>`. Vérifications :
- `editable-state.js` : `migrate` n'exige qu'un type textuel → accepté ; schéma v2 (`docs/schemas/orical-pdf-state-v2.schema.json`) :
  `type` = chaîne non vide, `stableId` accepte `:` → accepté.
- `retouches.js` : générique (`kind` = type, champs de position détectés) → accepté ; le contrat ifcplans doit mentionner les `ext:*`.
- **Bloquant 1** : `pdf-edit.js` l. 220 : type inconnu ⇒ l'enregistrement échoue (règle « jamais de perte silencieuse »).
- **Bloquant 2** : à la réouverture d'un PDF « Modifiable », `editable-pdf.read` retire le flux dédié (donc le dessin de TOUS les objets) et
  les redessine depuis l'état : sans l'extension, l'objet n'a plus d'apparence (`Shapes.primitives` ne connaît pas le type).

Changements proposés (lot 2b) :
1. À l'écriture, chaque objet `ext:*` reçoit dans l'état une **apparence figée** `frozen: { v: 1, prims: [...] }` = les primitives
   exactement dessinées (déjà le format commun aperçu / écriture ; coordonnées PDF ; les images renvoient aux images de l'état).
2. Type de repli dans le cœur pour tout `ext:*` non chargé : aperçu ET écriture = `frozen.prims` (même rendu au pixel), bornes / sélection
   depuis les primitives, objet **verrouillé** (ni déplacement, ni poignées, ni copie ; suppression permise), panneau Propriétés :
   « Objet de l'extension « … » (absente ou désactivée) : non modifiable ». Enregistrement possible, objet conservé tel quel. Un `ext:*`
   sans `frozen` (cas anormal) : conservé dans l'état, non dessiné, signalé.
3. État écrit en **v3** seulement s'il contient des objets `ext:*` (v2 sinon : aucun changement pour la version gratuite) ; un Orical ≤ 1.6
   voit une version inconnue et ouvre le PDF « normal » (annotations figées visibles + message), au lieu d'échouer à l'enregistrement.
4. `retouches.objectOut` n'exporte pas `frozen`.
Taille : quelques Ko par objet (primitives JSON), négligeable pour les tampons.

## 5. Stockage

- Installées : `%APPDATA%\Orical PDF\extensions\<id>\` (= `path.join(app.getPath('userData'), 'extensions')`, donc
  `ORICALPDF_USER_DATA` en test) : `manifest.json`, `signature.json`, fichiers ; `.staging-*` et `.old-*` nettoyés au démarrage.
- Intégrées : dossier `extensions/` de l'application (voir question Q1).
- `settings.json` : `extensions: { "<id>": { "enabled": true } }` (absent = activée après installation) ; réglages propres sous
  `ext: { "<id>": { … } }`.
- Stratégie d'entreprise (comme `DisableUpdateCheck`) : DWORD `DisableExtensions` = 1 sous `HKLM` / `HKCU\Software\Policies\Orical\OricalPDF`
  ⇒ installation refusée et extensions installées non chargées (les intégrées restent).

## 6. Clés

- `src/ext-keys.js` (processus principal) : trousseau `{ keyId: clé publique SPKI en base64 }`, clés de PRODUCTION seulement ; plusieurs clés
  possibles (rotation) ; révoquer = retirer la clé à la version suivante.
- Clé privée : JAMAIS dans le dépôt (fichier hors dépôt, sauvegardé à part, comme le fichier des motifs privés). Les scripts refusent un
  chemin de clé situé dans le dépôt ; `.gitignore` : `*.oricalext`, `*.pem`, `*.key`.
- Tests : AUCUNE clé privée dans le dépôt. Chaque test génère une paire éphémère et passe la clé publique par `ORICALPDF_TEST_EXT_PUBKEY`,
  prise en compte seulement en mode test (témoin `.oricalpdf-test` dans `ORICALPDF_USER_DATA`, même règle que update-main.js) ;
  `ORICALPDF_TEST_ENTITLEMENTS` (liste) surcharge `Entitlements.has` dans les mêmes conditions.
- `scripts/ext-keygen.js --out <fichier hors dépôt> --key-id <id>` : écrit la clé privée PKCS#8 (refuse d'écraser), affiche la ligne à
  coller dans `src/ext-keys.js`.
- `scripts/ext-pack.js <dossier source> --key <fichier> --key-id <id> [--out dist-ext/]` : valide le manifeste, calcule les empreintes,
  écrit `files`, signe, produit un ZIP déterministe (ordre trié, dates fixes) `<id>-<version>.oricalext`, puis le revérifie avec le MÊME
  code que l'application.

## 7. Preuve : tampons techniques en extension intégrée gratuite

Couplages actuels à défaire (tous trouvés par recherche) : `index.html` (script `tech-stamps.js`, bouton `tech-menu` du groupe Insertion
d'Annoter, `#tech-menu-pop`, conteneur `#tech-cmds`) ; `app.js` (import, état actif `tech-menu` dans refreshRibbon, commande, `initTechStamps`
avant les favoris) ; `annot/common.js` (`PLACE_TOOLS`, libellé d'outil) ; `annot/events.js` (case `tstamp`) ; `annot/place.js` (charge utile
et pose) ; `annot/props-model.js` (Libellé / Remplissage / Épaisseur, Opacité, `relabel`) ; `pdf-edit.js` (liste des types) ; `style.css`
(menu) ; `help-content.js` (paragraphe des tampons).

Ce que l'API doit offrir pour une migration à l'identique : enregistrement de type d'objet (Shapes + PdfEdit + cadre / plein / proportions),
poseur par clic avec réglages gardés d'une pose à l'autre, champs du panneau Propriétés avec `when` / `get` et correctif propre, bouton à
menu inséré dans un groupe existant (« Insertion », même place), commandes cachées épinglables `tst-<sym>` créées avant les favoris, état
« actif » du bouton, accès à `Shapes.makeMeasure(PDFLib)`, icônes en `data:` (déjà le cas), styles de l'extension, rubrique d'aide.

Contraintes de compatibilité (extension INTÉGRÉE seulement, déclarées dans son manifeste `legacy: { types: ["tstamp"], commands:
["tech-menu", "tst-*"] }`, refusé pour une extension installée) : le type reste `tstamp` (documents existants), les identifiants
`tech-menu`, `#tech-menu-pop`, `.tech-cell[data-sym]`, `tst-<sym>` restent identiques (favoris mémorisés, tests). `tech-stamps.js` (UMD pur)
déménage dans `extensions/tech-stamps/` et reste chargeable par Node : test-tech-stamps lit le nouveau chemin (adaptation de chemin, aucune
vérification retirée ; `ORICALPDF_SRC` de test:packaged adapté) ; test-tech-stamps-ui inchangé. Les documents ≤ 1.6 contiennent des
`tstamp` SANS apparence figée : l'extension intégrée ne doit donc pas pouvoir être désactivée en v1 (sinon leurs tampons disparaîtraient
à l'écran), voir Q5.

## 8. Plan

| Lot | Contenu | Fichiers | Tests ajoutés | Estimation |
|---|---|---|---|---|
| 1 (FAIT) | Manifeste (pur), trousseau, Entitlements, ext-main (découverte, signature, empreintes, compatibilité, droit, protocole, staging, stratégie), IPC `ext:list / install / set-enabled / remove / settings`, ext-keygen, ext-pack, fflate copié dans vendor | `src/ext-manifest.js` (UMD), `src/ext-keys.js`, `entitlements.js`, `ext-main.js`, main.js, preload.js, app-info.js (si § 2), copy-vendor, package.json (`build.files`, scripts), `.gitignore`, THIRD_PARTY_LICENSES | `test-ext-manifest` (pur : noms, chemins, versions, droits), `test-ext-pack` (aller-retour ; signature fausse, fichier modifié / ajouté / manquant, mauvaise clé, `..`, `\`, doublon de casse, bombe, mauvaise `apiVersion` / `minAppVersion`, payante sans droit ⇒ non chargée), `test-ext-main` (sous Electron : Ed25519 natif, protocole : fichier servi, hors liste ⇒ 404, `..` ⇒ 404, modifié après installation ⇒ 404, extension inactive ⇒ 404, compteur réseau 0) | 2 j |
| 2 (FAIT) | Registre `commands.js`, `ext-api.js`, chargement dans `init`, injection dans le ruban, poseurs, types, champs, événements, document, réglages, aide ; extension de test signée par clé éphémère | app.js, commands.js, ext-api.js, ext-loader.js, annot/common, events, place, props-model, pdf-edit (`registerShapeType`), index.html (CSP), ui.js | `test-ext-api-ui` (bouton ajouté, commande, outil, objet posé / enregistré / relu, réglages `ext.<id>`, extension en erreur isolée, CSP : `orical-ext:` d'une extension non chargée refusé) ; test-click-ui, test-ribbon-layout-ui | 2,5 j |
| 2b | Apparence figée, repli `ext:*`, état v3 conditionnel, retouches | pdf-edit, shapes, editable-state, editable-pdf, retouches, props, schéma v3 | `test-ext-frozen` (écrit avec l'extension, relu sans : rendu identique au pixel, réenregistrable, verrouillé ; v2 inchangé sans objet d'extension ; Orical ≤ 1.6 simulé ⇒ version inconnue), test-format-v2, test-retouches | 1,5 j |
| 3 | Réglages > Extensions (liste, version, statut : active / désactivée / droit manquant / incompatible / en erreur / intégrée ; Installer depuis un fichier… ; Désactiver ; Supprimer ; Redémarrer), stratégie, aide | ext-ui.js, index.html, help-content, NOTES-INFORMATIQUE, POLITIQUE, README | `test-ext-ui` ; test-click-ui, test-props-layout-ui, test-help-ui | 1,5 j |
| 4 | Tampons techniques en extension intégrée, empaquetage, test:packaged | `extensions/tech-stamps/*`, fichiers du § 7, package.json (build), scripts/test-packaged.js | test-tech-stamps et test-tech-stamps-ui identiques (chemin adapté) ; test:packaged : extension intégrée chargée (dépaquetée, installée) | 2 j |

Documentation à chaque lot : CLAUDE.md (règle : extensions signées seulement, jamais de clé privée dans le dépôt), README, NOTES-INFORMATIQUE
(`DisableExtensions`), POLITIQUE-CONFIDENTIALITE (aucune connexion ajoutée ; l'installation lit un fichier local), CHANGELOG.

## Décisions (réponses de l'utilisateur, 2026-12-10)

- Q1 : extensions intégrées approuvées par leur EMPLACEMENT dans app.asar (même chargeur, manifeste et empreintes vérifiés, pas de signature).
- Q2 : packs métier en `entitlement: null` + `private: true` en attendant le module de licence.
- Q3 : retour à une version antérieure refusé, sauf confirmation explicite.
- Q4 : prise d'effet au rechargement de la fenêtre, avec « Recharger maintenant ».
- Q5 : tampons techniques non désactivables en v1.
- Q6 : état v3 seulement si le document contient des objets `ext:*`.
- Q7 : le pack IA aura son propre lot ; CSP inchangée d'ici là (au-delà du § 2).
- Q8 : `DisableExtensions` bloque l'installation et le chargement des extensions installées ; les intégrées restent.
- Q9 : clé privée hors dépôt, sur un support amovible chiffré, avec une copie de secours séparée (chemin propre au poste : CLAUDE.local.md).
  Les scripts prennent le chemin en argument et échouent proprement (message clair, code 2) si le support est absent.

## Questions posées (lot 0)

- **Q1 Extensions intégrées** : (a, recommandé) confiance par l'emplacement : dossier `extensions/` dans app.asar, MÊME chargeur
  (manifeste et empreintes vérifiés, signature non exigée), car app.asar n'est lui-même pas signé : signer n'y ajoute rien et l'exécution
  en développement n'a besoin d'aucune clé ; (b) signées avec la clé de production à chaque `npm run dist` (la clé privée doit être sur le
  poste de build).
- **Q2 Packs métier** : avec `Entitlements.has('metier.x') = false`, un pack métier ne se chargera pas avant le module de licence.
  Recommandé : packs privés en `entitlement: null` + `private: true` (le fichier signé, remis au seul client, vaut droit), passage à
  `metier.<client>` avec le module de licence.
- **Q3 Retour à une version antérieure** d'une extension : refusé sauf confirmation explicite (recommandé) ou toujours refusé ?
- **Q4 Prise d'effet** : au redémarrage de la fenêtre (recommandé) ou chargement à chaud (plus de code, déchargement impossible proprement) ?
- **Q5 Tampons techniques** : extension intégrée non désactivable en v1 (recommandé, documents ≤ 1.6 sans apparence figée) ?
- **Q6 État v3** seulement quand un document contient des objets d'extension (recommandé) ?
- **Q7 Pack IA** : l'API v1 ne fait tourner que du code dans la fenêtre ; un moteur local demandera sans doute `worker-src orical-ext:`, du
  WASM, voire un exécutable : à étudier dans son propre lot (pas d'élargissement de la CSP avant).
- **Q8 Stratégie `DisableExtensions`** : bloque installation + chargement des extensions installées, les intégrées restent (recommandé) ?
- **Q9 Nom de clé** (`keyId`) et poste où la clé privée sera gardée (sauvegarde hors ligne).
