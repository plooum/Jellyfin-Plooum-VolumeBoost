# Plooum Volume Boost

[English](README.md) | **Français**

[![Licence : GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)

Un plugin Jellyfin qui ajoute un bouton **d'amplification du volume** au lecteur vidéo web : de 100 % à 400 %, pour les vidéos dont le son reste trop faible même à fond.

![Le menu d'amplification dans le lecteur web](docs/menu.png)

- Le son est amplifié **dans le navigateur** (Web Audio : un gain, puis un limiteur pour que les scènes fortes ne saturent pas). Le serveur ne travaille pas plus et les fichiers ne sont jamais modifiés.
- Le niveau est retenu par navigateur et s'applique à toutes les vidéos jusqu'à ce qu'on le change.
- Il marche partout où tourne le **lecteur web** de Jellyfin : navigateurs sur ordinateur, tablette ou téléphone. Les applis natives (Android TV, Swiftfin, Roku, Kodi, Jellyfin Media Player, Chromecast) ne chargent pas les scripts du lecteur web et n'ont donc pas le bouton.
- À 100 %, le plugin ne touche pas du tout au son. Il ne fait passer une vidéo par Web Audio que si on choisit un niveau plus haut, et seulement quand ça ne peut pas la rendre muette (vidéo servie par un autre site sans CORS, son bloqué par le navigateur) : le bouton passe alors en orange et la vidéo garde son son normal.

## Prérequis

Jellyfin **12.4** ou plus récent (le plugin vise .NET 10).

## Installation

1. Dans Jellyfin : **Tableau de bord → Extensions → Dépôts**, ajouter un dépôt :
   - Nom : `Plooum`
   - URL : `https://github.com/plooum/Jellyfin-Plooum-VolumeBoost/releases/latest/download/manifest.json`
2. Dans le **Catalogue**, installer **Plooum Volume Boost**.
3. Redémarrer Jellyfin, puis recharger la page web.

Les nouvelles versions apparaissent ensuite dans Jellyfin comme les mises à jour des autres extensions.

## Utilisation

1. Lancer une vidéo dans le lecteur web.
2. Dans la barre du lecteur, cliquer sur le bouton d'amplification (icône d'égaliseur, à côté des réglages). Il affiche le niveau en cours.
3. Choisir un niveau entre 100 % et 400 %. Le bouton devient bleu quand l'amplification est active.

Le menu se manie aussi au clavier ou à la télécommande : flèches haut et bas, Entrée pour choisir, Échap ou Retour pour fermer. Le niveau choisi vaut pour toutes les vidéos de ce navigateur ; on revient au son normal en choisissant 100 %.

Mieux vaut d'abord régler le volume du lecteur et de l'appareil à fond, puis amplifier par petites marches : au-delà de 200 à 300 %, le limiteur réduit les passages forts et le son peut paraître écrasé.

## Dépannage

- **Pas de bouton** : vérifier que l'extension est active (Tableau de bord → Extensions), que Jellyfin a été redémarré, puis recharger la page sans le cache (Ctrl+Maj+R). Le bouton n'existe que dans le lecteur web, pas dans les applis natives.
- **Bouton orange** : l'amplification est impossible pour cette vidéo (vidéo servie par un autre site sans CORS) ou le navigateur bloque encore le son. Cliquer n'importe où dans la page, puis rechoisir le niveau. La vidéo garde son son normal.
- **iPhone et iPad** : Safari gère moins bien le traitement du son par Web Audio. Si le son se coupe ou que la vitesse de lecture ne change plus, revenir à 100 % et recharger la page.

## Désinstallation

Tableau de bord → Extensions → Plooum Volume Boost → Désinstaller, puis redémarrer Jellyfin. Le plugin ne modifie aucun fichier : rien ne reste derrière.

## Fonctionnement

La partie serveur est petite : le plugin sert le script (`/PlooumVolumeBoost/volume-boost.js`) et ajoute une balise `<script>` à l'`index.html` du client web **au moment où il est servi**, par un middleware. Rien n'est écrit sur le disque : ça marche aussi quand Jellyfin tourne avec `--user` et ne peut pas écrire dans son dossier web, et désinstaller le plugin ne laisse rien derrière.

## Développement

```bash
dotnet test Jellyfin.Plugin.VolumeBoost.slnx   # tests unitaires
tests/e2e/run.sh                                # vrai Jellyfin 12.4 sous Docker + Chrome
tests/e2e/run.sh --user                         # idem, Jellyfin lancé avec l'utilisateur courant
```

Le test de bout en bout demande Docker, ffmpeg, Node.js et Google Chrome. Il démarre Jellyfin, installe le plugin depuis un dépôt local comme le fait le tableau de bord, ajoute une vidéo de test très faible, la lit dans Chrome, choisit 200 % et vérifie que le niveau sonore double.

Une version (zip + manifest du dépôt) se publie avec `scripts/release.sh <a.b.c.d> "<changelog>"`.

Assisté par IA.
