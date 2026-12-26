// Copyright 2026 Priyanshu Yadav
// SPDX-License-Identifier: Apache-2.0
//
// Findings: a 3D field of columns (10 policies x 3 training seeds; pine = true score, lavender cap =
// imagined score) that turns when dragged, and two SVG charts read from results.json.

import { $, $$, data, tip } from "./core.js";
import { THREE, palette, canAnimate3D, makeRenderer, lights, dreamMaterial, clamp } from "./three-kit.js";

const NS = "http://www.w3.org/2000/svg";
const el = (t, a = {}, txt) => { const e = document.createElementNS(NS, t); Object.entries(a).forEach(([k, v]) => e.setAttribute(k, v)); if (txt !== undefined) e.textContent = txt; return e; };
const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
const sd = (v) => { const m = mean(v); return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1)); };   // sample spread over seeds
function label(n) {
  if (n.startsWith("dp_pusht_state_step")) return `Diffusion Policy, ${parseInt(n.split("step")[1], 10) / 1000}k steps`;
  if (n.startsWith("expert_eps")) return `scripted planner, noise ${n.slice(10) || "0"}`;
  return n;
}

function stats(R) {
  const T = R.test_seeds, core = T.map((s) => s.spearman_core), k = T.map((s) => s.kappa);
  const rng = (v) => `${Math.min(...v).toFixed(2)}–${Math.max(...v).toFixed(2)}`;
  const box = $("[data-stats]").children;
  box[0].querySelector("b").textContent = rng(core);
  box[1].querySelector("b").textContent = rng(k);
  const D = R.headline_seeds, dsp = D.map((s) => s.spearman), dk = D.map((s) => s.kappa);
  $("[data-dev-note]").insertAdjacentText("afterbegin", `With the random and hold anchors: Spearman ${rng(T.map((s) => s.spearman))}. On the development start states the same models give ${mean(dsp).toFixed(2)} ± ${sd(dsp).toFixed(2)} and kappa ${mean(dk).toFixed(2)} ± ${sd(dk).toFixed(2)}. `);
}

function dumbbell(R) {
  const fig = $("[data-dumbbell]"), S = R.test_seeds;
  const names = S[0].policies.map((p) => p.name).sort((a, b) => S[0].policies.find((p) => p.name === b).true - S[0].policies.find((p) => p.name === a).true);
  const W = 560, rowH = 34, L = 190, Rm = 20, T = 10, H = T + names.length * rowH + 40;
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "True and imagined score per policy" });
  const x = (v) => L + v * (W - L - Rm);
  [0, 0.25, 0.5, 0.75, 1].forEach((v) => { svg.appendChild(el("line", { class: "ax", x1: x(v), x2: x(v), y1: T, y2: H - 30 })); svg.appendChild(el("text", { class: "tk", x: x(v), y: H - 12, "text-anchor": "middle" }, v.toFixed(2))); });
  const rows = names.map((n, i) => {
    const y = T + i * rowH + rowH / 2;
    const g = el("g");
    const lb = el("text", { class: "lb", x: L - 12, y: y + 4, "text-anchor": "end" }, label(n));
    const ln = el("line", { class: "link", y1: y, y2: y }), dt = el("circle", { class: "dt", cy: y, r: 6.5 }), dd = el("circle", { class: "dd", cy: y, r: 6.5 });
    [lb, ln, dt, dd].forEach((e) => g.appendChild(e)); svg.appendChild(g);
    g.addEventListener("pointermove", (e) => { const p = cur.policies.find((q) => q.name === n); tip(`<b>${label(n)}</b><br><span class="p">physics ${p.true.toFixed(3)}</span> · <span class="d">world model ${p.dream.toFixed(3)}</span>`, e.clientX, e.clientY); });
    g.addEventListener("pointerleave", () => tip(null));
    return { n, lb, ln, dt, dd };
  });
  fig.appendChild(svg);
  let cur = S[0];
  function show(k) {
    cur = S[k];
    const swaps = new Set();
    cur.policies.forEach((a) => cur.policies.forEach((b) => { if ((a.true - b.true) * (a.dream - b.dream) < 0) { swaps.add(a.name); swaps.add(b.name); } }));
    rows.forEach((r) => {
      const p = cur.policies.find((q) => q.name === r.n);
      r.dt.setAttribute("cx", x(p.true)); r.dd.setAttribute("cx", x(p.dream));
      r.ln.setAttribute("x1", x(p.true)); r.ln.setAttribute("x2", x(p.dream));
      r.lb.classList.toggle("sw", swaps.has(r.n));
    });
    $("[data-seed-stats]").innerHTML = `<div class="stat"><b>${cur.spearman_core.toFixed(2)}</b><span>Spearman, 8 non-trivial policies (${cur.spearman.toFixed(2)} with anchors)</span></div><div class="stat"><b>${cur.kappa.toFixed(2)}</b><span>kappa (all 800 episodes)</span></div><div class="stat"><b>${Math.round(cur.false_fail * 100)}%</b><span>true passes the model fails</span></div>`;
    $("[data-dumbbell-src]").textContent = `Source: ${cur.file}. Lavender names: a pair the model orders differently from physics.`;
    $$("[data-seeds] button").forEach((b, i) => b.classList.toggle("is-on", i === k));
  }
  const tools = $("[data-seeds]");
  S.forEach((s, i) => { const b = document.createElement("button"); b.className = "copy"; b.type = "button"; b.textContent = `Seed ${i}`; b.addEventListener("click", () => show(i)); tools.appendChild(b); });
  show(0);
}

