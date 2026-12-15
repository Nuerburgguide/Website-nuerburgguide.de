// Homepage hero: scroll-driven 3D device. One WebGL canvas, rendered only when the scroll position changes and only
// while the section is on screen. Every visual state is a pure function of scroll progress, so scrolling back
// up replays it in reverse.
// If anything here fails, the inline loader in the page adds .is-static and hero3d.css shows a 2D layout.
import * as THREE from "../vendor/three/three-hero.min.js";

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p, [a, b]) => clamp((p - a) / (b - a));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2); // easeInOutCubic
const lerp = (a, b, t) => a + (b - a) * t;

const C = {
  // Scroll timeline in viewport heights, in order. Dwell = device and text hold still while the visitor keeps scrolling.
  timeline: { dwellSplash: 0.45, toTrack: 1.7, dwellTrack: 0.9, toDownload: 1.7, dwellDownload: 0.9 },
  // Stacked layout (phones and portrait tablets): shorter screens, so shorter distances.
  timelineStacked: { dwellSplash: 0.35, toTrack: 1.3, dwellTrack: 0.7, toDownload: 1.4, dwellDownload: 1.0 },
  introFadeEnd: 0.6,          // share of toTrack over which intro copy + stats fade (the rotation runs over all of it)
  trackTextIn: 0.72,          // share of toTrack after which the Track Status copy fades in
  smoothing: 0.14,            // 0..1 per frame; lower = softer follow of the scroll position (1 = no smoothing)

  rotationDirection: -1,      // -1 clockwise seen from above (right edge swings towards the visitor), 1 counter-clockwise
  yawStart: -14,              // deg, initial three-quarter view so the frame thickness reads at rest
  yawTrack: 190,              // deg, back face with a slight turn
  yawEnd: 346,                // deg, second turn continues the same way until the splash face is back (346 = -14 + 360)
  // In-plane lean per state, deg: positive = top leans right. Blended along with the rotation.
  leanStart: 7, leanTrack: -7, leanEnd: 7,
  inclinationX: -5,           // deg, lean back (negative = top away from the visitor)

  camera: { fov: 26 },        // deg; lower = flatter, more "product shot" perspective

  // Device placement in viewport fractions (cx, cy = centre; h = device height).
  poses: {
    desktop: { start: { cx: 0.56, cy: 0.53, h: 0.76 }, track: { cx: 0.5, cy: 0.53, h: 0.76 }, end: { cx: 0.33, cy: 0.53, h: 0.72 } },
    // Stacked layout: the device is fitted at runtime into the space the copy leaves free (see fitPose).
  },
  stackedGap: 18,             // px between the copy and the fitted device in the stacked layout

  lighting: {
    environment: 1.15,        // image-based reflections (RoomEnvironment)
    key: 2.6,                 // directional key light
    fill: 0.25,               // ambient fill
    exposure: 1.0,
    contactShadow: 0.42,      // tight shadow right under the device
    softShadow: 0.16,         // wide ambient-occlusion shadow
  },

  material: {
    frameColor: "#34363b",    // graphite metal frame (try #1d1e21 black, #5a5d63 lighter graphite)
    frameRoughness: 0.3,
    frameMetalness: 1,
    frameClearcoat: 0.6,      // thin lacquer: tight, controlled highlights on the dark metal
    bevel: 0.1,               // cm; rounded transition from the flat frame band to the glass
    glassRoughness: 0.05,     // black cover glass around the display
    screenReflection: 0.55,   // env reflection strength on the display glass
  },

  // Front face: the app's launch screen. The back face shows the Track Status capture named by the section's
  // data-screen attribute (one per language).
  splash: { color: "#ED2000", logo: new URL("splash-logo.png", import.meta.url).href, logoPt: 240 },

  background: { glow: 0.045, glowColor: "237, 32, 0" }, // faint brand warmth behind the device
};

const DEG = Math.PI / 180;
// Proportions of a current 6.3" Pro-size phone (71.9 x 150 x 8.75 mm), in cm. Display: the
// 1206x2622 px app capture with a 180 px corner radius. Modelled from scratch, no third-party device artwork.
const DEV = { w: 7.19, h: 15.0, d: 0.875, r: 1.24 };
const SCR = { w: 6.72, h: 6.72 * 2622 / 1206, r: 6.72 * 180 / 1206 };
const PHASES = ["dwellSplash", "toTrack", "dwellTrack", "toDownload", "dwellDownload"];

function roundedRect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}

// Flat rounded panel with UVs spanning 0..1 across its bounds.
function panel(w, h, r, segments = 40) {
  const g = new THREE.ShapeGeometry(roundedRect(w, h, r), segments);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  return g;
}

