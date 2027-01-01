import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
const root = new URL("../", import.meta.url);
const routes = {
  "/": ["Ball8/Game/index.html", "text/html; charset=utf-8"],
  "/apple-touch-icon.png": [
    "Ball8/Assets.xcassets/AppIcon.appiconset/Ball8.png",
    "image/png",
  ],
  "/LICENSE": ["LICENSE", "text/plain; charset=utf-8"],
  "/NOTICES.txt": ["NOTICES.txt", "text/plain; charset=utf-8"],
};
const files = Object.entries(routes).map(([path, [file, type]]) => {
  const bytes = readFileSync(new URL(file, root));
  return [
    path,
    [type, bytes.toString(file.endsWith(".png") ? "base64" : "utf8")],
  ];
});
const worker = `const files = new Map(${JSON.stringify(files)});
export default {
  async fetch(req) {
    const { pathname } = new URL(req.url);
    const match = files.get(pathname === '/index.html' ? '/' : pathname);
    if(!match) return new Response('Not found', {status:404});
    if(req.method!=='GET' && req.method!=='HEAD') return new Response(null,{status:405});
    const [type, data] = match;
    const out = req.method==='HEAD' ? null : type==='image/png' ? Uint8Array.from(atob(data), c=>c.charCodeAt(0)) : data;
    return new Response(out,{headers:{
      'Content-Type':type,'Cache-Control':'private, no-store',
      'Permissions-Policy':'gyroscope=(self), accelerometer=(self), magnetometer=(self)',
      'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'
    }});
  }
};\n`;
const dir = new URL("artifacts/preview/", root);
mkdirSync(dir, { recursive: true });
const output = new URL("index.mjs", dir);
writeFileSync(output, worker);
const { default: app } = await import(output.href);
for (const [path, [file]] of Object.entries(routes)) {
  const r = await app.fetch(new Request("https://ball8.test" + path));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("Cache-Control"), "private, no-store");
  assert.deepEqual(
    new Uint8Array(await r.arrayBuffer()),
    new Uint8Array(readFileSync(new URL(file, root))),
  );
}
for (const [path, method, expected] of [
  ["/index.html", "HEAD", 200],
  ["/", "POST", 405],
  ["/missing", "GET", 404],
]) {
  const r = await app.fetch(
    new Request("https://ball8.test" + path, { method }),
  );
  assert.equal(r.status, expected);
  if (method === "HEAD") assert.equal(await r.text(), "");
}
console.log(
  "Verified every response byte for the game, icon and license files.",
);
