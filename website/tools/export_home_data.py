# Copyright 2026 Priyanshu Yadav
# SPDX-License-Identifier: Apache-2.0
"""Export the data the scroll story on the website home page plays.

Writes three small JSON files into the website's ``website/web/data/``:

* ``home_two_runs.json``: one Push-T episode, scripted planner (noise 0), Fidelity Protocol 1.0
  rollout. Per step the pusher, the block in MuJoCo, and the block the reference world model of the
  Fidelity Kit imagines when it is given the same start frames and the same executed actions.
* ``home_policies.json``: the ten policies of the mixed Push-T pool, true and imagined mean final
  coverage, copied from one stored result file.
* ``home_verdicts.json``: per-start-state pass or fail in physics and in the world model, for one
  policy of the same file, plus the file's kappa.

Every file carries a ``source`` field that the page prints as its caption. No number is typed by hand:
policies and verdicts come from the result file, the episode from running the benchmark code.

Run from a modo-sim checkout with ``pip install -e ".[train,bench]"``:

    MUJOCO_GL=egl python ../modo-website/website/tools/export_home_data.py --out-dir ../modo-website/website/web/data
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

RESULT = "research/results/push_t/fidelity_wm_big_mix20_s2_mixed_80seeds_v02_kaggle_run83d.json"
VERDICT_POLICY = "expert_eps0"
SUCCESS = 0.95
SEED = 200_001        # dev start state; chosen because the two runs visibly part (the caption says so)
MEDIAN_SEEDS = 20     # dev start states used for the median error printed next to the episode


def _r(v, n=4):
    return [round(float(x), n) for x in v]


def two_runs(out: Path) -> None:
    from modo_sim.bench.policies import make_policy
    from modo_sim.bench.protocol import PROTOCOLS, run_ground_truth, run_imagined
    from modo_sim.bench.world_model_api import load_world_model
    from modo_sim.cli import KIT_REPO, download_kit
    from modo_sim.env import scene_path
    from modo_sim.physics.mujoco_backend import MujocoBackend

    kit = download_kit("quick", True, None)
    wm = load_world_model(str(kit / "world_model" / "wm.pt"))
    xml = scene_path("ModoPushT-v0")
    backend = MujocoBackend(xml_path=xml)
    matched, _ = PROTOCOLS["1.0"]
    horizon = 150

    def episode(seed):
        pol = make_policy(("expert", 0.0), xml)
        s, f, a, d, c = run_ground_truth(pol, seed, horizon, wm.context, matched, backend, n_frames=8)
        im, ci = run_imagined(pol, wm, s, f, a, seed, horizon, backend, replay=True, gt_deltas=d)
        return s, c, im, ci

    finals = []
    for seed in range(200_000, 200_000 + MEDIAN_SEEDS):
        s, c, im, ci = episode(seed)
        finals.append(float(np.linalg.norm(im[-1, 2:4] - s[len(im) - 1, 4:6]) * 100))
    s, c, im, ci = episode(SEED)
    n = len(im)
    frames = []
    for k in range(n):
        frames.append(_r([s[k, 0], s[k, 1], s[k, 4], s[k, 5], np.arctan2(s[k, 7], s[k, 6]),
                          im[k, 2], im[k, 3], np.arctan2(im[k, 5], im[k, 4])]))
    b = backend
    gxy, gyaw = b.get_target_pose()
    data = {
        "source": (f"ModoPushT-v0, start state {SEED} (dev split), scripted planner, Fidelity Protocol 1.0 rollout, "
                   f"world model: reference model of {KIT_REPO} given the same start frames and the same executed "
                   f"actions. Episode chosen because the two runs part clearly; median final gap over dev start "
                   f"states {200_000}-{200_000 + MEDIAN_SEEDS - 1}: {np.median(finals):.1f} cm."),
        "fields": ["pusher_x", "pusher_y", "physics_x", "physics_y", "physics_yaw", "dream_x", "dream_y", "dream_yaw"],
        "dt": 0.02,
        "goal": _r([gxy[0], gxy[1], gyaw]),
        "t_boxes": [[_r(cc), _r(h)] for cc, h in b.t_boxes],
        "pusher_radius": 0.022,
        "workspace": 0.37,
        "physics_final_coverage": round(float(c[-1]), 3),
        "dream_final_coverage": round(float(ci[-1]), 3),
        "median_final_gap_cm": round(float(np.median(finals)), 2),
        "modo_commit": _commit(),
        "frames": frames,
    }
    out.write_text(json.dumps(data, separators=(",", ":")))
    print("wrote", out, n, "steps; final gap", round(finals[SEED - 200_000], 2), "cm")


def _commit() -> str:
    try:
        return subprocess.check_output(["git", "rev-parse", "--short=12", "HEAD"], text=True).strip()
    except Exception:  # noqa: BLE001
        return "unknown"


def _label(name: str) -> str:
    if name.startswith("dp_pusht_state_step"):
        return f"Diffusion Policy, {int(name.rsplit('step', 1)[1]) // 1000}k steps"
    if name.startswith("expert_eps"):
        return f"scripted planner, noise {name[len('expert_eps'):] or '0'}"
    return name


def _ranks(v):
    order = sorted(range(len(v)), key=lambda i: -v[i])
    r = [0] * len(v)
    for pos, i in enumerate(order):
        r[i] = pos + 1
    return r


def policies_and_verdicts(src: Path, out_p: Path, out_v: Path) -> None:
    d = json.loads(src.read_text())
    s, rows = d["summary"], d["policies"]
    true = [r["gt_final_coverage"] for r in rows]
    dream = [r["wm_final_coverage"] for r in rows]
    rt, rd = _ranks(true), _ranks(dream)
    swaps = [[rows[i]["policy"], rows[j]["policy"]] for i in range(len(rows)) for j in range(i + 1, len(rows))
             if (true[i] - true[j]) * (dream[i] - dream[j]) < 0]
    caption = (f"{src.as_posix()}: Push-T mixed pool, {s['n_policies']} policies, {s['seeds']} start states, "
               f"protocol {s['protocol']} (the Fidelity Protocol 1.0 rollout), world model trained with 20% expert "
               f"data, training seed 2")
    out_p.write_text(json.dumps({
        "source": caption,
        "spearman": round(s["spearman"], 3), "mmrv": round(s["mmrv"], 4), "kendall_tau_b": round(s["kendall_tau_b"], 3),
        "policies": [{"name": r["policy"], "label": _label(r["policy"]),
                      "true": round(true[i], 3), "dream": round(dream[i], 3),
                      "true_rank": rt[i], "dream_rank": rd[i]} for i, r in enumerate(rows)],
        "swapped_pairs": swaps,
    }, indent=1))
    row = next(r for r in rows if r["policy"] == VERDICT_POLICY)
    g, w = row["gt_final_coverage_per_seed"], row["wm_final_coverage_per_seed"]
    v = s.get("verdicts", {})
    out_v.write_text(json.dumps({
        "source": caption + f"; episodes of the {_label(VERDICT_POLICY)}, pass = final coverage >= {SUCCESS}",
        "policy": VERDICT_POLICY, "label": _label(VERDICT_POLICY), "threshold": SUCCESS,
        "kappa_all_episodes": round(v["kappa"], 3), "n_episodes_file": v["n_episodes"],
        "policy_agreement": round(v["per_policy"][VERDICT_POLICY]["agreement"], 3),
        "policy_false_fail_rate": round(v["per_policy"][VERDICT_POLICY]["false_fail_rate"], 3),
        "episodes": [[int(a >= SUCCESS), int(b >= SUCCESS)] for a, b in zip(g, w)],
    }, separators=(",", ":")))
    print("wrote", out_p, out_v, "swaps", len(swaps))


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--out-dir", default="../modo-website/website/web/data")
    p.add_argument("--skip-episode", action="store_true", help="only the files copied from the result file")
    a = p.parse_args()
    out = Path(a.out_dir)
    out.mkdir(parents=True, exist_ok=True)
    policies_and_verdicts(Path(RESULT), out / "home_policies.json", out / "home_verdicts.json")
    if not a.skip_episode:
        two_runs(out / "home_two_runs.json")


if __name__ == "__main__":
    main()
