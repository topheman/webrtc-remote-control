import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import vue from "@vitejs/plugin-vue";
import { defineConfig, lazyPlugins } from "vite-plus";

// Serves the pages of `unmount.spec.ts`, which are not part of the demo's build.
// A dev server, because StrictMode only remounts in React's development build.
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  // Apart from the demo's own dev server, which may be running.
  cacheDir: fileURLToPath(
    new URL("../../node_modules/.vite-e2e", import.meta.url),
  ),
  // The two entries, so that no dependency is found late and reloads a page.
  optimizeDeps: { entries: ["react.html", "vue.html"] },
  plugins: lazyPlugins(() => [react(), vue()]),
});
