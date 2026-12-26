// Copyright 2026 Priyanshu Yadav
// SPDX-License-Identifier: Apache-2.0
//
// How it works: two Push-T tables side by side (physics left, world model right) driven by the scroll
// position through four steps; then a ranking sandbox (Spearman and MMRV computed live, the same rules
// as modo_sim.bench.metrics) and the verdict matrix of real episodes.

import { $, $$, data } from "./core.js";
import { THREE, palette, canAnimate3D, makeRenderer, lights, taskScene, clamp, smooth } from "./three-kit.js";

// ---------- metrics, as in modo_sim/bench/metrics.py ----------
function avgRanks(v) {
  const idx = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(v.length);
  for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; const m = (i + j) / 2 + 1; for (let k = i; k <= j; k++) r[idx[k][1]] = m; i = j + 1; }
  return r;
}
function pearson(a, b) {
  const n = a.length, ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n;
  let num = 0, da = 0, db = 0; for (let i = 0; i < n; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return num / Math.sqrt(da * db);
}
const spearman = (t, p) => pearson(avgRanks(t), avgRanks(p));
function mmrv(t, p) {
  const n = t.length; let s = 0;
  for (let i = 0; i < n; i++) { let w = 0; for (let j = 0; j < n; j++) if ((p[i] < p[j]) !== (t[i] < t[j])) w = Math.max(w, Math.abs(t[i] - t[j])); s += w; }
  return s / n;
}

// ---------- ranking sandbox ----------
function rankSandbox(pol) {
  const list = $("[data-rank]"), P = pol.policies;
  const byTrue = P.slice().sort((a, b) => b.true - a.true).map((p) => p.name);
  const byDream = P.slice().sort((a, b) => b.dream - a.dream).map((p) => p.name);
  let order = byTrue.slice();
  const get = (n) => P.find((p) => p.name === n);
  function score() {
    const t = order.map((n) => get(n).true);
    // neighbours with equal true scores get equal predicted scores, so physics' own order scores exactly 1
    const pred = []; order.forEach((n, i) => { pred.push(i > 0 && t[i] === t[i - 1] ? pred[i - 1] : -i); });
    $("[data-sp]").textContent = spearman(t, pred).toFixed(3);
    $("[data-mm]").textContent = mmrv(t, pred).toFixed(4);
  }
  function draw() {
    const pos = new Map([...list.children].map((li) => [li.dataset.n, li.getBoundingClientRect().top]));
    list.innerHTML = "";
    order.forEach((n, i) => {
      const p = get(n), li = document.createElement("li");
      li.dataset.n = n; li.tabIndex = 0;
      li.setAttribute("aria-label", `${i + 1}. ${p.label}, true score ${p.true.toFixed(2)}. Use arrow keys to move.`);
      const wrong = order.some((m, j) => (j < i) !== (get(m).true > p.true) && m !== n && get(m).true !== p.true);
      li.className = wrong ? "is-wrong" : "";
      li.innerHTML = `<span class="pos">${i + 1}</span><span>${p.label}</span><span class="bar"><i style="width:${p.true * 100}%"></i></span><span class="v">${p.true.toFixed(2)}</span>`;
      list.appendChild(li);
      const before = pos.get(n);
      if (before !== undefined && !matchMedia("(prefers-reduced-motion: reduce)").matches) {   // FLIP: glide to the new place
        const d = before - li.getBoundingClientRect().top;
        if (d) { li.style.transition = "none"; li.style.transform = `translateY(${d}px)`; requestAnimationFrame(() => { li.style.transition = ""; li.style.transform = ""; }); }
      }
    });
    score();
  }
  $$("[data-order]").forEach((b) => b.addEventListener("click", () => {
    order = (b.dataset.order === "dream" ? byDream : byTrue).slice();
    $$("[data-order]").forEach((x) => x.classList.toggle("is-on", x === b && b.dataset.order !== "reset"));
    if (b.dataset.order === "reset") $('[data-order="true"]').classList.add("is-on");
    draw();
  }));
  // drag to reorder (pointer), arrow keys (keyboard)
  let drag = null;
  list.addEventListener("pointerdown", (e) => {
    const li = e.target.closest("li"); if (!li) return;
    drag = { li, n: li.dataset.n, y0: e.clientY, h: li.getBoundingClientRect().height + 4 };
    li.classList.add("is-drag"); li.setPointerCapture(e.pointerId);
  });
  list.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dy = e.clientY - drag.y0; drag.li.style.transform = `translateY(${dy}px)`;
    const steps = Math.round(dy / drag.h);
    if (steps) {
      const i = order.indexOf(drag.n), j = clamp(i + steps, 0, order.length - 1);
      if (j !== i) { order.splice(i, 1); order.splice(j, 0, drag.n); drag.y0 += (j - i) * drag.h; draw(); drag.li = list.querySelector(`[data-n="${drag.n}"]`); drag.li.classList.add("is-drag"); drag.li.style.transform = `translateY(${e.clientY - drag.y0}px)`; }
    }
  });
  const end = () => { if (!drag) return; drag.li.classList.remove("is-drag"); drag.li.style.transform = ""; drag = null; $$("[data-order]").forEach((x) => x.classList.remove("is-on")); };
  list.addEventListener("pointerup", end); list.addEventListener("pointercancel", end);
  list.addEventListener("keydown", (e) => {
    const li = e.target.closest("li"); if (!li || !/Arrow(Up|Down)/.test(e.key)) return;
    e.preventDefault();
    const i = order.indexOf(li.dataset.n), j = clamp(i + (e.key === "ArrowUp" ? -1 : 1), 0, order.length - 1);
    order.splice(i, 1); order.splice(j, 0, li.dataset.n); draw(); list.querySelector(`[data-n="${li.dataset.n}"]`).focus();
  });
  draw();
  $("[data-rank-src]").textContent = "Scores: " + pol.source + ". Numbers here are computed in your browser from scores rounded to three decimals.";
}

