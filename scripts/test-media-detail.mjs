import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { crc32 } from "node:zlib";
import sharp from "sharp";
import ts from "typescript";

const require = createRequire(import.meta.url);
function compile(path, deps = {}) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const target = { exports: {} };
  new Function("require", "module", "exports", outputText)(name => deps[name] ?? require(name), target, target.exports);
  return target.exports;
}
const errors = compile("../lib/api-error.ts");
const metadata = compile("../lib/webs/media-metadata.ts", { "@/lib/api-error": errors });
const mediaImage = compile("../lib/webs/media-image.ts", { "./content-repositories": compile("../lib/webs/content-repositories.ts") });
const boundedBody = compile("../lib/bounded-request-body.ts", { "./api-error": errors });
const optimizer = compile("../lib/webs/optimize-media-image.ts", { "@/lib/api-error": errors, "./media-image": mediaImage });
const mediaDeps = {
  "@/lib/api-error": errors, "@/lib/webs/media-metadata": metadata, "@/lib/webs/media-image": mediaImage,
  "@/lib/bounded-request-body": boundedBody, "@/lib/webs/optimize-media-image": optimizer,
};
const initialSha = "a".repeat(40);
const original = await sharp({ create: { width: 3000, height: 500, channels: 4, background: "#d0604066" } })
  .png({ compressionLevel: 0 }).toBuffer();
const gitBlobSha = bytes => createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
const path = "media/obrazky/art.png";
const coordinates = { owner: "Leadgen-labs", repo: "webs-obsah-demo", branch: "main", name: "obrazky", path };
const route = { params: Promise.resolve(coordinates) };
function harness({ push = true } = {}) {
  let sha = initialSha, head = "head", index = null;
  const commits = [], blobs = [], cached = [];
  let nextTree;
  const github = { rest: { repos: {
    get: async () => ({ data: { permissions: { push } } }),
    getContent: async ({ path }) => {
      if (path === metadata.MEDIA_METADATA_PATH) {
        if (!index) throw errors.createHttpError("No entry", 404);
        return { data: { type:"file", encoding:"base64", content:Buffer.from(index).toString("base64") } };
      }
      return { data: { path, sha, type:"file", name:"art.png", size:original.length } };
    },
  }, git: {
    getRef: async () => ({ data: { object: { sha:head } } }),
    getBlob: async () => ({ data:{content: original.toString("base64")} }),
    createBlob: async ({ content }) => {
      const bytes = Buffer.from(content, "base64");
      blobs.push(bytes);
      return { data: { sha: gitBlobSha(bytes) } };
    },
    getCommit: async () => ({ data: { tree: { sha:"base" } } }),
    createTree: async ({ tree }) => { nextTree=tree;return { data:{sha:"tree"} }; },
    createCommit: async () => ({ data:{sha:"next"} }),
    updateRef: async ({ force }) => {
      assert.equal(force,false);
      index = nextTree.find(file=>file.path===metadata.MEDIA_METADATA_PATH).content;
      sha = nextTree.find(file=>file.path===path)?.sha ?? sha;
      head = "next";commits.push(nextTree);
    },
  } } };
  const api = compile("../app/api/[owner]/[repo]/[branch]/asset/[name]/[path]/route.ts", {
    ...mediaDeps, "@/lib/base-url":{hasAppOrigin:req=>req.headers.get("origin")==="https://cms.test"},
    "@/lib/api-repo-context":{getRepoReadContext:async()=>({token:"read",user:{name:"Editor"},config:{object:{}}})},
    "@/lib/github-cache-file":{setBranchHeadSha(){},updateFileCache:async (...args) => { cached.push(args.at(-1)); }},
    "@/lib/schema":{getSchemaByName:(_,name)=>name==="obrazky"?{input:"media/obrazky",extensions:["png"]}:null},
    "@/lib/token":{getToken:async()=>({token:"write",source:"user"})},
    "@/lib/utils/octokit":{createOctokitInstance:()=>github},
  });
  const request = new Request("https://cms.test");
  return {
    api, commits, blobs, cached, request,
    async save({ version = metadata.metadataVersion(), asset = initialSha, image, origin = "https://cms.test", alt = "Popis obrázku", repo = coordinates.repo } = {}) {
      const form = new FormData();
      for (const [k,v] of Object.entries({ title:"Obrázek",alt,description:"Podrobnosti",sha:asset,version })) form.set(k,v);
      if (image) form.set("image",new Blob([image]),"art.png");
      return api.POST(new Request("https://cms.test",{method:"POST",headers:{origin},body:form}), { params: Promise.resolve({ ...coordinates, repo }) });
    },
  };
}

