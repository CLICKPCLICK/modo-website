# Modo website

Source of the Modo website, **https://clickpclick.github.io/modo-website/**, and of Modo's Hugging Face Spaces.
The simulator, benchmark and documentation pages live in [CLICKPCLICK/modo-sim](https://github.com/CLICKPCLICK/modo-sim).

| Folder | What it is |
|---|---|
| `website/` | MkDocs configuration (`mkdocs.yml`), the leaderboard page generator (`build.py`) and the site's style and icon (`assets/`) |
| `spaces/demo_space/` | The "world model vs physics" demo ([Space](https://huggingface.co/spaces/clickpclick/modo-world-model-vs-physics)): Gradio app and static page |
| `spaces/envhub_space/` | The LeRobot EnvHub Space [`clickpclick/modo-pusht-env`](https://huggingface.co/spaces/clickpclick/modo-pusht-env) |

## How the site is built

The pages are the Markdown files in `docs/` of modo-sim. The workflow `.github/workflows/pages.yml` checks out
modo-sim, puts `website/` next to its `docs/`, generates the leaderboard from `benchmarks/LEADERBOARD.md` and builds
the site with MkDocs Material. It runs on every push here, once a day, and from the Actions tab
("Run workflow") after a change to the pages in modo-sim.

To build locally:

```bash
git clone https://github.com/CLICKPCLICK/modo-sim
git clone https://github.com/CLICKPCLICK/modo-website
mkdir -p modo-sim/website && cp modo-website/website/build.py modo-website/website/mkdocs.yml modo-sim/website/
cp modo-website/website/assets/* modo-sim/docs/assets/
cd modo-sim && pip install "mkdocs-material>=9.5,<10" "mkdocs<2"
python website/build.py && mkdocs serve -f website/mkdocs.yml
```

Copyright 2026 Priyanshu Yadav. Apache-2.0.
