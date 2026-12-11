import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
const { redirectIssue } = createRequire(import.meta.url)("../lib/webs/redirect-rules.ts");
const rule = (from, to, other = {}) => ({ from, to, status: 301, mode: "http", enabled: true, query: "ignore", ...other });

test("redirects reject normalized loops and unsafe destinations", () => {
  assert.equal(redirectIssue([rule("/Ceremony", "/ceremony/", { ignoreCase: true, ignoreTrailing: true })]).kind, "cycle");
  assert.equal(redirectIssue([rule("/old", "/new"), rule("/new", "/old")]).kind, "cycle");
  assert.equal(redirectIssue([rule("/a", "/b", { query: "pass" }), rule("/b?x=1", "/a?x=1", { query: "exact" })]).kind, "cycle");
  assert.equal(redirectIssue([rule("/a", "/b", { query: "ignore" }), rule("/b?x=1", "/a?x=1", { query: "exact" })]), null);
  assert.equal(redirectIssue([rule("/old", "//example.test")]).kind, "target");
  assert.equal(redirectIssue([rule("/old", "https://user@example.test")]).kind, "target");
  assert.equal(redirectIssue([rule("/old", "/new"), rule("/old", "/elsewhere")]).kind, "duplicate");
  assert.equal(redirectIssue([rule("/old", "/new"), rule("/new", "/old", { enabled: false })]), null);
});