function dose(R) {
  const fig = $("[data-dose]"), rows = R.dose.rows;
  const W = 560, H = 360, L = 52, Rm = 20, T = 20, B = 46;
  const x = (v) => L + (v / 80) * (W - L - Rm), y0 = 0.7, y = (v) => T + (1 - (v - y0) / (1 - y0)) * (H - T - B);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Spearman against the share of expert training data" });
  [0.7, 0.8, 0.9, 1.0].forEach((v) => { svg.appendChild(el("line", { class: "ax", x1: L, x2: W - Rm, y1: y(v), y2: y(v) })); svg.appendChild(el("text", { class: "tk", x: L - 8, y: y(v) + 4, "text-anchor": "end" }, v.toFixed(1))); });
  rows.forEach((r) => svg.appendChild(el("text", { class: "tk", x: x(r.expert_share_pct), y: H - B + 20, "text-anchor": "middle" }, r.expert_share_pct + "%")));
  svg.appendChild(el("text", { class: "tk", x: (L + W) / 2, y: H - 6, "text-anchor": "middle" }, "share of expert episodes in the training data"));
  svg.appendChild(el("line", { class: "ref", x1: L, x2: W - Rm, y1: y(R.dose.oracle.spearman), y2: y(R.dose.oracle.spearman) }));
  svg.appendChild(el("text", { class: "tk", x: W - Rm, y: y(1) - 7, "text-anchor": "end" }, "physics oracle"));
  const up = rows.map((r) => `${x(r.expert_share_pct)},${y(Math.min(1, r.spearman.mean + r.spearman.std))}`);
  const dn = rows.slice().reverse().map((r) => `${x(r.expert_share_pct)},${y(r.spearman.mean - r.spearman.std)}`);
  svg.appendChild(el("polygon", { class: "band", points: up.concat(dn).join(" ") }));
  svg.appendChild(el("polyline", { class: "line", points: rows.map((r) => `${x(r.expert_share_pct)},${y(r.spearman.mean)}`).join(" ") }));
  rows.forEach((r) => {
    r.spearman.values.forEach((v) => svg.appendChild(el("circle", { class: "seed", cx: x(r.expert_share_pct), cy: y(v), r: 3.2 })));
    const m = el("circle", { class: "mean", cx: x(r.expert_share_pct), cy: y(r.spearman.mean), r: 6, tabindex: 0 });
    const html = `<b>${r.expert_share_pct}% expert data</b><br>Spearman ${r.spearman.mean.toFixed(3)} ± ${r.spearman.std.toFixed(3)} (${r.n_seeds} seeds)<br>MMRV ${r.mmrv.mean.toFixed(3)}`;
    m.addEventListener("pointermove", (e) => tip(html, e.clientX, e.clientY)); m.addEventListener("pointerleave", () => tip(null));
    m.addEventListener("focus", () => { const b = m.getBoundingClientRect(); tip(html, b.left + b.width / 2, b.top); }); m.addEventListener("blur", () => tip(null));
    svg.appendChild(m);
  });
  fig.appendChild(svg);
  $("[data-dose-src]").textContent = `Source: ${R.source_dose}. Small dots: training seeds; band: ± one standard deviation (${R.dose.std_note.split("(")[0].trim()}).`;
}

