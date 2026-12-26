// Copyright 2026 Priyanshu Yadav
// SPDX-License-Identifier: Apache-2.0
//
// Tasks gallery. Every card is a viewport of ONE fixed WebGL canvas (scissor rendering), so a dozen
// scenes cost one context. A card plays its expert episode while pointed at (on touch screens: the card
// nearest the middle of the screen); otherwise it rests on the start state. Without WebGL or with
// reduced motion each card shows a top-down drawing of the same geometry.

import { $, $$, data } from "./core.js";
import { THREE, palette, canAnimate3D, makeRenderer, lights, taskScene, clamp } from "./three-kit.js";

const grid = $("[data-grid]");
const TOUCH = matchMedia("(pointer: coarse)").matches;
const NAMES = { ModoPushT: "Push-T", ModoPushL: "Push-L", ModoPushTPosts: "Push-T with posts", ModoPushTContact: "Push-T, contact-rich",
  ModoArmPushT: "Arm Push-T", ModoPushShape: "Push any shape", ModoInsert: "Peg insertion", ModoPushTwo: "Push two Ts",
  ModoPushU: "Push-U", ModoPushTGoal: "Push-T, random goal", ModoPickPlace: "Pick and place" };
const code = (t) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])).replace(/`([^`]+)`/g, "<code>$1</code>");
const nice = (id) => NAMES[id.replace(/-v\d+$/, "")] || id;

// ---------- top-down SVG (fallback, and the poster before 3D starts) ----------
function topView(svg, task) {
  const ns = "http://www.w3.org/2000/svg";
  const table = task.geoms.find((g) => /table/.test(g.name)) || { s: [0.4, 0.4] };
  const S = Math.max(table.s[0], table.s[1]) * 1.08;
  svg.setAttribute("viewBox", `${-S} ${-S} ${2 * S} ${2 * S}`);
  svg.innerHTML = "";
  const pose = (b) => (b === 0 ? [0, 0, 0, 1, 0, 0, 0] : task.moving.includes(b) ? task.frames[0][task.moving.indexOf(b)] : task.static[b] || [0, 0, 0, 1, 0, 0, 0]);
  const yaw = (q) => Math.atan2(2 * (q[3] * q[6] + q[4] * q[5]), 1 - 2 * (q[5] * q[5] + q[6] * q[6])) * 180 / Math.PI;
  task.geoms.slice().sort((a, b) => (a.role === "goal" ? -1 : 0) - (b.role === "goal" ? -1 : 0)).forEach((g) => {
    if (/table/.test(g.name) || g.t === "mesh") return;
    const p = pose(g.b), a = yaw(p), lx = g.p[0], ly = g.p[1];
    const gy = yaw([0, 0, 0, ...g.q]);
    const grp = document.createElementNS(ns, "g");
    grp.setAttribute("transform", `translate(${p[0]} ${-p[1]}) rotate(${-a}) translate(${lx} ${-ly}) rotate(${-gy})`);
    let el;
    if (g.t === "box") { el = document.createElementNS(ns, "rect"); el.setAttribute("x", -g.s[0]); el.setAttribute("y", -g.s[1]); el.setAttribute("width", 2 * g.s[0]); el.setAttribute("height", 2 * g.s[1]); }
    else { el = document.createElementNS(ns, "circle"); el.setAttribute("r", g.s[0]); }
    const fill = { goal: "none", object: "var(--pine)", actor: "var(--ink)", static: "color-mix(in srgb, var(--ink) 30%, transparent)" }[g.role];
    el.setAttribute("fill", fill);
    if (g.role === "goal") { el.setAttribute("stroke", "var(--ochre)"); el.setAttribute("stroke-width", S * 0.008); el.setAttribute("fill", "color-mix(in srgb, var(--ochre) 15%, transparent)"); }
    grp.appendChild(el); svg.appendChild(grp);
  });
}

function card(task, i) {
  const b = document.createElement("button");
  b.className = "gal-card reveal"; b.type = "button"; b.dataset.i = i;
  b.setAttribute("aria-label", `${nice(task.id)}: ${task.goal}. Open the replay.`);
  b.innerHTML = `<div class="gal-view"><svg class="gal-svg" aria-hidden="true"></svg><span class="gal-play">▶ expert replay</span><i class="gal-bar"></i></div>
    <div class="gal-meta"><span class="gal-id">${nice(task.id)}</span>${task.experimental ? '<span class="tag tag--lav">experimental</span>' : `<span class="tag">${task.action} action numbers</span>`}</div>
    <p class="gal-goal">${code(task.goal)}</p><span class="small" style="font-family:var(--mono)">${task.id}</span>`;
  topView($(".gal-svg", b), task);
  return b;
}

function cameraFor(sc, cam, aspect, zoom = 1) {
  const s = sc.size * zoom * 1.22 * (aspect < 1 ? 1.35 : 1);
  cam.position.set(s * 0.95, s * 1.75, s * 1.95); cam.lookAt(0, 0, s * 0.05);
  cam.aspect = aspect; cam.updateProjectionMatrix();
}

function makeView(task) {
  const scene = new THREE.Scene();
  const L = lights(scene, { mobile: TOUCH });
  const sc = taskScene(task);
  scene.add(sc.root);
  const cam = new THREE.PerspectiveCamera(30, 4 / 3, 0.01, 20);
  return { scene, L, sc, cam, t: 0, playing: false, task };
}

async function boot() {
  let tasks;
  try { tasks = (await data("tasks.json")).tasks; } catch (e) { grid.textContent = "The task data could not be loaded."; return; }
  $("[data-count]").textContent = `${tasks.length} tasks · scripted experts replayed in MuJoCo ${tasks[0].source.match(/MuJoCo ([\d.]+)/)?.[1] || ""}`;
  const cards = tasks.map((t, i) => { const c = card(t, i); grid.appendChild(c); return c; });
  // reveal hook from core.js runs before cards exist; mark them in
  cards.forEach((c) => c.classList.add("is-in"));
  const dlg = dialog(tasks);
  cards.forEach((c, i) => c.addEventListener("click", () => dlg.open(i)));
  if (!canAnimate3D()) return;

  const canvas = $(".gal-canvas");
  const renderer = makeRenderer(canvas);
  renderer.setScissorTest(true);
  document.body.classList.add("is-3d");
  const views = tasks.map(makeView);
  let P = palette();
  const recolor = () => { P = palette(); views.forEach((v) => { v.sc.colors(P); v.L.theme(P); }); };
  let dirty = true;
  recolor(); document.addEventListener("modo:theme", () => { recolor(); dirty = true; });
  addEventListener("scroll", () => { dirty = true; }, { passive: true });

  let hover = -1;
  cards.forEach((c, i) => {
    c.addEventListener("pointerenter", () => { hover = i; });
    c.addEventListener("pointerleave", () => { if (hover === i) hover = -1; });
    c.addEventListener("focus", () => { hover = i; });
    c.addEventListener("blur", () => { if (hover === i) hover = -1; });
  });
  function resize() { renderer.setSize(innerWidth, innerHeight, false); dirty = true; }
  addEventListener("resize", resize); resize();

  let last = performance.now(), raf = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (dlg.isOpen()) { dirty = true; return; }
    let active = hover;
    if (TOUCH) {   // on touch screens: the card nearest the middle of the screen plays
      let best = 1e9; cards.forEach((c, i) => { const r = c.getBoundingClientRect(); const d = Math.abs(r.top + r.height / 2 - innerHeight / 2); if (d < best && r.bottom > 0 && r.top < innerHeight) { best = d; active = i; } });
    }
    // render only when something moves: a playing or rewinding card, a scroll, a resize or a theme change
    if (!dirty && active < 0 && !views.some((v) => v.t > 0)) return;
    dirty = false;
    renderer.setClearColor(0x000000, 0); renderer.setScissor(0, 0, innerWidth, innerHeight); renderer.clear();
    cards.forEach((c, i) => {
      const v = views[i], el = $(".gal-view", c), r = el.getBoundingClientRect();
      const on = i === active;
      c.classList.toggle("is-playing", on);
      if (on) { v.t += dt * v.task.fps; if (v.t > v.sc.n - 1 + v.task.fps * 1.2) v.t = 0; }
      else if (v.t > 0) v.t = Math.max(0, v.t - dt * v.task.fps * 4);   // rewind to the start
      $(".gal-bar", c).style.width = (clamp(v.t / (v.sc.n - 1)) * 100) + "%";
      if (r.bottom < 0 || r.top > innerHeight) return;
      v.sc.frame(Math.min(v.t, v.sc.n - 1));
      const y = innerHeight - r.bottom;
      renderer.setViewport(r.left, y, r.width, r.height); renderer.setScissor(r.left, y, r.width, r.height);
      cameraFor(v.sc, v.cam, r.width / r.height);
      renderer.render(v.scene, v.cam);
    });
  }
  raf = requestAnimationFrame(frame);
  document.addEventListener("visibilitychange", () => { cancelAnimationFrame(raf); if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } });
}

// ---------- detail dialog: one big view with a scrubber, its own renderer while open ----------
function dialog(tasks) {
  const d = $("[data-dialog]"), svg = $("[data-dialog-svg]");
  let canvas = $("[data-dialog-canvas]");
  const scrub = $("[data-scrub]"), play = $("[data-play]"), time = $("[data-time]");
  let st = null, playing = true, t = 0, raf = 0, task = null;
  function close() { d.close(); }
  d.addEventListener("close", () => {
    cancelAnimationFrame(raf);
    if (st) {
      st.v.sc.dispose(); st.renderer.dispose(); st.renderer.forceContextLoss(); st = null;
      // a canvas whose context was lost cannot get a new one: give the next task a fresh canvas
      const fresh = canvas.cloneNode(false); canvas.replaceWith(fresh); canvas = fresh;
    }
  });
  $("[data-close]", d).addEventListener("click", close);
  d.addEventListener("click", (e) => { if (e.target === d) close(); });
  play.addEventListener("click", () => { playing = !playing; play.textContent = playing ? "Pause" : "Play"; });
  scrub.addEventListener("input", () => { playing = false; play.textContent = "Play"; t = +scrub.value * (task.frames.length - 1); });
  function open(i) {
    task = tasks[i]; t = 0; playing = !matchMedia("(prefers-reduced-motion: reduce)").matches; play.textContent = playing ? "Pause" : "Play";
    $("[data-d-id]", d).textContent = task.id + (task.experimental ? " · experimental" : "");
    $("[data-d-goal]", d).innerHTML = code(task.goal);
    $("[data-d-meta]", d).textContent = `${task.action} action numbers · expert ${task.success ? "solves it" : "does not solve it"} in ${task.steps} steps`;
    $("[data-d-code]", d).innerHTML = `<span class="k">import</span> gymnasium <span class="k">as</span> gym, modo_sim\nenv = gym.make(<span class="s">"${task.id}"</span>)\nobs, info = env.reset(seed=<span class="s">${task.seed}</span>)`;
    $("[data-d-src]", d).textContent = "Source: " + task.source;
    topView(svg, task);
    d.showModal();
    svg.style.visibility = "";
    if (!canAnimate3D()) return;
    svg.style.visibility = "hidden";
    const renderer = makeRenderer(canvas);
    const v = makeView(task); v.sc.colors(palette()); v.L.theme(palette());
    st = { renderer, v };
    let last = performance.now();
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      const n = task.frames.length;
      if (playing) { t += dt * task.fps; if (t > n - 1 + task.fps) t = 0; }
      const tt = Math.min(t, n - 1);
      scrub.value = String(tt / (n - 1)); time.textContent = (tt / task.fps).toFixed(2) + " s";
      const r = canvas.getBoundingClientRect();
      renderer.setSize(r.width, r.height, false);
      v.sc.frame(tt); cameraFor(v.sc, v.cam, r.width / r.height, 0.85);
      v.cam.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(now / 4000) * 0.15);
      v.cam.lookAt(0, 0, 0);
      renderer.render(v.scene, v.cam);
    };
    raf = requestAnimationFrame(loop);
  }
  return { open, isOpen: () => d.open };
}

boot();
