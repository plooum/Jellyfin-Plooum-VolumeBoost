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
