/*
 * Plooum Volume Boost: a button in Jellyfin's web video player that raises the
 * volume above 100%, through the Web Audio API (gain, then a limiter so loud
 * scenes do not clip). The level is kept per browser.
 *
 * Safety rule: a video's sound is only routed through Web Audio once the user
 * picks a level above 100%, and only when that cannot leave it silent (the
 * audio context runs, the media is same-origin or CORS-enabled).
 */
(() => {
    'use strict';

    if (window.plooumVolumeBoost) {
        return;
    }

    const STORAGE_KEY = 'plooumVolumeBoost.level';
    const LEVELS = [1, 1.5, 2, 2.5, 3, 4];
    const BUTTON_CLASS = 'btnPlooumVolumeBoost';
    const MENU_CLASS = 'plooumVolumeBoostMenu';

    const french = /^fr\b/i.test(document.documentElement.lang || navigator.language || '');
    const TEXT = french
        ? { title: 'Amplification du volume', unavailable: 'Amplification impossible pour cette vidéo' }
        : { title: 'Volume boost', unavailable: 'Volume boost is not possible for this video' };

    const percent = (level) => `${Math.round(level * 100)}${french ? '\u202f%' : '%'}`;

    function readLevel() {
        const stored = Number.parseFloat(localStorage.getItem(STORAGE_KEY));
        return LEVELS.includes(stored) ? stored : 1;
    }

    let level = readLevel();
    let context = null;
    const graphs = new WeakMap(); // video element -> { gain }
    const refused = new WeakSet(); // video elements we must not route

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
        if (graph) {
            graph.gain.gain.setTargetAtTime(level, context.currentTime, 0.03);
        }
        updateButtons();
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
        level = newLevel;
        localStorage.setItem(STORAGE_KEY, String(level));
        applyToAllVideos();
    }

    // A new video (next episode, other item) gets the saved level when it starts.
    document.addEventListener('playing', (event) => {
        if (event.target instanceof HTMLVideoElement) {
            applyTo(event.target);
        }
    }, true);

    // --- Button and menu -------------------------------------------------------

    function boostFailed() {
        if (level <= 1) {
            return false;
        }
        const list = [...videos()].filter((video) => video.currentSrc || video.src);
        return list.length > 0 && list.every((video) => !graphs.has(video));
    }

    function updateButtons() {
        const failed = boostFailed();
        for (const button of document.querySelectorAll(`.${BUTTON_CLASS}`)) {
            button.querySelector('.plooumVolumeBoostLabel').textContent = percent(level);
            button.classList.toggle('plooumVolumeBoostActive', level > 1 && !failed);
            button.classList.toggle('plooumVolumeBoostFailed', failed);
            const title = failed ? TEXT.unavailable : `${TEXT.title}${french ? ' : ' : ': '}${percent(level)}`;
            button.title = title;
            button.setAttribute('aria-label', title);
        }
    }

    function closeMenu() {
        document.querySelector(`.${MENU_CLASS}`)?.remove();
    }

    function openMenu(button) {
        closeMenu();
        const menu = document.createElement('div');
        menu.className = MENU_CLASS;
        menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', TEXT.title);
        const heading = document.createElement('div');
        heading.className = 'plooumVolumeBoostHeading';
        heading.textContent = TEXT.title;
        menu.append(heading);
        for (const value of [...LEVELS].reverse()) {
            const item = document.createElement('button');
            item.type = 'button';
            item.setAttribute('role', 'menuitemradio');
            item.setAttribute('aria-checked', String(value === level));
            item.textContent = percent(value);
            item.addEventListener('click', (event) => {
                event.stopPropagation();
                setLevel(value);
                closeMenu();
                button.focus();
            });
            menu.append(item);
        }
        document.body.append(menu);
        const rect = button.getBoundingClientRect();
        const left = Math.min(Math.max(8, rect.left + rect.width / 2 - menu.offsetWidth / 2), window.innerWidth - menu.offsetWidth - 8);
        menu.style.left = `${left}px`;
        menu.style.bottom = `${window.innerHeight - rect.top + 8}px`;
        (menu.querySelector('[aria-checked="true"]') || menu.querySelector('button')).focus();
    }

    function makeButton() {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `paper-icon-button-light autoSize ${BUTTON_CLASS}`;
        button.setAttribute('aria-haspopup', 'menu');
        const icon = document.createElement('span');
        icon.className = 'largePaperIconButton material-icons graphic_eq';
        icon.setAttribute('aria-hidden', 'true');
        const label = document.createElement('span');
        label.className = 'plooumVolumeBoostLabel';
        button.append(icon, label);
        button.addEventListener('click', (event) => {
            event.stopPropagation();
            if (document.querySelector(`.${MENU_CLASS}`)) {
                closeMenu();
            } else {
                openMenu(button);
            }
        });
        return button;
    }

    function addButtons() {
        for (const bar of document.querySelectorAll('.videoOsdBottom .buttons')) {
            if (bar.querySelector(`.${BUTTON_CLASS}`)) {
                continue;
            }
            const anchor = bar.querySelector('.btnVideoOsdSettings');
            bar.insertBefore(makeButton(), anchor || null);
        }
        updateButtons();
    }

    document.addEventListener('click', (event) => {
        if (!event.target.closest?.(`.${MENU_CLASS}`)) {
            closeMenu();
        }
    }, true);
    document.addEventListener('keydown', (event) => {
        const menu = document.querySelector(`.${MENU_CLASS}`);
        if (!menu) {
            return;
        }
        if (event.key === 'Escape' || event.key === 'Backspace') {
            event.stopPropagation();
            event.preventDefault();
            closeMenu();
            document.querySelector(`.${BUTTON_CLASS}`)?.focus();
        } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            // Keep arrows inside the menu (TV remotes, keyboards).
            event.stopPropagation();
            event.preventDefault();
            const items = [...menu.querySelectorAll('button')];
            const index = items.indexOf(document.activeElement);
            const next = items[(index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length];
            next.focus();
        }
    }, true);

    const style = document.createElement('style');
    style.textContent = `
        .${BUTTON_CLASS} { display: inline-flex; align-items: center; gap: .2em; }
        .${BUTTON_CLASS} .plooumVolumeBoostLabel { font-size: .8em; min-width: 3.2em; text-align: left; }
        .${BUTTON_CLASS}.plooumVolumeBoostActive { color: #00a4dc; }
        .${BUTTON_CLASS}.plooumVolumeBoostFailed { color: #e0a030; }
        .${MENU_CLASS} {
            position: fixed; z-index: 100000; display: flex; flex-direction: column;
            min-width: 9em; padding: .4em 0; border-radius: .4em;
            background: rgba(20, 20, 20, .95); color: #fff;
            box-shadow: 0 .3em 1.2em rgba(0, 0, 0, .6); font-size: 1rem;
        }
        .${MENU_CLASS} .plooumVolumeBoostHeading { padding: .4em 1em .5em; opacity: .7; font-size: .85em; }
        .${MENU_CLASS} button {
            all: unset; cursor: pointer; padding: .55em 1.2em; text-align: left;
        }
        .${MENU_CLASS} button:hover, .${MENU_CLASS} button:focus { background: rgba(255, 255, 255, .15); }
        .${MENU_CLASS} button[aria-checked="true"] { color: #00a4dc; font-weight: bold; }
        .${MENU_CLASS} button[aria-checked="true"]::after { content: ' ✓'; }
    `;
    document.head.append(style);

    let scheduled = false;
    new MutationObserver(() => {
        if (!scheduled) {
            scheduled = true;
            requestAnimationFrame(() => {
                scheduled = false;
                addButtons();
            });
        }
    }).observe(document.body, { childList: true, subtree: true });
    addButtons();

    window.plooumVolumeBoost = {
        get level() {
            return level;
        },
        setLevel,
        isBoosting: (video) => graphs.has(video)
    };
})();
