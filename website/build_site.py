# Copyright 2026 Priyanshu Yadav
# SPDX-License-Identifier: Apache-2.0
"""Assemble the hand-built pages of the Modo website (home, gallery, how it works, findings).

Each file in web/pages/ starts with a JSON comment (title, description, path, script) and holds the
page's <main>; this script wraps it in the shared head, nav and footer and writes it, with web/assets,
site/data and the icons, into the output folder. The docs (MkDocs) are built into the same folder
first, so these pages sit next to every existing docs URL.

    python website/build_site.py --out modo-sim/website/site
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import shutil

HERE = Path(__file__).resolve().parent
SITE_URL = "https://clickpclick.github.io/modo-website/"

NAV = [("How it works", "how-it-works/"), ("Tasks", "gallery/"), ("Findings", "findings/"),
       ("Docs", "start/"), ("Leaderboard", "benchmark/leaderboard/")]

LOGO = ('<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M10 7h16v5h-5.5v12h-5V12H10z" fill="var(--lav)" fill-opacity=".55"/>'
        '<path d="M6 9h16v5h-5.5v12h-5V14H6z" fill="var(--pine)"/></svg>')
ICON = {
    "github": '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38v-1.34c-2.23.49-2.7-1.07-2.7-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.05-.49.05-.49.8.06 1.23.83 1.23.83.72 1.22 1.87.87 2.33.66.07-.52.28-.87.5-1.07-1.78-.2-3.65-.89-3.65-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.28.82 2.15 0 3.07-1.87 3.75-3.66 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 8 0Z"/></svg>',
    "theme": '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" d="M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9Z"/></svg>',
    "menu": '<svg viewBox="0 0 24 24" aria-hidden="true"><path stroke="currentColor" stroke-width="1.8" d="M4 7h16M4 12h16M4 17h16"/></svg>',
}

HEAD = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{description}">
<link rel="canonical" href="{url}">
<link rel="modo-root" href="{root}">
<link rel="icon" href="{root}favicon.svg" type="image/svg+xml">
<meta name="theme-color" content="#EEF1F3" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#12161C" media="(prefers-color-scheme: dark)">
<meta property="og:type" content="website"><meta property="og:site_name" content="Modo">
<meta property="og:title" content="{title}"><meta property="og:description" content="{description}">
<meta property="og:url" content="{url}"><meta property="og:image" content="{site}og.png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="{site}og.png">
<script>
  // theme before first paint, from the same storage the docs use
  (function () {{ var t; try {{ var p = JSON.parse(localStorage.getItem(new URL("{root}", location.href).pathname + ".__palette") || "null");
    if (p && p.color) t = p.color.scheme === "slate" ? "dark" : "light"; }} catch (e) {{}}
    document.documentElement.dataset.theme = t || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"); }})();
</script>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600&family=Schibsted+Grotesk:wght@400;500;600;700;800&display=swap">
<link rel="stylesheet" href="{root}assets/css/site.css?v={ver}">
{extra_css}
<script type="importmap">{{"imports": {{"three": "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js", "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"}}}}</script>
</head>
<body class="{body_class}">
<a class="skip" href="#main">Skip to content</a>
"""


def nav(root: str, path: str) -> str:
    links = "".join(f'<a href="{root}{href}">{label}</a>' for label, href in NAV)
    return (f'<header class="nav" role="banner"><a class="nav__brand" href="{root}" aria-label="Modo home">{LOGO}Modo</a>'
            f'<nav class="nav__links" aria-label="Main">{links}'
            f'<a class="nav__icon" href="https://github.com/CLICKPCLICK/modo-sim" aria-label="Modo on GitHub">{ICON["github"]}</a>'
            f'<button class="nav__icon" type="button" data-theme-toggle aria-label="Switch light or dark theme">{ICON["theme"]}</button></nav>'
            f'<button class="nav__icon nav__menu" type="button" aria-label="Menu" aria-expanded="false">{ICON["menu"]}</button></header>')


