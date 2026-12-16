import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

function load(file, dependencies = {}) {
  const source = readFileSync(new URL("../" + file, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("require", "exports", outputText)((name) => {
    assert.ok(name in dependencies, "Unexpected dependency " + name);
    return dependencies[name];
  }, exports);
  return exports;
}

function harness({ admin = false, invited = false, missing = false, personalOwner = false, githubPush } = {}) {
  const requests = [];
  const { getToken, listAdminContentRepos } = load("lib/token.ts", {
    react: { cache: (callback) => callback },
    "@octokit/app": {
      App: class {
        octokit = { request: async (route, params) => {
          requests.push({ route, params });
          if (missing || (personalOwner && route === "GET /orgs/{org}/installation")) {
            throw Object.assign(new Error("App is not installed"), { status: 404 });
          }
          return { data: { id: 42 } };
        } };
      },
    },
    "@/lib/crypto": { decrypt: async () => "test-token" },
    "@/lib/utils/octokit": { createOctokitInstance: () => ({
      rest: { repos: { get: async () => ({ data: { permissions: { pull: true, push: githubPush } } }) } },
      paginate: async (_route, _params, map) => map({ data: [
        { owner: { login: "Leadgen-labs-cz" }, name: "webs-obsah-demo", default_branch: "main" },
        { owner: { login: "Leadgen-labs-cz" }, name: "private-code" },
        { owner: { login: "Other" }, name: "webs-obsah-other" },
      ] }),
    }) },
    "@/db": { db: { query: {
      githubInstallationTokenTable: { findFirst: async () => ({ expiresAt: new Date(Date.now() + 120_000) }) },
      collaboratorTable: { findFirst: async () => invited && { role: invited === true ? "manager" : invited } },
    } } },
    "@/db/schema": { githubInstallationTokenTable: { installationId: "installationId" } },
    "drizzle-orm": { eq: () => true },
    "@/lib/github-account": { getGithubAccount: async () => githubPush === undefined ? null : { accessToken: "user-token" } },
    "@/lib/api-error": { createHttpError: (message, status) => Object.assign(new Error(message), { status }) },
    "@/lib/collaborator-access": { collaboratorMatchesUserForRepo: () => true },
    "@/lib/admin": { hasAdminAccess: () => admin },
    "@/lib/webs/content-repositories": load("lib/webs/content-repositories.ts"),
  });
  const user = { emailVerified: true, id: "user", email: "user@example.test" };
  return { requests, getToken: (owner, repo, write) => getToken(user, owner, repo, write), list: (owner) => listAdminContentRepos(user, owner) };
}

test("superadmin without GitHub or invitations opens content in both organizations", async () => {
  const cms = harness({ admin: true });
  for (const owner of ["leadgen-labs", "Leadgen-labs-cz"]) {
    assert.deepEqual(await cms.getToken(owner, "webs-obsah-demo"), { token: "test-token", source: "installation" });
    assert.deepEqual(cms.requests.at(-1).params, { owner, repo: "webs-obsah-demo" });
  }
});

test("ordinary users and unrelated repositories still require existing access", async () => {
  const admin = harness({ admin: true });
  const client = harness();
  await assert.rejects(admin.getToken("Leadgen-labs", "private-code"), { status: 403 });
  await assert.rejects(admin.getToken("Other", "webs-obsah-demo"), { status: 403 });
  await assert.rejects(client.getToken("Leadgen-labs", "webs-obsah-demo"), { status: 403 });
  assert.deepEqual(admin.requests.concat(client.requests), []);
  assert.equal((await harness({ invited: true }).getToken("Leadgen-labs", "webs-obsah-demo")).source, "installation");
});

test("GitHub read access does not imply write access, but a scoped CMS invitation still grants editing", async () => {
  const owner = "leadgen-labs-cz", repo = "webs-obsah-demo";
  const reader = harness({ githubPush: false });
  assert.deepEqual(await reader.getToken(owner, repo), { token: "user-token", source: "user" });
  await assert.rejects(reader.getToken(owner, repo, true), { status: 403 });
  assert.deepEqual(reader.requests, []);
  const editor = harness({ githubPush: true });
  assert.deepEqual(await editor.getToken(owner, repo, true), { token: "user-token", source: "user" });
  const invited = harness({ githubPush: false, invited: true });
  assert.deepEqual(await invited.getToken(owner, repo, true), { token: "test-token", source: "installation" });
  assert.deepEqual(invited.requests[0].params, { owner, repo });
});

test("listing uses the app only for superadmins and returns matching content repositories", async () => {
  assert.deepEqual((await harness({ admin: true }).list("Leadgen-labs-cz")).map(({ repo }) => repo), ["webs-obsah-demo"]);
  for (const [cms, owner] of [[harness(), "Leadgen-labs-cz"], [harness({ admin: true }), "Other"]]) {
    assert.deepEqual(await cms.list(owner), []);
    assert.deepEqual(cms.requests, []);
  }
});

test("an uninstalled repository does not grant access", async () => {
  const cms = harness({ admin: true, missing: true });
  await assert.rejects(cms.getToken("Leadgen-labs", "webs-obsah-demo"), { status: 403 });
  assert.deepEqual(await cms.list("Leadgen-labs"), []);
});

test("listing supports a GitHub App installation on a personal owner", async () => {
  const cms = harness({ admin: true, personalOwner: true });
  await cms.list("Leadgen-labs");
  assert.deepEqual(cms.requests.at(-1), {
    route: "GET /users/{username}/installation",
    params: { username: "Leadgen-labs" },
  });
});

test("site invitations use CMS membership and verify the installed website before granting access", async () => {
  const owner = "Leadgen-labs-cz";
  const repo = "webs-obsah-demo";
  const admin = { id: "admin", emailVerified: true };
  const manager = { id: "manager", emailVerified: true };
  const reads = [];
  const repositories = load("lib/webs/content-repositories.ts");
  const shared = load("lib/authz-shared.ts", { "@/lib/webs/content-repositories": repositories });
  const access = load("lib/project-access.ts", {
    "server-only": {},
    "@/lib/admin": { hasAdminAccess: user => user.id === admin.id },
    "@/lib/api-error": { createHttpError: (message, status) => Object.assign(new Error(message), { status }) },
    "@/lib/authz-shared": shared,
    "@/lib/authz-server": { requireGithubRepoWriteAccess: () => { throw Error("Outside website scope"); } },
    "@/lib/github-app": {},
    "@/lib/collaborator-access": { collaboratorMatchesUserForRepo: (user, org, name) =>
      user.id === manager.id && org === owner && name === repo },
    "@/db": { db: { query: { collaboratorTable: { findFirst: async ({ where }) => where && { role: "manager" } } } } },
    "@/lib/token": { getRepoInstallation: async () => ({ id: 7, token: "app" }) },
    "@/lib/utils/octokit": { createOctokitInstance: token => {
      assert.equal(token, "app");
      return { rest: { repos: {
        get: async () => ({ data: { id: 42, name: repo, default_branch: "live", owner: { login: owner, id: 1 } } }),
        getContent: async params => {
          reads.push(params);
          return { data: { type: "file", content: reads.length <= 2 ? "fixture" : "" } };
        },
      } } };
    } },
  });
  for (const user of [admin, manager]) {
    const result = await access.requireProjectAccessManager(user, owner, repo, true);
    assert.equal(result.installation.id, 7);
    assert.deepEqual(reads.at(-1), { owner, repo, path: ".pages.yml", ref: "live" });
  }
  await assert.rejects(access.requireProjectAccessManager(manager, owner, "webs-obsah-other", true), { status: 403 });
  await assert.rejects(access.requireProjectAccessManager({ ...manager, emailVerified: false }, owner, repo, true), { status: 403 });
  await assert.rejects(access.requireProjectAccessManager({ id: "other", githubUsername: "someone", emailVerified: true }, owner, repo), { status: 403 });
  await assert.rejects(access.requireProjectAccessManager(admin, "Other", repo), /Outside website scope/);
  assert.equal(reads.length, 2);
  await assert.rejects(access.requireProjectAccessManager(manager, owner, repo, true), /Cannot read/);
});

test("CMS role limits precede personal GitHub access for each website", async () => {
  for (const role of ["editor", "reader"]) {
    const cms = harness({ invited: role, githubPush: true });
    const read = await cms.getToken("Leadgen-labs-cz", "webs-obsah-demo");
    assert.equal(read.role, role);
    for (const operation of [true, "manage", ...(role === "reader" ? ["edit"] : [])]) {
      await assert.rejects(cms.getToken("Leadgen-labs-cz", "webs-obsah-demo", operation), { status: 403 });
    }
    if (role === "editor") assert.equal((await cms.getToken("Leadgen-labs-cz", "webs-obsah-demo", "edit")).role, role);
  }
});