const loadImage = (src) => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; });

// The iOS launch screen: flat brand colour, LaunchLogo at 240 pt, centred (ios/Runner/Base.lproj/LaunchScreen.storyboard).
async function splashTexture() {
  const cv = Object.assign(document.createElement("canvas"), { width: 1206, height: 2622 });
  const g = cv.getContext("2d"), s = C.splash.logoPt * 3; // @3x
  g.fillStyle = C.splash.color; g.fillRect(0, 0, cv.width, cv.height);
  g.drawImage(await loadImage(C.splash.logo), (cv.width - s) / 2, (cv.height - s) / 2, s, s);
  return new THREE.CanvasTexture(cv);
}

function shadowTexture() {
  const cv = Object.assign(document.createElement("canvas"), { width: 256, height: 64 });
  const g = cv.getContext("2d"), grad = g.createRadialGradient(128, 32, 0, 128, 32, 128);
  grad.addColorStop(0, "rgba(16,18,22,1)"); grad.addColorStop(0.4, "rgba(16,18,22,.45)"); grad.addColorStop(1, "rgba(16,18,22,0)");
  g.setTransform(1, 0, 0, 0.25, 0, 24); g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(cv);
}

// Display: the image is emissive (exact app colours, no tone mapping); the glass on top still reflects the room.
const screenMaterial = (map) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: map, roughness: 0.08,
  metalness: 0, envMapIntensity: C.material.screenReflection, toneMapped: false });

function buildDevice(front, back) {
  const M = C.material;
  const metal = new THREE.MeshPhysicalMaterial({ color: M.frameColor, metalness: M.frameMetalness, roughness: M.frameRoughness,
    clearcoat: M.frameClearcoat, clearcoatRoughness: 0.12 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x020203, roughness: M.glassRoughness, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03 });
  const island = new THREE.MeshBasicMaterial({ color: 0x000000 }); // pure black, no reflections: reads as a real cut-out

  const group = new THREE.Group();
  // Body: flat frame band with small rounded transitions to the glass. Walls + bevel (group 1) are metal, lids (group 0) black glass.
  const bevel = M.bevel, depth = DEV.d - 2 * bevel;
  const body = new THREE.ExtrudeGeometry(roundedRect(DEV.w - 2 * bevel, DEV.h - 2 * bevel, DEV.r - bevel),
    { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 12, curveSegments: 64 });
  body.translate(0, 0, -depth / 2);
  group.add(new THREE.Mesh(body, [glass, metal]));

  // Two display faces. The back one is turned half a revolution so its image reads correctly from behind.
  const z = DEV.d / 2 + 0.004, scrGeo = panel(SCR.w, SCR.h, SCR.r, 48);
  const islandGeo = panel(SCR.w * 374 / 1206, SCR.w * 107 / 1206, SCR.w * 53 / 1206, 24);
  const islandY = SCR.h / 2 - SCR.w * (112 + 53.5 - 69) / 1206;
  const mats = [screenMaterial(front), screenMaterial(back)];
  mats.forEach((mat, i) => {
    const face = new THREE.Group();
    face.add(new THREE.Mesh(scrGeo, mat));
    const isl = new THREE.Mesh(islandGeo, island); isl.position.set(0, islandY, 0.002); face.add(isl);
    face.position.z = i ? -z : z; face.rotation.y = i ? Math.PI : 0;
    group.add(face);
  });

  // Side buttons (left: action, volume up/down; right: side button), flattened capsules sitting proud of the band.
  const btn = (side, y, len) => {
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, len - 0.2, 8, 20), metal);
    m.scale.set(0.42, 1, 1.2); m.position.set(side * (DEV.w / 2 + 0.004), y, 0);
    group.add(m);
  };
  btn(-1, 4.35, 0.72); btn(-1, 3.05, 1.15); btn(-1, 1.65, 1.15); btn(1, 2.6, 1.7);
  return { group };
}

