// Copyright 2026 Priyanshu Yadav
// SPDX-License-Identifier: Apache-2.0
//
// Shared by every hand-built page: theme (in step with the docs' palette switch), nav, copy buttons,
// reveal on scroll, a tooltip, data loading and the typed terminal.

const SCOPE = new URL(document.querySelector('link[rel="modo-root"]')?.href || "./", location.href).pathname;
const PALETTE_KEY = SCOPE + ".__palette";   // the key MkDocs Material uses, so docs and pages share one choice

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const root = () => new URL(document.querySelector('link[rel="modo-root"]')?.href || "./", location.href).href;

export function isDark() { return document.documentElement.dataset.theme === "dark"; }
function storedTheme() {
  try { const p = JSON.parse(localStorage.getItem(PALETTE_KEY) || "null"); if (p && p.color) return p.color.scheme === "slate" ? "dark" : "light"; } catch (e) {}
  return null;
}
export function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  document.dispatchEvent(new CustomEvent("modo:theme", { detail: t }));
}
function saveTheme(t) {
  try {
    localStorage.setItem(PALETTE_KEY, JSON.stringify({ index: t === "dark" ? 1 : 0,
      color: { media: t === "dark" ? "(prefers-color-scheme: dark)" : "(prefers-color-scheme: light)", scheme: t === "dark" ? "slate" : "default", primary: "custom", accent: "custom" } }));
  } catch (e) {}
}
// set before first paint by the inline snippet in each page; here we keep it in step
applyTheme(storedTheme() || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));

export function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

let tipEl;
export function tip(html, x, y) {
  if (!tipEl) { tipEl = document.createElement("div"); tipEl.className = "tip"; tipEl.setAttribute("role", "status"); document.body.appendChild(tipEl); }
  if (!html) { tipEl.classList.remove("is-on"); return; }
  tipEl.innerHTML = html; tipEl.style.left = x + "px"; tipEl.style.top = y + "px"; tipEl.classList.add("is-on");
}

export async function data(name) {
  const r = await fetch(new URL("data/" + name, root()));
  if (!r.ok) throw new Error(name + " " + r.status);
  return name.endsWith(".json") ? r.json() : r.text();
}

export function toast(msg) {
  let t = $(".toast");
  if (!t) { t = document.createElement("div"); t.className = "tip toast"; t.style.cssText = "left:50%;top:auto;bottom:1.4rem;transform:translateX(-50%)"; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add("is-on"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("is-on"), 1600);
}

function copyButtons() {
  $$("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); toast("Copied ✓"); } catch (e) { toast("Select and copy the text"); }
  }));
}

function nav() {
  const n = $(".nav");
  if (!n) return;
  const solid = () => n.classList.toggle("is-solid", scrollY > 24 || n.classList.contains("is-open"));
  addEventListener("scroll", solid, { passive: true }); solid();
  $(".nav__menu", n)?.addEventListener("click", (e) => {
    const open = n.classList.toggle("is-open"); e.currentTarget.setAttribute("aria-expanded", String(open)); solid();
  });
  $("[data-theme-toggle]", n)?.addEventListener("click", () => { const t = isDark() ? "light" : "dark"; applyTheme(t); saveTheme(t); });
  const here = location.pathname.replace(/index\.html$/, "");
  $$(".nav__links a", n).forEach((a) => { const p = new URL(a.href).pathname; if (p !== SCOPE && here.startsWith(p)) a.setAttribute("aria-current", "page"); });
}

function reveal() {
  if (reducedMotion()) return;
  document.documentElement.classList.add("motion");
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); } }), { threshold: 0.15, rootMargin: "0px 0px -8% 0px" });
  $$(".reveal").forEach((el) => io.observe(el));
}

// Real command output, coloured; typed once when it comes into view (reduced motion: shown at once).
export function terminal(pre, text) {
  const lines = text.replace(/^\n+|\n+$/g, "").split("\n");
  const esc = (t) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  const fmt = (l) => {
    const h = esc(l);
    if (/out of order|\svs\s/i.test(l)) return `<span class="bad">${h}</span>`;
    if (/^(spearman|core pool|95% interval|episode verdicts)/i.test(l.trim())) return `<span class="ok">${h}</span>`;
    if (/^(checking|done in|the quick track)/i.test(l.trim())) return `<span class="dim">${h}</span>`;
    return h;
  };
  if (reducedMotion()) { pre.innerHTML = lines.map(fmt).join("\n"); return; }
  pre.innerHTML = '<span class="caret"></span>';
  const io = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect();
    let i = 0;
    const tick = () => {
      i++;
      pre.innerHTML = lines.slice(0, i).map(fmt).join("\n") + (i < lines.length ? '\n<span class="caret"></span>' : "");
      if (i < lines.length) setTimeout(tick, lines[i] && /^\S/.test(lines[i]) ? 110 : 40);
    };
    tick();
  }, { threshold: 0.3 });
  io.observe(pre);
}

nav(); copyButtons(); reveal();
