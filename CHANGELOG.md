# Journal des versions — Orical PDF

Une ligne par fonction importante. Les dates sont celles du dépôt. Les versions 0.x sont des versions de travail.
Pour la mise à jour d'un poste, voir [RELEASING.md](RELEASING.md#mettre-à-jour-un-poste).

## Non publié
- Cotes : l'outil Cote ne pose plus que des cotes alignées (Ortho, F8, pour une cote horizontale ou verticale) ; les touches H / V / A sont retirées. Les anciennes cotes horizontales / verticales s'affichent à l'identique et peuvent être converties en cotes alignées depuis le panneau Propriétés.
- Échelles : chaque mesure (cote, distance, polyligne, surface, cercle) garde l'échelle avec laquelle elle a été posée ; changer l'échelle d'une page ou d'un bloc ne modifie plus les mesures déjà posées (Ctrl+Z annule le tout en une fois). Panneau Propriétés > Échelle pour changer celle d'une ou de plusieurs mesures, ou la faire suivre la page.
- Mises à jour : la recherche lit le fichier latest.json du site dans son format actuel (généré depuis la Release GitHub). « Télécharger » ouvre dans le navigateur l'installeur, ou la version portable si vous utilisez la version portable ; nouveaux liens « Voir les nouveautés » et « Empreintes SHA-256 ». L'application ne contacte toujours que orical.app. Les versions 1.4.0 à 1.6.0 ne lisent pas ce format : elles ne signalent pas cette version.
- Couleurs : sous chaque choix de couleur, Noir, Blanc et 5 couleurs personnelles (au départ bleu, rouge, vert, orange, jaune), réglables dans Réglages > Palette des annotations ou par clic droit sur une pastille (« Remplacer par la couleur actuelle ») ; conservées entre les sessions et les mises à jour.
- Textes, notes et légendes : « Copier le style » / « Coller le style » dans le panneau Propriétés (Ctrl+Maj+C / Ctrl+Maj+V) : police, taille, gras, italique, souligné, couleurs, alignement, fond, bordure, ombre, opacité ; sur plusieurs objets à la fois, d'un onglet à l'autre, annulable en une fois.
- Annotations : verrouiller la position d'un objet (Ctrl+L ou panneau Propriétés > Position), quel que soit son type : il reste sélectionnable et modifiable (texte, couleur…) mais ne se déplace plus, n'a plus de poignées et ne se supprime ni par Suppr ni par la gomme ; un cadenas l'indique. Conservé dans les PDF « Modifiables ».
- Nouveau PDF vierge : bouton « Nouveau » de l'onglet Accueil, Ctrl+N ou « Nouveau PDF » sur l'écran d'accueil ; format A4, A3, A2, A1, A0 ou Lettre US, portrait ou paysage, 1 à 100 pages (dernier choix repris). Onglet « Sans titre 1 », « Sans titre 2 »… : le premier enregistrement demande où l'écrire. Toutes les fonctions s'y appliquent (annoter, mesurer, ajouter des pages, imprimer, enregistrer en modifiable).
- Impression : une page vierge sans annotation (page insérée par « Page vierge » ou d'un nouveau PDF) faisait échouer l'impression (« Can't embed page with missing Contents ») ; elle sort maintenant en feuille blanche.

## 1.6.0 — 2026-12-03
- Cotes : nouvelle cote de plan en 3 clics, associée à ses deux points (déplacer un point recalcule la valeur) ; H / V / A imposent l'orientation, poignées pour déplacer les points, la ligne de cote et le texte, double-clic pour un texte forcé.
- Accroches aux objets pendant les tracés : extrémité, milieu, intersection, perpendiculaire, centre, quadrant… (F3) ; Ortho pour les tracés horizontaux et verticaux (F8).
- Zoom Ctrl+molette autour du point sous le pointeur.
- Blocs (détails, vues, cartouches) : déplacer, mettre à l'échelle ou supprimer un détail avec ses annotations ; créer un bloc par rectangle ; échelle propre à un détail.
- Retouches pour ifcplans : Document > Exporter > « Retouches ifcplans » ; elles sont aussi gardées dans le PDF enregistré en « Modifiables ».
- Les PDF « Modifiables » enregistrés avec les versions précédentes s'ouvrent comme avant (cotes reprises à l'identique).
- Détail complet dans les notes de version, sur la page de téléchargement.

Cotes (onglet Mesure > Cote).
- Pose en 3 clics : premier point, second point, puis position de la ligne de cote (aperçu en direct). Orientation automatique :
  horizontale ou verticale si les points sont à moins de 15° d'un axe, alignée sinon ; avant le 3e clic, H, V ou A l'imposent ; Échap annule.
- Après la pose : poignées sur les deux points, sur la ligne de cote (décalage) et sur le texte ; la valeur suit les points.
- Double-clic : texte forcé (ex. « env. 2100 ») ; champ vide = retour à la valeur calculée.
- Valeur à l'échelle de la cote, sinon de son bloc, sinon de la page ; une cote horizontale ou verticale mesure la longueur sur son axe.
  Panneau Propriétés : orientation, extrémités (flèches, traits obliques ou points).
- Les nouvelles cotes ont leur valeur du côté opposé aux points cotés ; les cotes des fichiers précédents gardent leur dessin.

Accroches et zoom.
- Accroches aux traits du plan et aux annotations, avec repère à l'écran ; bouton « Accroches » et menu des types dans la barre d'état
  (F3) ; Ortho (F8) ; Alt maintenue : pas d'accroche pour ce clic.
- Ctrl+molette zoome autour du point sous le pointeur (le point reste sous la souris).

Blocs (onglet Mesure > Blocs).
- Les blocs de la page s'affichent en pointillés ; clic = sélection, glisser = déplacement (Maj : horizontal ou vertical), coin = mise à
  l'échelle (Maj : pas de 5 %), Entrée ou double-clic = propriétés et échelle en %, Suppr = suppression, Échap = désélection.
- Le dessin du bloc et les annotations rattachées suivent ; les cotes d'un détail mis à l'échelle gardent leur valeur réelle.
- Glisser un rectangle dans une zone libre crée un bloc ; les annotations qu'il contient lui sont rattachées, celles posées ensuite aussi.
- Échelle propre d'un détail : boutons Échelle ou Calibrer, « Appliquer à » le bloc.
- Plan dont le dessin du bloc n'est pas déclaré par son générateur : l'ancienne zone est masquée en blanc et la région recopiée à sa
  nouvelle place.

Plans ifcplans.
- « Retouches ifcplans » écrit « nom_retouches.json » : blocs et annotations déplacés, mis à l'échelle, modifiés, supprimés ou ajoutés
  depuis l'ouverture du PDF ; ifcplans les réapplique à la régénération des plans. Enregistré en « Modifiables », le PDF les contient
  aussi ; à la réouverture, les nouvelles retouches s'ajoutent à la suite.
- Format des PDF « Modifiables » : version 2 (contrat d'échange Orical PDF / ifcplans, schémas JSON publiés dans le dépôt). Les fichiers
  de la version 1 s'ouvrent et se réenregistrent sans changement visible ; un Orical PDF antérieur à 1.6.0 ouvre un fichier enregistré
  en 1.6.0 avec ses annotations figées (visibles, non modifiables).
- Aide (F1) : rubriques « Cotes associatives », « Accroches et Ortho », « Blocs » et « Retouches pour ifcplans » ; nouveaux raccourcis.

## 1.5.0 — 2026-11-26
- Impression : un document part toujours en UNE seule tâche (agrafage, recto-verso et copies corrects, même avec des pages de formats ou d'orientations différents).
- Numérotation des pages : option « Fond blanc » derrière le numéro.
- Panneau latéral : ouvert ou fermé, et son onglet, retrouvés au lancement suivant.
- Texte ajouté, note, légende : option « Souligné » ; angle par défaut des nouveaux textes dans les Réglages ; édition d'une note longue sans texte masqué.
- Légende : une seule couleur pour le cadre et la flèche ; couleurs standard (noir, blanc, bleu, rouge, vert, jaune, magenta) sous chaque choix de couleur.
- Flèches du clavier : l'objet sélectionné bouge dans le bon sens sur une page pivotée.
- Tampons techniques posés sans libellé ; icône plus grande dans la barre des tâches.
- Détail complet dans les notes de version, sur la page de téléchargement.

Impression : une seule tâche par document.
- Cause corrigée : une page d'un autre format ou d'une autre orientation (page paysage au milieu de pages portrait, A4 à 595 × 842 pt
  mêlé à 595,28 × 841,89 pt, A3 + A4…) ouvrait un NOUVEAU travail d'impression ; l'imprimante recevait plusieurs travaux, donc
  agrafage, recto-verso et assemblage des copies coupés en morceaux.
- Désormais toutes les pages sont imprimées sur le format le plus fréquent du document (à 2 mm près), dans l'orientation majoritaire ;
  les autres pages sont tournées ou mises à l'échelle (la ligne « Papier » sous l'aperçu l'indique, avec « 1 tâche d'impression »).
- Traceurs et formats mélangés à imprimer chacun à sa taille : réglage « Tâches d'impression » = « Une par format de feuille (traceur) »,
  mémorisé pour chaque imprimante.
- Recto-verso avec plusieurs copies et un nombre impair de feuilles : une page blanche termine chaque exemplaire (chaque copie commence
  sur une feuille neuve).
- Un double clic sur « Imprimer » n'envoie qu'un travail ; un gros document a plus de temps pour se charger avant l'envoi ; le journal
  d'impression indique « tâche 1 / 1, n feuille(s) ».

Annotations.
- Numérotation des pages : case « Fond blanc » (rectangle blanc sous le numéro, à l'aperçu et dans le PDF), retenue pour la règle suivante.
- Texte ajouté, note, texte remplacé et légende : case « Souligné » (panneau Propriétés), aussi dans le PDF enregistré.
- Réglages > Annotations : « Angle des nouveaux textes » (degrés, sens inverse des aiguilles d'une montre, 0 par défaut), ajouté à
  l'orientation de l'affichage pour les nouveaux textes, notes et légendes ; les objets existants ne changent pas.
- Note de 3 lignes ou plus : la zone de saisie s'agrandit avec le texte (avant : 2 lignes visibles seulement).
- Page pivotée (90, 180, 270°) : les flèches du clavier déplacent l'objet sélectionné dans le sens de la flèche à l'écran.
- Légende : « Couleur du cadre et de la flèche » (une seule couleur) et case « Cadre ».
- Panneau Propriétés : 7 couleurs standard sous chaque choix de couleur, à côté du sélecteur habituel.
- Tampons techniques : posés sans libellé (le champ « Libellé » est vide, à remplir au besoin) ; les tampons déjà posés gardent le leur.

Interface et installation.
- Panneau latéral : état ouvert / fermé et onglet (Miniatures, Signets, Recherche…) mémorisés.
- Icône : le logo remplit l'image à toutes les tailles (16 à 256 px, 128 px ajouté) ; la fenêtre se range sous le raccourci de
  l'installeur dans la barre des tâches.
- Réglages : rubrique Annotations placée à côté d'Animations.
- Réglages déjà enregistrés : repris tels quels ; les nouveaux réglages prennent leur valeur par défaut.

## 1.4.0 — 2026-11-24
- Tampons techniques pour les plans : 33 symboles de charpente, bardage, couverture et repères (onglet Annoter).
- Impression sur copieur : le format A3 / A4… est annoncé par son code de papier Windows ; plus de feuille A3 sortie en A4 coupée.
- Boîte d'impression : copies, papier, pages par feuille et échelle reviennent aux valeurs par défaut à chaque ouverture.
- Fermer puis relancer Orical PDF après une impression fonctionne de nouveau.
- Recherche de mise à jour (une fois par jour au plus, désactivable) : bandeau avec lien vers la page de téléchargement.
- Journal d'impression à joindre à un signalement (Réglages > À propos).
- Nouvelle identité d'installation : désinstaller d'abord la version précédente (réglages non repris).
- Détail complet dans les notes de version, sur la page de téléchargement.

Tampons techniques pour annoter les plans (charpente, bardage, couverture, bâtiment).
- Onglet Annoter > Tampons techniques : 33 silhouettes schématiques, sans cotes ni échelle, posées d'un clic puis agrandies aux poignées
  (proportions gardées, Maj = libres), tournées, copiées, annulables comme les autres tampons ; miniatures dessinées à partir de la même géométrie.
- Profilés : IPE, IPN, HEA, HEB, HEM, UPN, UPE, cornières à ailes égales et inégales, T, tubes carré, rectangulaire et rond, plat, rond plein.
- Bardage et couverture : pannes Z, C et Sigma, lisse oméga, bac acier (trapèze), panneau sandwich.
- Repères : bulle numérotée, flèche Nord, soudures (angle, bout à bout, tout autour), cote de niveau, repère de coupe, flèche de pente, axe
  (trait mixte), perçage / boulon, tige d'ancrage, voir détail (bulle double).
- Panneau Propriétés : libellé modifiable (ex. « IPE 200 »), couleur (noir pour les profilés, rouge pour les repères par défaut),
  plein ou contour, épaisseur du trait (proportionnelle à la taille du tampon), opacité.
- Favoris : clic droit sur une miniature pour épingler un symbole dans l'onglet Accueil.

Recherche de mise à jour (seule connexion réseau de l'application, désactivable).
- Au plus une fois par jour, environ 10 secondes après l'ouverture (jamais pendant une impression), le programme principal lit
  `https://orical.app/orical-pdf/latest.json` : une requête HTTPS, certificat vérifié, sans donnée personnelle, sans document, sans
  identifiant ni numéro de version envoyés. Les fenêtres de l'application restent sans aucun accès réseau.
- Si une version plus récente existe : bandeau « Orical PDF x.y.z est disponible » (date, notes, empreinte SHA-256 vérifiable avec
  Get-FileHash) ; « Télécharger » ouvre la page de téléchargement dans le navigateur (rien n'est installé seul), « Plus tard »,
  « Ignorer cette version ».
- Réglages > Mises à jour : case « Rechercher automatiquement une mise à jour (une fois par jour) », bouton « Rechercher maintenant » ;
  À propos : date de la dernière recherche. En entreprise : stratégie `DisableUpdateCheck` (voir docs/NOTES-INFORMATIQUE.md).
- Contrat de licence et politique de confidentialité mis à jour en conséquence (version du 24 novembre 2026).

Installation et données.
- Nouvelle identité d'installation (`com.orical.pdf`), données dans `%APPDATA%\Orical PDF`, association « Ouvrir avec » `OricalPDF.pdf`
  (`Software\Orical\OricalPDF`). Désinstaller d'abord une version antérieure : la 1.4.0 ne reprend ni ses réglages, ni ses récents, ni sa
  bibliothèque ; les PDF « Modifiables » enregistrés par une version antérieure s'ouvrent avec leurs annotations figées (visibles, non
  modifiables).

Corrections d'impression et de fermeture (jamais publiées séparément : prévues pour une 1.3.1, livrées dans la 1.4.0).
- Après une impression, fermer puis relancer Orical PDF fonctionne de nouveau : les fenêtres cachées d'impression ne gardent plus l'application
  ouverte en arrière-plan (il fallait arrêter le processus à la main). Un nouveau lancement rouvre aussi la fenêtre d'une instance restée ouverte.
- Impression en paysage : le format du papier est toujours annoncé à l'imprimante en portrait, avec l'orientation paysage indiquée à part ;
  formats usuels reconnus (A5 à A0, Letter, Legal, Tabloid) et dimensions exactes du papier annoncé par l'imprimante. Documents mêlant
  plusieurs formats : une tâche par format, chacune dans son orientation.
- Impression sur copieur : le format du papier est maintenant annoncé à l'imprimante par son code de papier Windows (A3, A4, A5, Letter,
  Legal, Tabloid, A2, ou le code du papier annoncé par l'imprimante) pour les formats usuels. Avant, il n'était annoncé que par ses dimensions,
  que de nombreux pilotes de copieurs ignorent : la feuille sortait sur le papier par défaut (A4), non réduite, coupée à droite et en bas.
- Option avancée « Méthode d'envoi du format » (Automatique, Taille personnalisée, Papier par défaut du pilote), mémorisée par imprimante ;
  la boîte d'impression affiche sous l'aperçu ce qui part vers l'imprimante (« Envoi : A3 (…, code 8), paysage »).
- Option avancée de la boîte d'impression « Orientation envoyée à l'imprimante » (Automatique, Portrait, Paysage), mémorisée par imprimante :
  pour un pilote qui tournerait mal la feuille ; ne change ni l'aperçu ni la mise en page.
- Journal d'impression (200 dernières tâches, sans nom de fichier ni chemin) : « Copier le journal d'impression » dans À propos, à joindre à un
  signalement. Il indique la méthode d'envoi demandée et appliquée, le format et l'orientation exacts envoyés, les papiers annoncés par
  l'imprimante (40 au plus) et si leur lecture a réussi ou dépassé le délai.
- Boîte d'impression : à chaque ouverture, le nombre de copies revient à 1, le papier à « Format de la page », les pages par feuille à 1
  et l'échelle à « Ajuster à la page imprimable » (ils étaient mémorisés : 6 copies en A3 à 50 % d'un document étaient reproposées pour le
  suivant, même après un redémarrage). L'imprimante, le recto-verso, la couleur, les marges et l'orientation restent mémorisés.

## 1.3.0 — 2026-11-22
Nouvelle identité visuelle (suite Orical).
- Fenêtre, accueil, À propos (« fait partie de la suite Orical », sous licence Orical), aide, installeur et raccourcis ; exécutable
  `Orical PDF.exe`, installeurs `OricalPDF-Setup-x.y.z.exe` et `OricalPDF-Portable-x.y.z.exe`.
- Nouveau logo (barre de titre, accueil, À propos, aide) et nouvelle icône de l'application, dessinée à chaque taille (16 à 256 px).
- Nouvelle icône des fichiers PDF, visible pour les PDF dont l'application par défaut est Orical PDF (l'installeur ne change jamais le lecteur
  par défaut).
- Intégration à Windows : « Ouvrir avec » et « Applications par défaut ».

## 1.2.1 — 2026-11-20
- Contrat de licence : retrait de la mention de brouillon (de même dans la politique de confidentialité ; texte inchangé par ailleurs).

## 1.2.0 — 2026-11-20
Annotations modifiables après réouverture.
- À l'enregistrement : « Modifiables » (le PDF reste lisible partout, Orical PDF peut rééditer les annotations à la réouverture) ou « Aplaties »
  (figées dans la page, comme avant). Avertissement : tampons et signatures retirables. « Mémoriser mon choix » (Réglages > Annotations).
- Réouverture : annotations, mesures et échelles, numérotation et champs créés redeviennent modifiables ; restauration en arrière-plan (bandeau
  au-delà d'une seconde, « Ouvrir sans les annotations modifiables ») ; indicateur « Annotations modifiables » dans la barre d'état.
- Fichier réécrit par un autre outil, nombre de pages changé ou version plus récente : ouverture normale (annotations figées) avec un message.
- Caviardage appliqué ou métadonnées à nettoyer : toujours enregistré aplati. Fichier protégé par mot de passe : pris en charge.
- Fusion : un fichier modifiable garde ses annotations visibles, figées dans le fichier fusionné (information affichée).
- Aide : rubrique « Enregistrer : modifiable ou aplati ? ».

## 1.1.0 — 2026-11-20
Favoris.
- Clic droit sur une commande du ruban (ou touche Menu / Maj+F10) : « Ajouter aux favoris ». Les favoris s'affichent dans l'onglet Accueil,
  groupe « Favoris » (12 au plus), et restent dans leur onglet d'origine. Clic droit sur un favori : retirer, déplacer à gauche ou à droite.
- Un favori déclenche la même commande et montre le même état que le bouton d'origine (outil actif, option activée, commande indisponible).
- Favoris mémorisés d'une session à l'autre (réglages de l'application). Les listes déroulantes ne peuvent pas être ajoutées.
- Aide : rubrique « Mes favoris ».

## 1.0.2 — 2026-11-20
Mesures.
- Les textes des mesures sont toujours lisibles, jamais à l'envers, quel que soit le sens du tracé, y compris sur une page pivotée (rotation
  d'origine du PDF ou « Pivoter » de l'onglet Pages / Accueil) : distance, cote, polyligne, dX / dY ; la valeur d'une surface, d'un angle ou
  d'un cercle reste horizontale à l'écran. Même résultat à l'écran et dans le PDF enregistré.
- Cote : la valeur est toujours au-dessus de la ligne de cote, même tracée de droite à gauche ou de haut en bas.
- Distance et Cote mieux distinguées : infobulles explicites, icône propre à la Cote, rubrique d'aide « Distance ou Cote ? ».

## 1.0.1 — 2026-11-20
Petites corrections.
- À propos : la liste des licences tierces s'affiche dans l'application installée (le message « Fichier THIRD_PARTY_LICENSES introuvable »
  apparaissait à la place).
- Diagnostic : le nom du serveur des imprimantes réseau est masqué (`\\<serveur>\NomImprimante`).
- Icône redessinée pour les petites tailles : fond transparent, document et anneaux nets dans l'Explorateur et la barre des tâches (plus de
  tache sombre) ; tailles 16 à 256 px.
- La fenêtre se rouvre comme elle a été fermée : plein écran, agrandie, ou même taille et même position (position par défaut si l'écran
  n'existe plus).

## 1.0.0 — 2026-11-12
Première version publique. Lecteur et éditeur de PDF pour Windows, 100 % hors-ligne, interface en français. Fonctions
(vérifiées par les tests automatiques ; impression sur papier non vérifiée, voir « Limites connues » dans le README) :
- Lecture : onglets, miniatures, signets, recherche, zoom ; « Ouvrir avec » pour les PDF, sans remplacer le lecteur par défaut.
- Annotations : texte, modification de texte existant par recouvrement, formes, nuages, surlignage, crayon, légende fléchée, notes, tampons,
  images, signature dessinée (sans valeur juridique).
- Mesure : échelle saisie ou calibrée, distances, surfaces, angles, cotes, aimantation sur les traits du plan, export CSV.
- Pages : rotation, déplacement, duplication, suppression, insertion, recadrage, extraction, division, numérotation ; fusion de plusieurs PDF.
- Impression à la taille réelle, en couleur, en gris ou en noir et blanc, sans bloquer l'application.
- Comparaison de deux versions d'un plan (zones modifiées, texte), avec rapport PDF.
- Reconnaissance du texte (OCR) en français et en anglais, sans réseau.
- Formulaires : remplissage des champs existants et création de champs.
- Caviardage par transformation des pages en images et nettoyage des structures cachées (à vérifier dans un autre lecteur avant diffusion).
- Document : propriétés, protection par mot de passe, optimisation, export des pages en images.
- Aide intégrée (F1), fenêtre À propos, informations de diagnostic sans nom de fichier ni chemin.

Publication :
- Titulaire des droits : Orical ; contrat de licence utilisateur final (EULA) affiché par l'installeur ; politique de confidentialité.
- Plus de fichier de configuration de mise à jour dans l'application (aucune mise à jour automatique).
- Licences tierces complétées (modèles de langue de l'OCR, polices, icônes) et livrées dans le dossier de l'application.
- Logiciel non signé numériquement : avertissement possible de Windows SmartScreen, vérification par empreinte SHA-256 (README, aide).
- Limites connues mises à jour (README, aide).

## 0.12.4 — 2026-11-12
- OCR : détection de l'orientation plus fiable. Une page posée de côté ou à l'envers est redressée même quand la lecture à l'endroit semble
  « presque correcte » (cas d'une page lue à 60 % de confiance, et du texte clairsemé couché, qui n'étaient pas redressés).
- OCR : les quatre sens sont comparés sur une partie de la page seulement, puis la page est relue une fois : plus rapide qu'avant sur les pages
  douteuses, aucun surcoût sur les pages droites.
- Aide : limites de la reconnaissance (manuscrit, plans peu contrastés ou clairsemés, fond gris très bruité).

## 0.12.3 — 2026-11-12
- Préparation de la publication : procédure pas à pas (RELEASING.md), empreintes SHA-256 de l'installeur et de la version portable (SHA256SUMS.txt), ce journal des versions.
- Mise à jour d'un poste documentée (nouvel installeur par-dessus l'ancien, réglages conservés) et vérifiée par un test automatique.
- OCR : trace de diagnostic de l'orientation (passes essayées, mots, confiance), sans effet sur le résultat.

## 0.12.2 — 2026-11-11
- Imprimante virtuelle retirée : « Microsoft Print to PDF », fourni avec Windows, suffit.
- Un PDF ouvert alors que Orical PDF tourne déjà s'ajoute en onglet, même pendant le démarrage.
- Ruban : étiquettes de groupe toujours entières, libellés des boutons sur deux lignes au plus.

## 0.12.1 — 2026-11-11
- Orical PDF s'inscrit dans « Ouvrir avec » pour les PDF, sans jamais remplacer le lecteur par défaut ; accès direct à la page « Applications par défaut » de Windows.

## 0.12.0 — 2026-11-11
- Aide intégrée (F1) avec sommaire et recherche, rubrique « Où sont les commandes ? ».
- Fenêtre À propos : version, date de construction, licences, compteur de requêtes réseau bloquées (100 % hors-ligne).
- Informations de diagnostic à copier, sans chemin ni nom de fichier.
- Ruban regroupé en 7 onglets, sans perte de commande.
- Les signets du PDF sont conservés après les opérations de pages.
- Désinstallation : case pour supprimer aussi les réglages et la bibliothèque (décochée par défaut).

## 0.11.0 — 2026-11-11
- Création de champs de formulaire (texte, case à cocher, boutons radio, liste déroulante, liste, date), écrits comme de vrais champs PDF.
- Propriétés des champs, noms uniques, duplication, alignement, ordre de tabulation, mode Prévisualiser / remplir.

## 0.10.3 — 2026-11-11
- Panneau Propriétés sans débordement, largeur réglable par le bord gauche.

## 0.10.2 — 2026-11-11
- Caviardage sûr : zones, recherche de mots et de modèles (e-mail, téléphone, IBAN), application par rasterisation des pages concernées, nettoyage du PDF et des métadonnées.
- Sorties protégées : impression, export en images, fusion, extraction et division proposent d'appliquer d'abord le caviardage.

## 0.10.1 — 2026-11-11
- Légende fléchée (texte et repère, coude, pointes, aimantation).

## 0.10.0 — 2026-11-11
- Reconnaissance de texte (OCR) hors ligne, français et anglais : couche de texte invisible, recherche et copie sur les scans.

## 0.9.1 — 2026-11-11
- Comparaison de deux documents : superposition, fondu, côte à côte, différences de texte, rapport PDF.

## 0.9.0 — 2026-11-10
- Numérotation des pages, dépôt de PDF dans les miniatures.
- Onglet Document : export en images, propriétés, optimisation, protection par mot de passe, ouverture des PDF protégés.
- Remplissage des formulaires PDF.

## 0.8.0 — 2026-11-10
- Fusion de PDF.
- Impression non bloquante (file d'attente).

## 0.7.0 — 2026-11-10
- Onglet Pages : pivoter, supprimer, extraire, réordonner, dupliquer, insérer, recadrer, diviser.

## 0.6.0 — 2026-11-10
- Impression à la taille exacte du papier (plans A0 à A4), en couleur, en gris ou en noir et blanc.
- Déplacement du document au clic molette ou avec Espace.

## 0.5.0 — 2026-11-10
- Onglet Mesure : distances, polylignes, surfaces, angles, cotes, cercles, échelle et calibrage, aimantation sur le dessin, export CSV.

## 0.4.0 — 2026-11-10
- Notes, tampons, images et signatures tracées ; bibliothèque personnelle de tampons et de signatures.

## 0.3.1 — 2026-11-09
- Outils persistants, panneaux flottants, barre de titre intégrée.
- Modification du texte existant fidèle à l'original (couleur, police, fond, inclinaison, pages pivotées).
- Versions installée et portable vérifiées automatiquement.

## 0.3.0 — 2026-11-09
- Annotations figées dans le PDF à l'enregistrement : formes (ligne, flèche, rectangle, ellipse, polygone, nuage de révision), marquage du texte (surligner, souligner, barrer) ; panneau Propriétés et panneau Annotations.

## 0.2.1 — 2026-11-09
- Corrections de l'interface (ruban, affichage page par page, boîtes de fermeture), nouveau logo.

## 0.2.0 — 2026-11-09
- Interface à ruban, onglets multi-documents, panneau latéral, accueil, réglages ; licences tierces vérifiées.

## 0.1.0 — 2026-11-09
- Première version : visionneuse PDF, ajout et remplacement de texte, documents récents, recherche.
