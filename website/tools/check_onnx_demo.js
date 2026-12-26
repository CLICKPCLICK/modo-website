// Copyright 2026 Priyanshu Yadav
// SPDX-License-Identifier: Apache-2.0
// Node check of spaces/onnx_demo/demo.js against PyTorch's imagined poses in episodes.json.
const ort = require("onnxruntime-node");
const { PNG } = require("pngjs");
const fs = require("fs");
const M = require(process.argv[2]);
const dir = process.argv[3];
(async () => {
  const s = {};
  for (const k of ["encoder", "dynamics", "pose", "decoder"]) s[k] = await ort.InferenceSession.create(`${dir}/${k}.onnx`);
  const eps = JSON.parse(fs.readFileSync(`${dir}/episodes.json`)).episodes;
  let worst = 0;
  for (const ep of eps) {
    const rgba = ep.context_frames.map((u) => PNG.sync.read(Buffer.from(u.split(",")[1], "base64")).data);
    const im = new M.Imagination(ort, s);
    await im.reset(M.framesToTensorData(rgba), ep.context_actions);
    let err = 0, last;
    for (let i = 0; i < ep.actions.length; i++) {
      last = await im.step(ep.actions[i]);
      for (let j = 0; j < 6; j++) err = Math.max(err, Math.abs(last.pose[j] - ep.imagined_poses_pytorch[i][j]));
    }
    const img = await im.decode(last.latent);
    console.log(`seed ${ep.seed}: ${ep.actions.length} steps, max |JS ONNX - PyTorch| = ${err.toExponential(2)}, frame ${img.length}`);
    worst = Math.max(worst, err);
  }
  if (!(worst <= 1e-4)) { console.error("FAIL"); process.exit(1); }
  console.log("OK");
})();
