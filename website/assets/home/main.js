// Copyright 2026 Priyanshu Yadav
// SPDX-License-Identifier: Apache-2.0
//
// Home page boot. Loaded on every page (as a small module); does nothing unless the page has
// [data-modo-home]. Material's instant navigation swaps pages without a reload, so it runs on every
// document$ event and disposes the 3D stage when the reader leaves the home page.
//
// Order of checks: reduced motion, no WebGL2, Save-Data -> static essay (text, stills, the HTML
// bars and tiles). Otherwise three.js is imported after first paint and one fixed canvas plays the story.

let current = null;
let webgl2 = null;

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function staticReason() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return "reduced-motion";
  if (navigator.connection && navigator.connection.saveData) return "save-data";
  if (webgl2 === null) {
    // tested once per visit; the test context is released at once so it never counts against the browser's limit
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      webgl2 = !!gl;
      if (gl) { const x = gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); }
    } catch (e) { webgl2 = false; }
  }
  return webgl2 ? null : "no-webgl2";
}

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + " " + r.status);
  return r.json();
}

function finalGap(two) {
  const f = two.frames[two.frames.length - 1];
  return Math.hypot(f[2] - f[5], f[3] - f[6]) * 100;
}

// Numbers on the page come from the data files (the Markdown holds the same values for no-JS readers).
function bind(root, data) {
  const val = {
    "two.final_gap": finalGap(data.two).toFixed(1),
    "two.physics_final_coverage": data.two.physics_final_coverage.toFixed(2),
    "two.dream_final_coverage": data.two.dream_final_coverage.toFixed(2),
    "pol.spearman": data.pol.spearman.toFixed(3),
    "pol.mmrv": data.pol.mmrv.toFixed(4),
    "pol.n_swaps": String(data.pol.swapped_pairs.length),
  };
  $$("[data-bind]", root).forEach((e) => { const v = val[e.dataset.bind]; if (v !== undefined) e.textContent = v; });
  const src = { "two.source": data.two.source, "pol.source": data.pol.source, "ver.source": data.ver.source };
  $$("[data-bind-text]", root).forEach((e) => { const v = src[e.dataset.bindText]; if (v) e.textContent = "Source: " + v; });
}

function bars(host, pol) {
  if (!host || host.dataset.ready) return;
  host.dataset.ready = "1";
  const swap = new Set(pol.swapped_pairs.flat());
  const rows = pol.policies.slice().sort((a, b) => a.true_rank - b.true_rank);
  host.innerHTML = rows.map((p) => `
    <div class="mh-bar${swap.has(p.name) ? " is-swap" : ""}" role="img" aria-label="${p.label}: physics ${p.true.toFixed(3)}, world model ${p.dream.toFixed(3)}">
      <span class="mh-bar__name">${p.label}</span>
      <span class="mh-bar__track"><i class="p" style="width:${p.true * 100}%"></i><i class="d" style="width:${p.dream * 100}%"></i></span>
      <span class="mh-bar__num">${p.true.toFixed(2)} / ${p.dream.toFixed(2)}</span>
    </div>`).join("") +
    `<div class="mh-bars__key"><span><i class="p"></i>physics (true)</span><span><i class="d"></i>world model (imagined)</span><span>final coverage, mean of 80 start states</span></div>`;
}

function tiles(host, ver) {
  if (!host || host.dataset.ready) return;
  host.dataset.ready = "1";
  const cls = ([g, w]) => (g && w ? "is-pass" : !g && !w ? "is-fail" : g ? "is-ff" : "is-fp");
  host.innerHTML = ver.episodes.map((e, i) => `<i class="${cls(e)}" title="start state ${i + 1}: physics ${e[0] ? "pass" : "fail"}, world model ${e[1] ? "pass" : "fail"}"></i>`).join("");
}

function rail(root) {
  const ol = $("[data-rail]", root);
  const chapters = $$(".mh-ch", root);
  if (ol && !ol.children.length) {
    ol.innerHTML = chapters.map((c) => `<li><a href="#${c.id}"><span>${c.dataset.title || c.id}</span></a></li>`).join("");
  }
  return chapters;
}

