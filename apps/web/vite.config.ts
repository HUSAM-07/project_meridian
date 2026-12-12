import { defineConfig } from "vite";

// In dev, API calls go to the live worker so the UI runs against real data.
export default defineConfig({
  server: { proxy: { "/api": { target: "https://meridian.shipwith.si", changeOrigin: true } } },
  build: { outDir: "dist", emptyOutDir: true },
});
