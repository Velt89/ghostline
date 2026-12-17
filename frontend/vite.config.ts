import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// @fhevm/sdk ships WASM (TFHE/TKMS). It is lazy-loaded via dynamic import
// in src/fhe.ts so the initial bundle stays lean; Vite emits the .wasm
// assets alongside the chunk.
export default defineConfig({
  plugins: [react()],
  build: { target: "es2022", chunkSizeWarningLimit: 4096 },
  optimizeDeps: { exclude: ["@fhevm/sdk"] },
});
