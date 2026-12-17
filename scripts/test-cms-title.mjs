import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const { projectName } = require("../lib/project-name.ts");
const { resolveTitle } = require("next/dist/lib/metadata/resolvers/resolve-title");

function loadModule(path, imports) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const module = { exports: {} };
  new Function("require", "module", "exports", outputText)(
    (name) => imports[name] ?? {}, module, module.exports,
  );
  return module.exports;
}

const font = () => ({});
const { metadata: root } = loadModule("../app/layout.tsx", {
  "next/font/google": { Inter: font, JetBrains_Mono: font, Source_Serif_4: font },
  "@/lib/base-url": { getBaseUrl: () => "https://cms.example.com" },
});

function branchMetadata({ user = { id: "editor" }, tokenError = false, config = null } = {}) {
  const { generateMetadata } = loadModule("../app/(main)/[owner]/[repo]/[branch]/layout.tsx", {
    react: { cache: (fn) => fn },
    "@/lib/project-name": { projectName },
    "@/lib/session-server": { getServerSession: async () => ({ user }) },
    "@/lib/token": { getToken: async () => {
      if (tokenError) throw Object.assign(new Error("Access denied"), { status: 403 });
      return { token: "test-token" };
    } },
    "@/lib/config-store": { getConfig: async (_owner, _repo, branch, options) => {
      assert.equal(branch, "draft/editorial");
      assert.equal(await options.getToken(), "test-token");
      return config;
    } },
  });
  return generateMetadata({
    params: Promise.resolve({ owner: "owner", repo: "webs-obsah-mobilut", branch: "draft%2Feditorial" }),
  });
}

test("the project title uses its configured domain and the CMS suffix", async () => {
  const metadata = await branchMetadata({
    config: { repo: "webs-obsah-mobilut", object: { site: { url: "https://www.mobilut.com" } } },
  });
  assert.equal(resolveTitle(metadata.title, root.title.template).absolute, "mobilut.com | CMS");
});

test("a repository accessible without a CMS config falls back to its project label", async () => {
  const metadata = await branchMetadata();
  assert.equal(resolveTitle(metadata.title, root.title.template).absolute, "mobilut | CMS");
});

test("sign-in and inaccessible projects use the generic CMS title", async () => {
  assert.equal(resolveTitle(root.title).absolute, "CMS");
  assert.deepEqual(await branchMetadata({ user: null }), {});
  assert.deepEqual(await branchMetadata({ tokenError: true }), {});
});
