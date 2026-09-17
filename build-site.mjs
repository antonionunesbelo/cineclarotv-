import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const clientDir = path.join(root, "dist", "client");
const serverDir = path.join(root, "dist", "server");
const publicFiles = [
  "background.jpg",
  "claro-logo-white.png",
  "arena-futebol-v1.png",
  "curadoria-cosmica-v2.png",
  "sala-cinema-v1.png",
  "admin.css",
  "admin.html",
  "admin.js",
  "analytics.js",
  "catalog-core.js",
  "channels.js",
  "curadoria.html",
  "curadoria.js",
  "guia-curadoria.html",
  "guia-curadoria.js",
  "home.js",
  "importador-curadoria.html",
  "importador-curadoria.js",
  "curadoria-import-core.js",
  "index.html",
  "mais-conteudos.html",
  "styles.css"
];

await fs.rm(path.join(root, "dist"), { recursive: true, force: true });
await fs.mkdir(clientDir, { recursive: true });
await fs.mkdir(serverDir, { recursive: true });

for (const file of publicFiles) {
  await fs.copyFile(path.join(root, file), path.join(clientDir, file));
}

const fallbackDir = path.join(clientDir, "fallback");
await fs.mkdir(fallbackDir, { recursive: true });
await fs.copyFile(path.join(root, "curadoria-data.js"), path.join(fallbackDir, "curadoria-data.js"));
await fs.copyFile(path.join(root, "guia-curadoria-data.js"), path.join(fallbackDir, "guia-curadoria-data.js"));

const onlineConfig = `(function () {
    "use strict";
    window.CINECLARO_CONFIG = Object.freeze({
        tmdbProxy: "/api/tmdb",
        tmdbApiKey: "",
        language: "pt-BR",
        region: "BR",
        requestTimeoutMs: 12000,
        cacheMinutes: 15
    });
})();\n`;
await fs.writeFile(path.join(clientDir, "config.js"), onlineConfig, "utf8");
await fs.copyFile(path.join(root, "site-worker.js"), path.join(serverDir, "index.js"));
await fs.mkdir(path.join(root, "dist", ".openai", "drizzle"), { recursive: true });
for (const migration of await fs.readdir(path.join(root, "drizzle"))) {
  if (migration.endsWith(".sql")) {
    await fs.copyFile(path.join(root, "drizzle", migration), path.join(root, "dist", ".openai", "drizzle", migration));
  }
}

for (const file of publicFiles) {
  await fs.access(path.join(clientDir, file));
}
await fs.access(path.join(clientDir, "config.js"));
await fs.access(path.join(serverDir, "index.js"));

console.log(`Versão online preparada com ${publicFiles.length + 3} arquivos públicos.`);
