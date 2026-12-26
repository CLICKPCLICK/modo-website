// Copyright 2026 Priyanshu Yadav
// SPDX-License-Identifier: Apache-2.0
//
// Shared 3D pieces: colours from the design tokens, the world model's translucent material, and a
// generic renderer for any Modo task exported from its MuJoCo model (tasks.json). Inside a task group
// coordinates are MuJoCo's (z up); the group itself is turned so that three.js sees y up.

import * as THREE from "three";
import { ConvexGeometry } from "three/addons/geometries/ConvexGeometry.js";
import { cssVar, isDark } from "./core.js";

export { THREE };
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (v) => { v = clamp(v); return v * v * (3 - 2 * v); };
export const lerp = (a, b, t) => a + (b - a) * t;

export function palette() {
  const c = (n) => new THREE.Color(cssVar(n) || "#888");
  return { paper: c("--paper"), paper2: c("--paper-2"), ink: c("--ink"), pine: c("--pine"), lav: c("--lav"), ochre: c("--ochre"), dark: isDark() };
}

export function webglOK() {
  if (webglOK.v !== undefined) return webglOK.v;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    webglOK.v = !!gl;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch (e) { webglOK.v = false; }
  return webglOK.v;
}
export function canAnimate3D() {
  return webglOK() && !matchMedia("(prefers-reduced-motion: reduce)").matches && !(navigator.connection && navigator.connection.saveData);
}

export function makeRenderer(canvas, { shadows = true } = {}) {
  const mobile = matchMedia("(max-width: 52em)").matches;
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2));
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.shadowMap.enabled = shadows; r.shadowMap.type = THREE.PCFSoftShadowMap;
  return r;
}

export function lights(scene, { mobile = false } = {}) {
  const hemi = new THREE.HemisphereLight(0xffffff, 0xdddddd, 1.5);
  const sun = new THREE.DirectionalLight(0xffffff, 1.9);
  sun.position.set(-0.5, 1.3, 0.6); sun.castShadow = true;
  sun.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024);
  Object.assign(sun.shadow.camera, { left: -0.9, right: 0.9, top: 0.9, bottom: -0.9, near: 0.1, far: 4 });
  sun.shadow.radius = 4; sun.shadow.bias = -0.0005;
  scene.add(hemi, sun);
  return { hemi, sun, theme(p) { hemi.groundColor.copy(p.paper); hemi.intensity = p.dark ? 1.4 : 1.45; sun.intensity = p.dark ? 1.6 : 1.75; } };
}

// The world model's block: lavender, translucent, fresnel rim, a drifting scanline; shimmers with the error.
export function dreamMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color("#8B7CF6") }, uTime: { value: 0 }, uErr: { value: 0 }, uAlpha: { value: 1 } },
    vertexShader: `
      uniform float uTime; uniform float uErr; varying vec3 vN; varying vec3 vV; varying float vY;
      void main() {
        vec3 p = position; float j = uErr * 0.0025;
        p.x += sin(uTime * 13.0 + position.z * 90.0) * j; p.z += cos(uTime * 11.0 + position.x * 80.0) * j;
        vec4 w = modelMatrix * vec4(p, 1.0); vY = w.y;
        vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uTime; uniform float uErr; uniform float uAlpha;
      varying vec3 vN; varying vec3 vV; varying float vY;
      void main() {
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
        float band = smoothstep(0.0, 0.004, abs(fract(vY * 60.0 - uTime * 0.6) - 0.5) - 0.42);
        float a = 0.22 + 0.62 * f + 0.10 * band * (0.4 + uErr);
        gl_FragColor = vec4(uColor * (0.9 + 0.35 * f), a * uAlpha);
        #include <colorspace_fragment>
      }`,
  });
}

// ---------- generic task scene from tasks.json ----------
const YUP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);

function geomGeometry(g) {
  const s = g.s;
  if (g.t === "box") return new THREE.BoxGeometry(2 * s[0], 2 * s[1], 2 * s[2]);
  if (g.t === "sphere") return new THREE.SphereGeometry(s[0], 24, 16);
  if (g.t === "ellipsoid") { const q = new THREE.SphereGeometry(1, 24, 16); q.scale(s[0], s[1], s[2]); return q; }
  if (g.t === "cylinder") { const q = new THREE.CylinderGeometry(s[0], s[0], 2 * s[1], 32); q.rotateX(Math.PI / 2); return q; }
  if (g.t === "mesh" && g.hull) {
    const v = []; for (let i = 0; i < g.hull.length; i += 3) v.push(new THREE.Vector3(g.hull[i], g.hull[i + 1], g.hull[i + 2]));
    return new ConvexGeometry(v);
  }
  if (g.t === "capsule") { const q = new THREE.CapsuleGeometry(s[0], 2 * s[1], 6, 16); q.rotateX(Math.PI / 2); return q; }
  return null;
}

