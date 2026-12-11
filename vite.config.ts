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
  // With EDDYSTONE_DEV_API_TOKEN in .env.local the dev proxy sends eddystone-api's bearer
  // token, so dev skips the sign-in page; leave it out to sign in like production does.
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
