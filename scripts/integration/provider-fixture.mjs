import { createHash, createHmac } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import YAML from 'yaml';

export const owner = 'leadgen-labs-cz';
export const repo = 'webs-obsah-quality-fixture';
export const botOrigin = 'https://quality-bot.example.test';
export const botSecret = 'isolated-cms-receipt-fixture';
export const localizedPaths = { cs: 'blog/cs/pripadova-studie.md', en: 'blog/en/case-study.md' };
const accounts = {
  editor: { id: 4242, login: 'fixture-editor', name: 'Fixture Editor', email: 'editor@example.test' },
  reader: { id: 4243, login: 'fixture-reader', name: 'Fixture Reader', email: 'reader@example.test' },
  outsider: { id: 4244, login: 'fixture-outsider', name: 'Fixture Outsider', email: 'outsider@example.test' },
};
const schemas = ['cs', 'en'].map(locale => ({
  name: `blog-${locale}`, label: `Articles (${locale})`, type: 'collection', path: `blog/${locale}`,
  extension: 'md', format: 'yaml-frontmatter', subfolders: false,
  fields: [
    { name: 'title', type: 'string', required: true },
    { name: 'status', type: 'string', required: true },
    { name: 'translation_key', type: 'string' },
    { name: 'published_at', type: 'date', options: { time: true } },
    { name: 'image', type: 'image' },
    { name: 'body', type: 'rich-text' },
  ],
}));
const config = YAML.stringify({ settings: { cache: false, content: { merge: true } }, content: schemas,
  media: { input: 'media', output: '/media', extensions: ['png'] },
  actions: [{ name: 'publish', label: 'Publish', workflow: 'publikovat.yml' }] });
const frontmatter = (data, body) => `---\n${YAML.stringify(data)}---\n\n${body}\n`;
export const publishedAt = '2026-07-14T12:15:35.561Z';
const seed = {
  '.pages.yml': config,
  [localizedPaths.cs]: frontmatter({ title: 'Původní případová studie', status: 'published',
    translation_key: 'paired-example', published_at: publishedAt, custom_source: 'cs-original' }, 'Český text před úpravou.'),
  [localizedPaths.en]: frontmatter({ title: 'Original case study', status: 'published',
    translation_key: 'paired-example', published_at: publishedAt, custom_source: 'en-original' }, 'English text before editing.'),
};
const oid = (buffer) => createHash('sha1')
  .update(`blob ${buffer.length}\0`).update(buffer).digest('hex');
const revision = (buffer) => createHash('sha256').update(buffer).digest('hex').slice(0, 32);
const identity = (token) => /^fixture-(editor|reader|outsider)$/.exec(token)?.[1];
const error = (status, message) => Response.json({ message }, { status });
const fileInfo = (path, buffer) => ({
  type: 'file', name: path.split('/').at(-1), path, sha: oid(buffer), size: buffer.length,
  content: buffer.toString('base64'), encoding: 'base64',
});

