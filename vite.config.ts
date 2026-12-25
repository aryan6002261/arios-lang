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
        gettingStarted: resolve(__dirname, "getting-started.html"),
        cheatsheet: resolve(__dirname, "cheatsheet.html"),
        reference: resolve(__dirname, "reference.html"),
        gallery: resolve(__dirname, "gallery.html"),
        limits: resolve(__dirname, "limits.html"),
        notFound: resolve(__dirname, "404.html"),
      },
    },
  },
});