def foot(root: str) -> str:
    return f"""<footer class="foot"><div class="wrap">
<div class="foot__grid">
  <div><a class="nav__brand" href="{root}">{LOGO}Modo</a>
    <p class="small" style="margin-top:1rem;max-width:30ch">An open MuJoCo simulator and benchmark: does a learned world model rank robot policies the way physics does?</p></div>
  <div><h4>Learn</h4><ul><li><a href="{root}how-it-works/">How it works</a></li><li><a href="{root}gallery/">Tasks</a></li><li><a href="{root}findings/">Findings</a></li><li><a href="{root}glossary/">Glossary</a></li></ul></div>
  <div><h4>Use</h4><ul><li><a href="{root}getting-started/">Get started</a></li><li><a href="{root}benchmark/">Score a world model</a></li><li><a href="{root}benchmark/leaderboard/">Leaderboard</a></li><li><a href="{root}benchmark/submit/">Submit a result</a></li></ul></div>
  <div><h4>Project</h4><ul><li><a href="https://github.com/CLICKPCLICK/modo-sim">GitHub</a></li><li><a href="https://pypi.org/project/modo-sim/">PyPI</a></li><li><a href="https://huggingface.co/clickpclick">Hugging Face</a></li><li><a href="{root}cite/">Cite</a></li></ul></div>
</div>
<div class="foot__legal"><span>Created and maintained by Priyanshu Yadav (<a href="https://github.com/CLICKPCLICK">@CLICKPCLICK</a>) · Apache-2.0</span><span>DOI <a href="https://doi.org/10.5281/zenodo.24980992">10.5281/zenodo.24980992</a></span></div>
</div></footer>
"""


def build(out: Path, ver: str) -> None:
    out.mkdir(parents=True, exist_ok=True)
    for name in ("assets", "data", "stills"):
        dst = out / "site-assets" if name == "assets" else out / name
        shutil.copytree(HERE / "web" / name, dst, dirs_exist_ok=True)
    for f in ("favicon.svg", "og.png"):
        shutil.copy(HERE / "web" / f, out / f)
    pages = []
    for page in sorted((HERE / "web" / "pages").glob("*.html")):
        text = page.read_text()
        m = re.match(r"\s*<!--(.*?)-->\s*", text, re.S)
        meta = json.loads(m.group(1)); body = text[m.end():]
        path = meta["path"]
        # assets/modo.js sends docs links to these pages through a normal page load (not instant navigation)
        hand_built = re.search(r"HAND_BUILT = \[(.*?)\]", (HERE / "assets" / "modo.js").read_text()).group(1)
        if json.dumps(path) not in hand_built:
            raise SystemExit(f"add {path!r} to HAND_BUILT in website/assets/modo.js")
        depth = path.count("/")
        root = "../" * depth if depth else "./"
        body = body.replace("{root}", root)
        html = HEAD.format(title=meta["title"], description=meta["description"], url=SITE_URL + path, root=root,
                           site=SITE_URL, ver=ver, body_class=meta.get("body", ""),
                           extra_css="".join(f'<link rel="stylesheet" href="{root}site-assets/css/{c}?v={ver}">' for c in meta.get("css", [])))
        html = html.replace(f'{root}assets/css/site.css', f'{root}site-assets/css/site.css')
        html += nav(root, path) + body + foot(root)
        # one module per page; it imports core.js itself (one URL, so core runs once)
        html += f'<script type="module" src="{root}site-assets/js/{meta.get("script", "core.js")}"></script>\n'
        html += "</body>\n</html>\n"
        dst = out / path / "index.html"
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_text(html)
        print("wrote", dst)
        pages.append(SITE_URL + path)
    # the docs' sitemap lists only docs pages; add the hand-built ones
    sm = out / "sitemap.xml"
    if sm.exists():
        xml = sm.read_text()
        extra = "".join(f"<url><loc>{u}</loc></url>" for u in pages if f"<loc>{u}</loc>" not in xml)
        sm.write_text(xml.replace("</urlset>", extra + "</urlset>"))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--version", default="dev")
    a = ap.parse_args()
    build(Path(a.out), a.version)
