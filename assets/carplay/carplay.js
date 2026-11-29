/* Nürburg Guide · /carplay (experimental).
   1. Mode detail dialog (always).
   2. Scroll-controlled intro (only with html.cp-motion): scroll position → smoothed progress →
      video time; the orange NG frame then contracts into the CarPlay display, the orange drains
      away and the logo settles onto the NG app icon in the dock of the genuine CarPlay home screen. */
(() => {
  'use strict';
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const seg = (p, a, b) => clamp((p - a) / (b - a));
  const inOut = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const MODES = ['drivers', 'status', 'guidance'];

  /* ---------- 1 · Mode details ---------- */
  const dialog = $('#cp-dialog');
  const details = $$('[data-detail]', dialog);
  const tabs = $$('[data-tab]', dialog);
  const tiles = $$('.cp-mode');
  let opener = null, engaged = false;   // engaged: a mode has been opened at least once

  function show(mode) {
    details.forEach(d => { d.hidden = d.dataset.detail !== mode; });
    tabs.forEach(t => t.setAttribute('aria-current', String(t.dataset.tab === mode)));
    tiles.forEach(t => t.classList.toggle('is-active', t.dataset.mode === mode));
    $('.cp-dialog-panel', dialog).scrollTop = 0;
  }
  function open(mode, trigger) {
    opener = trigger || null;
    engaged = true;
    show(mode);
    if (dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
  }
  function close() { if (typeof dialog.close === 'function') dialog.close(); else { dialog.removeAttribute('open'); onClose(); } }
  function onClose() {
    tiles.forEach(t => t.classList.remove('is-active'));
    if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    opener = null;
    if (MODES.includes(location.hash.slice(1))) history.replaceState(null, '', location.pathname + location.search);
  }

  $$('[data-mode]').forEach(b => b.addEventListener('click', () => open(b.dataset.mode, b)));
  tabs.forEach(t => t.addEventListener('click', () => show(t.dataset.tab)));
  $('#cp-dialog-close').addEventListener('click', close);
  dialog.addEventListener('close', onClose);
  dialog.addEventListener('click', e => { if (e.target === dialog) close(); }); // backdrop
  // Direct links: /carplay/#drivers, #status, #guidance
  const initial = location.hash.slice(1);
  if (MODES.includes(initial)) open(initial, $(`.cp-mode[data-mode="${initial}"]`));

  /* ---------- 2 · Scroll-controlled intro ---------- */
  if (!document.documentElement.classList.contains('cp-motion')) return;

  const section = $('#cp-intro'), stage = $('#cp-stage'), video = $('#cp-video');
  const flood = $('#cp-flood'), logo = $('#cp-flood-logo'), film = $('.cp-film'), dim = $('#cp-film-dim');
  const copy = $('#cp-copy-intro'), title = $('#cp-title'), lede = $('#cp-lede'), cue = $('#cp-cue');
  const select = $('#cp-select'), screen = $('#cp-screen'), hint = $('#cp-select-hint');

  // The intro's scroll distance = animation (280svh) + a short pinned hold on the live home screen
  // (64svh, see .cp-intro height in carplay.css), so the menu does not rush away on the next scroll.
  const ANIM = 280 / 344;
  // Timeline (fractions of the animation part). Orange fills the video frame at p≈.62–.66.
  const VIDEO_END = .70;          // inside the rear window → interior → orange NG frame
  const SUB_OUT = [.015, .085];   // subtitle + scroll hint leave first
  const TITLE_OUT = [.34, .46];   // headline stays until the camera nears the CarPlay screen
  const DIM_OUT = [.48, .62];     // dark overlay lifts so the orange frame is clean and bright
  const FLOOD_IN = [.665, .70];   // orange layer takes over once the video frame is fully orange
  const FILM_OUT = [.70, .75];    // video fades to charcoal under the (opaque) orange layer
  const SHRINK = [.74, .86];      // orange frame contracts into the CarPlay display
  const LOGO_DOCK = [.86, .91];   // logo glides into the dock's app icon
  const REVEAL = [.87, .94];      // orange drains away inside the display
  const LOGO_FRAC = .324;         // logo width / video width in the final frame (measured)
  // NG app icon in the dock of each menu capture (fractions of the screenshot).
  const WIDE = matchMedia('(orientation: landscape) and (min-height: 501px)');
  const DOCK_STD = { x: .0625, y: .4265, logo: .0665 * .76, round: .045 };  // Standard 800×480
  const DOCK_WS = { x: .027, y: .404, logo: .029 * .76, round: .02 };       // Widescreen 1920×720

  const portrait = stage.clientWidth / Math.max(1, stage.clientHeight) < .8;
  const aspect = portrait ? 720 / 1280 : 960 / 540;
  let geo = null, cur = null, painted = -1, raf = 0, tmo = 0, last = 0;
  let ready = false, duration = 0, wantTime = 0, greetTimer = 0;
  // Scroll position is the only source of truth for the video time. A seek counts as done only
  // when 'seeked' confirms it: WebKit reports the *requested* time in currentTime immediately,
  // so comparing against currentTime can declare a lost seek "in sync" and freeze a stale frame.
  let shown = -1;        // media time of the last frame confirmed by 'seeked' (-1 = unknown)
  let pendingAt = 0;     // when the seek in flight was issued (0 = none)
  const FRAME = 1 / 25;

  function measure() {
    const s = stage.getBoundingClientRect(), r = screen.getBoundingClientRect();
    const DOCK = WIDE.matches ? DOCK_WS : DOCK_STD;
    const videoW = Math.max(s.width, s.height * aspect);
    geo = {
      w: s.width, h: s.height,
      t: r.top - s.top, l: r.left - s.left, b: s.bottom - r.bottom, r: s.right - r.right,
      cx: r.left - s.left + r.width / 2 - s.width / 2, cy: r.top - s.top + r.height / 2 - s.height / 2,
      dx: r.left - s.left + r.width * DOCK.x - s.width / 2, dy: r.top - s.top + r.height * DOCK.y - s.height / 2,
      radius: r.width * DOCK.round,
      logoW: videoW * LOGO_FRAC,
      logoScreen: r.width * LOGO_FRAC,   // same proportion on the display as in the video frame
      logoDock: r.width * DOCK.logo,
      range: Math.max(1, section.offsetHeight - stage.offsetHeight),
      top: parseFloat(getComputedStyle(stage).top) || 0,
    };
    logo.style.width = geo.logoW + 'px';
    painted = -1;
  }

  // Animation progress (0–1); stays at 1 through the pinned hold.
  const progress = () => clamp((geo.top - section.getBoundingClientRect().top) / (geo.range * ANIM));

  function fade(el, o, lift) {
    el.style.opacity = o;
    el.style.transform = o < 1 ? `translate3d(0,${(o - 1) * lift}px,0)` : '';
  }

  function render(p) {
    const sub = 1 - seg(p, SUB_OUT[0], SUB_OUT[1]);
    fade(lede, sub, 14); fade(cue, sub, 14);
    const head = 1 - seg(p, TITLE_OUT[0], TITLE_OUT[1]);
    fade(title, head, 24);
    copy.style.visibility = head > 0 ? '' : 'hidden';

    wantTime = seg(p, 0, VIDEO_END) * Math.max(0, duration - 1 / 25);
    dim.style.opacity = 1 - seg(p, DIM_OUT[0], DIM_OUT[1]);
    film.style.opacity = 1 - seg(p, FILM_OUT[0], FILM_OUT[1]);

    const k = inOut(seg(p, SHRINK[0], SHRINK[1]));
    const rv = inOut(seg(p, REVEAL[0], REVEAL[1]));
    const lg = inOut(seg(p, LOGO_DOCK[0], LOGO_DOCK[1]));
    flood.style.opacity = seg(p, FLOOD_IN[0], FLOOD_IN[1]) * (1 - seg(p, .945, .955));
    flood.style.backgroundColor = `rgba(235,30,0,${1 - rv})`;
    flood.style.clipPath = k > 0
      ? `inset(${geo.t * k}px ${geo.r * k}px ${geo.b * k}px ${geo.l * k}px round ${geo.radius * k}px)` : 'none';
    // Logo: centred on the frame while it contracts, then glides into the dock's app icon.
    const w = geo.logoW + (geo.logoScreen - geo.logoW) * k + (geo.logoDock - geo.logoScreen) * lg;
    const x = geo.cx * k + (geo.dx - geo.cx) * lg, y = geo.cy * k + (geo.dy - geo.cy) * lg;
    logo.style.transform = `translate(-50%,-50%) translate3d(${x}px,${y}px,0) scale(${w / geo.logoW})`;

    screen.style.opacity = p >= SHRINK[1] ? 1 : 0;   // sits under the opaque orange until it drains
    hint.style.opacity = seg(p, .95, .99);
    select.classList.toggle('is-live', p > .95);
    // While the home screen is shown and no mode has been opened yet, the three tiles light up
    // in turn every 3 s, so it is clear they can be chosen.
    const greetNow = p >= .99 && !engaged;
    if (greetNow && !greetTimer) { greet(); greetTimer = setInterval(greet, 3000); }
    else if (!greetNow && greetTimer) { clearInterval(greetTimer); greetTimer = 0; select.classList.remove('is-greeting'); }
  }

  // One seek at a time, always towards the latest wanted time; returns true while not yet in sync.
  function greet() {
    if (engaged) { clearInterval(greetTimer); greetTimer = 0; select.classList.remove('is-greeting'); return; }
    select.classList.remove('is-greeting');
    void select.offsetWidth;   // restart the CSS animation
    select.classList.add('is-greeting');
  }

  function syncVideo() {
    if (!ready) return false;
    const now = performance.now();
    if (pendingAt) {
      if (now - pendingAt < 300) return true;
      pendingAt = 0; shown = -1;   // watchdog: the seek or its event got lost, so issue it again
    }
    if (Math.abs(shown - wantTime) <= FRAME / 2) return false;
    pendingAt = now;
    // Assigning the value currentTime already reports can be a no-op; nudge so the seek really runs.
    video.currentTime = Math.abs(video.currentTime - wantTime) < 1e-4 ? wantTime + 1e-3 : wantTime;
    return true;
  }

  // The loop runs on rAF, with a timer as backup: rAF can stall (throttled or occluded views,
  // some touch-scroll phases), and the frame must still settle on the scroll position.
  function schedule() {
    if (raf) return;
    raf = requestAnimationFrame(step);
    tmo = setTimeout(step, 120);
  }
  function step() {
    cancelAnimationFrame(raf); clearTimeout(tmo); raf = 0;
    tick(performance.now());
  }

  function tick(now) {
    const dt = last ? Math.min(64, now - last) : 16;
    last = now;
    const target = progress();
    if (cur === null) cur = target;
    cur += (target - cur) * (1 - Math.exp(-dt / 90)); // smooth, frame-rate independent
    if (Math.abs(target - cur) < .0003) cur = target;
    if (cur !== painted) { render(cur); painted = cur; }
    const busy = syncVideo();
    if (cur !== target || busy) schedule(); else last = 0;
  }
  const kick = () => { if (geo) schedule(); };

  video.addEventListener('seeked', () => {
    shown = video.seeking ? -1 : video.currentTime;
    pendingAt = 0;
    video.classList.add('is-ready');   // the poster stays visible until the first real seek lands
    kick();
  });

  async function load() {
    const src = portrait ? video.dataset.portrait : video.dataset.landscape;
    // Whole file in memory → seeking never waits on range requests (≈1.1–1.3 MB).
    try {
      const res = await fetch(src);
      if (!res.ok) throw new Error(res.status);
      video.src = URL.createObjectURL(await res.blob());
    } catch (e) {
      video.preload = 'auto';
      video.src = src;
    }
    video.addEventListener('loadeddata', async () => {
      duration = video.duration || 5;
      // iOS only paints seeked frames after the element has played once (muted inline is allowed).
      try { await video.play(); } catch (e) { /* Low Power Mode etc.: seeking still works */ }
      video.pause();
      ready = true;
      painted = -1;
      render(cur === null ? progress() : cur);
      // shown = -1 forces one real seek: WebKit can keep showing a stale frame after play/pause.
      shown = -1; pendingAt = 0;
      kick();
    }, { once: true });
    video.load();
  }

  // Keyboard users tabbing into the home screen skip straight to its revealed state.
  select.addEventListener('focusin', () => {
    if (progress() >= .95) return;
    const y = window.scrollY + section.getBoundingClientRect().top - geo.top + geo.range * ANIM;
    window.scrollTo({ top: y, behavior: 'instant' });
    cur = 1; painted = -1; render(1); painted = 1;
  });

  measure();
  new ResizeObserver(() => { measure(); kick(); }).observe(stage);
  addEventListener('scroll', kick, { passive: true });
  addEventListener('scrollend', kick);
  // Back/forward cache or a hidden tab: re-check the frame against the scroll position.
  const recheck = () => { shown = -1; pendingAt = 0; measure(); kick(); };
  addEventListener('pageshow', e => { if (e.persisted) recheck(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) recheck(); });
  addEventListener('resize', () => { measure(); kick(); });
  kick();
  load();
})();
