// Copyright 2026 Priyanshu Yadav
// SPDX-License-Identifier: Apache-2.0
// Rollout of Modo World Model v0 with ONNX Runtime (onnxruntime-web in the page, onnxruntime-node in the test).
// Graphs and conventions: scripts/export_onnx.py in modo-sim (manifest.json).
(function (root) {
  "use strict";
  const C = 16, H = 8, K = 4, LAT = C * H * H;

  // RGBA pixels of 64x64 context frames -> Float32 NCHW in [-1, 1]
  function framesToTensorData(rgbaList) {
    const n = rgbaList.length, out = new Float32Array(n * 3 * 64 * 64);
    rgbaList.forEach((px, i) => {
      for (let p = 0; p < 64 * 64; p++) {
        for (let c = 0; c < 3; c++) out[i * 3 * 4096 + c * 4096 + p] = px[p * 4 + c] / 127.5 - 1;
      }
    });
    return out;
  }

  // NCHW float frame (3, 64, 64) about [-1, 1] -> RGBA Uint8ClampedArray
  function frameToRGBA(data) {
    const out = new Uint8ClampedArray(64 * 64 * 4);
    for (let p = 0; p < 4096; p++) {
      for (let c = 0; c < 3; c++) out[p * 4 + c] = Math.round((Math.max(-1, Math.min(1, data[c * 4096 + p])) + 1) * 127.5);
      out[p * 4 + 3] = 255;
    }
    return out;
  }

  class Imagination {
    constructor(ort, sessions) { this.ort = ort; this.s = sessions; }

    async reset(framesData, ctxActions) {
      const T = this.ort.Tensor;
      const r = await this.s.encoder.run({ frames: new T("float32", framesData, [K, 3, 64, 64]) });
      const z = r.latents.data;
      this.z = [];
      for (let k = 0; k < K; k++) this.z.push(Float32Array.from(z.subarray(k * LAT, (k + 1) * LAT)));
      this.acts = ctxActions.map((a) => Float32Array.from(a));
    }

    // one delta action -> { pose: Float32Array(6), latent }
    async step(action) {
      const T = this.ort.Tensor;
      const zc = new Float32Array(K * LAT);
      this.z.slice(-K).forEach((zz, k) => zc.set(zz, k * LAT));
      const acts = this.acts.slice(-(K - 1)).concat([Float32Array.from(action)]);
      const ac = new Float32Array(K * 2);
      acts.forEach((a, k) => ac.set(a, k * 2));
      const zn = (await this.s.dynamics.run({ z_ctx: new T("float32", zc, [1, K, C, H, H]),
                                              a_ctx: new T("float32", ac, [1, K, 2]) })).z_next.data;
      const latent = Float32Array.from(zn);
      this.z.push(latent); if (this.z.length > K) this.z.shift();
      this.acts.push(Float32Array.from(action));
      const pose = (await this.s.pose.run({ latents: new T("float32", latent, [1, C, H, H]) })).pose.data;
      return { pose: Float32Array.from(pose), latent };
    }

    async decode(latent) {
      const T = this.ort.Tensor;
      const f = (await this.s.decoder.run({ latents: new T("float32", latent, [1, C, H, H]) })).frames.data;
      return frameToRGBA(f);
    }
  }

  const api = { Imagination, framesToTensorData, frameToRGBA, K };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.ModoDemo = api;
})(typeof self !== "undefined" ? self : this);