test("metadata persists across reads and changing it does not rewrite the image", async () => {
  const h=harness();
  assert.equal((await h.save()).status,200);
  const { data } = await (await h.api.GET(h.request,route)).json();
  assert.equal(data.metadata.alt,"Popis obrázku");
  assert.equal(data.sha,initialSha);
  assert.deepEqual(h.commits[0].map(file=>file.path),[metadata.MEDIA_METADATA_PATH]);
  assert.equal((await h.save()).status,409);
  assert.equal(h.commits.length,1);
  assert.equal(h.blobs.length,0);
});

test("replacement and its metadata are committed together under the same media path", async () => {
  const h=harness();
  const response = await h.save({image:original});
  assert.equal(response.status,200);
  const [saved] = h.blobs;
  assert.ok(saved.length < original.length);
  assert.equal((await sharp(saved).metadata()).width,2400);
  const replacementSha = gitBlobSha(saved);
  const { data } = await response.json();
  assert.equal(data.size, saved.length);
  assert.equal(h.cached[0].size, saved.length);
  assert.equal(h.cached[0].sha, replacementSha);
  assert.equal(h.commits.length,1);
  assert.equal(h.commits[0].find(file=>file.path===path).sha,replacementSha);
  const index = JSON.parse(h.commits[0].find(file=>file.path===metadata.MEDIA_METADATA_PATH).content);
  assert.equal(index[path].assetSha,replacementSha);
  assert.equal(index[path].alt,"Popis obrázku");
});

test("media writes respect write access, same origin and matching image format", async () => {
  const h=harness({push:false});
  assert.equal((await h.save()).status,403);
  const authorized=harness();
  assert.equal((await authorized.save({origin:"https://other.test"})).status,403);
  assert.equal((await authorized.save({image:Buffer.from("not a PNG")})).status,415);
  assert.equal(authorized.commits.length,0);
  assert.equal(authorized.blobs.length,0);
});

test("access is scoped to the configured collection and authenticated image reads are not cached", async () => {
  const h=harness();
  const result = await h.api.GET(new Request("https://cms.test?image=1"),route);
  assert.equal(result.headers.get("content-type"),"image/png");
  assert.match(result.headers.get("cache-control"),/no-store/);
  assert.deepEqual(Buffer.from(await result.arrayBuffer()),original);
  const outside = {params:Promise.resolve({...await route.params,path:"media/dokumenty/art.png"})};
  assert.equal((await h.api.GET(h.request,outside)).status,400);
});

test("non-Webs replacement retains the original bytes", async () => {
  const h = harness();
  assert.equal((await h.save({ image: original, repo: "other-repo" })).status, 200);
  assert.deepEqual(h.blobs[0], original);
});

test("large JPEGs apply EXIF orientation including mirrored orientations", async () => {
  const width = 3000, height = 750;
  const pixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) pixels[(y * width + x) * 3 + (x < width / 2 ? 0 : 2)] = 255;
  }
  for (const orientation of [2, 6]) {
    const input = await sharp(pixels, { raw: { width, height, channels: 3 } }).withMetadata({ orientation }).jpeg({ quality: 100 }).toBuffer();
    const result = await optimizer.optimizeMediaImage(input, "image/jpeg");
    const info = await sharp(result).metadata();
    assert.ok(result.length < input.length);
    assert.equal(info.format, "jpeg");
    assert.equal(info.orientation, undefined);
    assert.deepEqual([info.width, info.height], orientation === 2 ? [2400, 600] : [600, 2400]);
    const rgb = await sharp(result).extract({ left: 20, top: 20, width: 1, height: 1 }).raw().toBuffer();
    assert.ok(orientation === 2 ? rgb[2] > 240 && rgb[0] < 15 : rgb[0] > 240 && rgb[2] < 15);
  }
});

