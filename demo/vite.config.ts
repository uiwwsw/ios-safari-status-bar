import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The demo runs the package source directly, so it always shows the current code.
export default defineConfig({
  base: "./",
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: "@uiwwsw/ios-safari-status-bar/react",
        replacement: fileURLToPath(new URL("../src/react.tsx", import.meta.url)),
      },
      {
        find: "@uiwwsw/ios-safari-status-bar",
        replacement: fileURLToPath(new URL("../src/index.ts", import.meta.url)),
      },
    ],
    dedupe: ["react", "react-dom"],
  },
});
