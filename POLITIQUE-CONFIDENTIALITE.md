# Politique de confidentialité — Orical PDF

Version du 10 décembre 2026. Éditeur : Orical.

## En résumé

**Orical PDF ne collecte, ne transmet et ne vend aucune donnée personnelle, et n'envoie aucun document.** Le logiciel fonctionne hors
ligne : il n'a ni compte utilisateur, ni télémétrie, ni statistiques d'usage, ni rapport de plantage automatique, ni installation
automatique, ni publicité. Seule connexion réseau, désactivable : la recherche de mise à jour décrite ci-dessous.

## Ce qui est vérifié dans le logiciel

- **Fenêtres de l'application sans réseau** : toute requête réseau (http, https, ws, ftp…) émise par les fenêtres de l'application est
  **bloquée** et comptée par une garde intégrée ; le compteur est visible dans Réglages > À propos (attendu : 0). Les pages de l'application sont en outre limitées par une
  politique de sécurité de contenu (CSP) qui n'autorise que les fichiers de l'application elle-même. Des tests automatiques vérifient ces
  deux points à chaque version.
- **Pas de rapport de plantage** : aucun n'est inclus.
- **Recherche de mise à jour** (seule connexion réseau) : au plus une fois par jour, environ 10 secondes après l'ouverture, ou quand vous
  cliquez sur « Rechercher maintenant », le programme principal (jamais les fenêtres) envoie UNE requête HTTPS GET à l'adresse fixe
  `https://orical.app/orical-pdf/latest.json` pour lire le numéro de la dernière version et les adresses de sa page de
  téléchargement. La requête ne contient aucune donnée
  personnelle, aucun document, aucun identifiant, ni la version installée (agent utilisateur générique, sans cookie). Comme pour tout
  site web, le serveur voit techniquement l'adresse IP de la connexion (et l'heure de la requête). Rien n'est installé automatiquement :
  « Télécharger », « Voir les nouveautés » et « Empreintes SHA-256 » ouvrent dans votre navigateur la page de la version sur
  `github.com` (le logiciel lui-même ne contacte que `orical.app` ; ce que voit GitHub relève de votre navigateur et de la
  politique de GitHub). Désactivation : Réglages > Mises à jour (case « Rechercher
  automatiquement ») ; en entreprise, la stratégie `DisableUpdateCheck` (DWORD = 1) sous `HKLM\Software\Policies\Orical\OricalPDF`
  (ou HKCU) désactive toute recherche, automatique et manuelle.
- **Vérification orthographique** : assurée par le correcteur intégré à Windows, sur le poste ; Orical PDF ne télécharge aucun dictionnaire.
- **Reconnaissance de texte (OCR)** : faite sur le poste, avec des modèles de langue livrés avec le logiciel ; aucun document n'est envoyé.

## Données conservées sur votre poste uniquement

Dans `%APPDATA%\Orical PDF` : réglages, liste des documents récents (chemins des fichiers), bibliothèque de tampons et de signatures,
échelles de mesure mémorisées par document, caches techniques du moteur d'affichage. Ces données ne quittent jamais le poste. Vous pouvez
les effacer : Réglages (documents récents), ou en cochant « Supprimer aussi mes réglages et ma bibliothèque » lors de la désinstallation.

Vos documents PDF restent là où vous les enregistrez ; Orical PDF ne les copie nulle part ailleurs.

## Informations de diagnostic

Le bouton « Copier les informations de diagnostic » (Réglages > À propos) copie dans le presse-papiers un texte (version, Windows, mémoire,
écrans, noms des imprimantes ; aucun nom de fichier, chemin ni contenu de document ; le nom d'utilisateur Windows est masqué). Rien n'est
envoyé : c'est vous qui choisissez de coller ce texte dans un message.

## Liens et téléchargement

Le site ou la page de téléchargement du logiciel peut avoir sa propre politique (hébergeur). Elle ne concerne pas le logiciel installé.

## Contact

Pour toute question : voir la page du projet.