export async function initHero(section) {
  const pin = section.querySelector(".hero3d-pin"), canvas = section.querySelector(".hero3d-canvas");
  const $ = (s) => section.querySelector(s);
  const intro = $(".hero3d-intro"), track = $(".hero3d-track"), final = $(".hero3d-final");

  // Phones and portrait tablets stack copy and device vertically; landscape phones (short) keep the side-by-side
  // layout, which needs less height. The same query drives hero3d.css.
  const STACKED = matchMedia("(max-aspect-ratio: 1/1), (max-width: 759px) and (min-height: 501px)");
  // phase boundaries as progress fractions: b.toTrack = [start, end], ... (per layout, so recomputed on resize)
  const b = {};
  function layoutPhases() {
    const tl = STACKED.matches ? C.timelineStacked : C.timeline, total = PHASES.reduce((a, k) => a + tl[k], 0);
    let acc = 0;
    for (const k of PHASES) b[k] = [acc / total, (acc += tl[k]) / total];
    section.style.setProperty("--scroll-len", total);
  }
  layoutPhases();

  let renderer;
  try {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) throw new Error("reduced motion");
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch (err) {
    section.classList.add("is-static"); // CSS shows a 2D layout with every block and link visible
    console.info("[hero3d] static fallback:", err.message);
    return;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = C.lighting.exposure;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new THREE.RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = C.lighting.environment;
  const key = new THREE.DirectionalLight(0xffffff, C.lighting.key); key.position.set(-6, 10, 12); scene.add(key);
  const rim = new THREE.DirectionalLight(0xfff1ec, C.lighting.key * 0.6); rim.position.set(8, 3, -6); scene.add(rim);
  scene.add(new THREE.AmbientLight(0xffffff, C.lighting.fill));

  // Phones get the half-size capture: the device is never drawn larger than ~650 device px there.
  const screen = section.dataset.screen.replace(/\.jpg$/, innerWidth < 760 ? "-m.jpg" : ".jpg");
  const [front, back] = await Promise.all([splashTexture(), new THREE.TextureLoader().loadAsync(screen)]);
  for (const t of [front, back]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); }
  const device = buildDevice(front, back);

  // root (position, scale) > tilt (inclination) > yaw (scroll rotation) > device
  const root = new THREE.Group(), tilt = new THREE.Group(), yaw = new THREE.Group();
  yaw.add(device.group); tilt.add(yaw); root.add(tilt); scene.add(root);
  const shTex = shadowTexture();
  const shadow = (opacity) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, opacity }));
    m.position.set(0, -DEV.h / 2 - 0.5, -2); root.add(m); return m;
  };
  const contact = shadow(C.lighting.contactShadow), soft = shadow(C.lighting.softShadow);

  const camera = new THREE.PerspectiveCamera(C.camera.fov, 1, 1, 400);
  const DIST = 80; camera.position.set(0, 0, DIST);
  let W = 1, H = 1, visH = 1, visW = 1, stacked = false, P = C.poses.desktop;

  // Stacked layout: the copy sits at the top in every state; the device is fitted between the copy and the bottom of
  // the area that stays visible with Safari's toolbar shown (pin height minus the lvh-svh difference), measured from the
  // live layout, so headline, stats, badges and device never overlap at any phone or tablet size.
  function fitPose(top, bottom) {
    const g = C.stackedGap, avail = bottom - top - 2 * g;
    const h = Math.min(avail * 0.9 / H, 0.6, (0.72 * W) / (H * DEV.w / DEV.h)); // 0.9: room for lean + shadow; 0.6 caps tablets
    return { cx: 0.5, cy: (top + bottom) / 2 / H, h: Math.max(h, 0.12) };
  }
  const box = (el) => ({ top: el.offsetTop, bottom: el.offsetTop + el.offsetHeight });
  const toolbar = pin.appendChild(document.createElement("div")); // measures 100lvh - 100svh (0 where unsupported)
  toolbar.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;height:calc(100lvh - 100svh)";

  function resize() {
    if (pin.clientWidth === W && pin.clientHeight === H && STACKED.matches === stacked) return; // e.g. Safari toolbar show/hide
    W = pin.clientWidth; H = pin.clientHeight; stacked = STACKED.matches;
    layoutPhases();
    snap.style.top = `${range() * (b.dwellDownload[0] + b.dwellDownload[1]) / 2}px`;
    if (stacked) {
      // Splash and Track Status share one pose (below the taller copy), so the device keeps its size and place while it
      // turns; only the move into the download state may rescale.
      const visible = H - toolbar.offsetHeight, hero = fitPose(Math.max(box(intro).bottom, box(track).bottom), visible);
      P = { start: hero, track: hero, end: fitPose(box(final).bottom, visible) };
    } else P = C.poses.desktop;
    renderer.setPixelRatio(Math.min(devicePixelRatio, W < 760 ? 1.5 : 2));
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    visH = 2 * DIST * Math.tan(C.camera.fov * DEG / 2); visW = visH * camera.aspect;
  }

  const mixPose = (a, c, t) => ({ cx: lerp(a.cx, c.cx, t), cy: lerp(a.cy, c.cy, t), h: lerp(a.h, c.h, t) });
  const show = (el, o, dy) => {
    el.style.opacity = o;
    el.style.transform = `translateY(${dy}px)`;
    // Opacity only, never visibility: every state stays readable by screen readers and its links stay reachable by
    // keyboard (focusing one jumps to the download state, see focusin below). Hidden states just don't take pointers.
    el.style.pointerEvents = o <= 0.01 ? "none" : "auto";
  };

  function update(p) {
    const k1 = seg(p, b.toTrack), k2 = seg(p, b.toDownload);

    // splash -> Track Status: text fades while the turn is already under way (both start at k1 = 0)
    const io = seg(k1, [0, C.introFadeEnd]), r = ease(k1), tIn = ease(seg(k1, [C.trackTextIn, 1]));
    // Track Status -> download: a second turn in the same direction brings the splash face back while the device
    // travels to its final place; one eased value drives turn, travel and lean together so nothing slides on its own.
    const e = ease(k2), tOut = seg(k2, [0, 0.3]), fIn = ease(seg(k2, [0.6, 1]));

    const pose = mixPose(mixPose(P.start, P.track, r), P.end, e);
    const yawDeg = lerp(C.yawStart, C.yawTrack, r) + (C.yawEnd - C.yawTrack) * e;
    const lean = lerp(lerp(C.leanStart, C.leanTrack, r), C.leanEnd, e);

    root.position.set((pose.cx - 0.5) * visW, (0.5 - pose.cy) * visH, 0);
    root.scale.setScalar(pose.h * visH / DEV.h);
    tilt.rotation.set(C.inclinationX * DEG, 0, -lean * DEG);
    const yr = C.rotationDirection * yawDeg * DEG; yaw.rotation.y = yr; // rotation.y < 0 turns clockwise seen from above
    // shadows narrow to the frame thickness when the device is edge-on
    const span = Math.abs(Math.cos(yr)) * DEV.w + Math.abs(Math.sin(yr)) * DEV.d;
    contact.scale.set(span * 1.1, 0.7, 1);
    soft.scale.set(span * 1.7 + 1.2, 2.2, 1);

    show(intro, 1 - io, -io * 28);
    intro.style.filter = io > 0 && io < 1 ? `blur(${io * 8}px)` : "";
    show(track, tIn * (1 - tOut), (1 - tIn) * 18 - tOut * 18);
    show(final, fIn, (1 - fIn) * 18);
    // one attention impulse on the badges when the final dwell is reached; resets when scrolling back
    section.classList.toggle("is-final", p >= b.dwellDownload[0] - 0.002);
    renderer.render(scene, camera);
  }

  // Touch devices: a native snap point in the middle of the download dwell (hero3d.css), so quick flicks stop there
  // once; the next swipe scrolls on normally.
  const snap = document.createElement("div");
  snap.className = "hero3d-snap"; snap.setAttribute("aria-hidden", "true"); section.append(snap);

  // Scroll -> eased progress. Render on demand; stop when settled or off screen.
  let cur = -1, raf = 0, visible = true;
  // The pin sticks below the site header, so progress starts when the section top reaches the header.
  const range = () => section.offsetHeight - pin.offsetHeight;
  const stickyTop = () => parseFloat(getComputedStyle(pin).top) || 0;
  const target = () => clamp((stickyTop() - section.getBoundingClientRect().top) / range());
  const scrollToProgress = (f) => scrollTo({ top: section.offsetTop - stickyTop() + range() * f, behavior: "instant" });
  function tick() {
    raf = 0;
    const t = target();
    const s = document.documentElement.classList.contains("lenis") ? 1 : C.smoothing; // Lenis (desktop) already eases the wheel
    cur = cur < 0 ? t : lerp(cur, t, s);
    if (Math.abs(t - cur) < 0.0005) cur = t;
    update(cur);
    if (cur !== t && visible) raf = requestAnimationFrame(tick);
  }
  const kick = () => { if (visible && !raf) raf = requestAnimationFrame(tick); };
  addEventListener("scroll", kick, { passive: true });
  // Covers window resizes, rotation, Safari toolbar changes and the live header wrapping or changing height.
  new ResizeObserver(() => { resize(); cur = -1; kick(); }).observe(pin);
  const relayout = () => { W = 0; resize(); cur = -1; kick(); };
  document.fonts.ready.then(relayout); // copy heights change once Montserrat loads
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; kick(); }).observe(section);

  // Keyboard users tabbing into the download links jump to the final dwell, where they are visible.
  section.addEventListener("focusin", (ev) => {
    if (ev.target.closest(".hero3d-final") && target() < b.dwellDownload[0])
      scrollToProgress((b.dwellDownload[0] + b.dwellDownload[1]) / 2);
  });

  section.style.setProperty("--glow", C.background.glow);
  section.style.setProperty("--glow-rgb", C.background.glowColor);
  resize();
  section.classList.add("is-ready");
  tick();
}