test("PNG and WebP preserve transparency and keep the original raster format", async () => {
  const width = 3000, height = 500;
  const raw = Buffer.alloc(width * height * 4);
  let state = 17;
  for (let i = 0; i < raw.length; i += 4) {
    state = Math.imul(1664525, state) + 1013904223;
    raw[i] = raw[i + 1] = raw[i + 2] = state >>> 24;
    raw[i + 3] = 102;
  }
  const webp = await sharp(raw, { raw: { width, height, channels: 4 } }).webp({ lossless: true }).toBuffer();
  for (const [type, input, format] of [["image/png", original, "png"], ["image/webp", webp, "webp"]]) {
    const result = await optimizer.optimizeMediaImage(input, type);
    const info = await sharp(result).metadata();
    assert.equal(info.format, format);
    assert.equal(info.width, 2400);
    assert.equal(info.hasAlpha, true);
    const sample = await sharp(result).extract({ left: 50, top: 50, width: 1, height: 1 }).raw().toBuffer();
    assert.equal(sample[3], 102);
    assert.ok(result.length < input.length);
  }
});

function pngChunk(type, data) {
  const chunk = Buffer.alloc(data.length + 12);
  chunk.writeUInt32BE(data.length);
  chunk.write(type, 4);
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
  return chunk;
}

test("APNG and animated WebP pass through unchanged", async () => {
  const width = 2500, height = 2;
  const png = await sharp({ create: { width, height, channels: 4, background: "#d0302088" } }).png().toBuffer();
  const actl = Buffer.alloc(8);
  actl.writeUInt32BE(1);
  const frame = Buffer.alloc(26);
  frame.writeUInt32BE(width, 4);
  frame.writeUInt32BE(height, 8);
  frame.writeUInt16BE(1, 20);
  frame.writeUInt16BE(10, 22);
  const apng = Buffer.concat([png.subarray(0, 33), pngChunk("acTL", actl), pngChunk("fcTL", frame), png.subarray(33)]);
  const raw = Buffer.concat([Buffer.alloc(width * height * 3, 10), Buffer.alloc(width * height * 3, 200)]);
  const webp = await sharp(raw, { raw: { width, height: height * 2, pageHeight: height, channels: 3 } }).webp({ delay: [100, 100] }).toBuffer();
  for (const [type, input] of [["image/png", apng], ["image/webp", webp]]) {
    assert.equal(mediaImage.isAnimatedMediaImage(input, type), true);
    assert.deepEqual(await optimizer.optimizeMediaImage(input, type), input);
  }
});

test("small files are identical and invalid or oversized images are rejected", async () => {
  const tiny = await sharp({ create: { width: 20, height: 30, channels: 3, background: "blue" } }).jpeg().toBuffer();
  assert.deepEqual(await optimizer.optimizeMediaImage(tiny, "image/jpeg"), tiny);
  await assert.rejects(optimizer.optimizeMediaImage(tiny, "image/png"), { status: 415 });
  await assert.rejects(optimizer.optimizeMediaImage(tiny.subarray(0, -8), "image/jpeg"), { status: 422 });
  await assert.rejects(optimizer.optimizeMediaImage(Buffer.alloc(mediaImage.MEDIA_SIZE_LIMIT + 1), "image/jpeg"), { status: 413 });
  const manyPixels = await sharp({ create: { width: 8000, height: 5001, channels: 3, background: "black" } }).jpeg().toBuffer();
  await assert.rejects(optimizer.optimizeMediaImage(manyPixels, "image/jpeg"), { status: 413 });
  assert.throws(() => optimizer.decodeMediaBase64("^^^"), { status: 422 });
  assert.equal(optimizer.decodeMediaBase64(Buffer.alloc(mediaImage.MEDIA_SIZE_LIMIT).toString("base64")).length, mediaImage.MEDIA_SIZE_LIMIT);
});

