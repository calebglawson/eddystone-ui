import { defineConfig, loadEnv } from "vite";
import babel from "@rolldown/plugin-babel";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import type { Plugin } from "vite";
import { execSync } from "node:child_process";

// The ONNX runtime dynamically imports /vad/*.mjs. In dev, Vite tags that import
// with ?import and then refuses to serve a public file as a module; serve it as-is.
const rawVadAssets = (): Plugin => ({
  name: "raw-vad-assets",
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url?.startsWith("/vad/")) req.url = req.url.split("?")[0];
      next();
    });
  },
});

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // eddystone-api requires a bearer token on every /api/* route. In production Caddy
  // injects it (see eddystone/deploy/Caddyfile); here the dev proxy has to do the same,
  // read from .env.local so the real token never lands in a committed file.
  const apiToken = loadEnv(mode, process.cwd(), "").EDDYSTONE_DEV_API_TOKEN;

  // Shown under Settings → About. EDDYSTONE_VERSION wins (for builds without .git, like Docker).
  let version = process.env.EDDYSTONE_VERSION;
  if (!version) {
    try {
      version = execSync("git describe --tags --always --dirty", { stdio: ["ignore", "pipe", "ignore"] })
        .toString()
        .trim();
    } catch {
      version = "dev";
    }
  }

  return {
    define: { __APP_VERSION__: JSON.stringify(version) },
    plugins: [rawVadAssets(), react(), babel({ presets: [reactCompilerPreset()] }), tailwindcss()],
    server: {
      proxy: {
        "/api": {
          target: "http://localhost:8090",
          changeOrigin: true,
          configure(proxy) {
            if (!apiToken) return;
            proxy.on("proxyReq", (proxyReq) => {
              proxyReq.setHeader("Authorization", `Bearer ${apiToken}`);
            });
          },
        },
      },
    },
  };
});
