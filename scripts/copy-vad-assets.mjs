// Copies the voice-activity model and ONNX runtime into public/vad so the
// browser loads them from Eddystone itself, never from a CDN.
import { copyFileSync, mkdirSync } from "node:fs";

const out = "public/vad";
mkdirSync(out, { recursive: true });
for (const [dir, files] of [
  ["node_modules/@ricky0123/vad-web/dist", ["vad.worklet.bundle.min.js", "silero_vad_v5.onnx"]],
  ["node_modules/onnxruntime-web/dist", ["ort-wasm-simd-threaded.wasm", "ort-wasm-simd-threaded.mjs"]],
]) {
  for (const f of files) copyFileSync(`${dir}/${f}`, `${out}/${f}`);
}