export function taskScene(task, { ghost = false, dreamObject = false } = {}) {
  const root = new THREE.Group(); root.quaternion.copy(YUP);
  const mats = {
    table: new THREE.MeshStandardMaterial({ roughness: 0.95 }),
    rail: new THREE.MeshStandardMaterial({ roughness: 0.8 }),
    object: new THREE.MeshStandardMaterial({ roughness: 0.7 }),
    actor: new THREE.MeshStandardMaterial({ roughness: 0.55 }),
    goal: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.35, depthWrite: false }),
    goalEdge: new THREE.LineBasicMaterial(),
  };
  const dream = ghost || dreamObject ? dreamMaterial() : null;
  const bodies = new Map();
  const body = (id) => {
    if (!bodies.has(id)) { const b = new THREE.Group(); b.matrixAutoUpdate = true; root.add(b); bodies.set(id, b); }
    return bodies.get(id);
  };
  const ghosts = new Map();
  const ghostBody = (id) => { if (!ghosts.has(id)) { const b = new THREE.Group(); root.add(b); ghosts.set(id, b); } return ghosts.get(id); };
  const geos = [];
  let tableTop = null;
  task.geoms.forEach((g) => {
    const geo = geomGeometry(g); if (!geo) return; geos.push(geo);
    let mat = mats.rail;
    if (g.role === "object") mat = dreamObject ? dream : mats.object;
    else if (g.role === "actor") mat = mats.actor;
    else if (g.role === "goal") mat = mats.goal;
    else if (/table/.test(g.name) && g.t === "box" && g.s[0] > 0.2) mat = mats.table;
    const m = new THREE.Mesh(geo, mat);
    m.position.set(g.p[0], g.p[1], g.p[2]); m.quaternion.set(g.q[1], g.q[2], g.q[3], g.q[0]);
    if (mat === mats.table) { m.receiveShadow = true; tableTop = g; }
    else if (mat === dream) { m.renderOrder = 2; }
    else if (mat !== mats.goal) { m.castShadow = true; m.receiveShadow = mat === mats.rail; }
    if (g.role === "goal") {
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), mats.goalEdge); e.position.copy(m.position); e.quaternion.copy(m.quaternion);
      body(g.b).add(e); geos.push(e.geometry);
    }
    body(g.b).add(m);
    if (ghost && g.role === "object") {
      const gm = new THREE.Mesh(geo, dream); gm.position.copy(m.position); gm.quaternion.copy(m.quaternion); gm.scale.setScalar(1.05); gm.renderOrder = 2;
      (ghostBody(g.b)).add(gm);
    }
  });
  // static bodies: their pose once
  Object.entries(task.static).forEach(([id, p]) => { const b = bodies.get(+id); if (b && +id !== 0) setPose(b, p); });
  function setPose(o, p) { o.position.set(p[0], p[1], p[2]); o.quaternion.set(p[4], p[5], p[6], p[3]); }
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  function frame(t) {
    const F = task.frames, n = F.length;
    const x = clamp(t, 0, n - 1), i0 = Math.floor(x), i1 = Math.min(n - 1, i0 + 1), u = x - i0;
    task.moving.forEach((id, k) => {
      const a = F[i0][k], b = F[i1][k], o = bodies.get(id); if (!o) return;
      o.position.set(lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u));
      qa.set(a[4], a[5], a[6], a[3]); qb.set(b[4], b[5], b[6], b[3]); o.quaternion.copy(qa.slerp(qb, u));
    });
  }
  function colors(p) {
    mats.table.color.copy(p.paper2).lerp(p.ink, p.dark ? 0.04 : 0.05);
    mats.rail.color.copy(p.ink).lerp(p.paper, p.dark ? 0.55 : 0.62);
    mats.object.color.copy(p.pine); mats.actor.color.copy(p.ink).lerp(p.paper, p.dark ? 0.15 : 0.12);
    mats.goal.color.copy(p.ochre); mats.goalEdge.color.copy(p.ochre);
    if (dream) dream.uniforms.uColor.value.copy(p.lav);
  }
  // framing: centre and size of the table in three.js coordinates
  const size = tableTop ? Math.max(tableTop.s[0], tableTop.s[1]) : 0.4;
  frame(0);
  return {
    root, frame, colors, size, ghosts, dream, bodies, n: task.frames.length, fps: task.fps,
    bodyOf: (role) => { const g = task.geoms.find((x) => x.role === role); return g ? bodies.get(g.b) : null; },
    dispose() { geos.forEach((g) => g.dispose()); Object.values(mats).forEach((m) => m.dispose()); dream?.dispose(); },
  };
}
