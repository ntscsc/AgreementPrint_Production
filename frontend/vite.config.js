import { defineConfig } from "vite";
export default defineConfig({
  server: {
    host: "localhost",
    port: 3000,
    strictPort: true,
    proxy: {
      "/api": {
        target: process.env.API_PROXY_TARGET || "http://127.0.0.1:5000",
        changeOrigin: true,
        configure(proxy) {
          proxy.on("error", (_error, _request, response) => {
            if (
              response &&
              typeof response.writeHead === "function" &&
              !response.headersSent &&
              !response.writableEnded
            ) {
              response.writeHead(503, {
                "Content-Type": "application/json",
                "Cache-Control": "no-store",
              });
              response.end(
                JSON.stringify({
                  success: false,
                  message:
                    "The backend server is unavailable. Please try again shortly.",
                  error: { code: "BACKEND_UNAVAILABLE" },
                }),
              );
            }
          });
        },
      },
    },
  },
});
