// Copyright 2026 Priyanshu Yadav
// SPDX-License-Identifier: Apache-2.0
//
// The home page's one 3D scene: one renderer, one camera, one render loop, shared by every chapter.
// Chapters do not own objects or loops; the director in main.js calls stage.update(s) with the story
// position s (chapter index + progress through it) and every object derives its state from s alone,
// so scrolling back always shows exactly what scrolling forward showed.
//
// Coordinates: MuJoCo x -> three x, MuJoCo y -> three -z, up is +y. All sizes in metres, from the data.

import * as THREE from "three";

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (v) => { v = clamp(v); return v * v * (3 - 2 * v); };
const win = (s, a, b, fade = 0.25) => smooth((s - a) / fade) * (1 - smooth((s - b) / fade));
const lerp = (a, b, t) => a + (b - a) * t;

function css(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";
}

// The T as one outline polygon from its two boxes (bar on top of the stem, as in the MuJoCo scene).
function tShape(boxes) {
  const r = boxes.map(([c, h]) => ({ x0: c[0] - h[0], x1: c[0] + h[0], y0: c[1] - h[1], y1: c[1] + h[1] }));
  r.sort((a, b) => (b.x1 - b.x0) - (a.x1 - a.x0));
  const [bar, stem] = r;
  const s = new THREE.Shape();
  if (stem && Math.abs(stem.y1 - bar.y0) < 1e-6) {
    [[bar.x0, bar.y1], [bar.x1, bar.y1], [bar.x1, bar.y0], [stem.x1, bar.y0], [stem.x1, stem.y0],
     [stem.x0, stem.y0], [stem.x0, bar.y0], [bar.x0, bar.y0]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    return [s];
  }
  return r.map((b) => { const q = new THREE.Shape(); q.moveTo(b.x0, b.y0); q.lineTo(b.x1, b.y0); q.lineTo(b.x1, b.y1); q.lineTo(b.x0, b.y1); return q; });
}

function extrude(shapes, h) {
  const g = new THREE.ExtrudeGeometry(shapes, { depth: h, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0015, bevelSegments: 2 });
  g.rotateX(-Math.PI / 2);
  return g;
}

// The world model's block: lavender, translucent, fresnel rim, a scanline band; it shimmers more as
// the gap to physics grows. No shadow, no depth write.
function dreamMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color("#8B7CF6") }, uTime: { value: 0 }, uErr: { value: 0 }, uAlpha: { value: 1 } },
    vertexShader: `
      uniform float uTime; uniform float uErr;
      varying vec3 vN; varying vec3 vV; varying float vY;
      void main() {
        vec3 p = position;
        float j = uErr * 0.0025;
        p.x += sin(uTime * 13.0 + position.z * 90.0) * j;
        p.z += cos(uTime * 11.0 + position.x * 80.0) * j;
        vec4 w = modelMatrix * vec4(p, 1.0);
        vY = w.y;
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uTime; uniform float uErr; uniform float uAlpha;
      varying vec3 vN; varying vec3 vV; varying float vY;
      void main() {
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
        float band = smoothstep(0.0, 0.004, abs(fract(vY * 60.0 - uTime * 0.6) - 0.5) - 0.42);
        float a = 0.12 + 0.62 * f + 0.10 * band * (0.4 + uErr);
        gl_FragColor = vec4(uColor * (0.9 + 0.35 * f), a * uAlpha);
        #include <colorspace_fragment>
      }`,
  });
}