// ---------- verdict matrix ----------
function matrix(ver) {
  const E = ver.episodes; let pp = 0, pf = 0, fp = 0, ff = 0;
  E.forEach(([g, w]) => { if (g && w) pp++; else if (g) pf++; else if (w) fp++; else ff++; });
  const n = E.length, po = (pp + ff) / n, pe = ((pp + pf) / n) * ((pp + fp) / n) + ((ff + fp) / n) * ((ff + pf) / n);
  const kappa = (po - pe) / (1 - pe);
  $("[data-cm]").innerHTML = `
    <span></span><span class="h">world model: pass</span><span class="h">world model: fail</span>
    <span class="h vh">physics: pass</span><div class="ok"><b>${pp}</b><span class="small">both pass</span></div><div class="bad"><b>${pf}</b><span class="small">false fail</span></div>
    <span class="h vh">physics: fail</span><div class="bad"><b>${fp}</b><span class="small">false pass</span></div><div class="ok"><b>${ff}</b><span class="small">both fail</span></div>`;
  $("[data-cm]").insertAdjacentHTML("afterend", `<div class="stats cm-kappa"><div class="stat"><b class="num">${po.toFixed(2)}</b><span>raw agreement (chance alone: ${pe.toFixed(2)})</span></div><div class="stat"><b class="num">${kappa.toFixed(2)}</b><span>Cohen's kappa for this policy's ${n} episodes</span></div></div>`);
  $("[data-cm-src]").textContent = "Source: " + ver.source + `. Over all 800 episodes of the file kappa is ${ver.kappa_all_episodes} (development start states); on the 80 locked test start states the three headline seeds give 0.18 to 0.28.`;
}

// ---------- the two tables ----------
function steps(section, onChange) {
  const arts = $$(".how__step", section);
  let tick = false;
  const read = () => {
    tick = false;
    const line = innerHeight * (matchMedia("(max-width: 60em)").matches ? 0.7 : 0.5);
    let s = 0;
    arts.forEach((a, i) => { const r = a.getBoundingClientRect(); if (r.top <= line) s = i + clamp((line - r.top) / r.height); });
    arts.forEach((a, i) => a.classList.toggle("is-on", Math.floor(Math.min(s, arts.length - 0.001)) === i));
    onChange(s);
  };
  addEventListener("scroll", () => { if (!tick) { tick = true; requestAnimationFrame(read); } }, { passive: true });
  addEventListener("resize", read); read();
}

