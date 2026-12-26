// Copyright 2026 Priyanshu Yadav
// SPDX-License-Identifier: Apache-2.0
//
// Home page. Static essay first: numbers, bars and tiles are filled from the data files. Then, unless
// motion is reduced, WebGL2 is missing or Save-Data is on, three.js loads after first paint and one fixed
// canvas plays the story; the scene is a pure function of the scroll position.

import { $, $$, data, terminal } from "./core.js";
import { canAnimate3D } from "./three-kit.js";

const root = $("[data-modo-home]");

function finalGap(two) { const f = two.frames[two.frames.length - 1]; return Math.hypot(f[2] - f[5], f[3] - f[6]) * 100; }

function bind(d) {
  const val = {
    "two.final_gap": finalGap(d.two).toFixed(1),
    "two.physics_final_coverage": d.two.physics_final_coverage.toFixed(2),
    "two.dream_final_coverage": d.two.dream_final_coverage.toFixed(2),
    "two.median_gap": d.two.median_final_gap_cm.toFixed(1),
    "pol.spearman": d.pol.spearman.toFixed(3), "pol.mmrv": d.pol.mmrv.toFixed(4), "pol.n_swaps": String(d.pol.swapped_pairs.length),
    "ver.agree": d.ver.policy_agreement.toFixed(2), "ver.ff": Math.round(d.ver.policy_false_fail_rate * 100) + "%",
  };
  $$("[data-bind]").forEach((e) => { const v = val[e.dataset.bind]; if (v !== undefined) e.textContent = v; });
  const src = { two: d.two.source, pol: d.pol.source, ver: d.ver.source };
  $$("[data-src]").forEach((e) => { if (src[e.dataset.src]) e.textContent = "Source: " + src[e.dataset.src]; });
}

function bars(host, pol) {
  const swap = new Set(pol.swapped_pairs.flat());
  host.innerHTML = pol.policies.slice().sort((a, b) => a.true_rank - b.true_rank).map((p) => `
    <div class="mh-bar${swap.has(p.name) ? " is-swap" : ""}" role="img" aria-label="${p.label}: physics ${p.true.toFixed(3)}, world model ${p.dream.toFixed(3)}">
      <span class="mh-bar__name">${p.label}</span>
      <span class="mh-bar__track"><i class="p" style="width:${p.true * 100}%"></i><i class="d" style="width:${p.dream * 100}%"></i></span>
      <span class="mh-bar__num">${p.true.toFixed(2)} / ${p.dream.toFixed(2)}</span></div>`).join("") +
    `<div class="mh-bars__key"><span><i class="p"></i>physics (true)</span><span><i class="d"></i>world model (imagined)</span><span>final coverage, mean of 80 start states</span></div>`;
}

function tiles(host, ver) {
  const cls = ([g, w]) => (g && w ? "is-pass" : !g && !w ? "is-fail" : g ? "is-ff" : "is-fp");
  host.innerHTML = ver.episodes.map((e, i) => `<i class="${cls(e)}" title="start state ${i + 1}: physics ${e[0] ? "pass" : "fail"}, world model ${e[1] ? "pass" : "fail"}"></i>`).join("");
}

function rail(chapters) {
  const ol = $("[data-rail]");
  ol.innerHTML = chapters.map((c) => `<li><a href="#${c.id}"><span>${c.dataset.title}</span></a></li>`).join("");
  return $$("a", ol);
}

function director(chapters, links, onChange) {
  let ticking = false;
  const mobile = matchMedia("(max-width: 59.9375em)");
  function read() {
    ticking = false;
    const line = innerHeight * (mobile.matches ? 0.72 : 0.5);
    let s = 0;
    chapters.forEach((c, i) => { const r = c.getBoundingClientRect(); if (r.top <= line) s = i + Math.min(1, Math.max(0, (line - r.top) / Math.max(1, r.height))); });
    links.forEach((a, i) => a.setAttribute("aria-current", String(i === Math.min(chapters.length - 1, Math.floor(s)))));
    onChange(s);
  }
  const req = () => { if (!ticking) { ticking = true; requestAnimationFrame(read); } };
  addEventListener("scroll", req, { passive: true }); addEventListener("resize", req);
  read();
}

async function boot() {
  const chapters = $$(".mh-ch");
  const links = rail(chapters);
  let d;
  try {
    const [two, pol, ver, out] = await Promise.all([data("home_two_runs.json"), data("home_policies.json"), data("home_verdicts.json"), data("modo_eval_kit.txt")]);
    d = { two, pol, ver };
    terminal($("[data-term]"), out);
  } catch (e) { console.warn("modo: data not loaded", e); director(chapters, links, () => {}); return; }
  bind(d); bars($("[data-bars]"), d.pol); tiles($("[data-tiles]"), d.ver);
  if (!canAnimate3D()) { root.dataset.mode = "static"; director(chapters, links, () => {}); return; }
  await new Promise((r) => (document.readyState === "complete" ? r() : addEventListener("load", r, { once: true })));
  try {
    const { createStage } = await import("./home-stage.js");
    const hud = { root: $(".mh-hud"), time: $('[data-hud="time"]'), bar: $('[data-hud="bar"]'), gap: $('[data-hud="gap"]'), tip: $('[data-hud="tip"]') };
    root.classList.add("is-3d"); root.dataset.mode = "3d";
    const stage = createStage($(".mh-canvas"), d, { hud });
    director(chapters, links, (s) => stage.update(s));
    stage.start();
    // on phones the stage is a fixed panel on top: hide it once the footer is in view
    const foot = $(".foot");
    if (foot) new IntersectionObserver((es) => root.classList.toggle("is-past", es[0].isIntersecting), { rootMargin: "0px 0px -40% 0px" }).observe(foot);
    document.addEventListener("visibilitychange", () => (document.hidden ? stage.stop() : stage.start()));
    window.__modoHome = stage;
  } catch (e) {
    console.warn("modo: 3D stage failed, staying static", e);
    root.classList.remove("is-3d"); root.dataset.mode = "static"; director(chapters, links, () => {});
  }
}
boot();
