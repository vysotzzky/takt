import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";

const root = new URL("../dist/",import.meta.url);
const urls = ["/", "/manifest.webmanifest"];
for (const dir of ["assets","icons"]) {
  for (const file of (await readdir(new URL(dir+"/",root))).sort()) urls.push("/"+dir+"/"+file);
}
const hash = createHash("sha256");
for (const path of urls) hash.update(await readFile(new URL(path.slice(1) || "index.html",root)));
const version = hash.digest("hex").slice(0,20);
await writeFile(new URL("sw.js",root), `
const name = "takt-shell-${version}";
const files = ${JSON.stringify(urls)};
self.addEventListener("install", event => {
  event.waitUntil(caches.open(name).then(cache => cache.addAll(files)));
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith("takt-shell-") && key !== name) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const req = event.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  const file = req.mode === "navigate" && ["/","/index.html"].includes(url.pathname) ? "/" : url.pathname;
  if (!files.includes(file)) return;
  event.respondWith(caches.open(name).then(async cache => (await cache.match(file)) || fetch(req)));
});
`);
