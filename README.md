# Plooum Volume Boost

**English** | [Français](README.fr.md)

[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)

A Jellyfin plugin that lets the **volume slider** of the web video player go past 100%, up to 400%, for the videos whose sound is too low even at full volume.

![The volume slider, boosted to 200%](docs/slider.png)

- The slider is a little wider. A white marker stands at **100%**, two thirds along. Left of it, the slider works as before. Right of it, it boosts the sound, on its own scale: equal distances give equal steps in loudness (decibels), so the start of the zone is fine-grained and the end strong.
- The sound is boosted **in the browser** (Web Audio API: a gain, then a limiter so loud scenes do not clip). The server does no extra work and the media files are never changed.
- The boost is kept per browser, and applies to every video until you change it.
- It works wherever Jellyfin's **web player** runs: browsers on a computer, tablet or phone. Native apps (Android TV, Swiftfin, Roku, Kodi, Jellyfin Media Player, Chromecast) do not load the web player's scripts, so they keep their usual slider.
- At 100%, the plugin does not touch the sound at all. It routes a video through Web Audio only when you pick a higher level, and only when that cannot leave it silent (media served by another site without CORS, audio blocked by the browser): the slider's knob then turns grey with an orange ring, and the video keeps its normal sound.

## Requirements

Jellyfin **12.4** or later (the plugin targets .NET 10).

## Install

1. In Jellyfin: **Dashboard → Plugins → Repositories**, add a repository:
   - Name: `Plooum`
   - URL: `https://github.com/plooum/Jellyfin-Plooum-VolumeBoost/releases/latest/download/manifest.json`
2. In the **Catalog**, install **Plooum Volume Boost**.
3. Restart Jellyfin, then reload the web page.

New versions then show up in Jellyfin like any other plugin update.

## Usage

1. Start a video in the web player.
2. Drag the volume slider. Up to the white **100%** marker, it is the usual volume, in blue. Past the marker, the track turns orange and the sound is boosted, up to 400% at the end. Hovering the slider shows the level.
3. To go back to the normal sound, drag back to the marker: the knob snaps to it.

With the keyboard, focus the slider and use the arrow keys; Page Up and Page Down take bigger steps. Lowering the volume another way (Jellyfin's shortcuts, the phone's remote control) ends the boost, which only stacks on top of 100%.

Turn the player and the device volume up first, then boost in small steps: above 200 to 300%, the limiter holds back loud passages and the sound can feel squashed.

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
