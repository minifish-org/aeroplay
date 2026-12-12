import { defineConfig } from "vite";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

function publicFiles(directory = "public", prefix = ""): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === ".DS_Store" || entry.name.startsWith("._")) return [];
    if (entry.name === "service-worker.js") return [];
    return entry.isDirectory()
      ? publicFiles(resolve(directory, entry.name), `${prefix}${entry.name}/`)
      : [`/${prefix}${entry.name}`];
  });
}

export default defineConfig({
  plugins: [
    {
      name: "offline-precache",
      apply: "build",
      writeBundle(options, bundle) {
        const output = options.dir ?? "dist";
        const files = Object.keys(bundle).filter(
          (file) => file !== "service-worker.js" && file !== "index.html",
        );
        const staticFiles = publicFiles().sort();
        const assets = [
          "/",
          ...files.map((file) => `/${file}`),
          ...staticFiles.filter((file) => !["/_headers", "/_redirects"].includes(file)),
        ];
        const template = readFileSync(
          resolve("public/service-worker.js"),
          "utf8",
        );
        const fingerprint = createHash("sha256").update(
          JSON.stringify(assets) + template,
        );
        const html = bundle["index.html"];
        if (html?.type === "asset") fingerprint.update(html.source);
        for (const file of staticFiles) {
          const path = file.slice(1);
          const bytes = readFileSync(resolve("public", path));
          fingerprint.update(file).update(bytes);
          const destination = resolve(output, path);
          mkdirSync(dirname(destination), { recursive: true });
          writeFileSync(destination, bytes);
        }
        const version = fingerprint.digest("hex").slice(0, 12);
        const worker = template
          .replace("__VERSION__", version)
          .replace("__PRECACHE__", JSON.stringify(assets));
        writeFileSync(resolve(output, "service-worker.js"), worker);
      },
    },
  ],
  build: {
    // The precache plugin copies the exact public files it fingerprints.
    copyPublicDir: false,
    outDir: "dist",
    assetsDir: "assets",
    rollupOptions: {
      output: { manualChunks: { three: ["three"] } },
    },
  },
});
