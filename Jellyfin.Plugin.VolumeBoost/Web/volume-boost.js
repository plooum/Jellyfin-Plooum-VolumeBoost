/*
 * Plooum Volume Boost: extends the volume slider of Jellyfin's web video player
 * past 100%. The slider is widened; a white marker stands at 100%, two thirds
 * along. Left of it, the slider sets Jellyfin's own volume (through Jellyfin's
 * original slider, kept hidden, so mute, keyboard shortcuts and the saved volume
 * keep working). Right of it, it boosts the sound through the Web Audio API
 * (gain, then a limiter so loud scenes do not clip), on a decibel scale: equal
 * distances give equal loudness steps, up to +12 dB (400%). The boost is kept
 * per browser.
 *
 * Safety rule: a video's sound is only routed through Web Audio once the user
 * boosts it, and only when that cannot leave it silent (the audio context runs,
 * the media is same-origin or CORS-enabled).
 */
(() => {
    'use strict';

    if (window.plooumVolumeBoost) {
        return;
    }

    const STORAGE_KEY = 'plooumVolumeBoost.level';
    const MAX_LEVEL = 4; // 400 %
    const MAX_DB = 20 * Math.log10(MAX_LEVEL);
    const RANGE = 300; // slider steps
    const MARKER = 200; // position of 100 %, two thirds along
    const MAGNET = 5; // steps around the marker that snap to it
    const CONTAINER_CLASS = 'plooumVB';
    const SLIDER_CLASS = 'plooumVBSlider';

    const french = /^fr\b/i.test(document.documentElement.lang || navigator.language || '');
    const TEXT = french
        ? { volume: 'Volume', unavailable: 'Amplification impossible pour cette vidéo' }
        : { volume: 'Volume', unavailable: 'Volume boost is not possible for this video' };

    const percent = (value) => `${Math.round(value * 100)}${french ? ' %' : '%'}`;

    function clampLevel(value) {
        return Number.isFinite(value) ? Math.min(Math.max(value, 1), MAX_LEVEL) : 1;
    }

    function readLevel() {
        return clampLevel(Number.parseFloat(localStorage.getItem(STORAGE_KEY)));
    }

    let level = readLevel();
    let context = null;
    const graphs = new WeakMap(); // video element -> { gain }
    const refused = new WeakSet(); // video elements we must not route
    const attempted = new WeakSet(); // video elements we tried to boost

    // --- Audio --------------------------------------------------------------

    function isRoutable(video) {
        const src = video.currentSrc || video.src;
        if (!src) {
            return false;
        }
        if (src.startsWith('blob:') || src.startsWith('data:')) {
            return true; // MediaSource (hls.js): the data was fetched by the page
        }
        try {
            // A cross-origin source without CORS would come out silent.
            return new URL(src, location.href).origin === location.origin || Boolean(video.crossOrigin);
        } catch {
            return false;
        }
    }

    async function runningContext() {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) {
            return null;
        }
        if (!context) {
            context = new AudioContextClass();
            context.addEventListener('statechange', () => {
                if (context.state === 'suspended' || context.state === 'interrupted') {
                    resumeOnNextGesture();
                }
            });
        }
        if (context.state !== 'running') {
            try {
                await Promise.race([context.resume(), new Promise((resolve) => setTimeout(resolve, 500))]);
            } catch {
                // stays suspended; checked below
            }
        }
        return context.state === 'running' ? context : null;
    }

    let gestureArmed = false;
    function resumeOnNextGesture() {
        if (gestureArmed) {
            return;
        }
        gestureArmed = true;
        const resume = () => {
            gestureArmed = false;
            for (const type of ['pointerdown', 'keydown']) {
                document.removeEventListener(type, resume, true);
            }
            if (context) {
                context.resume().then(applyToAllVideos, () => {});
            } else {
                applyToAllVideos();
            }
        };
        for (const type of ['pointerdown', 'keydown']) {
            document.addEventListener(type, resume, true);
        }
    }

    async function graphFor(video) {
        const existing = graphs.get(video);
        if (existing) {
            return existing;
        }
        if (level <= 1 || refused.has(video) || !isRoutable(video)) {
            return null;
        }
        const ctx = await runningContext();
        if (!ctx) {
            // Do not route into a suspended context: the video would go silent.
            resumeOnNextGesture();
            return null;
        }
        if (graphs.has(video)) {
            return graphs.get(video); // created while we awaited
        }
        let source;
        try {
            source = ctx.createMediaElementSource(video);
        } catch (e) {
            // Already routed by someone else, or not supported for this element.
            console.warn('[Volume Boost] cannot boost this video', e);
            refused.add(video);
            return null;
        }
        const gain = ctx.createGain();
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -1;
        limiter.knee.value = 0;
        limiter.ratio.value = 20;
        limiter.attack.value = 0.002;
        limiter.release.value = 0.15;
        source.connect(gain).connect(limiter).connect(ctx.destination);
        const graph = { gain };
        graphs.set(video, graph);
        return graph;
    }

    async function applyTo(video) {
        const graph = await graphFor(video);
        if (level > 1) {
            attempted.add(video);
        }
        if (graph) {
            graph.gain.gain.setTargetAtTime(level, context.currentTime, 0.03);
        }
        updateSliders();
    }

    function videos() {
        return document.querySelectorAll('video');
    }

    function applyToAllVideos() {
        for (const video of videos()) {
            applyTo(video);
        }
    }

    function setLevel(newLevel) {
        level = clampLevel(newLevel);
        localStorage.setItem(STORAGE_KEY, String(level));
        applyToAllVideos();
    }

    // A new video (next episode, other item) gets the saved level when it starts.
    document.addEventListener('playing', (event) => {
        if (event.target instanceof HTMLVideoElement) {
            applyTo(event.target);
        }
    }, true);

    // --- The slider ---------------------------------------------------------

    // Slider position <-> sound. Below the marker: Jellyfin's volume, 0-100.
    // Above: the boost, linear in decibels.
    function positionOf(volume, boost) {
        if (boost > 1) {
            return MARKER + (20 * Math.log10(boost) / MAX_DB) * (RANGE - MARKER);
        }
        return (volume / 100) * MARKER;
    }

    function boostAt(position) {
        const db = ((position - MARKER) / (RANGE - MARKER)) * MAX_DB;
        return Math.pow(10, db / 20);
    }

    // Jellyfin's volume (0-100), from the playing video: its player sets volume = (level/100)^3.
    function jellyfinVolume(video) {
        return video ? Math.min(Math.round(Math.cbrt(video.volume) * 100), 100) : 100;
    }

    function currentVideo() {
        return document.querySelector('video.htmlvideoplayer') || document.querySelector('video');
    }

    function setJellyfinVolume(container, volume) {
        const original = container.querySelector('input.osdVolumeSlider');
        if (!original || Number(original.value) === volume) {
            return;
        }
        original.value = String(volume);
        original.dispatchEvent(new Event('input', { bubbles: true })); // Jellyfin's handler sets the volume
    }

    function boostFailed() {
        if (level <= 1) {
            return false;
        }
        const list = [...videos()].filter((video) => video.currentSrc || video.src);
        return list.length > 0 && list.every((video) => attempted.has(video) && !graphs.has(video));
    }

    function render(slider) {
        const range = slider.querySelector('input');
        if (slider.dataset.dragging !== 'true') {
            range.value = String(Math.round(positionOf(jellyfinVolume(currentVideo()), level)));
        }
        const position = Number(range.value);
        const boosting = position > MARKER;
        const shown = boosting ? boostAt(position) : position / MARKER;
        const failed = boostFailed();
        slider.style.setProperty('--vb-fill', `${(position / RANGE) * 100}%`);
        slider.classList.toggle('plooumVBBoosting', boosting);
        slider.classList.toggle('plooumVBFailed', failed);
        slider.querySelector('.plooumVBBubble').textContent = percent(shown);
        range.setAttribute('aria-valuetext', percent(shown));
        slider.title = failed ? TEXT.unavailable : `${TEXT.volume} : ${percent(shown)}`;
    }

    function updateSliders() {
        for (const slider of document.querySelectorAll(`.${SLIDER_CLASS}`)) {
            render(slider);
        }
    }

    function onSliderInput(container, slider, range) {
        let position = Number(range.value);
        // The marker is magnetic for a drag; keys step through it one notch at a time.
        if (slider.dataset.dragging === 'true' && Math.abs(position - MARKER) <= MAGNET) {
            position = MARKER;
            range.value = String(MARKER);
        }
        if (position <= MARKER) {
            setLevel(1);
            setJellyfinVolume(container, Math.round((position / MARKER) * 100));
        } else {
            setJellyfinVolume(container, 100);
            setLevel(boostAt(position));
        }
        render(slider);
    }

    function makeSlider(container) {
        const slider = document.createElement('div');
        slider.className = SLIDER_CLASS;
        slider.innerHTML = '<div class="plooumVBTrack"></div><div class="plooumVBMarker"></div>'
            + '<div class="plooumVBMarkerLabel"></div><div class="plooumVBBubble"></div>'
            + `<input type="range" min="0" max="${RANGE}" step="1">`;
        slider.querySelector('.plooumVBMarkerLabel').textContent = percent(1);
        const range = slider.querySelector('input');
        range.setAttribute('aria-label', TEXT.volume);
        range.addEventListener('input', () => onSliderInput(container, slider, range));
        const startDrag = () => {
            slider.dataset.dragging = 'true';
        };
        const endDrag = () => {
            slider.dataset.dragging = 'false';
            render(slider);
        };
        range.addEventListener('pointerdown', startDrag);
        range.addEventListener('pointerup', endDrag);
        range.addEventListener('pointercancel', endDrag);
        range.addEventListener('change', endDrag);
        // Keep Jellyfin's own shortcuts (arrows seek, M mutes...) from also acting on the slider's keys.
        range.addEventListener('keydown', (event) => {
            if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(event.key)) {
                event.stopPropagation();
            }
        });
        return slider;
    }

    function addSliders() {
        for (const container of document.querySelectorAll('.videoOsdBottom .osdVolumeSliderContainer')) {
            if (!container.querySelector(`.${SLIDER_CLASS}`)) {
                container.classList.add(CONTAINER_CLASS);
                container.append(makeSlider(container));
            }
        }
        updateSliders();
    }

    // Jellyfin's volume changed elsewhere (keyboard, mute, another device): follow it.
    // Lowering it under 100 % ends the boost, which only stacks on top of 100 %.
    document.addEventListener('volumechange', (event) => {
        if (!(event.target instanceof HTMLVideoElement)) {
            return;
        }
        const dragging = document.querySelector(`.${SLIDER_CLASS}[data-dragging="true"]`);
        if (!dragging && level > 1 && jellyfinVolume(event.target) < 100) {
            setLevel(1);
        }
        updateSliders();
    }, true);

    const style = document.createElement('style');
    style.textContent = `
        .osdVolumeSliderContainer.${CONTAINER_CLASS} { width: 13.5em; position: relative; }
        .${CONTAINER_CLASS} > :not(.${SLIDER_CLASS}) { display: none !important; }
        .${SLIDER_CLASS} {
            --vb-fill: 0%; --vb-marker: ${(MARKER / RANGE) * 100}%;
            position: relative; height: 2.6em; width: 100%;
        }
        .${SLIDER_CLASS} .plooumVBTrack {
            position: absolute; left: 0; right: 0; top: 50%; height: .25em; margin-top: -.125em; border-radius: .125em;
            background: linear-gradient(to right,
                #00a4dc 0 min(var(--vb-fill), var(--vb-marker)),
                rgba(255, 255, 255, .3) min(var(--vb-fill), var(--vb-marker)) var(--vb-marker),
                #f0a030 var(--vb-marker) max(var(--vb-fill), var(--vb-marker)),
                rgba(240, 160, 48, .3) max(var(--vb-fill), var(--vb-marker)) 100%);
        }
        .${SLIDER_CLASS} .plooumVBMarker {
            position: absolute; left: var(--vb-marker); top: 50%; width: 3px; height: 1.2em;
            margin: -.6em 0 0 -1.5px; border-radius: 2px; background: #fff; pointer-events: none;
        }
        .${SLIDER_CLASS} .plooumVBMarkerLabel, .${SLIDER_CLASS} .plooumVBBubble {
            position: absolute; transform: translateX(-50%); white-space: nowrap; pointer-events: none;
        }
        .${SLIDER_CLASS} .plooumVBMarkerLabel { left: var(--vb-marker); top: -.35em; font-size: .7em; font-weight: bold; opacity: .85; }
        .${SLIDER_CLASS} .plooumVBBubble {
            left: var(--vb-fill); bottom: 100%; margin-bottom: .2em; padding: .15em .5em; border-radius: .3em;
            background: #00a4dc; color: #fff; font-size: .85em; font-weight: bold; opacity: 0; transition: opacity .15s;
        }
        .${SLIDER_CLASS}.plooumVBBoosting .plooumVBBubble { background: #f0a030; color: #111; }
        .${SLIDER_CLASS}:hover .plooumVBBubble, .${SLIDER_CLASS}:focus-within .plooumVBBubble { opacity: 1; }
        .${SLIDER_CLASS} input {
            -webkit-appearance: none; appearance: none; position: absolute; top: 0; height: 100%;
            left: -.55em; width: calc(100% + 1.1em); margin: 0; background: transparent; cursor: pointer;
        }
        .${SLIDER_CLASS} input:focus-visible { outline: 2px solid #00a4dc; outline-offset: 2px; border-radius: .3em; }
        .${SLIDER_CLASS} input::-webkit-slider-runnable-track { height: 100%; background: transparent; }
        .${SLIDER_CLASS} input::-moz-range-track { background: transparent; }
        .${SLIDER_CLASS} input::-webkit-slider-thumb {
            -webkit-appearance: none; width: 1.1em; height: 1.1em; margin-top: .75em; border-radius: 50%;
            background: #00a4dc; border: 2px solid #fff; box-sizing: border-box;
        }
        .${SLIDER_CLASS} input::-moz-range-thumb {
            width: 1.1em; height: 1.1em; border-radius: 50%; background: #00a4dc; border: 2px solid #fff; box-sizing: border-box;
        }
        .${SLIDER_CLASS}.plooumVBBoosting input::-webkit-slider-thumb { background: #f0a030; }
        .${SLIDER_CLASS}.plooumVBBoosting input::-moz-range-thumb { background: #f0a030; }
        .${SLIDER_CLASS}.plooumVBFailed input::-webkit-slider-thumb { border-color: #f0a030; background: #555; }
        .${SLIDER_CLASS}.plooumVBFailed input::-moz-range-thumb { border-color: #f0a030; background: #555; }
    `;
    document.head.append(style);

    let scheduled = false;
    new MutationObserver(() => {
        if (!scheduled) {
            scheduled = true;
            requestAnimationFrame(() => {
                scheduled = false;
                addSliders();
            });
        }
    }).observe(document.body, { childList: true, subtree: true });
    addSliders();

    window.plooumVolumeBoost = {
        get level() {
            return level;
        },
        setLevel,
        isBoosting: (video) => graphs.has(video)
    };
})();
