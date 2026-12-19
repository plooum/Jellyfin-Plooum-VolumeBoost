// Drives a fresh Jellyfin (started by run.sh) and Chrome through the boost.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const BASE = process.env.BASE;
const REPO_URL = process.env.REPO_URL;
const CONTAINER = process.env.CONTAINER;
const GUID = 'ebd43331-6eaa-430f-86d0-f1ed3cb90ed9';
const USER = 'e2e';
const PASSWORD = 'e2e-password';
const AUTH = 'MediaBrowser Client="e2e", Device="e2e", DeviceId="volume-boost-e2e", Version="1.0"';
const SHOTS = new URL('./work/shots/', import.meta.url).pathname;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let token = '';
async function api(path, { method = 'GET', body } = {}) {
    const headers = { 'Content-Type': 'application/json', Authorization: token ? `${AUTH}, Token="${token}"` : AUTH };
    const res = await fetch(BASE + path, { method, headers, body: body && JSON.stringify(body) });
    if (!res.ok) {
        throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    }
    const text = await res.text();
    return text ? JSON.parse(text) : null;
}

function step(text) {
    console.log(`• ${text}`);
}

// --- Server setup -----------------------------------------------------------

async function waitForJellyfin(wizardDone) {
    for (let i = 0; ; i++) {
        try {
            const info = await api('/System/Info/Public');
            if (info.StartupWizardCompleted === wizardDone) {
                return info;
            }
        } catch {
            // not up yet
        }
        assert.ok(i < 120, 'Jellyfin did not start');
        await sleep(1000);
    }
}

step('waiting for Jellyfin');
console.log(`  Jellyfin ${(await waitForJellyfin(false)).Version}`);

step('startup wizard');
for (let i = 0; ; i++) {
    try {
        await api('/Startup/Configuration', { method: 'POST', body: { UICulture: 'fr', MetadataCountryCode: 'FR', PreferredMetadataLanguage: 'fr' } });
        break;
    } catch (e) {
        assert.ok(i < 30, String(e));
        await sleep(1000);
    }
}
await api('/Startup/User');
await api('/Startup/User', { method: 'POST', body: { Name: USER, Password: PASSWORD } });
await api('/Startup/RemoteAccess', { method: 'POST', body: { EnableRemoteAccess: true, EnableAutomaticPortMapping: false } });
await api('/Startup/Complete', { method: 'POST' });
const auth = await api('/Users/AuthenticateByName', { method: 'POST', body: { Username: USER, Pw: PASSWORD } });
token = auth.AccessToken;

step('install the plugin from its repository, as in Dashboard > Plugins');
const before = await (await fetch(`${BASE}/web/`)).text();
assert.doesNotMatch(before, /PlooumVolumeBoost/);
await api('/Repositories', { method: 'POST', body: [{ Name: 'Plooum', Url: REPO_URL, Enabled: true }] });
const sameGuid = (a, b) => a.replaceAll('-', '').toLowerCase() === b.replaceAll('-', '').toLowerCase();
const listed = (await api('/Packages')).find((p) => sameGuid(p.guid, GUID));
assert.ok(listed, 'the plugin is not in the catalog');
console.log(`  catalog: ${listed.name} ${listed.versions.map((v) => v.version).join(', ')}`);
await api(`/Packages/Installed/${encodeURIComponent(listed.name)}?assemblyGuid=${GUID}&version=${listed.versions[0].version}&repositoryUrl=${encodeURIComponent(REPO_URL)}`, { method: 'POST' });
for (let i = 0; ; i++) {
    const found = execFileSync('docker', ['exec', CONTAINER, 'find', '/config/plugins', '-name', 'Jellyfin.Plugin.VolumeBoost.dll']).toString().trim();
    if (found) {
        console.log(`  installed: ${found}`);
        break;
    }
    assert.ok(i < 60, 'the plugin was not installed');
    await sleep(1000);
}
execFileSync('docker', ['restart', CONTAINER]);
await waitForJellyfin(true);
const plugin = (await api('/Plugins')).find((p) => sameGuid(p.Id, GUID));
assert.equal(plugin?.Status, 'Active', `plugin status: ${JSON.stringify(plugin)}`);

step('library with a quiet video');
await api('/Library/VirtualFolders?name=Films&collectionType=movies&refreshLibrary=true&paths=%2Fmedia', { method: 'POST', body: { LibraryOptions: {} } });
let item;
for (let i = 0; !item; i++) {
    const found = await api(`/Items?userId=${auth.User.Id}&Recursive=true&IncludeItemTypes=Movie`);
    item = found.Items[0];
    assert.ok(item || i < 60, 'the test video was not scanned');
    await sleep(1000);
}

step('the server adds the script to the web client');
const page0 = await (await fetch(`${BASE}/web/`, { headers: { 'Accept-Encoding': 'gzip, br' } })).text();
assert.match(page0, /<script plugin="PlooumVolumeBoost" defer src="..\/PlooumVolumeBoost\/volume-boost.js\?v=[\d.]+"><\/script><\/body>/);
assert.equal((page0.match(/plugin="PlooumVolumeBoost"/g) || []).length, 1);
const script = await fetch(`${BASE}/PlooumVolumeBoost/volume-boost.js`);
assert.equal(script.status, 200);
assert.match(script.headers.get('content-type'), /javascript/);

// --- Browser ------------------------------------------------------------------

mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2, locale: 'fr-FR' });
// Keep every gain node, to measure the boost behind the scenes.
await context.addInitScript(() => {
    window.__gains = [];
    const createGain = AudioContext.prototype.createGain;
    AudioContext.prototype.createGain = function (...args) {
        const node = createGain.apply(this, args);
        window.__gains.push(node);
        return node;
    };
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

try {
    step('log in');
    await page.goto(`${BASE}/web/#/login`);
    await page.waitForFunction(() => window.plooumVolumeBoost, null, { timeout: 30000 });
    const manual = page.locator('.btnManual');
    if (await manual.isVisible().catch(() => false)) {
        await manual.click();
    }
    await page.fill('#txtManualName', USER);
    await page.fill('#txtManualPassword', PASSWORD);
    await page.keyboard.press('Enter');
    await page.waitForURL(/#\/home/, { timeout: 30000 });

    step('play the video');
    await page.goto(`${BASE}/web/#/details?id=${item.Id}`);
    await page.locator('.mainDetailButtons .btnPlay:not(.hide)').first().click();
    const video = page.locator('video.htmlvideoplayer');
    await video.waitFor({ timeout: 30000 });
    await page.waitForFunction(() => {
        const v = document.querySelector('video.htmlvideoplayer');
        return v && !v.paused && v.currentTime > 1;
    }, null, { timeout: 60000 });
    const src = await video.evaluate((v) => v.currentSrc);
    console.log(`  playing ${src.slice(0, 60)}…`);

    const state = () => page.evaluate(() => {
        const v = document.querySelector('video.htmlvideoplayer');
        return {
            position: Number(document.querySelector('.videoOsdBottom .plooumVBSlider input').value),
            volume: v.volume,
            level: window.plooumVolumeBoost.level,
            boosting: window.plooumVolumeBoost.isBoosting(v),
            gains: window.__gains.length,
            paused: v.paused
        };
    });

    step('the widened slider replaces Jellyfin\'s, at 100 % on the marker');
    const range = page.locator('.videoOsdBottom .plooumVBSlider input');
    await range.waitFor({ state: 'attached', timeout: 10000 });
    assert.equal(await page.locator('.videoOsdBottom .osdVolumeSlider').isVisible(), false, 'Jellyfin\'s own slider still shows');
    assert.equal((await state()).position, 200);

    step('below the marker it sets Jellyfin\'s volume, without Web Audio');
    await range.fill('100');
    let s1 = await state();
    assert.ok(Math.abs(s1.volume - 0.125) < 0.01, `volume ${s1.volume}`); // Jellyfin: (50/100)^3
    assert.equal(s1.level, 1);
    assert.equal(s1.gains, 0);

    step('past the marker, halfway to the end, it boosts to 200 % (+6 dB)');
    await range.fill('250');
    await page.waitForFunction(() => window.plooumVolumeBoost.isBoosting(document.querySelector('video.htmlvideoplayer')), null, { timeout: 5000 });
    s1 = await state();
    assert.equal(s1.volume, 1, 'Jellyfin\'s volume goes back to 100 %');
    assert.ok(Math.abs(s1.level - 2) < 0.01, `level ${s1.level}`);
    assert.equal(await page.evaluate(() => localStorage.getItem('plooumVolumeBoost.level')).then(Number).then((l) => Math.round(l * 100)), 200);
    await page.mouse.move(640, 400);
    await page.mouse.move(650, 600);
    await range.hover();
    await sleep(300);
    await page.screenshot({ path: `${SHOTS}slider.png` });

    step('the sound really doubles');
    const rms = () => page.evaluate(async () => {
        const gain = window.__gains.at(-1);
        const analyser = window.__analyser || (window.__analyser = gain.context.createAnalyser());
        gain.connect(analyser);
        await new Promise((resolve) => setTimeout(resolve, 400));
        const data = new Float32Array(analyser.fftSize);
        analyser.getFloatTimeDomainData(data);
        return { state: gain.context.state, rms: Math.sqrt(data.reduce((sum, x) => sum + x * x, 0) / data.length) };
    });
    const boosted = await rms();
    await range.fill('200');
    await sleep(400);
    const normal = await rms();
    console.log(`  context ${boosted.state}; rms at 200 %: ${boosted.rms.toFixed(4)}, at 100 %: ${normal.rms.toFixed(4)}`);
    assert.ok(normal.rms > 0.001, 'no sound at all');
    const ratio = boosted.rms / normal.rms;
    assert.ok(ratio > 1.8 && ratio < 2.2, `boost ratio ${ratio}`);
    assert.equal((await state()).paused, false, 'the video stopped');

    step('arrow keys step through the marker');
    await range.focus();
    await page.keyboard.press('ArrowRight');
    s1 = await state();
    assert.equal(s1.position, 201);
    assert.ok(s1.level > 1 && s1.level < 1.2, `level ${s1.level}`);

    step('lowering Jellyfin\'s volume elsewhere ends the boost');
    await range.fill('300');
    assert.equal(Math.round((await state()).level * 100), 400);
    await page.evaluate(() => {
        const original = document.querySelector('.videoOsdBottom input.osdVolumeSlider');
        original.value = '80';
        original.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await sleep(200);
    s1 = await state();
    assert.equal(s1.level, 1);
    assert.ok(Math.abs(s1.position - 160) <= 1, `position ${s1.position}`);

    step('the boost is kept after a reload');
    await range.fill('300');
    await page.reload();
    await page.waitForFunction(() => window.plooumVolumeBoost, null, { timeout: 30000 });
    assert.equal(await page.evaluate(() => window.plooumVolumeBoost.level), 4);

    assert.deepEqual(errors.filter((e) => /volume|boost/i.test(e)), [], 'errors from the script');
    console.log('\nOK: all checks passed');
} catch (e) {
    await page.screenshot({ path: `${SHOTS}failure.png` }).catch(() => {});
    console.log('page errors:', errors);
    throw e;
} finally {
    await browser.close();
}
