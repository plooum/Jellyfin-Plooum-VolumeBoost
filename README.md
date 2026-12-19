# Plooum Volume Boost

**English** | [Français](README.fr.md)

[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)

A Jellyfin plugin that adds a **volume boost** button to the web video player: 100% up to 400%, for the videos whose sound is too low even at full volume.

![The boost menu in the web player](docs/menu.png)

- The sound is boosted **in the browser** (Web Audio API: a gain, then a limiter so loud scenes do not clip). The server does no extra work and the media files are never changed.
- The level is kept per browser, and applies to every video until you change it.
- It works wherever Jellyfin's **web player** runs: browsers on a computer, tablet or phone. Native apps (Android TV, Swiftfin, Roku, Kodi, Jellyfin Media Player, Chromecast) do not load the web player's scripts, so they do not get the button.
- At 100%, the plugin does not touch the sound at all. It routes a video through Web Audio only when you pick a higher level, and only when that cannot leave it silent (media served by another site without CORS, audio blocked by the browser): the button then turns orange and the video keeps its normal sound.

## Requirements

Jellyfin **12.4** or later (the plugin targets .NET 10).

## Install

1. In Jellyfin: **Dashboard → Plugins → Repositories**, add a repository:
   - Name: `Plooum`
   - URL: `https://github.com/plooum/Jellyfin-Plooum-VolumeBoost/releases/latest/download/manifest.json`
2. In the **Catalog**, install **Plooum Volume Boost**.
3. Restart Jellyfin, then reload the web page.

New versions then show up in Jellyfin like any other plugin update.

## How it works

The server side is small: the plugin serves the script (`/PlooumVolumeBoost/volume-boost.js`) and adds a `<script>` tag to the web client's `index.html` **as it is served**, through a middleware. Nothing is written to disk, so it also works when Jellyfin runs with `--user` and cannot write to its web folder, and removing the plugin leaves nothing behind.

## Development

```bash
dotnet test Jellyfin.Plugin.VolumeBoost.slnx   # unit tests
tests/e2e/run.sh                                # real Jellyfin 12.4 in Docker + Chrome
tests/e2e/run.sh --user                         # same, Jellyfin run as the current user
```

The end-to-end test needs Docker, ffmpeg, Node.js and Google Chrome. It starts Jellyfin, installs the plugin from a local repository as the Dashboard does, adds a quiet test video, plays it in Chrome, picks 200% and checks that the sound level doubles.

A release (zip + repository manifest) is published with `scripts/release.sh <a.b.c.d> "<changelog>"`.

AI-assisted.
