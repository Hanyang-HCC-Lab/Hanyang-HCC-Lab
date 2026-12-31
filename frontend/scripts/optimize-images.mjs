// Builds display-sized WebP copies of the site's photos before `vite build`.
// Originals and JSON stay untouched. Any photo that cannot be processed keeps
// using its original URL.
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

// Box each photo is displayed in, in CSS pixels. Every photo gets one copy per
// scale and the browser picks the one its screen needs. Nothing below 2x is
// made for gallery and member photos, so they stay sharp on every screen.
const profiles = {
  gallery: { width: 420, height: 320, scales: [2, 3, 5], blur: true },
  member: { width: 200, scales: [2, 3, 4.5] },
  hero: { width: 1300, scales: [1, 1.5, 2] },
};
const quality = 90;
const smallestQuality = 95; // Shown closest to its real size, so keep it cleanest.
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
const request = async (url, method, attempts = 2) => {
  try {
    const response = await fetch(url, { method, signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return { headers: response.headers, body: Buffer.from(await response.arrayBuffer()) };
  } catch (error) {
    if (attempts > 1) return request(url, method, attempts - 1);
    throw error;
  }
};

async function collect() {
  const gallery = await readJson(path.join(root, "src/gallery.json"));
  const members = await readJson(path.join(root, "src/members.json"));
  const mainPage = await readFile(path.join(root, "src/components/MainPage.vue"), "utf8");
  const jobs = new Map();
  const add = (url, profile) => url && !jobs.has(url) && jobs.set(url, profile);
  gallery.forEach((item) => [item.image, ...(item.images || [])].forEach((url) => add(url, "gallery")));
  members.people.forEach((person) => add(person.image, "member"));
  for (const [, url] of mainPage.matchAll(/photo\('([^']+)', 'hero'\)/g)) add(url, "hero");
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
  return { version, load: async () => (await request(url, "GET")).body };
}

async function optimize(url, profile, previous) {
  const source = await openSource(url);
  const key = hash(url, source.version, JSON.stringify([profiles[profile], quality, smallestQuality, minSaving]));
  if (previous?.key === key && previous.files.every((file) => existsSync(path.join(outDir, `${key}-${file}`)))) {
    return previous;
  }

  const input = await source.load();
  const { pages = 1, autoOrient, format } = await sharp(input).metadata();
  if (pages > 1) return { key, files: [], before: input.length, after: input.length };

  const { width: boxWidth, height: boxHeight, scales, blur } = profiles[profile];
  const ratio = Number((autoOrient.width / autoOrient.height).toFixed(4));
  const copies = [];
  for (const [index, scale] of scales.entries()) {
    const { data, info } = await sharp(input)
      .rotate()
      .resize({
        width: boxWidth * scale,
        height: boxHeight && boxHeight * scale,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: index ? quality : smallestQuality, smartSubsample: true, effort: 5 })
      .toBuffer({ resolveWithObject: true });
    if (copies.at(-1)?.width === info.width) break; // The original has no more detail.
    copies.push({ width: info.width, type: "webp", data });
  }
  // Re-encoding a full-size photo must pay off; otherwise serve its exact bytes.
  const largest = copies.at(-1);
  if (largest.width === autoOrient.width && largest.data.length > input.length * (1 - minSaving)) {
    Object.assign(largest, { type: format, data: input });
  }
  // A smaller copy is only worth having if it is clearly lighter than the next one.
  const kept = copies.filter((copy, index) => {
    const next = copies[index + 1];
    return !next || copy.data.length <= next.data.length * (1 - minSaving);
  });
  const result = { key, ratio, files: [], before: input.length, after: largest.data.length };
  for (const { width, type, data } of kept) {
    const file = `${width}.${type}`;
    await writeFile(path.join(outDir, `${key}-${file}`), data);
    result.files.push(file);
  }
  // A preview would show through transparent pictures, so skip those.
  if (blur && (await sharp(input).stats()).isOpaque) {
    const tiny = await sharp(input)
      .rotate().resize({ width: 16, height: 16, fit: "inside" }).webp({ quality: 30 }).toBuffer();
    result.blur = tiny.toString("base64");
  }
  return result;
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
        state[url] = await optimize(url, profile, previous[url]?.files && previous[url]);
      } catch (error) {
        failures.push(url);
        console.warn(`Using original: ${url} (${error.message})`);
      }
    }
  })
);

const manifest = {};
const used = new Set();
for (const [url] of jobs) {
  if (!state[url]?.files.length) continue;
  const { key, ratio, files, blur } = state[url];
  manifest[url] = { key, ratio, files, blur };
  files.forEach((file) => used.add(`${key}-${file}`));
}
for (const file of await readdir(outDir)) if (!used.has(file)) await rm(path.join(outDir, file));
await writeFile(stateFile, JSON.stringify(state));
await writeFile(manifestFile, JSON.stringify(manifest));

const sum = (field) => Object.values(state).reduce((total, item) => total + item[field], 0) / 1e6;
console.log(
  `Images: ${jobs.length} total, ${Object.keys(manifest).length} optimized (${used.size} files), ${failures.length} failed; ` +
    `${sum("before").toFixed(1)} MB -> ${sum("after").toFixed(1)} MB (largest copies)`
);
