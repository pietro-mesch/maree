import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import { shoreEditor } from "./scripts/shore-mesh.mjs"

// base "./" makes the build work from any sub-path, e.g. https://<user>.github.io/<repo>/
export default defineConfig({
  base: "./",
  plugins: [react(), shoreEditor()],
})
