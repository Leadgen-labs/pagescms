import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { requireApiUserSession } from "@/lib/session-server";
import { getUserToken } from "@/lib/token";
import { createOctokitInstance } from "@/lib/utils/octokit";
import { callWebsBot } from "@/lib/webs/bot";

export const dynamic = "force-dynamic";

const headers = {
  "cache-control": "private, no-store",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};
const unavailable = () => new Response("Attachment unavailable", { status: 404, headers });

export async function GET(request: Request, context: { params: Promise<{ marker: string }> }) {
  const { marker } = await context.params;
  if (marker === "readiness") {
    const nonce = request.headers.get("x-webs-attachment-challenge");
    const secret = process.env.WEBS_BOT_SECRET;
    if (!nonce || !/^[a-f0-9-]{36}$/.test(nonce) || !secret ||
        !process.env.GITHUB_APP_CLIENT_ID || !process.env.GITHUB_APP_CLIENT_SECRET) return unavailable();
    const signature = request.headers.get("x-webs-attachment-signature");
    if (!signature || !/^[a-f0-9]{64}$/.test(signature) || !timingSafeEqual(
      Buffer.from(signature, "hex"), createHmac("sha256", secret).update("webs-attachment-challenge-v1:" + nonce).digest(),
    )) return unavailable();
    try {
      const { status, data } = await callWebsBot("/cms/issue-report", { op: "attachment-readiness", nonce });
      if (status !== 200 || data.nonce !== nonce) return unavailable();
      return new Response(null, { status: 204, headers: {
        ...headers,
        "x-webs-attachment-proof": createHmac("sha256", secret).update("webs-attachment-reader-v1:" + nonce).digest("hex"),
        "x-webs-jpeg-proof": createHmac("sha256", secret).update("webs-jpeg-reader-v1:" + nonce).digest("hex"),
        "x-webs-archive-proof": createHmac("sha256", secret).update("webs-archive-reader-v1:" + nonce).digest("hex"),
      } });
    } catch { return unavailable(); }
  }
  const staffCheck = marker === "staff-readiness";
  if (!staffCheck && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(marker)) return unavailable();
  try {
    const session = await requireApiUserSession();
    if ("response" in session) return new Response("Sign in with a linked GitHub account to view the attachment", { status: 401, headers });
    // Use the reader's GitHub OAuth token exclusively. A CMS installation
    // token or Admin role would disclose pixels after tracker access is revoked.
    const token = await getUserToken(session.user.id);
    const octokit = createOctokitInstance(token);
    if (staffCheck) {
      const repo = { owner: "Leadgen-labs-cz", repo: "webs" };
      const { data: info } = await octokit.rest.repos.get(repo);
      if (info.id !== 1418785627 || info.full_name.toLowerCase() !== "leadgen-labs-cz/webs" ||
          !info.private || info.visibility !== "private" || !info.has_issues) return unavailable();
      await octokit.rest.issues.listForRepo({ ...repo, per_page: 1 });
      return new Response(null, { status: 204, headers });
    }
    const preview = new URL(request.url).searchParams.get("view") === "preview";
    const { status, data } = await callWebsBot("/cms/issue-report", { op: "attachment-info", marker, ...(preview ? { preview } : {}) });
    if (status !== 200) return unavailable();
    const { repository, repositoryId, issueNumber } = data;
    if (typeof repository !== "string" || !/^[a-z0-9-]+\/[a-z0-9_.-]+$/i.test(repository) ||
        !Number.isSafeInteger(repositoryId) || !Number.isSafeInteger(issueNumber)) return unavailable();
    const [owner, repo] = repository.split("/");
    if (!owner || !repo) return unavailable();
    const { data: repoInfo } = await octokit.rest.repos.get({ owner, repo });
    if (!repoInfo.private || repoInfo.visibility !== "private" || repoInfo.id !== repositoryId ||
        repoInfo.full_name.toLowerCase() !== repository.toLowerCase()) return unavailable();
    const { data: issue } = await octokit.rest.issues.get({ owner, repo, issue_number: issueNumber });
    if (issue.number !== issueNumber || issue.pull_request || issue.repository_url.toLowerCase() !==
        `https://api.github.com/repos/${repository}`.toLowerCase()) return unavailable();

    const identity = { marker, repository, repositoryId, issueNumber };
    if (preview) {
      const archive = await callWebsBot("/cms/issue-report", { op: "snapshot-read", ...identity });
      const fallback = typeof issue.body === "string" &&
        /### Webs capture context\n\n```json\n([\s\S]*?)\n```/.exec(issue.body)?.[1];
      return previewPage(marker, archive.status === 200 ? archive.data : undefined, fallback || undefined);
    }
    const image = await callWebsBot("/cms/issue-report", { op: "attachment-read", ...identity });
    if (image.status !== 200) return unavailable();
    if (typeof image.data.jpeg === "string") {
      const bytes = Buffer.from(image.data.jpeg, "base64");
      if (bytes.length > 600000 || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) return unavailable();
      return new Response(Uint8Array.from(bytes), {
        headers: { ...headers, "content-type": "image/jpeg", "content-disposition": 'inline; filename="anotace.jpg"' },
      });
    }
    if (typeof image.data.png !== "string") return unavailable();
    return new Response(Uint8Array.from(Buffer.from(image.data.png, "base64")), {
      headers: { ...headers, "content-type": "image/png", "content-disposition": 'inline; filename="webs-report.png"' },
    });
  } catch {
    return unavailable();
  }
}

