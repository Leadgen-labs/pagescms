#!/usr/bin/env node
// Read-only inventory of configurable CMS surfaces. Pass one or more .pages.yml fixtures.
import { readFile } from "node:fs/promises";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const pilot = fileURLToPath(new URL("../../../webs-obsah-demo-cms-smoke/.pages.yml", import.meta.url));
const args = process.argv.slice(2);
const paths = (args.length ? args : [pilot]).map((path) => resolve(path));

function visit(node, parent = []) {
  const route = [...parent, node.name ?? "(without ID)"];
  const props = [
    node.type ? "type=" + node.type : "",
    node.path ? "path=" + node.path : "",
    node.input ? "input=" + node.input : "",
    node.workflow ? "workflow=" + node.workflow : "",
    node.list ? "list" : "",
  ].filter(Boolean);
  console.log(route.join(" > ") + "	" + (node.label ?? node.name) + "	" + props.join(" · "));
  for (const child of node.items ?? []) visit(child, route);
}

for (const path of paths) {
  const config = parse(await readFile(path, "utf8"));
  console.log("\n" + (relative(process.cwd(), path) || path));
  for (const section of ["content", "media", "actions"]) {
    for (const item of config[section] ?? []) visit(item, [section]);
  }
}