test("streamed JSON and multipart bodies are capped without Content-Length", async () => {
  const streaming = bytes => new Request("https://cms.test", {
    method: "POST", duplex: "half",
    body: new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(bytes)); controller.close(); } }),
  });
  assert.equal((await boundedBody.readBoundedRequestBody(streaming(4), 4)).length, 4);
  await assert.rejects(boundedBody.readBoundedRequestBody(streaming(5), 4), { status: 413 });
  const h = harness();
  assert.equal((await h.save({ image: Buffer.alloc(mediaImage.MEDIA_FORM_BODY_LIMIT) })).status, 413);
  assert.equal(h.blobs.length, 0);
});

test("the shared library/editor upload route sends optimized bytes to GitHub and leaves other uploads alone", async (t) => {
  const saved = [], cached = [];
  const fileUtils = compile("../lib/utils/file.ts");
  const api = compile("../app/api/[owner]/[repo]/[branch]/files/[path]/route.ts", {
    ...mediaDeps,
    "@/lib/operations": {},
    "@/lib/preserve-date-fields": {},
    "@/fields/registry": {},
    "@/lib/config": {},
    "@/lib/serialization": {},
    "@/lib/config-store": { getConfig: async () => ({ object: {} }) },
    "@/lib/schema": { getSchemaByName: () => ({ input: "media/obrazky", extensions: ["png", "gif"] }) },
    "@/lib/utils/file": fileUtils,
    "@/lib/authz-shared": {},
    "@/lib/token": { getToken: async () => ({ token: "write" }) },
    "@/lib/utils/octokit": {
      createOctokitInstance: () => ({ rest: { repos: {
        createOrUpdateFileContents: async ({ content, path }) => {
          const bytes = Buffer.from(content, "base64");
          saved.push(bytes);
          return { data: {
            content: { path, name: fileUtils.getFileName(path), sha: gitBlobSha(bytes), size: bytes.length },
            commit: { sha: "commit", committer: { date: "2026-01-01T00:00:00Z" } },
          } };
        },
      } } }),
    },
    "@/lib/github-cache-file": { updateFileCache: async (...args) => { cached.push(args.at(-1)); } },
    "@/lib/commit-message": compile("../lib/commit-message.ts", { "@/lib/utils/file": fileUtils }),
    "@/lib/session-server": { requireApiUserSession: async () => ({ user: { name: "Editor" } }) },
    "@/lib/editorial-article": {},
    "@/lib/editorial-page-reference": {},
    "@/lib/editorial-revision": {},
    "@/lib/webs/visual-page": { requiresVisualPageDraft: () => false },
  });
  const upload = (bytes, overrides = {}) => api.POST(new Request("https://cms.test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "media", name: "obrazky", content: bytes.toString("base64") }),
  }), { params: Promise.resolve({ ...coordinates, ...overrides }) });
  const response = await upload(original);
  assert.equal(response.status, 200);
  const { data } = await response.json();
  assert.equal(data.path, path);
  assert.ok(saved[0].length < original.length);
  assert.equal((await sharp(saved[0]).metadata()).width, 2400);
  assert.equal(data.size, saved[0].length);
  assert.equal(cached[0].sha, gitBlobSha(saved[0]));
  assert.equal(cached[0].size, saved[0].length);
  assert.equal(cached[0].content, undefined);
  assert.equal((await upload(original, { repo: "other-repo" })).status, 200);
  assert.deepEqual(saved[1], original);
  const gif = await sharp({ create: { width: 10, height: 10, channels: 3, background: "blue" } }).gif().toBuffer();
  assert.equal((await upload(gif, { path: "media/obrazky/art.gif" })).status, 200);
  assert.deepEqual(saved[2], gif);
  t.mock.method(console, "error", () => {});
  assert.equal((await upload(gif)).status, 415);
  assert.equal((await upload(original.subarray(0, -1024))).status, 422);
  assert.equal((await upload(original, { path: "media/obrazky-other/art.png" })).status, 400);
  assert.equal(saved.length, 3);
});