type Capture = {
  viewport: { width: number; height: number; scrollX: number; scrollY: number };
  element?: { selector?: string; tag?: string; bounds?: { x: number; y: number; width: number; height: number } };
  region?: { x: number; y: number; width: number; height: number };
};
const escape = (value: string) => value.replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]!);

function previewPage(marker: string, archive?: { html: string | null; context: Capture | null }, historicalContext?: string) {
  const nonce = randomBytes(24).toString("base64");
  let frame = "";
  if (typeof archive?.html === "string" && archive.context?.viewport) {
    const context = JSON.stringify(archive.context).replaceAll("<", "\\u003c");
    const { width, height } = archive.context.viewport;
    const lock = `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline' data:; img-src data:; font-src data:; form-action 'none'; base-uri 'none'`;
    const bootstrap = `<meta http-equiv="Content-Security-Policy" content="${lock}"><meta name="referrer" content="no-referrer">
<script nonce="${nonce}">
const context=${context};
addEventListener("load",async()=>{
  await document.fonts.ready;
  const {viewport, element, region}=context;
  document.documentElement.style.scrollBehavior="auto";
  scrollTo(viewport.scrollX, viewport.scrollY);
  let target;
  try { target=element?.selector && document.querySelector(element.selector); } catch {}
  if(target && (!element.tag || element.tag===target.localName)) target.style.setProperty("outline","3px solid #d46000","important");
  else {
    const bounds=region || element?.bounds;
    if(!bounds) return;
    const highlight=document.createElement("div");
    highlight.setAttribute("aria-label","Captured area");
    Object.assign(highlight.style,{position:"absolute",pointerEvents:"none",zIndex:2147483647,
      left:(scrollX+bounds.x)+"px",top:(scrollY+bounds.y)+"px",width:bounds.width+"px",
      height:bounds.height+"px",border:"3px solid #d46000",boxSizing:"border-box"});
    document.body.append(highlight);
  }
});
</script>`;
    const document = archive.html.replace(/<head(?:\s[^>]*)?>/i, head => head + bootstrap);
    if (document !== archive.html) frame = `<iframe title="Zachycená stránka" sandbox="allow-scripts" referrerpolicy="no-referrer" width="${width}" height="${height}" srcdoc="${escape(document)}"></iframe>`;
  }
  const fallback = `<p><a href="/api/webs-report-attachments/${marker}">Otevřít přiložený výřez</a>, pokud byl k hlášení připojen.</p>`;
  const contextText = archive?.context ? JSON.stringify(archive.context, null, 2) : historicalContext;
  const details = contextText ? `<details><summary>Technické údaje hlášení</summary><pre>${escape(contextText)}</pre></details>` : "";
  return new Response(`<!doctype html><html lang="cs"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Zachycená stránka Webs</title>
<h1>Zachycená stránka Webs</h1>${fallback}${details}${frame || "<p>Archivovaný náhled není dostupný. Technické údaje jsou v GitHub issue.</p>"}`, {
    headers: { ...headers, "content-type": "text/html; charset=utf-8", "x-frame-options": "DENY",
      "content-security-policy": `default-src 'none'; frame-src 'self'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline' data:; img-src data:; font-src data:; frame-ancestors 'none'; form-action 'none'; base-uri 'none'`,
    },
  });
}
