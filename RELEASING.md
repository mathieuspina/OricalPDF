# Publier une version d'Orical PDF

Procédure pas à pas, sur le poste de développement (Windows, Node.js 20 ou plus, dépôt à jour, `gh` connecté au dépôt GitHub).
Règles permanentes : **jamais** d'exécutable ni de PDF dans git (les binaires vont uniquement dans la Release GitHub), fenêtres sans
réseau (seule connexion : recherche de mise à jour vers orical.app, désactivable),
licences permissives, aucun nom réel (client, entreprise, serveur, personne, chantier, chemin local) dans les notes ni les messages.

## 1. Changer la version

1. Choisir le numéro (`x.y.z`) : correctif = `z`, nouvelles fonctions = `y`.
2. `package.json` et `package-lock.json` (deux occurrences) : `"version": "x.y.z"`.

   ```bash
   npm version x.y.z --no-git-tag-version
   ```

3. `CHANGELOG.md` : ajouter en tête une section `## x.y.z — AAAA-MM-JJ`, une ligne par fonction importante, rédigée pour les utilisateurs.
4. `docs/NOTES-INFORMATIQUE.md` : mettre à jour « Version de référence » et les exemples de noms d'installeur.

## 2. Suite complète (une fois)

```bash
npm test
```

```bash
npm run test:ui
```

```bash
npm run licences
```

Les trois doivent être verts. Les tests d'interface tournent hors écran : ils ne touchent ni la souris, ni le clavier, ni les fenêtres.

## 3. Construire

```bash
npm run dist
```

Produit dans `dist/` : `OricalPDF-Setup-x.y.z.exe` (installeur), `OricalPDF-Portable-x.y.z.exe` (portable) et `win-unpacked/`.
`THIRD_PARTY_LICENSES` est vérifié par `npm run licences` et embarqué dans l'application.

## 4. Tester les versions empaquetées