// Terminal: colour the real output; type it once when it comes into view (reduced motion: final state).
function terminal(root, animate) {
  const out = $("[data-term-out]", root);
  if (!out || out.dataset.ready) return;
  out.dataset.ready = "1";
  const lines = out.textContent.replace(/^\n+|\n+$/g, "").split("\n");
  const esc = (t) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  const fmt = (l) => {
    let h = esc(l);
    if (/wrong order|swapped|out of order|\svs\s/i.test(l)) h = `<span class="bad">${h}</span>`;
    else if (/^(spearman|mmrv|mean gap|kendall|kappa|core)/i.test(l.trim())) h = `<span class="ok">${h}</span>`;
    else if (/^\s*(fetching|checking)/i.test(l)) h = `<span class="dim">${h}</span>`;
    return h;
  };
  const full = lines.map(fmt).join("\n");
  if (!animate) { out.innerHTML = full; return; }
  out.innerHTML = '<span class="mh-term__caret"></span>';
  const io = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect();
    let i = 0;
    const tick = () => {
      if (!document.body.contains(out)) return;
      i++;
      out.innerHTML = lines.slice(0, i).map(fmt).join("\n") + (i < lines.length ? '\n<span class="mh-term__caret"></span>' : "");
      if (i < lines.length) setTimeout(tick, /^\S/.test(lines[i] || "") ? 120 : 45);
    };
    tick();
  }, { threshold: 0.35 });
  io.observe(out);
}

// Scroll director: the story position s = index of the chapter under the reading line + progress.
function director(chapters, onChange) {
  let ticking = false;
  const links = $$(".mh-rail a");
  function read() {
    ticking = false;
    const line = innerHeight * (matchMedia("(max-width: 59.9375em)").matches ? 0.72 : 0.5);
    let s = 0;
    for (let i = 0; i < chapters.length; i++) {
      const r = chapters[i].getBoundingClientRect();
      if (r.top <= line) s = i + Math.min(1, Math.max(0, (line - r.top) / Math.max(1, r.height)));
    }
    links.forEach((a, i) => a.setAttribute("aria-current", String(i === Math.min(chapters.length - 1, Math.floor(s)))));
    onChange(s);
  }
  const req = () => { if (!ticking) { ticking = true; requestAnimationFrame(read); } };
  addEventListener("scroll", req, { passive: true });
  addEventListener("resize", req);
  read();
  return () => { removeEventListener("scroll", req); removeEventListener("resize", req); };
}

async function boot(root) {
  const reason = staticReason();
  root.dataset.mode = reason ? "static:" + reason : "3d";
  const chapters = rail(root);
  let data;
  try {
    const [two, pol, ver] = await Promise.all([getJSON(root.dataset.twoRuns), getJSON(root.dataset.policies), getJSON(root.dataset.verdicts)]);
    data = { two, pol, ver };
  } catch (e) {
    console.warn("modo home: data not loaded, staying static", e);
    return { dispose() {} };
  }
  bind(root, data);
  bars($("[data-bars]", root), data.pol);
  tiles($("[data-tiles]", root), data.ver);
  terminal(root, !reason);
  if (reason) {
    const stop = director(chapters, () => {});
    return { dispose: stop };
  }
  // after first paint: load three.js and the stage
  await new Promise((r) => (document.readyState === "complete" ? r() : addEventListener("load", r, { once: true })));
  let stage;
  try {
    const { createStage } = await import("./stage.js");
    const canvas = $(".mh-canvas", root);
    const hud = { root: $(".mh-hud", root), time: $('[data-hud="time"]', root), bar: $('[data-hud="bar"]', root), gap: $('[data-hud="gap"]', root), tip: $('[data-hud="tip"]', root) };
    root.classList.add("is-3d");
    stage = createStage(canvas, data, { hud });
  } catch (e) {
    console.warn("modo home: 3D stage failed, staying static", e);
    root.classList.remove("is-3d");
    root.dataset.mode = "static:error";
    return { dispose() {} };
  }
  const stop = director(chapters, (s) => stage.update(s));
  stage.start();
  const vis = () => (document.hidden ? stage.stop() : stage.start());
  document.addEventListener("visibilitychange", vis);
  window.__modoHome = stage; // for the QA test (one WebGL context after many navigations)
  return {
    dispose() { stop(); document.removeEventListener("visibilitychange", vis); stage.dispose(); if (window.__modoHome === stage) delete window.__modoHome; },
  };
}

function onPage() {
  const root = document.querySelector("[data-modo-home]");
  if (current && (!root || current.root !== root)) { current.ctl.then((c) => c.dispose()); current = null; }
  if (root && !current) current = { root, ctl: boot(root) };
}

if (window.document$ && window.document$.subscribe) window.document$.subscribe(onPage);
else if (document.readyState !== "loading") onPage();
else document.addEventListener("DOMContentLoaded", onPage);
