# Modo website

Source of the Modo website, **https://clickpclick.github.io/modo-website/**, and of Modo's Hugging Face Spaces.
The simulator, benchmark and documentation pages live in [CLICKPCLICK/modo-sim](https://github.com/CLICKPCLICK/modo-sim).

| Folder | What it is |
|---|---|
| `website/web/pages/` | Hand-built pages: home (`/`), tasks gallery (`/gallery/`), how it works (`/how-it-works/`), findings (`/findings/`) |
| `website/web/assets/` | Their design system (`css/site.css`) and scripts: `core.js` (theme, nav), `three-kit.js` (shared 3D: tokens, the world model's material, a renderer for any task's MuJoCo geometry) and one module per page |
| `website/web/data/` | What the pages play, exported by the tools below; never typed by hand |
| `website/build_site.py` | Wraps each page in the shared head, nav and footer |
| `website/tools/` | `export_site_data.py` (every task's MuJoCo geometry and expert replay, results) and `export_home_data.py` (the home story: a Protocol 1.0 rollout and one result file) |
| `website/mkdocs.yml`, `overrides/`, `assets/`, `build.py`, `docs_start.md` | The docs: MkDocs Material over modo-sim's `docs/`, re-skinned with the same tokens, and the leaderboard generator |
| `spaces/demo_space/` | The "world model vs physics" demo ([Space](https://huggingface.co/spaces/clickpclick/modo-world-model-vs-physics)) |
| `spaces/envhub_space/` | The LeRobot EnvHub Space [`clickpclick/modo-pusht-env`](https://huggingface.co/spaces/clickpclick/modo-pusht-env) |

## Design

One table, two blocks: the solid pine block is MuJoCo physics, the translucent lavender block is what a world model
imagines. Colour meaning is fixed everywhere (pine = physics, lavender = world model, ochre = goal). Motion answers
scroll, pointer or touch; with reduced motion, without WebGL2 or with Save-Data every page is a static page with the
same text and numbers. three.js comes from a CDN through an import map; there is no build step for the scripts.

## How the site is built

`.github/workflows/pages.yml` checks out modo-sim, builds its `docs/` with MkDocs (the docs keep all their URLs; the
docs' own `index.md` is replaced by `docs_start.md` because `/` is the hand-built home), then writes the hand-built
pages into the same folder and deploys it. It runs on every push here, once a day, and on demand.

To refresh the data (needs `pip install -e ".[train,bench]"` in modo-sim):

```bash
cd modo-sim
MUJOCO_GL=egl python ../modo-website/website/tools/export_site_data.py --out ../modo-website/website/web/data
MUJOCO_GL=egl python ../modo-website/website/tools/export_home_data.py --out-dir ../modo-website/website/web/data
```

To build locally:

```bash
git clone https://github.com/CLICKPCLICK/modo-sim && git clone https://github.com/CLICKPCLICK/modo-website
mkdir -p modo-sim/website && cp modo-website/website/{build.py,mkdocs.yml} modo-sim/website/
cp -r modo-website/website/overrides modo-sim/website/ && cp -r modo-website/website/assets/* modo-sim/docs/assets/
rm modo-sim/docs/index.md && cp modo-website/website/docs_start.md modo-sim/docs/start.md
cd modo-sim && pip install "mkdocs-material>=9.5,<10" "mkdocs<2" qrcode
python website/build.py && mkdocs build -f website/mkdocs.yml
python ../modo-website/website/build_site.py --out website/site && python -m http.server -d website/site
```

Copyright 2026 Priyanshu Yadav. Apache-2.0.