// ---------- 3D field of columns ----------
function field(R) {
  const canvas = $(".find-canvas"), host = $(".find-hero");
  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene(), Lt = lights(scene);
  const S = R.test_seeds;
  const names = S[0].policies.map((p) => p.name).sort((a, b) => S[0].policies.find((p) => p.name === b).true - S[0].policies.find((p) => p.name === a).true);
  const grp = new THREE.Group(); scene.add(grp);
  const H = 0.5, step = 0.13, sz = 0.07;
  const colGeo = new THREE.BoxGeometry(sz, 1, sz); colGeo.translate(0, 0.5, 0);
  const capGeo = new THREE.BoxGeometry(sz * 1.25, 0.012, sz * 1.25);
  const pine = new THREE.MeshStandardMaterial({ roughness: 0.7 }), dream = dreamMaterial();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.ShadowMaterial({ opacity: 0.14 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const cols = [];
  S.forEach((s, k) => names.forEach((n, i) => {
    const p = s.policies.find((q) => q.name === n);
    const c = new THREE.Mesh(colGeo, pine); c.castShadow = true;
    const d = new THREE.Mesh(capGeo, dream); d.renderOrder = 2;
    const x = (i - (names.length - 1) / 2) * step, z = (k - 1) * step * 2.2;
    c.position.set(x, 0, z); d.position.set(x, 0, z);
    c.userData = { p, k, h: p.true * H }; d.userData = { h: p.dream * H };
    grp.add(c, d); cols.push([c, d]);
  }));
  const recolor = () => { const P = palette(); pine.color.copy(P.pine); dream.uniforms.uColor.value.copy(P.lav); Lt.theme(P); };
  recolor(); document.addEventListener("modo:theme", recolor);
  const cam = new THREE.PerspectiveCamera(32, 1, 0.01, 20);
  let yaw = -0.55, vel = 0, drag = null, grow = 0, t0 = performance.now(), time = 0;
  host.addEventListener("pointerdown", (e) => { drag = { x: e.clientX }; host.setPointerCapture(e.pointerId); });
  host.addEventListener("pointermove", (e) => {
    if (drag) { const dx = e.clientX - drag.x; drag.x = e.clientX; vel = dx * 0.006; yaw += vel; }
  });
  const up = () => { drag = null; }; host.addEventListener("pointerup", up); host.addEventListener("pointercancel", up);
  const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; }); let visible = true; io.observe(host);
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now; time += dt;
    if (!visible) return;
    if (!drag) { yaw += vel; vel *= 0.94; }
    grow = clamp((now - t0) / 1400);
    const e = 1 - Math.pow(1 - grow, 3);
    cols.forEach(([c, d]) => { c.scale.y = Math.max(0.001, c.userData.h * e); d.position.y = Math.max(0.006, d.userData.h * e); });
    dream.uniforms.uTime.value = time;
    const r = canvas.getBoundingClientRect(); renderer.setSize(r.width, r.height, false);
    cam.aspect = r.width / r.height; cam.updateProjectionMatrix();
    const D = 2.3; cam.position.set(Math.sin(yaw) * D, 1.15, Math.cos(yaw) * D); cam.lookAt(0, 0.16, 0);
    renderer.render(scene, cam);
  }
  requestAnimationFrame(frame);
}

async function boot() {
  const R = await data("results.json");
  stats(R); dumbbell(R); dose(R);
  if (canAnimate3D()) field(R); else document.body.classList.add("no-3d");
}
boot();