`test:packaged` et `test:update` installent et désinstallent l'application : ils **refusent de tourner** si Orical PDF est déjà installé
sur le compte (même identité que l'installeur de test). Désinstaller d'abord sa propre copie (Paramètres > Applications), ou lancer ces
tests sur un autre compte Windows.

```bash
npm run test:packaged
```

Application dépaquetée, portable et installée (installation et désinstallation silencieuses dans un dossier temporaire, association
« Ouvrir avec », registre et raccourcis revenus à l'état initial, profil réel inchangé). Contrôle « zéro trace » de l'ancien nom du
produit (`scripts/zero-trace.js`, motif de `test/test-rename.js`) : application dépaquetée, installeur extrait par 7za, dossier installé
(noms, contenus, app.asar), informations de version des exécutables, clés de registre, valeurs et raccourcis créés par l'installation.
Tampons techniques vérifiés sur le build : `test-tech-stamps-ui` (dépaqueté et installé) et `test-tech-stamps` sur les sources extraites
de app.asar ; fermeture / relance (`test-quit`) sur la version installée. Un plantage de l'installeur est signalé par
« AVERTISSEMENT : relance après plantage » : le noter dans les notes internes, ne pas l'ignorer.

```bash
npm run test:update
```

Depuis la 1.4.0 (identité d'installation `com.orical.pdf`, aucune version de cette identité n'était publiée avant) : installation propre
dans `%TEMP%` avec un profil de test, association `.pdf` posée, application lancée, puis désinstallation propre (registre, raccourcis,
entrée de désinstallation, dossier d'installation : aucune trace), données de l'utilisateur conservées par défaut. Le test de mise à jour
**par-dessus** (installeur de la version précédente puis nouvel installeur, profil conservé) reprendra à la version suivante : il faudra
alors garder `dist/OricalPDF-Setup-1.4.0.exe`.

Vérification manuelle (une fois) : installer sur un compte de test, ouvrir un PDF, imprimer vers « Microsoft Print to PDF », désinstaller.

## 5. Empreintes et notes de version

```bash
npm run checksums
```

```bash
npm run release-notes
```

Écrit `dist/SHA256SUMS.txt` (empreinte SHA-256 de l'installeur et du portable) et `dist/RELEASE-NOTES-x.y.z.md` (section du CHANGELOG
+ instructions d'installation et de vérification). Relire les notes.

## 5 bis. Aucune donnée personnelle (dépôt public)

Les motifs privés (noms réels, chemins, adresses) sont dans un fichier **hors du dépôt** (une ligne par motif, voir l'en-tête du script).
Extraire l'installeur (`node_modules/7zip-bin/win/x64/7za.exe x dist/OricalPDF-Setup-x.y.z.exe -o<dossier temporaire>`), puis :

```bash
node scripts/scan-private.js --patterns ../private-patterns.txt --tree . --history . --dir <dossier>/resources --asar <dossier>/resources/app.asar --exe "<dossier>/Orical PDF.exe" --exe dist/OricalPDF-Setup-x.y.z.exe
```

Attendu : aucune occurrence privée ; les e-mails et chemins génériques restants sont fictifs (`exemple.fr`, `C:\Projets\…`) ou ceux des
auteurs des composants tiers (THIRD_PARTY_LICENSES).

## 6. Commit et tag

```bash
git add -A
```

```bash
git commit -m "Version x.y.z"
```

```bash
git tag -a vx.y.z -m "Orical PDF x.y.z"
```

```bash
git push origin main --follow-tags
```

Vérifier avant le commit que `git status` ne liste aucun `.exe`, `.pdf` ni secret (`dist/` est ignoré par git).

## 7. Release GitHub (brouillon, puis publication)

Dépôt GitHub : **OricalPDF**. Aucune adresse du dépôt n'est écrite dans les fichiers du projet (`gh repo view --json nameWithOwner`
pour vérifier le remote local).

Créer un **brouillon** (rien n'est visible tant qu'il n'est pas publié) :

```bash
gh release create vx.y.z --draft --verify-tag --title "Orical PDF x.y.z" --notes-file dist/RELEASE-NOTES-x.y.z.md dist/OricalPDF-Setup-x.y.z.exe dist/OricalPDF-Portable-x.y.z.exe dist/SHA256SUMS.txt
```

Contrôler le brouillon sur GitHub (fichiers joints, tailles, notes), puis publier :

```bash
gh release edit vx.y.z --draft=false
```

Sans `gh` : GitHub > dépôt > « Releases » > « Draft a new release », choisir le tag `vx.y.z`, titre « Orical PDF x.y.z », coller le contenu
de `dist/RELEASE-NOTES-x.y.z.md`, joindre les trois fichiers, « Save draft », relire, puis « Publish release ».

## 8. Après la publication

- Télécharger l'installeur depuis la Release et vérifier son empreinte (`Get-FileHash … -Algorithm SHA256`) contre `SHA256SUMS.txt`.
- Prévenir les collègues avec le lien de la Release et la marche à suivre ci-dessous.

## 9. Annoncer la version à la recherche de mise à jour (latest.json)

Depuis la 1.4.0, l'application lit au plus une fois par jour `https://orical.app/orical-pdf/latest.json` (processus principal, désactivable).
Depuis la 1.6.x, ce fichier est **généré automatiquement par le site depuis la dernière Release GitHub publiée** ; l'application lit
ce format (`src/update-check.js`, `parse`) :

```
{
  "name": "Orical PDF",
  "version": "x.y.z",
  "date": "AAAA-MM-JJ",
  "release": "https://github.com/<propriétaire>/OricalPDF/releases/tag/vx.y.z",
  "setup": "https://github.com/<propriétaire>/OricalPDF/releases/download/vx.y.z/OricalPDF-Setup-x.y.z.exe",
  "portable": "https://github.com/<propriétaire>/OricalPDF/releases/download/vx.y.z/OricalPDF-Portable-x.y.z.exe",
  "sha256": "https://github.com/<propriétaire>/OricalPDF/releases/download/vx.y.z/SHA256SUMS.txt"
}
```

- `"name"` facultatif (sinon exactement « Orical PDF ») ; `"release"` et `"setup"` obligatoires ; `"portable"` et `"sha256"` facultatifs.
  Chaque adresse : https, hôte exactement `github.com`, ni port, ni identifiants, ni `?`, ni `#` ; tag `v<version>` et noms de fichiers
  de la MÊME version ; MÊME propriétaire pour les quatre adresses. Tout écart = fichier refusé (aucun bandeau). Champs inconnus ignorés.
- L'application ne télécharge RIEN depuis GitHub : « Télécharger » (installeur, ou version portable pour la version portable),
  « Voir les nouveautés » (page de la Release) et « Empreintes SHA-256 » ouvrent ces adresses dans le navigateur.
- Ordre OBLIGATOIRE : 1) Release publiée (pas un brouillon) avec Setup, Portable et SHA256SUMS.txt téléchargeables ; 2) SEULEMENT ALORS,
  latest.json mis à jour par le site. Ne JAMAIS publier latest.json avant que l'installeur soit réellement téléchargeable (les postes
  afficheraient un lien mort). Les noms de fichiers joints à la Release doivent rester `OricalPDF-Setup-x.y.z.exe`,
  `OricalPDF-Portable-x.y.z.exe` et `SHA256SUMS.txt` (sinon le fichier est refusé par l'application).
- Secours et tests locaux : `npm run latest-json` (ou `npm run latest-json -- --owner <compte>`) écrit `dist/latest.json` dans ce même
  format (version de package.json, date du jour ; `"portable"` / `"sha256"` seulement si les fichiers sont dans `dist/`), validé par le
  même `UpdateCheck.parse` que l'application. Propriétaire lu par `gh repo view --json nameWithOwner` ou donné en argument, jamais écrit
  dans le dépôt. Refus (code 2) si l'installeur manque, si le propriétaire est introuvable ou si le fichier serait refusé.
- Retirer une version (problème découvert après publication) : republier l'ancien latest.json (celui de la version précédente) ; les postes
  déjà à jour ne sont pas rétrogradés (seule une version STRICTEMENT plus récente est proposée).
- Versions 1.4.0 à 1.6.0 : elles ne lisent que l'ancien « schéma 1 » (`schema`, `url`, empreinte hexadécimale) et refusent ce format
  (échec silencieux) : elles ne signalent pas les nouvelles versions ; prévenir leurs utilisateurs par un autre moyen.
- Aucun binaire ni latest.json dans git (dist/ est ignoré).

## Checklist de la première publication (dépôt rendu public)

À faire à la main, dans cet ordre. Rien n'est publié tant que le dépôt est privé et que la Release est en brouillon.

**Réglages du dépôt GitHub** (Settings > General)
- [ ] Description courte (ex. « Lecteur et éditeur de PDF pour Windows, hors ligne, en français ») et sujets (Topics) :
      `pdf`, `pdf-editor`, `windows`, `electron`, `offline`, `ocr`, `french`.
- [ ] Features : décocher **Issues**, **Projects**, **Wiki** si inutile, **Discussions** ; Settings > Actions > General : **Disable actions**.
      (Si les Issues restent fermées, CONTRIBUTING.md doit indiquer un autre moyen de signaler un bogue.)

**Avant le passage en public**
- [ ] Contrat de licence (EULA) rédigé sans conseil juridique : à faire relire par un juriste avant une diffusion large (`EULA.fr.md` ; de même pour `POLITIQUE-CONFIDENTIALITE.md`).
- [ ] Recherche d'antériorité de la marque « Orical PDF » / « Orical » : bases INPI (data.inpi.fr) et EUIPO (TMview / eSearch plus).
- [ ] Scan privé final (section 5 bis) : zéro occurrence privée sur l'arbre, `git log -p --all`, l'installeur extrait et les propriétés des exécutables.

**Passage en public** (Settings > General > Danger Zone > Change repository visibility > Public)
- [ ] Settings > Code security : activer **Secret scanning**, **Push protection** et **Private vulnerability reporting**
      (nécessaire pour le bouton « Report a vulnerability » de SECURITY.md).

**Tag et Release**
- [ ] Pousser le tag : `git push origin vx.y.z` (le tag local existe déjà, voir section 6).
- [ ] Créer la Release en **brouillon** (section 7, `--draft --verify-tag`), relire fichiers joints, tailles et notes.
- [ ] Publier le brouillon (`gh release edit vx.y.z --draft=false`).

**Après la publication**
- [ ] Télécharger l'installeur depuis la page de la Release, puis `Get-FileHash .OricalPDF-Setup-x.y.z.exe -Algorithm SHA256` : identique à
      `SHA256SUMS.txt` (et à `dist/SHA256SUMS.txt` du poste de construction).
- [ ] Envoyer l'installeur et le portable à **VirusTotal** (virustotal.com, « File ») ; noter le résultat (quelques détections
      heuristiques sont possibles pour un exécutable non signé) et garder le lien des rapports.

## Mettre à jour un poste

Orical PDF n'installe **rien automatiquement** : depuis la 1.4.0, il signale seulement une nouvelle version (recherche une fois par jour au
plus, désactivable) et « Télécharger » ouvre la page de téléchargement. Pour passer à une nouvelle version :

1. Fermer Orical PDF.
2. Télécharger `OricalPDF-Setup-x.y.z.exe` (et, si le service informatique le demande, vérifier son empreinte avec `SHA256SUMS.txt`).
3. Lancer le nouvel installeur **par-dessus l'ancien**, sans désinstaller : le programme est remplacé, les réglages, documents récents,
   tampons, signatures et échelles de mesure (`%APPDATA%\Orical PDF`) sont conservés. Les raccourcis et l'entrée « Ouvrir avec » restent.
4. Version portable : remplacer simplement l'ancien fichier `.exe` ; les données sont les mêmes (`%APPDATA%\Orical PDF`).

En silencieux (déploiement par le service informatique) : `OricalPDF-Setup-x.y.z.exe /S`. La 1.4.0 est la première version de son
identité d'installation (`com.orical.pdf`) : elle s'installe à côté d'une version plus ancienne, qu'il faut désinstaller à la main ; elle
ne reprend ni ses réglages ni ses fichiers. Le scénario « par-dessus » sera vérifié par `npm run test:update` à partir de la version suivante.
