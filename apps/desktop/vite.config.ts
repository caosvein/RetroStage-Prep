import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// RetroStage Prep desktop renderer build config (RSP-1B shell only).
export default defineConfig({
  root: import.meta.dirname,
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: "dist/renderer",
    emptyOutDir: true,
  },
});