export function createStage(canvas, data, opts = {}) {
  const two = data.two, pol = data.pol, ver = data.ver;
  const mobile = matchMedia("(max-width: 59.9375em)").matches;
  const isTouch = matchMedia("(pointer: coarse)").matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  let dprMax = mobile ? 1.5 : 2;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprMax));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 20);
  const disposables = [];
  const keep = (o) => (disposables.push(o), o);

  // ---------- colours from the tokens ----------
  const C = {};
  const mats = {
    ink: keep(new THREE.MeshStandardMaterial({ roughness: 0.6 })),
    pine: keep(new THREE.MeshStandardMaterial({ roughness: 0.7 })),
    floor: keep(new THREE.ShadowMaterial({ opacity: 0.16 })),
    work: keep(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.05, depthWrite: false })),
    goalFill: keep(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.18, depthWrite: false })),
    goalLine: keep(new THREE.LineBasicMaterial({ transparent: true })),
    rule: keep(new THREE.LineBasicMaterial({ transparent: true, opacity: 0.22 })),
    trailP: keep(new THREE.LineBasicMaterial({ transparent: true, opacity: 0.9 })),
    trailD: keep(new THREE.LineBasicMaterial({ transparent: true, opacity: 0.9 })),
    gap: keep(new THREE.LineDashedMaterial({ dashSize: 0.008, gapSize: 0.006, transparent: true })),
    colP: keep(new THREE.MeshStandardMaterial({ roughness: 0.75 })),
    tileFail: keep(new THREE.MeshStandardMaterial({ roughness: 0.9 })),
    lav: keep(new THREE.MeshStandardMaterial({ roughness: 0.6 })),
  };
  const dream = keep(dreamMaterial());
  const colD = keep(dreamMaterial());
  function applyColors() {
    ["paper", "ink", "pine", "lav", "ochre"].forEach((k) => (C[k] = new THREE.Color(css("--" + k))));
    const dark = document.documentElement.dataset.theme === "dark";
    mats.ink.color.copy(C.ink); mats.pine.color.copy(C.pine); mats.colP.color.copy(C.pine);
    mats.work.color.copy(C.ink); mats.work.opacity = dark ? 0.06 : 0.045;
    mats.floor.opacity = dark ? 0.35 : 0.16;
    mats.goalFill.color.copy(C.ochre); mats.goalLine.color.copy(C.ochre);
    mats.rule.color.copy(C.ink); mats.trailP.color.copy(C.pine); mats.trailD.color.copy(C.lav); mats.gap.color.copy(C.lav);
    mats.tileFail.color.copy(C.ink).lerp(C.paper, dark ? 0.72 : 0.8);
    mats.lav.color.copy(C.lav);
    [dream, colD].forEach((m) => m.uniforms.uColor.value.copy(C.lav));
    hemi.color.set(0xffffff); hemi.groundColor.copy(C.paper); hemi.intensity = dark ? 1.6 : 2.2;
    sun.intensity = dark ? 1.8 : 2.4;
    dirty = true;
  }

  // ---------- lights ----------
  const hemi = new THREE.HemisphereLight(0xffffff, 0xdddddd, 2);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(-0.45, 1.2, 0.55);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024);
  Object.assign(sun.shadow.camera, { left: -0.8, right: 0.8, top: 0.8, bottom: -0.8, near: 0.1, far: 3 });
  sun.shadow.radius = 4; sun.shadow.bias = -0.0005;
  scene.add(sun);

  // ---------- table ----------
  const W = two.workspace;
  const floor = new THREE.Mesh(keep(new THREE.PlaneGeometry(6, 6)), mats.floor);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const table = new THREE.Group(); scene.add(table);
  const work = new THREE.Mesh(keep(new THREE.PlaneGeometry(2 * W, 2 * W)), mats.work);
  work.rotation.x = -Math.PI / 2; work.position.y = 0.0005; table.add(work);
  const ruleGeo = keep(new THREE.BufferGeometry());
  const rp = [];
  for (let i = -4; i <= 4; i++) { const v = (i / 4) * W; rp.push(-W, 0.001, v, W, 0.001, v, v, 0.001, -W, v, 0.001, W); }
  ruleGeo.setAttribute("position", new THREE.Float32BufferAttribute(rp, 3));
  table.add(new THREE.LineSegments(ruleGeo, mats.rule));

  const shapes = tShape(two.t_boxes);
  const H = 0.03;
  const blockGeo = keep(extrude(shapes, H));
  const goalGeo = keep(new THREE.ShapeGeometry(shapes)); goalGeo.rotateX(-Math.PI / 2);
  const goal = new THREE.Group();
  goal.add(new THREE.Mesh(goalGeo, mats.goalFill));
  const goalEdge = new THREE.LineSegments(keep(new THREE.EdgesGeometry(goalGeo)), mats.goalLine);
  goal.add(goalEdge);
  goal.position.set(two.goal[0], 0.0012, -two.goal[1]); goal.rotation.y = two.goal[2];
  table.add(goal);

  const phys = new THREE.Mesh(blockGeo, mats.pine); phys.castShadow = true; table.add(phys);
  const ghost = new THREE.Mesh(blockGeo, dream); ghost.renderOrder = 2; ghost.scale.set(1.05, 1.2, 1.05); table.add(ghost);
  const pusher = new THREE.Mesh(keep(new THREE.CylinderGeometry(two.pusher_radius, two.pusher_radius, 0.05, 40)), mats.ink);
  pusher.castShadow = true; table.add(pusher);

  const N = two.frames.length;
  function trail(idxX, idxY, mat) {
    const g = keep(new THREE.BufferGeometry());
    const a = new Float32Array(N * 3);
    two.frames.forEach((f, i) => { a[i * 3] = f[idxX]; a[i * 3 + 1] = 0.002; a[i * 3 + 2] = -f[idxY]; });
    g.setAttribute("position", new THREE.BufferAttribute(a, 3));
    const l = new THREE.Line(g, mat); table.add(l); return l;
  }
  const trailP = trail(2, 3, mats.trailP), trailD = trail(5, 6, mats.trailD);
  const gapGeo = keep(new THREE.BufferGeometry());
  gapGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
  const gapLine = new THREE.Line(gapGeo, mats.gap); gapLine.renderOrder = 3; table.add(gapLine);

  // ---------- ch. 3: ten policies as columns (pine = true score, lavender ghost = imagined) ----------
  const cols = new THREE.Group(); cols.position.x = mobile ? 0 : 0.42; scene.add(cols);
  const P = pol.policies, nP = P.length, CH = 0.42, step = 0.105;
  const colGeo = keep(new THREE.BoxGeometry(0.06, 1, 0.06)); colGeo.translate(0, 0.5, 0);
  const capGeo = keep(new THREE.BoxGeometry(0.076, 0.012, 0.076));
  const swapNames = new Set(pol.swapped_pairs.flat());
  const colItems = P.map((p, i) => {
    const g = new THREE.Group();
    const c = new THREE.Mesh(colGeo, mats.colP); c.castShadow = true; c.scale.y = Math.max(0.002, p.true * CH);
    const d = new THREE.Mesh(capGeo, colD); d.renderOrder = 2; d.position.y = p.dream * CH;
    g.add(c, d); g.userData = { p, c, d }; cols.add(g);
    return g;
  });
  // the swapped pair: an arc over the two columns in the world model's order
  const arcGeo = keep(new THREE.BufferGeometry());
  arcGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(33 * 3), 3));
  const arcMat = keep(new THREE.LineBasicMaterial({ transparent: true }));
  const arc = new THREE.Line(arcGeo, arcMat); cols.add(arc);

  // ---------- ch. 4: 80 start states as tiles that flip from physics' verdict to the model's ----------
  const tiles = new THREE.Group(); tiles.position.x = mobile ? 0 : 0.3; scene.add(tiles);
  const E = ver.episodes, nCol = 10, ts = 0.056, tg = 0.012;
  const nRow = Math.ceil(E.length / nCol);
  const faceGeo = keep(new THREE.BoxGeometry(ts, 0.006, ts));
  const tileItems = E.map(([g, w], i) => {
    const t = new THREE.Group();
    const r = Math.floor(i / nCol), c = i % nCol;
    t.position.set((c - (nCol - 1) / 2) * (ts + tg), 0.004, (r - (nRow - 1) / 2) * (ts + tg));
    const front = new THREE.Mesh(faceGeo, g ? mats.pine : mats.tileFail); front.position.y = 0.0032; front.castShadow = true;
    const backMat = w ? (g ? mats.pine : mats.lav) : (g ? mats.lav : mats.tileFail);
    const back = new THREE.Mesh(faceGeo, backMat); back.position.y = -0.0032;
    t.add(front, back); t.userData = { i, g, w }; tiles.add(t);
    return t;
  });

  // ---------- camera keyframes, one per chapter ----------
  const K = [
    { p: [0.80, 0.74, 1.06], t: [0.0, 0.0, 0.02] },   // hero
    { p: [0.36, 1.30, 0.80], t: [0.0, 0.0, -0.01] },  // two runs
    { p: [0.46, 0.8, 2.2], t: [0.38, 0.18, 0.0] },  // rankings
    { p: [0.3, 1.80, 0.66], t: [0.3, 0.0, 0.02] },    // verdicts
    { p: [0.80, 0.74, 1.06], t: [0.0, 0.0, 0.02] },   // tasks
    { p: [0.80, 0.74, 1.06], t: [0.0, 0.0, 0.02] },   // command
    { p: [0.80, 0.74, 1.06], t: [0.0, 0.0, 0.02] },   // open
    { p: [0.80, 0.74, 1.06], t: [0.0, 0.0, 0.02] },   // next
  ];
  if (mobile) K.forEach((k) => { k.t[0] = k === K[2] || k === K[3] ? 0 : k.t[0]; if (k === K[3]) k.p[0] = 0; k.p = k.p.map((v, i) => k.t[i] + (v - k.t[i]) * 1.15); if (k === K[2]) k.p[0] = 0.04; });
  const camP = new THREE.Vector3(), camT = new THREE.Vector3(), tmp = new THREE.Vector3();
  let pointer = { x: 0, y: 0 }, topView = false;

  let s = 0, dirty = true, size = { w: 1, h: 1 }, frameT = 0, hud = opts.hud || {};
  const hover = { obj: null };

  function resize() {
    const r = canvas.getBoundingClientRect();
    size = { w: Math.max(1, r.width), h: Math.max(1, r.height) };
    renderer.setSize(size.w, size.h, false);
    camera.aspect = size.w / size.h;
    // On wide screens push the scene into the right 7/12; the text column owns the left.
    if (!mobile && size.w > 900) camera.setViewOffset(size.w, size.h, -size.w * 0.2, 0, size.w, size.h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    dirty = true;
  }

  function poseAt(t) {
    const i = clamp(t, 0, N - 1), i0 = Math.floor(i), i1 = Math.min(N - 1, i0 + 1), u = i - i0;
    const a = two.frames[i0], b = two.frames[i1];
    const ang = (x, y) => x + Math.atan2(Math.sin(y - x), Math.cos(y - x)) * u;
    return {
      px: lerp(a[0], b[0], u), py: lerp(a[1], b[1], u),
      bx: lerp(a[2], b[2], u), by: lerp(a[3], b[3], u), byaw: ang(a[4], b[4]),
      dx: lerp(a[5], b[5], u), dy: lerp(a[6], b[6], u), dyaw: ang(a[7], b[7]), k: i,
    };
  }

  // ---------- the whole story as a function of s ----------
  function apply() {
    // episode time: hero at t=0, chapter 2 plays the episode, then holds, then the blocks re-merge (ch. 7)
    let t;
    if (s < 1) t = 0;
    else if (s < 2) t = smooth(clamp((s - 1) / 0.85)) * (N - 1);
    else if (s < 6) t = N - 1;
    else t = (1 - smooth(clamp((s - 6) / 0.8))) * (N - 1);
    const q = poseAt(t);
    phys.position.set(q.bx, 0, -q.by); phys.rotation.y = q.byaw;
    ghost.position.set(q.dx, 0.0006, -q.dy); ghost.rotation.y = q.dyaw;
    pusher.position.set(q.px, 0.025, -q.py);
    const k = Math.max(1, Math.round(q.k) + 1);
    trailP.geometry.setDrawRange(0, k); trailD.geometry.setDrawRange(0, k);
    const g = gapGeo.attributes.position.array;
    g.set([q.bx, 0.034, -q.by, q.dx, 0.034, -q.dy]); gapGeo.attributes.position.needsUpdate = true; gapLine.computeLineDistances();
    const gapCm = Math.hypot(q.bx - q.dx, q.by - q.dy) * 100;
    dream.uniforms.uErr.value = clamp(gapCm / 8, 0, 1.5);

    // visibility per chapter
    const wTable = 1 - win(s, 1.72, 4.05, 0.22);          // the table steps aside for ch. 3-4
    const wTrail = win(s, 0.95, 5.9, 0.15);
    const wCols = win(s, 1.9, 2.8, 0.1);
    const wTiles = win(s, 2.9, 4.1, 0.15);
    table.visible = wTable > 0.01;
    mats.pine.opacity = 1; phys.visible = wTable > 0.5; pusher.visible = wTable > 0.5;
    dream.uniforms.uAlpha.value = wTable;
    [mats.trailP, mats.trailD].forEach((m) => (m.opacity = 0.85 * wTrail * wTable));
    mats.gap.opacity = wTrail * wTable * (s < 2.2 ? 1 : 0.4);
    mats.goalLine.opacity = wTable; mats.goalFill.opacity = 0.18 * wTable;

    // ch. 3 columns: rise in physics order, then move to the world model's order
    const pc = clamp(s - 2);
    const rise = smooth(clamp(pc / 0.3));
    cols.visible = wCols > 0.01 && rise > 0.03;   // no flat squares before the columns rise
    const reorder = smooth(clamp((pc - 0.34) / 0.26));
    colItems.forEach((it) => {
      const p = it.userData.p;
      const xa = (p.true_rank - 1 - (nP - 1) / 2) * step, xb = (p.dream_rank - 1 - (nP - 1) / 2) * step;
      it.position.set(lerp(xa, xb, reorder), 0, 0);
      it.userData.c.scale.y = Math.max(0.002, p.true * CH * rise * wCols);
      it.userData.d.position.y = Math.max(0.006, p.dream * CH * rise * wCols);
      it.userData.d.visible = wCols > 0.05;
    });
    colD.uniforms.uAlpha.value = wCols;
    // arc between the swapped pair, drawn once the order has changed
    arc.visible = false;
    if (pol.swapped_pairs.length && reorder > 0.6 && wCols > 0.3) {
      const [a, b] = pol.swapped_pairs[0].map((n) => colItems.find((it) => it.userData.p.name === n));
      if (a && b) {
        const h = Math.max(a.userData.p.dream, b.userData.p.dream) * CH + 0.03;
        const arr = arcGeo.attributes.position.array;
        for (let i = 0; i <= 32; i++) {
          const u = i / 32;
          arr[i * 3] = lerp(a.position.x, b.position.x, u); arr[i * 3 + 1] = h + Math.sin(u * Math.PI) * 0.05; arr[i * 3 + 2] = 0;
        }
        arcGeo.attributes.position.needsUpdate = true; arcMat.color.copy(C.lav); arcMat.opacity = smooth((reorder - 0.6) / 0.4) * wCols;
        arc.visible = true;
      }
    }

    // ch. 4 tiles: flip in a wave, from physics' verdict (top) to the model's (underneath)
    tiles.visible = wTiles > 0.01;
    const pt = clamp(s - 3);
    tileItems.forEach((it) => {
      const { i } = it.userData, r = Math.floor(i / nCol), c = i % nCol;
      const delay = 0.12 + ((r + c) / (nRow + nCol - 2)) * 0.45;
      const f = smooth(clamp((pt - delay) / 0.22));
      it.rotation.x = f * Math.PI;
      it.position.y = 0.004 + Math.sin(f * Math.PI) * 0.03;
      it.scale.setScalar(Math.max(0.001, smooth(wTiles)));
    });

    // dim the scene for the text-heavy chapters (tasks, command)
    const dim = win(s, 4.05, 5.95, 0.35);
    canvas.style.opacity = String(1 - 0.78 * dim);

    // camera
    const i0 = clamp(Math.floor(s), 0, K.length - 1), i1 = clamp(i0 + 1, 0, K.length - 1);
    const fr = s - Math.floor(s);
    const u = i0 === 1 || i0 === 2 ? smooth((fr - 0.86) / 0.14) : smooth((fr - 0.62) / 0.38);
    camP.fromArray(K[i0].p).lerp(tmp.fromArray(K[i1].p), u);
    camT.fromArray(K[i0].t).lerp(tmp.fromArray(K[i1].t), u);
    if (topView && s >= 0.9 && s < 2) { camP.set(0, 1.6, 0.0001); camT.set(0, 0, 0); }
    // small pointer parallax (not autoplay): ±1.5 degrees around the target
    const r = camP.distanceTo(camT), ax = pointer.x * 0.026, ay = pointer.y * 0.018;
    camP.x += Math.sin(ax) * r * 0.5; camP.y += Math.sin(ay) * r * 0.3;
    camera.position.copy(camP); camera.lookAt(camT);

    // HUD
    if (hud.time) {
      hud.time.textContent = `t = ${(q.k * two.dt).toFixed(2)} s`;
      hud.bar.style.width = `${(q.k / (N - 1)) * 100}%`;
      hud.gap.textContent = `gap ${gapCm.toFixed(1)} cm`;
      if (s > 2.05 || wTable < 0.5) hud.root.setAttribute("data-off", ""); else hud.root.removeAttribute("data-off");
    }
    dirty = false;
  }

  // ---------- hover: name, true and imagined score / verdicts ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function onMove(e) {
    const r = canvas.getBoundingClientRect();
    pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1; pointer.y = ((e.clientY - r.top) / r.height) * 2 - 1;
    dirty = true;
    if (!hud.tip) return;
    ndc.set(pointer.x, -pointer.y); ray.setFromCamera(ndc, camera);
    let html = "";
    if (cols.visible) {
      const hit = ray.intersectObjects(cols.children, true)[0];
      const p = hit && hit.object.parent.userData.p;
      if (p) html = `<b>${p.label}</b><br><span class="p">physics ${p.true.toFixed(3)}</span> · <span class="d">world model ${p.dream.toFixed(3)}</span><br>rank ${p.true_rank} in physics, ${p.dream_rank} in the model`;
    } else if (tiles.visible) {
      const hit = ray.intersectObjects(tiles.children, true)[0];
      const d = hit && hit.object.parent.userData;
      if (d && d.i !== undefined) html = `start state ${d.i + 1} of ${E.length}<br><span class="p">physics: ${d.g ? "pass" : "fail"}</span> · <span class="d">world model: ${d.w ? "pass" : "fail"}</span>`;
    }
    if (html) { hud.tip.innerHTML = html; hud.tip.style.left = e.clientX - r.left + "px"; hud.tip.style.top = e.clientY - r.top + "px"; hud.tip.hidden = false; }
    else hud.tip.hidden = true;
  }
  function onLeave() { pointer.x = pointer.y = 0; dirty = true; if (hud.tip) hud.tip.hidden = true; }
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerleave", onLeave);

  // ---------- loop: one rAF, paused in background tabs (rAF) and when told to stop ----------
  let raf = 0, running = false, last = performance.now(), probe = { n: 0, t0: 0, done: false };
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    frameT += dt;
    dream.uniforms.uTime.value = colD.uniforms.uTime.value = frameT;
    apply();
    renderer.render(scene, camera);
    // 2-second fps probe: drop shadows and lower the resolution on slow GPUs
    if (!probe.done) {
      if (!probe.t0) probe.t0 = now;
      probe.n++;
      if (now - probe.t0 > 2000) {
        probe.done = true;
        const fps = (probe.n * 1000) / (now - probe.t0);
        if (fps < 40) { renderer.shadowMap.enabled = false; sun.castShadow = false; dprMax = 1; renderer.setPixelRatio(1); resize(); }
      }
    }
  }
  function start() { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); }
  function stop() { running = false; cancelAnimationFrame(raf); }

  const mo = new MutationObserver(applyColors);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const ro = new ResizeObserver(resize); ro.observe(canvas);
  applyColors(); resize(); apply();

  return {
    update(v) { s = v; dirty = true; },
    setTopView(v) { topView = v; dirty = true; },
    start, stop,
    renderOnce() { apply(); renderer.render(scene, camera); },
    info: () => renderer.info,
    dispose() {
      stop(); mo.disconnect(); ro.disconnect();
      canvas.removeEventListener("pointermove", onMove); canvas.removeEventListener("pointerleave", onLeave);
      disposables.forEach((d) => d.dispose && d.dispose());
      renderer.dispose(); renderer.forceContextLoss();
    },
  };
}
