// LOCAL PREVIEW ONLY. Injected by tools/build-previews.py into _preview/ copies
// of the track status pages: replaces the live API with fixed TEST DATA, because
// the production API (correctly) refuses CORS for LAN origins.
// Choose a state with ?state=green|yellow|red|red-legacy|outside|unavailable (default yellow).
// red carries activated_at (closure timer counts up); red-legacy omits it (no duration shown).
(function () {
    'use strict';
    const API = 'https://api.nuerburgguide.de/';
    const state = new URLSearchParams(location.search).get('state') || 'yellow';
    const iso = offset => new Date(Date.now() + offset).toISOString();
    function snapshot() {
        const yellow = state === 'yellow' ? [
            {sector: 3, name: 'Hatzenbach', state: 'active', type: 'yellow_flag', expires_at: iso(240000)},
            {sector: 19, name: 'Caracciola-Karussell', state: 'active', type: 'yellow_flag', expires_at: iso(95000)}
        ] : [];
        const red = state.startsWith('red');
        return {
            overall_status: red ? 'RED' : yellow.length ? 'YELLOW' : 'GREEN',
            server_time: iso(0), sectors: yellow,
            track_red: !red ? null : state === 'red' ? {state: 'active', activated_at: iso(-754000), expires_at: iso(600000)} : {state: 'active', expires_at: iso(600000)}
        };
    }
    // shortcut: one session later today; after ~22:00 Berlin it may fall on tomorrow and show plain green.
    function calendar() {
        const date = new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Berlin'}).format(new Date());
        return {fresh: true, known: true, status: 'OUTSIDE_SESSION', server_time: iso(0), last_successful_fetch: iso(0), data_age_seconds: 0, max_age_seconds: 3600,
            days: [{date, periods: [{start: iso(3600000), end: iso(7200000)}]}]};
    }
    const realFetch = window.fetch.bind(window);
    window.fetch = (url, options) => {
        const href = String(url);
        if (!href.startsWith(API)) return realFetch(url, options);
        if (state === 'unavailable') return Promise.reject(new TypeError('Test data: API unavailable'));
        if (/\/track-status$/.test(href)) return Promise.resolve(new Response(JSON.stringify(snapshot()), {headers: {'Content-Type': 'application/json'}}));
        if (state === 'outside' && /\/track-calendar$/.test(href)) return Promise.resolve(new Response(JSON.stringify(calendar()), {headers: {'Content-Type': 'application/json'}}));
        return Promise.resolve(new Response('', {status: 404})); // calendar, ads: no requests in the preview
    };
    window.EventSource = class {
        static CLOSED = 2;
        constructor() {
            this.readyState = 0;
            this.handlers = {};
            setTimeout(() => {
                if (state === 'unavailable') { this.readyState = 2; this.onerror?.(); return; }
                this.readyState = 1;
                this.handlers.snapshot?.({data: JSON.stringify(snapshot())});
            }, 300);
        }
        addEventListener(name, fn) { this.handlers[name] = fn; }
        close() { this.readyState = 2; }
    };
    document.addEventListener('DOMContentLoaded', () => {
        const bar = document.createElement('div');
        bar.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9999;padding:6px 10px;font:600 12px/1.4 system-ui;background:#ffd400;color:#000;border-radius:6px;box-shadow:0 2px 8px #0005';
        bar.innerHTML = 'TESTDATEN · lokale Vorschau · ' + ['green', 'yellow', 'red', 'red-legacy', 'outside', 'unavailable']
            .map(s => s === state ? `<b>${s}</b>` : `<a href="?state=${s}" style="color:#000">${s}</a>`).join(' · ');
        document.body.append(bar);
    });
})();