export function installProviderFixture({ origin, trace }) {
  const files = new Map(Object.entries(seed).map(([path, text]) => [path, Buffer.from(text)]));
  const publishedFiles = new Map(files);
  const repoPath = `/repos/${owner}/${repo}`;
  const workflow = `${repoPath}/actions/workflows/publikovat.yml`;
  let head = 'a'.repeat(40);
  let lastRun;
  const log = (entry) => appendFileSync(trace, JSON.stringify(entry) + '\n');
  const localFetch = globalThis.fetch;
  globalThis.fetch = async (input, options) => {
    const request = new Request(input, options);
    const url = new URL(request.url);
    const method = request.method;
    const path = decodeURIComponent(url.pathname);
    if (url.origin === origin) return localFetch(input, options);
    const role = identity(request.headers.get('authorization')?.replace(/^(Bearer|token) /i, '') ?? '');

    if (url.origin === 'https://github.com' && path === '/login/oauth/access_token' && method === 'POST') {
      const code = (await request.formData()).get('code');
      if (typeof code !== 'string' || !Object.hasOwn(accounts, code)) return error(401, 'Unknown fixture authorization code');
      return Response.json({ access_token: `fixture-${code}`, token_type: 'bearer', scope: 'repo,user:email' });
    }

    if (url.origin === 'https://api.github.com' && role) {
      const user = accounts[role];
      if (path === '/user' && method === 'GET') return Response.json(user);
      if (path === '/user/emails' && method === 'GET') {
        return Response.json([{ email: user.email, primary: true, verified: true }]);
      }
      if (path === repoPath && method === 'GET') {
        if (role === 'outsider') return error(404, 'Not Found');
        return Response.json({ id: 42, name: repo, private: true, default_branch: 'main',
          permissions: { push: role === 'editor', pull: true } });
      }
      if (!path.startsWith(repoPath + '/')) {
        log({ type: 'foreign-repo', method, path });
        return error(404, 'Not Found');
      }
      if (role === 'outsider') return error(404, 'Not Found');
      if (path.startsWith(repoPath + '/contents/')) {
        const file = path.slice(repoPath.length + '/contents/'.length);
        const previous = files.get(file);
        if (method === 'GET' && url.searchParams.get('ref') === 'main') {
          return previous ? Response.json(fileInfo(file, previous)) : error(404, 'Not Found');
        }
        if (method === 'PUT') {
          log({ type: 'write-attempt', role, file });
          if (role !== 'editor') return error(403, 'Write permission required');
          const input = await request.json();
          if (input.branch !== 'main' || typeof input.content !== 'string' || typeof input.message !== 'string') {
            return error(422, 'Invalid fixture write');
          }
          if (previous && input.sha !== oid(previous)) return error(409, 'Stale content SHA');
          if (!previous && input.sha) return error(409, 'Removed content SHA');
          const bytes = Buffer.from(input.content, 'base64');
          files.set(file, bytes);
          head = createHash('sha1').update(head).update(bytes).digest('hex');
          log({ type: 'write', file, sha: oid(bytes), ...(file.startsWith('media/')
            ? { base64: bytes.toString('base64') } : { text: bytes.toString('utf8') }) });
          return Response.json({ content: fileInfo(file, bytes), commit: { sha: head } }, { status: previous ? 200 : 201 });
        }
      }
      if (path === repoPath + '/branches/main' && method === 'GET') {
        return Response.json({ commit: { sha: head } });
      }
      if (path === workflow + '/dispatches' && method === 'POST') {
        log({ type: 'dispatch-attempt', role });
        if (role !== 'editor') return error(403, 'Write permission required');
        const input = await request.json();
        const payload = JSON.parse(input.inputs.payload);
        if (input.ref !== 'main' || payload.repository.sha !== head) return error(422, 'Wrong workflow revision');
        log({ type: 'dispatch', ref: input.ref, payload });
        for (const [file, bytes] of files) publishedFiles.set(file, bytes);
        const now = new Date().toISOString();
        lastRun = { id: 40, status: 'completed', conclusion: 'success', created_at: now, updated_at: now };
        return new Response(null, { status: 204 });
      }
      if (path === workflow + '/runs' && method === 'GET') {
        return Response.json({ workflow_runs: lastRun ? [lastRun] : [] });
      }
    }

    if (url.origin === botOrigin && path === '/cms/article' && method === 'POST') {
      const body = await request.text();
      const timestamp = request.headers.get('x-webs-timestamp');
      const signature = createHmac('sha256', botSecret).update(`${timestamp}.${body}`).digest('hex');
      if (!/^\d{10}$/.test(timestamp ?? '') || Math.abs(Date.now() / 1000 - Number(timestamp)) > 60
          || request.headers.get('x-webs-signature') !== signature) return error(401, 'Invalid fixture signature');
      const receipt = JSON.parse(body);
      const file = files.get(receipt.path);
      if (receipt.owner !== owner || receipt.repo !== repo || receipt.branch !== 'main' || !file) {
        return error(404, 'Wrong receipt identity');
      }
      log({ type: 'signed-receipt', path: receipt.path, revision: receipt.revision });
      const published = publishedFiles.get(receipt.path);
      const live = published && receipt.revision === revision(file) && receipt.revision === revision(published);
      return Response.json({ state: live ? 'live' : 'pending', publishedAt: live ? publishedAt : null,
        previewUrl: null, publicUrl: live ? 'https://quality.example.test/' + receipt.path.replace(/\.md$/, '/') : null });
    }

    log({ type: 'unexpected', method, origin: url.origin, path });
    throw new Error(`Fixture blocked an unhandled request: ${method} ${url.origin}${path}`);
  };
}
