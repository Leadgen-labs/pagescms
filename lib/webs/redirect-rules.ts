export const redirectStatuses = [301, 302, 303, 307, 308] as const;
export type RedirectRule = {
  id?: string;
  from: string;
  to: string;
  status: number;
  enabled?: boolean;
  mode: "http" | "javascript";
  query: "exact" | "ignore" | "pass";
  ignoreCase?: boolean;
  ignoreTrailing?: boolean;
};

const origin = "https://redirect.invalid";
const normalized = (path: string) => path.toLowerCase().replace(/\/$/, "");

// Keep validation aligned with Webs' exact-match redirect runtime.
export function redirectIssue(rules: RedirectRule[]) {
  if (rules.length > 10_000) return { kind: "limit" as const, path: "" };
  const keys = new Set<string>();
  const indexed = new Map<string, { rule: RedirectRule; from: URL; to: URL }[]>();
  const active = [];
  for (const rule of rules) {
    const from = URL.parse(rule.from, origin);
    const to = URL.parse(rule.to, origin);
    if (!from || !/^\/(?!\/)/.test(rule.from) || /[\s\\#]/.test(rule.from) || from.origin !== origin)
      return { kind: "source" as const, path: rule.from };
    if (!to || !/^(?:https?:\/\/|\/(?!\/))/.test(rule.to) || /[\s\\]/.test(rule.to) || to.username || to.password
      || (rule.to.startsWith("/") && to.origin !== origin)) return { kind: "target" as const, path: rule.from };
    if (!redirectStatuses.some(status => status === Number(rule.status)) || !["http", "javascript"].includes(rule.mode)
      || !["exact", "ignore", "pass"].includes(rule.query)) return { kind: "type" as const, path: rule.from };
    if (rule.enabled === false) continue;
    const key = (rule.ignoreCase ? rule.from.toLowerCase() : rule.from).replace(rule.ignoreTrailing ? /\/$/ : /$^/, "") + "|" + rule.query;
    if (keys.has(key)) return { kind: "duplicate" as const, path: rule.from };
    keys.add(key);
    const item = { rule, from, to };
    active.push(item);
    const path = normalized(from.pathname);
    if (!indexed.has(path)) indexed.set(path, []);
    indexed.get(path)!.push(item);
  }
  const done = new Set<string>();
  const match = (request: URL) => indexed.get(normalized(request.pathname))?.find(({ rule, from }) => {
    const path = (value: string) => (rule.ignoreCase ? value.toLowerCase() : value).replace(rule.ignoreTrailing ? /\/$/ : /$^/, "");
    return path(request.pathname) === path(from.pathname) && (rule.query !== "exact" || request.search === from.search);
  });
  const usedKeys = new Set(active.flatMap(({ from, to }) => [...from.searchParams.keys(), ...to.searchParams.keys()]));
  let probeKey = "_redirect_check";
  while (usedKeys.has(probeKey)) probeKey += "_";
  for (const start of active) {
    const alternate = new URL(start.from.href);
    alternate.search = `?${probeKey}=1`;
    for (const input of start.rule.query === "exact" ? [start.from] : [start.from, alternate]) {
      const visited = new Set<string>();
      let request: URL = input;
      while (!done.has(request.href)) {
        if (visited.has(request.href)) return { kind: "cycle" as const, path: start.rule.from };
        visited.add(request.href);
        const node = match(request);
        if (!node || !node.rule.to.startsWith("/")) break;
        const target: URL = new URL(node.to.href);
        if (node.rule.query === "pass") for (const [key, value] of request.searchParams) {
          if (!target.searchParams.has(key)) target.searchParams.append(key, value);
        }
        request = target;
      }
      for (const state of visited) done.add(state);
    }
  }
  return null;
}
