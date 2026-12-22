// Builds display-sized WebP copies of the site's photos before `vite build`.
// Originals and JSON stay untouched. Any photo that cannot be processed, or that
// would not get meaningfully smaller, keeps using its original URL.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "public");
const outDir = path.join(publicDir, "image/optimized");
const generatedDir = path.join(root, "src/generated");
const manifestFile = path.join(generatedDir, "image-manifest.json");
const stateFile = path.join(generatedDir, "image-state.json");
const siteOrigin = "https://hcc.hanyang.ac.kr/";

// Largest size each photo is displayed at, times 3 for high-density screens.
const profiles = {
  gallery: { width: 2100, height: 960 },
  member: { width: 900 },
  hero: { width: 2600 },
};
const quality = 90;
const minSaving = 0.2;
const concurrency = 6;

const readJson = async (file, fallback) => {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (fallback !== undefined) return fallback;
    throw error;
  }
};
const hash = (...parts) => {
  const h = createHash("sha256");
  parts.forEach((part) => h.update(part));
  return h.digest("hex").slice(0, 20);
};
const request = async (url, method) => {
  const response = await fetch(url, { method, signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
};

async function collect() {
  const gallery = await readJson(path.join(root, "src/gallery.json"));
  const members = await readJson(path.join(root, "src/members.json"));
  const mainPage = await readFile(path.join(root, "src/components/MainPage.vue"), "utf8");
  const jobs = new Map();
  const add = (url, profile) => url && !jobs.has(url) && jobs.set(url, profile);
  gallery.forEach((item) => [item.image, ...(item.images || [])].forEach((url) => add(url, "gallery")));
  members.people.forEach((person) => add(person.image, "member"));
  for (const [, url] of mainPage.matchAll(/optimizedImage\('([^']+)'\)/g)) add(url, "hero");
  return [...jobs];
}

// Photos added through Git may not be deployed yet, so prefer the local file.
async function openSource(url) {
  if (url.startsWith(siteOrigin)) {
    const file = path.join(publicDir, decodeURIComponent(new URL(url).pathname));
    if (existsSync(file)) {
      const body = await readFile(file);
      return { version: hash(body), load: async () => body };
    }
  }
  const head = await request(url, "HEAD");
  const version = head.headers.get("etag") || head.headers.get("last-modified");
  if (!version) throw new Error("no version header");
  return { version, load: async () => Buffer.from(await (await request(url, "GET")).arrayBuffer()) };
}

async function optimize(url, profile, previous) {
  const source = await openSource(url);
  const key = hash(url, source.version, JSON.stringify(profiles[profile]), String(quality), String(minSaving));
  if (previous?.key === key && (!previous.file || existsSync(path.join(outDir, previous.file)))) return previous;

  const input = await source.load();
  const { pages = 1 } = await sharp(input).metadata();
  if (pages > 1) return { key, file: null, before: input.length, after: input.length };
  const output = await sharp(input)
    .rotate()
    .resize({ ...profiles[profile], fit: "inside", withoutEnlargement: true })
    .webp({ quality, smartSubsample: true, effort: 5 })
    .toBuffer();
  if (output.length > input.length * (1 - minSaving)) {
    return { key, file: null, before: input.length, after: input.length };
  }
  const file = `${key}.webp`;
  await writeFile(path.join(outDir, file), output);
  return { key, file, before: input.length, after: output.length };
}

await mkdir(outDir, { recursive: true });
await mkdir(generatedDir, { recursive: true });
const previous = await readJson(stateFile, {});
const jobs = await collect();
const state = {};
const failures = [];
const queue = [...jobs];
await Promise.all(
  Array.from({ length: concurrency }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const [url, profile] = job;
      try {
        state[url] = await optimize(url, profile, previous[url]);
      } catch (error) {
        failures.push(url);
        console.warn(`Using original: ${url} (${error.message})`);
      }
    }
  })
);

const manifest = {};
for (const [url] of jobs) if (state[url]?.file) manifest[url] = state[url].file;
const used = new Set(Object.values(manifest));
for (const file of await readdir(outDir)) if (!used.has(file)) await rm(path.join(outDir, file));
await writeFile(stateFile, JSON.stringify(state));
await writeFile(manifestFile, JSON.stringify(manifest));

const sum = (field) => Object.values(state).reduce((total, item) => total + item[field], 0) / 1e6;
console.log(
  `Images: ${jobs.length} total, ${used.size} optimized, ${failures.length} failed; ` +
    `${sum("before").toFixed(1)} MB -> ${sum("after").toFixed(1)} MB`
);
