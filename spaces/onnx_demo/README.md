# Modo demo: the world model in your browser (ONNX)

A static page with no server. It plays recorded Push-T episodes and replays the same actions inside Modo World
Model v0, which runs in the browser with ONNX Runtime Web (pinned to 1.20.0 from jsdelivr). Issue #264 in modo-sim.

* `index.html`: the page. It has three panels: recorded physics, drawn from MuJoCo's poses; the imagined episode,
  drawn from the world model's pose read-out; and the frame the world model decodes. It also shows the block
  error and the page's own check against PyTorch.
* `demo.js`: the rollout (encoder, dynamics, pose probe, decoder). The same file runs in Node for the check below.
* `models/` (not in git): `encoder.onnx`, `dynamics.onnx`, `pose.onnx`, `decoder.onnx`, `manifest.json` and
  `episodes.json`, written by modo-sim's `scripts/export_onnx.py`:

  ```bash
  # in a modo-sim checkout
  pip install -e ".[onnx]"
  python scripts/export_onnx.py --out ../modo-website/spaces/onnx_demo/models --episodes 3
  ```

  The export checks every graph against PyTorch and fails above 1e-4. The files are about 18 MB in total.

Run it locally with `python -m http.server` in this folder, then open `http://localhost:8000/`. To load the
model files from somewhere else, such as a Hugging Face repository, add `?models=<base URL>`.

To publish, upload this folder with its `models/` to a static Hugging Face Space, as `demo_space/static` is.

Check that the browser rollout matches PyTorch. This needs Node with `onnxruntime-node` and `pngjs`:

```bash
npm install --prefix /tmp/onnx-check onnxruntime-node pngjs
NODE_PATH=/tmp/onnx-check/node_modules node website/tools/check_onnx_demo.js "$PWD/spaces/onnx_demo/demo.js" spaces/onnx_demo/models
```

On the kit world model (3 planner episodes of 197 steps), the largest pose difference was 7.5e-6 in Node and
1.3e-5 in Chrome (WebAssembly).
