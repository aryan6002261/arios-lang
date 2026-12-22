import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  base: "/",
  worker: {
    format: "es",
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        tutorial: resolve(__dirname, "tutorial.html"),
        notFound: resolve(__dirname, "404.html"),
      },
    },
  },
});
