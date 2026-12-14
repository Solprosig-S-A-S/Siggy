import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  envDir: false,
  envPrefix: "SIGGY_SIMULATION_PUBLIC_",
  define: { __SIGGY_TECHNICAL_SIMULATION__: "true" },
  plugins: [react(), {
    name: "siggy-technical-simulation-home",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split("?")[0];
        if (path === "/technical-simulation.html") {
          response.writeHead(302, { Location: "/" });
          response.end();
          return;
        }
        if (path === "/" || path === "/index.html") request.url = "/technical-simulation.html";
        next();
      });
    },
  }],
  server: {
    host: "127.0.0.1",
    port: 5194,
    strictPort: true,
    fs: { deny: ["**/.env", "**/.env.*", "**/.git/**", "**/*.{crt,pem,key}", "**/tmp/**"] },
  },
  build: {
    copyPublicDir: false,
    rollupOptions: { input: fileURLToPath(new URL("../technical-simulation.html", import.meta.url)) },
  },
});
