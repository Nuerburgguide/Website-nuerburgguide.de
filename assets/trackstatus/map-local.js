// Local aerial map for the track status page: no external requests, no key.
// The WebP files are a georeferenced Web Mercator (EPSG:3857) crop of the RLP
// orthophotos (DOP20, dl-de/by-2-0); the track is drawn on top as SVG from
// TRACK_GEOMETRY, so map image and track geometry stay separate.
(function () {
    'use strict';
    const host = window.TrackStatusMap;
    if (!host || !host.geometry.length) return;
    // Exact BBOX/size of the WMS GetMap request behind the images. East edge stops
    // at a flight-block seam in the source mosaic (see docs/WEBSITE_MAINTENANCE.md).
    const IMAGE = {x0: 764000, y0: 6501000, x1: 792000, y1: 6518000, width: 5400, height: 3279};
    const BASE = '/assets/trackstatus/map/';
    const lang = document.documentElement.lang;
    const L = {
        de: {reset: 'Kartenansicht zurücksetzen', licence: 'Lizenz'},
        en: {reset: 'Reset map view', licence: 'Licence'},
        es: {reset: 'Restablecer vista del mapa', licence: 'Licencia'}
    }[lang] || {reset: 'Reset map view', licence: 'Licence'};
    // Attribution required by dl-de/by-2-0, wording as given by LVermGeo RLP.
    const ATTRIBUTION = `© GeoBasis-DE / LVermGeoRP (2026), dl-de/by-2-0, <a href="https://lvermgeo.rlp.de" target="_blank" rel="noopener noreferrer">lvermgeo.rlp.de</a> [Daten bearbeitet] · <a href="https://www.govdata.de/dl-de/by-2-0" target="_blank" rel="noopener noreferrer">${L.licence}</a>`;

    const R = 6378137;
    const toPixel = ({lat, lng}) => {
        const x = R * lng * Math.PI / 180;
        const y = R * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
        return [(x - IMAGE.x0) / (IMAGE.x1 - IMAGE.x0) * IMAGE.width, (IMAGE.y1 - y) / (IMAGE.y1 - IMAGE.y0) * IMAGE.height];
    };

    const svgNS = 'http://www.w3.org/2000/svg';
    const viewport = document.createElement('div');
    viewport.className = 'track-aerial';
    const stage = document.createElement('div');
    stage.className = 'track-aerial-stage';
    stage.style.width = IMAGE.width + 'px';
    stage.style.height = IMAGE.height + 'px';
    const img = new Image(IMAGE.width, IMAGE.height);
    img.alt = '';
    img.decoding = 'async';
    img.srcset = `${BASE}nordschleife-2700.webp 2700w, ${BASE}nordschleife-5400.webp 5400w`;
    img.sizes = '200vw'; // shown larger than the viewport; prefer detail on wide screens
    img.src = BASE + 'nordschleife-2700.webp';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${IMAGE.width} ${IMAGE.height}`);
    svg.setAttribute('aria-hidden', 'true');
    const outlines = [], lines = [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const sector of host.geometry) {
        const points = sector.path.map(toPixel);
        points.forEach(([x, y]) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); });
        const d = points.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ');
        const make = color => { const line = document.createElementNS(svgNS, 'polyline'); line.setAttribute('points', d); line.setAttribute('stroke', color); return line; };
        const outline = make('#000');
        const line = make('#858B93');
        outlines.push(outline);
        lines.push(line);
        host.addLine(sector.id, color => line.setAttribute('stroke', color));
    }
    svg.append(...outlines, ...lines);
    stage.append(img, svg);
    viewport.append(stage);
    const credit = document.createElement('p');
    credit.className = 'track-aerial-credit';
    credit.innerHTML = ATTRIBUTION;
    host.canvas.append(viewport, credit);

    // View transform: screen = translate + scale * image pixel.
    let scale = 1, tx = 0, ty = 0, fitScale = 1, moved = false;
    // Gestures only where they don't fight page scrolling (mouse, or display mode).
    const interactive = () => host.isDisplay() || window.matchMedia('(pointer: fine)').matches;
    function apply() {
        stage.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
        const w = host.strokes();
        outlines.forEach(o => o.setAttribute('stroke-width', w.outline / scale));
        lines.forEach(l => l.setAttribute('stroke-width', w.line / scale));
        reset.hidden = !moved;
    }
    function fit() {
        const box = host.canvas.getBoundingClientRect();
        const p = host.padding();
        const areaW = Math.max(40, box.width - p.left - p.right), areaH = Math.max(40, box.height - p.top - p.bottom);
        fitScale = scale = Math.min(areaW / (maxX - minX), areaH / (maxY - minY));
        tx = p.left + (areaW - (maxX - minX) * scale) / 2 - minX * scale;
        ty = p.top + (areaH - (maxY - minY) * scale) / 2 - minY * scale;
        moved = false;
        viewport.classList.toggle('is-interactive', interactive());
        apply();
    }
    function zoomAt(factor, cx, cy) {
        const next = Math.min(fitScale * 8, Math.max(fitScale * 0.75, scale * factor));
        tx = cx - (cx - tx) * next / scale;
        ty = cy - (cy - ty) * next / scale;
        scale = next;
        moved = true;
        apply();
    }

    // Pan with one pointer, pinch with two, wheel and double-click to zoom.
    const pointers = new Map();
    let last = null;
    const local = event => { const r = viewport.getBoundingClientRect(); return [event.clientX - r.left, event.clientY - r.top]; };
    viewport.addEventListener('pointerdown', event => {
        if (!interactive()) return;
        viewport.setPointerCapture(event.pointerId);
        pointers.set(event.pointerId, local(event));
        last = null;
    });
    viewport.addEventListener('pointermove', event => {
        if (!pointers.has(event.pointerId)) return;
        const prev = pointers.get(event.pointerId), now = local(event);
        pointers.set(event.pointerId, now);
        if (pointers.size === 1) { tx += now[0] - prev[0]; ty += now[1] - prev[1]; moved = true; apply(); return; }
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (last) zoomAt(dist / last, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        last = dist;
    });
    const release = event => { pointers.delete(event.pointerId); last = null; };
    viewport.addEventListener('pointerup', release);
    viewport.addEventListener('pointercancel', release);
    viewport.addEventListener('wheel', event => {
        // Page scroll wins outside display mode unless Ctrl/Cmd (or trackpad pinch).
        if (!interactive() || !(host.isDisplay() || event.ctrlKey || event.metaKey)) return;
        event.preventDefault();
        const [x, y] = local(event);
        zoomAt(Math.exp(-event.deltaY * 0.0015), x, y);
    }, {passive: false});
    viewport.addEventListener('dblclick', event => { if (interactive()) { const [x, y] = local(event); zoomAt(2, x, y); } });

    // Small reset control, only visible after the visitor moved the map.
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'track-aerial-reset';
    reset.textContent = '⟲';
    reset.setAttribute('aria-label', L.reset);
    reset.title = L.reset;
    reset.addEventListener('click', fit);
    host.panel.prepend(reset);

    host.onLayout(() => { if (!moved) fit(); });
    new MutationObserver(fit).observe(document.documentElement, {attributes: true, attributeFilter: ['class']});
    fit();
})();