function stage(section, task, two) {
  const canvas = $(".how__canvas", section);
  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene(), L = lights(scene);
  const left = taskScene(task), right = taskScene(task, { dreamObject: true });
  const gap = left.size * 2.25;
  const gl = new THREE.Group(), gr = new THREE.Group();
  gl.add(left.root); gr.add(right.root); gl.position.x = -gap / 2; gr.position.x = gap / 2; scene.add(gl, gr);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 20);
  const recolor = () => { const p = palette(); left.colors(p); right.colors(p); L.theme(p); };
  recolor(); document.addEventListener("modo:theme", recolor);
  const z = (sc, role) => sc.bodyOf(role)?.position.z || 0;
  const zo = z(left, "object"), za = z(left, "actor");
  const N = two.frames.length, R = { t: $('[data-r="t"]'), p: $('[data-r="p"]'), d: $('[data-r="d"]') };
  let s = 0, raf = 0, last = performance.now(), time = 0;
  const setYaw = (o, yaw) => o.quaternion.set(0, 0, Math.sin(yaw / 2), Math.cos(yaw / 2));
  function apply() {
    const t = s < 1 ? 0 : s < 2 ? smooth(s - 1) * 0.08 * (N - 1) : s < 3 ? (0.08 + 0.92 * smooth((s - 2) / 0.9)) * (N - 1) : N - 1;
    const i0 = Math.floor(t), i1 = Math.min(N - 1, i0 + 1), u = t - i0, f = two.frames[i0].map((v, k) => v + (two.frames[i1][k] - v) * u);
    const lo = left.bodyOf("object"), ro = right.bodyOf("object"), la = left.bodyOf("actor"), ra = right.bodyOf("actor");
    lo.position.set(f[2], f[3], zo); setYaw(lo, f[4]); ro.position.set(f[5], f[6], zo); setYaw(ro, f[7]);
    la.position.set(f[0], f[1], za); ra.position.set(f[0], f[1], za);
    right.dream.uniforms.uTime.value = time;
    right.dream.uniforms.uErr.value = clamp(Math.hypot(f[2] - f[5], f[3] - f[6]) * 100 / 8, 0, 1.5);
    R.t.textContent = `t = ${(t * two.dt).toFixed(2)} s`;
    R.p.textContent = s >= 3 ? `physics: coverage ${two.physics_final_coverage.toFixed(2)}` : "";
    R.d.textContent = s >= 3 ? `world model: coverage ${two.dream_final_coverage.toFixed(2)}` : "";
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    time += Math.min(0.1, (now - last) / 1000); last = now;
    const r = canvas.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false);
    const aspect = r.width / r.height, dist = gap * Math.max(2.2, 3.9 / Math.min(aspect, 1.9));
    cam.aspect = aspect; cam.fov = 30; cam.updateProjectionMatrix();
    cam.position.set(0, dist * 0.78, dist * 0.82); cam.lookAt(0, 0, 0.03);
    apply(); renderer.render(scene, cam);
  }
  raf = requestAnimationFrame(frame);
  document.addEventListener("visibilitychange", () => { cancelAnimationFrame(raf); if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } });
  return { update: (v) => { s = v; } };
}

async function boot() {
  const section = $("[data-how]");
  const [two, pol, ver] = await Promise.all([data("home_two_runs.json"), data("home_policies.json"), data("home_verdicts.json")]);
  rankSandbox(pol); matrix(ver);
  $("[data-src]", section).textContent = "Source: " + two.source;
  if (!canAnimate3D()) { section.classList.add("is-static"); return; }
  const task = (await data("tasks.json")).tasks.find((t) => t.id === "ModoPushT-v0");
  const st = stage(section, task, two);
  steps(section, (s) => st.update(s));
}
boot();
