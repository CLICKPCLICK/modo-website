# Copyright 2026 Priyanshu Yadav
# SPDX-License-Identifier: Apache-2.0
"""Export every data file the hand-built pages of the website play. Nothing is typed by hand.

* ``tasks.json``: one entry per registered Modo task with a scripted expert. The scene is read from the
  task's own MuJoCo model (every geom: shape, size, local pose, body), the motion from one episode of the
  task's scripted expert (world pose of every moving body, about 25 frames per second). Title, goal and
  action size come from the task table in modo-sim's README.
* ``home_two_runs.json``, ``home_policies.json``, ``home_verdicts.json``: the home page story
  (see export_home_data.py, run with --out-dir pointing here).
* ``results.json``: per-policy true and imagined scores of the Push-T world models, and the dose response,
  copied from modo-sim's research/results.

Run from a modo-sim checkout with ``pip install -e ".[train,bench]"``:

    MUJOCO_GL=egl python ../modo-website/website/tools/export_site_data.py --out ../modo-website/website/web/data
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import subprocess

import gymnasium as gym
import mujoco
import numpy as np

import modo_sim  # noqa: F401  (registers the environments)

GEOM = {mujoco.mjtGeom.mjGEOM_PLANE: "plane", mujoco.mjtGeom.mjGEOM_SPHERE: "sphere",
        mujoco.mjtGeom.mjGEOM_CAPSULE: "capsule", mujoco.mjtGeom.mjGEOM_CYLINDER: "cylinder",
        mujoco.mjtGeom.mjGEOM_BOX: "box", mujoco.mjtGeom.mjGEOM_ELLIPSOID: "ellipsoid", mujoco.mjtGeom.mjGEOM_MESH: "mesh"}
SKIP = {"ModoPickPlace-v0"}   # kept only to reproduce 0.8.0 results
FPS = 25


def r(v, n=4):
    return [round(float(x), n) for x in np.ravel(v)]


def role(body: str, geom: str) -> str:
    b = (body or "").lower()
    if b.startswith("target"):
        return "goal"
    if b.startswith(("t_block", "cube")):
        return "object"
    if b.startswith(("pusher", "hand", "finger", "arm_")):
        return "actor"
    return "static"


def expert_for(env_id: str, env):
    u = env.unwrapped
    if env_id.startswith("ModoPickPlace"):
        from modo_sim.env.pick_place import PickPlaceExpert
        ex = PickPlaceExpert(eps=0.0, seed=0)
        return lambda obs: ex(obs["state"] if isinstance(obs, dict) else obs)
    if env_id.startswith("ModoInsert"):
        from modo_sim.env.insert import InsertExpert
        return InsertExpert(u)
    if env_id.startswith("ModoArmPushT"):
        from modo_sim.env.arm_push_t import ArmPushTExpert
        return ArmPushTExpert(u)
    if env_id.startswith("ModoPushTwo"):
        from modo_sim.env.push_two import PushTwoExpert
        return PushTwoExpert(u)
    from modo_sim.experts import PushTExpert
    return PushTExpert(u.backend)


def model_data(env):
    u = env.unwrapped
    b = getattr(u, "backend", None)
    return (b.model, b.data) if b is not None else (u.model, u.data)


def readme_table(readme: Path) -> dict:
    rows = {}
    for line in readme.read_text().splitlines():
        m = re.match(r"\|\s*`(Modo[A-Za-z]+-v\d)`\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*$", line)
        if m:
            desc = m.group(2)
            exp = "[EXPERIMENTAL]" in desc
            n = re.match(r"\d+", m.group(3).strip())
            rows[m.group(1)] = {"goal": desc.replace("[EXPERIMENTAL]", "").strip(), "experimental": exp,
                                "action": int(n.group(0)) if n else None}
    return rows


def episode(env_id: str, seed: int, max_steps: int = 400):
    env = gym.make(env_id, obs_mode="state")
    obs, info = env.reset(seed=seed)
    m, d = model_data(env)
    ex = expert_for(env_id, env)
    step_dt = 1.0 / env.unwrapped.metadata["render_fps"]   # one control step (50 Hz pushing, 25 Hz pick-and-place)
    poses, succ = [], False
    for t in range(max_steps):
        poses.append((d.xpos.copy(), d.xquat.copy()))
        obs, _, term, trunc, info = env.step(ex(obs))
        if info.get("is_success"):
            succ = True
        if term or trunc:
            break
    poses.append((d.xpos.copy(), d.xquat.copy()))
    return env, m, poses, float(step_dt), succ, info


def task_entry(env_id: str, meta: dict, seeds=range(6)) -> dict | None:
    best = None
    for seed in seeds:
        env, m, poses, dt, succ, info = episode(env_id, seed)
        n = len(poses)
        if best is None or (succ and not best[4]) or (succ == best[4] and 60 < n < len(best[2])):
            best = (seed, m, poses, dt, succ, info)
        if succ and 60 < n < 250:
            break
        env.close()
    seed, m, poses, dt, succ, info = best
    geoms = []
    for g in range(m.ngeom):
        t = GEOM.get(int(m.geom_type[g]))
        body = mujoco.mj_id2name(m, mujoco.mjtObj.mjOBJ_BODY, int(m.geom_bodyid[g])) or "world"
        name = mujoco.mj_id2name(m, mujoco.mjtObj.mjOBJ_GEOM, g) or ""
        size, pos, quat = m.geom_size[g].copy(), m.geom_pos[g].copy(), m.geom_quat[g].copy()
        hull = None
        if t == "mesh":   # meshes (the arm's links) as their convex hulls, in the geom's frame
            mid = int(m.geom_dataid[g])
            v = m.mesh_vert[m.mesh_vertadr[mid]: m.mesh_vertadr[mid] + m.mesh_vertnum[mid]]
            from scipy.spatial import ConvexHull
            hv = v[ConvexHull(v).vertices]
            if len(hv) > 120:   # keep the hull light: the points farthest along 120 spread directions
                dirs = np.random.default_rng(0).normal(size=(120, 3))
                hv = hv[np.unique(np.argmax(hv @ dirs.T, axis=0))]
            hull = [round(float(x), 4) for x in hv.ravel()]
            size = np.ptp(v, axis=0) / 2
        if t is None or t == "plane" or not np.any(size > 1e-5) or m.geom_rgba[g][3] == 0:
            continue
        e = {"t": t, "s": r(size), "p": r(pos), "q": r(quat), "b": int(m.geom_bodyid[g]), "role": role(body, name), "name": name}
        if hull:
            e["hull"] = hull
        geoms.append(e)
    used = sorted({gg["b"] for gg in geoms})
    p0 = poses[0]
    moving = [b for b in used if b != 0 and any(np.abs(p[0][b] - p0[0][b]).max() > 1e-4 or np.abs(p[1][b] - p0[1][b]).max() > 1e-4 for p in poses)]
    stride = max(1, round(1 / (FPS * dt)))
    idx = list(range(0, len(poses), stride))
    if idx[-1] != len(poses) - 1:
        idx.append(len(poses) - 1)
    static_pose = {b: r(np.r_[p0[0][b], p0[1][b]]) for b in used if b not in moving}
    frames = [[r(np.r_[poses[i][0][b], poses[i][1][b]]) for b in moving] for i in idx]
    return {"id": env_id, **meta, "seed": seed, "success": succ, "steps": len(poses) - 1,
            "fps": round(1 / (stride * dt), 2), "geoms": geoms, "moving": moving, "static": static_pose,
            "frames": frames,
            "source": f"{env_id}, seed {seed}, scripted expert, MuJoCo {mujoco.__version__}; "
                      f"{'solved' if succ else 'not solved'} in {len(poses) - 1} steps"}



def results(root: Path) -> dict:
    """Dose response and the Push-T mixed-pool rows of the three headline seeds (Protocol 1.0, 80 start states)."""
    from modo_sim.bench.verdicts import verdicts_from_rows

    dose = json.loads((root / "research/results/push_t/expert_dose_response_summary.json").read_text())
    files = ["fidelity_wm_big_mix20_s0_mixed_80seeds_v02_kaggle_run79d.json",
             "fidelity_wm_big_mix20_s1_mixed_80seeds_v02_kaggle_run79e.json",
             "fidelity_wm_big_mix20_s2_mixed_80seeds_v02_kaggle_run83d.json"]
    seeds = []
    for f in files:
        d = json.loads((root / "research/results/push_t" / f).read_text())
        s = d["summary"]
        v = s.get("verdicts") or verdicts_from_rows(d["policies"], "gt_final_coverage_per_seed",
                                                    "wm_final_coverage_per_seed", 0.95)
        seeds.append({"file": "research/results/push_t/" + f, "spearman": round(s["spearman"], 3),
                      "kappa": round(v["kappa"], 3), "false_fail": round(v["false_fail_rate"], 3),
                      "mmrv": round(s["mmrv"], 4),
                      "policies": [{"name": p["policy"], "true": round(p["gt_final_coverage"], 3),
                                    "dream": round(p["wm_final_coverage"], 3)} for p in d["policies"]]})
    test = []
    for f in ["fidelity_wm_big_mix20_s0_mixed_80seeds_p10_test_kaggle_run88b.json",
              "fidelity_wm_big_mix20_s1_mixed_80seeds_p10_test_kaggle_run88c.json",
              "fidelity_wm_big_mix20_s2_mixed_80seeds_p10_test_kaggle_run88d.json"]:
        d = json.loads((root / "research/results/push_t" / f).read_text())
        s = d["summary"]
        test.append({"file": "research/results/push_t/" + f, "spearman": round(s["spearman"], 3),
                     "spearman_core": round(s["core"]["spearman"], 3), "kappa": round(s["verdicts"]["kappa"], 3),
                     "false_fail": round(s["verdicts"]["false_fail_rate"], 3), "mmrv": round(s["mmrv"], 4),
                     "policies": [{"name": p["policy"], "true": round(p["gt_final_coverage"], 3),
                                   "dream": round(p["wm_final_coverage"], 3)} for p in d["policies"]]})
    return {"dose": dose, "headline_seeds": seeds, "test_seeds": test,
            "source_dose": "research/results/push_t/expert_dose_response_summary.json"}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", required=True)
    ap.add_argument("--only", nargs="*", help="task ids to export (default: all)")
    ap.add_argument("--results-only", action="store_true", help="write results.json only")
    a = ap.parse_args()
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    root = Path(".")
    commit = subprocess.check_output(["git", "rev-parse", "--short=12", "HEAD"], text=True).strip()
    table = readme_table(root / "README.md")
    ids = [s.id for s in gym.registry.values() if s.id.startswith("Modo") and s.id not in SKIP]
    ids = [i for i in ids if i in table and (not a.only or i in a.only)]
    tasks = []
    for i in ([] if a.results_only else ids):
        try:
            e = task_entry(i, table[i])
        except Exception as exc:  # noqa: BLE001  a task without a usable expert is left out, not faked
            print("skip", i, exc)
            continue
        print(i, e["steps"], "steps", "solved" if e["success"] else "NOT solved", len(e["geoms"]), "geoms", len(e["frames"]), "frames")
        tasks.append(e)
    if not a.results_only:
        (out / "tasks.json").write_text(json.dumps({"modo_commit": commit, "tasks": tasks}, separators=(",", ":")))
    (out / "results.json").write_text(json.dumps({"modo_commit": commit, **results(root)}, separators=(",", ":")))
    print("wrote", out)


if __name__ == "__main__":
    main()
