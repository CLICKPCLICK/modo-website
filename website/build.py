# Copyright 2026 Priyanshu Yadav
# SPDX-License-Identifier: Apache-2.0
"""Prepare generated pages and data for the Modo website.

The site's pages live in ``docs/``. This script writes the parts that are generated:

* ``docs/benchmark/leaderboard.md`` from ``benchmarks/LEADERBOARD.md`` (relative links
  turned into GitHub links);
* ``docs/assets/data/*.json``: the numbers behind the interactive charts, read straight
  from ``research/results/`` so every point on the site traces back to a result file;
* ``docs/assets/qr-*.svg``: QR codes for the share page (needs ``qrcode``; skipped if
  it is not installed);
* ``docs/benchmark/models/``: one page per leaderboard row, from modo-sim's
  ``scripts/make_model_pages.py`` (skipped when the checkout has no such script), linked from the
  leaderboard page.

    python website/build.py && mkdocs build -f website/mkdocs.yml
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BLOB = "https://github.com/CLICKPCLICK/modo-sim/blob/main/"
TREE = "https://github.com/CLICKPCLICK/modo-sim/tree/main/"
SITE = "https://clickpclick.github.io/modo-website/"
DATA = ROOT / "docs" / "assets" / "data"
# modo-sim keeps results in research/results/<track>/ (since 0.8.1); older checkouts used results/.
RESULTS = ROOT / "research" / "results" if (ROOT / "research" / "results").exists() else ROOT / "results"


def result(name: str) -> Path:
    """A result file by name, wherever it sits under the results folder."""
    hits = sorted(RESULTS.rglob(name))
    if not hits:
        raise FileNotFoundError(f"{name} not found under {RESULTS}")
    return hits[0]

# World models shown in the "Explore" scatter. Each entry: (label, result file).
SCATTER_SETS = {
    "pusht": {
        "title": "Push-T, mixed-family pool (10 policies, 30 start states)",
        "models": [
            ("Physics oracle (upper reference)", "fidelity_datamix_oracle.json"),
            ("World model, large, random + 20% expert data", "fidelity_capacity_wm_big_mix20_s0.json"),
            ("World model, random + 40% expert data", "fidelity_dose_wm_mix40_s0.json"),
            ("World model, random + 20% expert data", "fidelity_datamix_wm_expert20_s0.json"),
            ("World model, random data only", "fidelity_datamix_wm_random_s0.json"),
        ],
    },
    "pushl": {
        "title": "Push-L, mixed-family pool (12 policies, 20 start states)",
        "models": [
            ("Physics oracle (upper reference)", "fidelity_pushl_mixed_families_oracle.json"),
            ("World model, random data", "fidelity_pushl_mixed_families_wm.json"),
        ],
    },
}


def policy_label(name: str) -> str:
    m = re.match(r"dp_.*step(\d+)", name)
    if m:
        return f"Diffusion Policy, {int(m.group(1)) // 1000}k steps"
    m = re.match(r"expert_eps([\d.]+)", name)
    if m:
        eps = float(m.group(1))
        return "Scripted planner" if eps == 0 else f"Scripted planner, {int(eps * 100)}% random actions"
    return {"random": "Random actions", "hold": "Hold still"}.get(name, name.replace("_", " "))


def policy_family(name: str) -> str:
    if name.startswith("dp_"):
        return "Diffusion Policy"
    if name.startswith("expert"):
        return "Scripted planner"
    if name.startswith("bc_"):
        return "Behaviour cloning"
    return "Reference"


def write_leaderboard() -> None:
    board = (ROOT / "benchmarks" / "LEADERBOARD.md").read_text()

    def repl(m: re.Match) -> str:
        text, target = m.group(1), m.group(2)
        if target.startswith(("http://", "https://", "mailto:", "#")):
            return m.group(0)
        path = (Path("benchmarks") / target.split("#")[0]).as_posix()
        path = str(Path(path)).replace("benchmarks/../", "")
        base = TREE if (ROOT / path).is_dir() else BLOB
        return f"[{text}]({base}{path})"

    board = re.sub(r"\[((?:[^\[\]]|\[[^\]]*\])*)\]\(([^)\s]+)\)", repl, board)
    board = board.replace(
        "# Modo Fidelity Benchmark: leaderboard",
        "# Leaderboard\n\n"
        '<div class="modo-board-tools" markdown>\n'
        "Click a column heading to sort. Type to filter every table on this page.\n"
        "</div>",
        1,
    )
    board += "\n\n[Submit your result](submit.md){ .md-button .md-button--primary }\n"
    out = ROOT / "docs" / "benchmark" / "leaderboard.md"
    out.write_text(board)
    print("wrote", out.relative_to(ROOT))


def write_scatter() -> None:
    out: dict = {"source": "research/results/ in CLICKPCLICK/modo-sim", "sets": {}}
    for key, spec in SCATTER_SETS.items():
        models = []
        for label, fname in spec["models"]:
            d = json.loads(result(fname).read_text())
            s = d["summary"]
            models.append(
                {
                    "label": label,
                    "file": fname,
                    "spearman": round(s["spearman"], 3),
                    "mmrv": round(s["mmrv"], 3),
                    "gap": round(s["mean_abs_gap"], 3),
                    "seeds": s.get("seeds"),
                    "points": [
                        {
                            "policy": policy_label(p["policy"]),
                            "family": policy_family(p["policy"]),
                            "true": round(p["gt_final_coverage"], 4),
                            "imagined": round(p["wm_final_coverage"], 4),
                        }
                        for p in d["policies"]
                    ],
                }
            )
        out["sets"][key] = {"title": spec["title"], "models": models}
    (DATA / "scatter.json").write_text(json.dumps(out, separators=(",", ":")))
    print("wrote docs/assets/data/scatter.json")


def write_dose() -> None:
    d = json.loads(result("expert_dose_response_summary.json").read_text())
    rows = []
    for r in d["rows"]:
        rows.append(
            {
                "share": r["expert_share_pct"],
                "n": r["n_seeds"],
                "files": r["files"],
                **{
                    k: {"mean": round(r[k]["mean"], 4), "std": round(r[k].get("std", 0.0), 4), "values": [round(v, 4) for v in r[k]["values"]]}
                    for k in ("spearman", "mmrv", "mean_abs_gap")
                },
                "planner": round(r["clean_planner_imagined"]["mean"], 3),
                "planner_true": r["clean_planner_imagined"].get("true"),
            }
        )
    out = {"source": "research/results/push_t/expert_dose_response_summary.json", "oracle": d["oracle"], "rows": rows}
    (DATA / "dose.json").write_text(json.dumps(out, separators=(",", ":")))
    print("wrote docs/assets/data/dose.json")


def write_qr() -> None:
    try:
        import qrcode
        import qrcode.image.svg
    except ImportError:
        print("qrcode not installed; skipping QR codes")
        return
    targets = {
        "site": SITE,
        "github": "https://github.com/CLICKPCLICK/modo-sim",
        "demo": SITE + "demo/",
    }
    for name, url in targets.items():
        img = qrcode.make(url, image_factory=qrcode.image.svg.SvgPathImage, box_size=10, border=2)
        (ROOT / "docs" / "assets" / f"qr-{name}.svg").write_bytes(img.to_string())
    print("wrote QR codes")


def write_model_pages() -> None:
    """Per-model pages (modo-sim issue #270), and a link to them at the top of the leaderboard page."""
    script = ROOT / "scripts" / "make_model_pages.py"
    if not script.exists():
        print("no scripts/make_model_pages.py in this modo-sim checkout; model pages skipped")
        return
    subprocess.run([sys.executable, str(script)], cwd=ROOT, check=True)
    board = ROOT / "docs" / "benchmark" / "leaderboard.md"
    text = board.read_text()
    marker = "</div>\n"
    link = ("\nEvery row also has its own page with the numbers, the per-policy scores, the command and the result "
            "file: [model pages](models/index.md).\n")
    board.write_text(text.replace(marker, marker + link, 1) if marker in text else text + link)


def main() -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    write_leaderboard()
    write_model_pages()
    write_scatter()
    write_dose()
    write_qr()


if __name__ == "__main__":
    main()
