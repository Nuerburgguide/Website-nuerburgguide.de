(function () {
    'use strict';
    const core = window.TrackStatusCore;
    const config = window.TRACK_STATUS_CONFIG;
    const page = document.getElementById('track-page');
    const labels = page.dataset;
    const element = name => document.getElementById(`track-${name}`);
    let current = null, source = null, request = null, frozen = null;
    let retryTimer = null, tick = null, generation = 0, failures = 0;
    let rendered = '', running = false, initialized = false, awaitingSnapshot = false;
    let lastActivity = 0, disconnectedAt = null, connection = 'loading';
    const lines = [];
    const staleAfter = 90000;
    let api = null;
    // The public API never receives app identity, Maps keys or credentials.
    if (config.publicApiOrigin) {
        try {
            const origin = new URL(config.publicApiOrigin);
            if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) throw new Error('Invalid origin');
            api = origin.origin + '/api/v1/public/track-status';
        } catch { connection = 'unavailable'; }
    }
    function write(node, value) { if (node.textContent !== value) node.textContent = value; }
    function viewNow() {
        const now = performance.now();
        if (!frozen) return core.project(current, now);
        // Keep the last known flags during outages, even when a local timer
        // reaches zero. Only a fresh snapshot can clear an offline flag.
        const serverNow = current.serverTime + Math.max(0, now - current.receivedAt);
        return {...frozen, sectors: frozen.sectors.map(item => core.tick(item, serverNow)), red: frozen.red ? core.tick(frozen.red, serverNow) : null};
    }
    function render() {
        const view = viewNow();
        const available = !!current;
        const status = available ? (view.status === 'red' ? 'red' : 'green') : 'unknown';
        if (api || connection === 'unavailable') {
            write(element('label'), available ? labels[status] : connection === 'loading' ? labels.loading : labels.unavailable);
            element('badge').dataset.status = status;
            element('dot').className = `track-dot ${status}`;
            window.TrackCalendarHours?.render();

        }
        const connectionLabel = connection === 'loading' ? labels.connectionLoading || labels.loading
            : connection === 'unavailable' ? labels.offline : labels[connection] || labels.offline;
        element('connection').setAttribute('aria-label', connectionLabel);
        element('connection').setAttribute('title', connectionLabel);
        element('connection').hidden = !api && connection !== 'unavailable';
        page.dataset.connection = connection;
        element('red').hidden = !available || view.status !== 'red';
        const elapsed = view.red?.elapsed ?? null;
        element('red-time').hidden = elapsed === null;
        if (elapsed !== null) write(element('red-time'), core.format(elapsed));
        const visible = available ? view.sectors : [];
        const signature = JSON.stringify(visible.map(item => [item.id, item.name]));
        if (signature !== rendered) {
            rendered = signature;
            element('yellows').replaceChildren(...visible.map(item => {
                const row = document.createElement('li');
                const name = document.createElement('span');
                const number = document.createElement('small');
                number.textContent = String(item.id).padStart(2, '0');
                name.append(number, document.createTextNode(item.name));
                const time = document.createElement('output');
                time.id = `sector-time-${item.id}`;
                time.setAttribute('aria-label', labels.remaining);
                row.append(name, time);
                return row;
            }));
        }
        for (const item of visible) write(document.getElementById(`sector-time-${item.id}`), core.format(item.remaining));
        element('empty').hidden = visible.length > 0;
        write(element('empty'), available ? labels.empty : labels.unknown);
        for (const item of lines) {
            const hours = element('badge').dataset.hours;
            // Opening hours not known yet: neutral instead of an unconfirmed green.
            const color = hours === 'pending' && core.color(item.id, view, available) === '#0DBF12' ? '#858B93' : core.color(item.id, view, available, hours === 'outside');
            if (item.color !== color) { item.color = color; item.paint(color); }
        }
    }
    function accept(data) {
        current = core.snapshot(data, performance.now());
        // Full replacement, including on reconnect. server_time is not a revision.
        frozen = null;
        awaitingSnapshot = false;
        disconnectedAt = null;
        connection = 'connected';
        failures = 0;
        lastActivity = performance.now();
        render();
    }
    function interrupted() {
        if (current && !frozen) frozen = core.project(current, performance.now());
        awaitingSnapshot = true;
        if (disconnectedAt === null) disconnectedAt = performance.now();
        connection = current ? performance.now() - disconnectedAt >= staleAfter ? 'stale' : 'reconnecting' : 'unavailable';
        render();
    }
    function retryClosedStream() {
        clearTimeout(retryTimer);
        if (!running) return;
        retryTimer = setTimeout(openStream, Math.min(60000, 5000 * 2 ** Math.min(failures++, 4)));
    }
    function openStream() {
        if (!running || !api) return;
        clearTimeout(retryTimer);
        source?.close();
        lastActivity = performance.now();
        awaitingSnapshot = true;
        const stream = new EventSource(api + '/stream', {withCredentials: false});
        source = stream;
        stream.addEventListener('snapshot', event => {
            if (!running || source !== stream) return;
            try { accept(JSON.parse(event.data)); }
            catch { interrupted(); stream.close(); retryClosedStream(); }
        });
        stream.addEventListener('heartbeat', event => {
            if (!running || source !== stream) return;
            try {
                const serverTime = core.timestamp(JSON.parse(event.data).server_time);
                const now = performance.now();
                lastActivity = now;
                if (current) current = {...current, serverTime, receivedAt: now};
                // A heartbeat proves transport liveness, but cannot replace a
                // snapshot lost during reconnect. Do not clear stale flags here.
                if (!awaitingSnapshot) connection = 'connected';
            } catch { interrupted(); }
        });
        stream.onerror = () => {
            if (!running || source !== stream) return;
            interrupted();
            // Native EventSource handles ordinary network reconnection itself.
            // A terminal close (e.g. HTTP 204) needs a new stream, never a GET.
            if (stream.readyState === EventSource.CLOSED) retryClosedStream();
        };
    }
    async function initialGet() {
        const attempt = generation;
        const controller = new AbortController();
        request = controller;
        const timeout = setTimeout(() => controller.abort(), 10000);
        try {
            const response = await fetch(api, {method: 'GET', credentials: 'omit', cache: 'no-store', headers: {Accept: 'application/json'}, signal: controller.signal});
            if (!response.ok) throw new Error('Public status unavailable');
            const data = await response.json();
            if (!running || attempt !== generation) return;
            accept(data);
        } catch {
            if (running && attempt === generation) interrupted();
        } finally {
            clearTimeout(timeout);
            if (attempt === generation) {
                request = null;
                // Even if GET fails, the stream can supply an initial snapshot.
                if (running) openStream();
            }
        }
    }
    function onTick() {
        const now = performance.now();
        if (disconnectedAt !== null && now - disconnectedAt >= staleAfter) connection = current ? 'stale' : 'unavailable';
        if (source && now - lastActivity >= staleAfter) {
            interrupted();
            // Repair a silent/hung connection by reconnecting SSE only.
            openStream();
        }
        render();
    }
    function start() {
        if (running || !api) return;
        running = true;
        tick = setInterval(onTick, 1000);
        if (!initialized) { initialized = true; initialGet(); }
        else { interrupted(); openStream(); }
    }
    function stop() {
        running = false;
        generation++;
        source?.close(); source = null;
        request?.abort(); request = null;
        clearTimeout(retryTimer);
        clearInterval(tick);
    }
    document.addEventListener('visibilitychange', () => { if (running && !document.hidden) onTick(); });
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', start);
    window.addEventListener('offline', () => { if (running) interrupted(); });
    window.addEventListener('online', () => {
        if (running && !request && (!source || source.readyState === EventSource.CLOSED)) openStream();
    });

    // Map layers (map-*.js) draw the track; this file owns status and colours.
    const mapCanvas = element('map');
    const mapPanel = () => mapCanvas.closest('.track-map-panel');
    const isDisplay = () => document.documentElement.classList.contains('track-display-mode');
    window.TrackStatusMap = Object.freeze({
        canvas: mapCanvas, get panel() { return mapPanel(); },
        geometry: window.TRACK_GEOMETRY || [], isDisplay,
        addLine(id, paint) { lines.push({id, paint, color: null}); render(); },
        strokes() {
            // Keep the smaller mobile track readable without oversized strokes.
            const scale = window.matchMedia('(max-width: 768px)').matches ? 0.8 : 1;
            return {line: (isDisplay() ? 8 : 6) * scale, outline: (isDisplay() ? 9 : 7) * scale};
        },
        // Insets that place the track inside the map panel's grid cell,
        // keeping the canvas bottom free for the provider's attribution.
        padding() {
            const screen = mapCanvas.getBoundingClientRect();
            const slot = mapPanel().getBoundingClientRect();
            const top = Math.max(0, Math.min(slot.top - screen.top, screen.height - 160));
            const bottom = Math.max(top + 80, Math.min(slot.bottom - screen.top, screen.height - 28));
            const gap = Math.round(Math.min(slot.width, bottom - top) * 0.08);
            const mobileLandscape = isDisplay() && window.matchMedia('(orientation: landscape) and (min-width: 480px) and (max-width: 1100px) and (max-height: 600px)').matches;
            const shift = mobileLandscape ? 0 : isDisplay() ? Math.min(36, gap * 0.45) : Math.min(24, gap * 0.35);
            return {
                left: Math.max(0, slot.left - screen.left) + gap - shift,
                right: Math.max(0, screen.right - slot.right) + gap + shift,
                top: top + gap,
                bottom: screen.height - bottom + gap
            };
        },
        onLayout(fit) {
            const resize = new ResizeObserver(() => fit());
            resize.observe(mapCanvas);
            resize.observe(mapPanel());
            new MutationObserver(() => fit()).observe(document.documentElement, {attributes: true, attributeFilter: ['class']});
        }
    });
    // Repaint the track as soon as calendar-hours changes the opening-hours state.
    if (typeof MutationObserver === 'function') new MutationObserver(render).observe(element('badge'), {attributes: true, attributeFilter: ['data-hours']});
    render();
    start();
})();
