import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { createHmac, createHash, generateKeyPairSync, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import YAML from 'yaml';
import sharp from 'sharp';
import { botOrigin, botSecret, localizedPaths, longArticlePath, longAuthor, longTitle, owner, pagePath, publishedAt, repo } from './provider-fixture.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const digest = value => createHash('sha256').update(value).digest('hex').slice(0, 32);

async function startCms(t, { admin = false, client = false, legacy = false, pilot = false } = {}) {
  const tmp = await mkdtemp(join(tmpdir(), 'cms-quality-'));
  const trace = join(tmp, 'provider.ndjson');
  const dist = `.next/quality-fixture-${process.pid}-${randomBytes(4).toString('hex')}`;
  let db, socket, app, childExit;
  t.after(async () => {
    if (app && app.exitCode === null && app.signalCode === null) {
      app.kill();
      await childExit;
    }
    if (socket) await socket.stop();
    if (db) await db.close();
    await rm(join(root, dist), { recursive: true, force: true, maxRetries: 3 });
    await rm(tmp, { recursive: true, force: true, maxRetries: 3 });
  });
  db = await PGlite.create();
  await migrate(drizzle(db), { migrationsFolder: join(root, 'db/migrations') });
  socket = new PGLiteSocketServer({ db, port: 0, host: '127.0.0.1' });
  await socket.start();
  const endpoint = socket.getServerConn();
  assert.match(endpoint, /^127\.0\.0\.1:\d+$/);
  const env = Object.fromEntries(Object.entries(process.env)
    .filter(([name]) => /^(path|systemroot|windir|comspec|temp|tmp|tmpdir|localappdata)$/i.test(name)));
  app = fork(new URL('./next-server.mjs', import.meta.url), {
    cwd: root, execArgv: [], stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    env: { ...env, DATABASE_URL: `postgresql://postgres:fixture@${endpoint}/postgres`, POSTGRES_MAX_CONNECTIONS: '1',
      PAGES_CMS_HETZNER_DATABASE_URL: '', PAGES_CMS_HETZNER_TLS: '',
      AUTH_SECRET: randomBytes(32).toString('hex'), CRYPTO_KEY: randomBytes(32).toString('base64'),
      GITHUB_APP_CLIENT_ID: 'fixture-client', GITHUB_APP_CLIENT_SECRET: 'fixture-client-secret',
      WEBS_BOT_URL: botOrigin, WEBS_BOT_FALLBACK_URL: '', WEBS_BOT_SECRET: botSecret,
      ...(admin ? { ADMIN_EMAILS: 'reader@example.test' } : {}),
      ...(client ? {
        CMS_TEST_CLIENT: '1', GITHUB_APP_ID: '1234',
        GITHUB_APP_PRIVATE_KEY: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }),
        EMAIL_PROVIDER: 'resend', EMAIL_FROM: 'test@example.test', RESEND_API_KEY: 'fixture',
      } : {}),
      ...(legacy ? { CMS_TEST_LEGACY: '1' } : {}),
      ...(pilot ? { CMS_TEST_PILOT: '1', WEBS_VISUAL_PAGE_EDITOR: '1' } : {}),
      CMS_TEST_TRACE: trace, CMS_TEST_DIST_DIR: dist, NEXT_TELEMETRY_DISABLED: '1',
    },
  });
  let logs = '';
  app.stdout.on('data', chunk => { logs = (logs + chunk).slice(-20000); });
  app.stderr.on('data', chunk => { logs = (logs + chunk).slice(-20000); });
  childExit = once(app, 'exit');
  const startup = once(app, 'message', { signal: AbortSignal.timeout(60000) }).then(([url]) => url);
  const origin = await Promise.race([startup, childExit.then(([code]) => {
    throw new Error(`Next.js fixture exited before startup (${code}):\n${logs}`);
  })]);
  function request(path, { method = 'GET', body, cookies, originHeader = origin } = {}) {
    return fetch(origin + path, { method, redirect: 'manual', signal: AbortSignal.timeout(90000),
      headers: { origin: originHeader, ...(cookies ? { cookie: cookies } : {}),
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body) });
  }
  return {
    origin, request, db, confirmPayment: () => writeFile(trace + ".paid", ""), logs: () => logs,
    events: async () => {
      const entries = await readFile(trace, 'utf8').catch(error => {
        if (error.code === 'ENOENT') return '';
        throw error;
      });
      return entries.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
    },
  };
}

async function expectJson(response, expected = 200) {
  const raw = await response.text();
  assert.equal(response.status, expected, raw.slice(0, 700));
  return JSON.parse(raw);
}

async function signIn(request, account) {
  const jar = new Map();
  const capture = response => {
    for (const header of response.headers.getSetCookie()) {
      const cookie = header.split(';', 1)[0];
      const i = cookie.indexOf('=');
      jar.set(cookie.slice(0, i), cookie.slice(i + 1));
    }
  };
  const cookie = () => [...jar].map(pair => pair.join('=')).join('; ');
  const login = await request('/api/auth/sign-in/social', {
    method: 'POST', body: { provider: 'github', callbackURL: '/' },
  });
  capture(login);
  const next = new URL((await expectJson(login)).url);
  assert.equal(next.origin + next.pathname, 'https://github.com/login/oauth/authorize');
  const state = next.searchParams.get('state');
  assert.ok(state);
  const callback = await request('/api/auth/callback/github?' + new URLSearchParams({ code: account, state }), { cookies: cookie() });
  assert.ok([302, 303].includes(callback.status));
  capture(callback);
  const session = await expectJson(await request('/api/auth/get-session', { cookies: cookie() }));
  assert.equal(session.user.email, `${account}@example.test`);
  return cookie();
}

test('repository administration pages are absent for signed-in website users and superadmins', { timeout: 120000 }, async t => {
  const { request } = await startCms(t, { admin: true, client: true });
  const base = `/${repo.replace(/^webs-obsah-/, '')}`;
  for (const account of ['editor', 'reader']) {
    const cookies = await signIn(request, account);
    const overview = await request(base, { cookies });
    assert.equal(overview.status, 200);
    const html = await overview.text();
    assert.match(html, new RegExp(`href="${base}/pages/`), `${account} opened the website navigation`);
    assert.doesNotMatch(html, new RegExp(`href="${base}/(?:actions|cache|configuration|settings)"`));
    for (const section of ['actions', 'cache', 'configuration', 'settings']) {
      const response = await request(`${base}/${section}`, { cookies });
      assert.equal(response.status, 404, `${account} opened ${section}`);
      await response.body?.cancel();
    }
  }
});

test('portfolio summary batches, caches, refreshes and checks admin permissions', { timeout: 90000 }, async t => {
  const { request, events } = await startCms(t, { admin: true });
  const path = '/api/webs/dashboard';
  const admin = await signIn(request, 'reader');
  const nonAdmin = await signIn(request, 'editor');
  const get = (cookies, refresh = false) => request(path + (refresh ? '?refresh=1' : ''), {method:'POST', cookies});
  const count = async () => (await events()).filter(event => event.type === 'portfolio-overview').length;
  assert.equal((await get()).status, 401);
  assert.equal((await get(nonAdmin)).status, 403);
  const [first, concurrent] = await Promise.all([get(admin), get(admin)]);
  const data = await expectJson(first);
  assert.equal(data.sites.length, 1);
  assert.ok(!('aiSpendMonthUsd' in data.sites[0]));
  assert.deepEqual(await expectJson(concurrent), data);
  assert.equal(first.headers.get('cache-control'), 'private, no-store');
  assert.equal(await count(), 1);
  assert.equal((await get(nonAdmin)).status, 403);
  assert.deepEqual(await expectJson(await get(admin)), data);
  assert.equal(await count(), 1);
  await expectJson(await get(admin, true));
  assert.equal(await count(), 2);
});

test('authenticated CMS saves a localized article and dispatches the same repository revision', { timeout: 240000 }, async t => {
  const { request, events, db, logs } = await startCms(t);
  const api = `/api/${owner}/${repo}/main`;
  const entry = locale => `/entries/${encodeURIComponent(localizedPaths[locale])}?name=blog-${locale}`;
  const file = locale => `/files/${encodeURIComponent(localizedPaths[locale])}`;
  const send = (path, body, cookies, originHeader) => request(api + path, { method: 'POST', body, cookies, originHeader });
  const read = async (locale, cookies) => (await expectJson(await request(api + entry(locale), { cookies }))).data;

  try {
    const editor = await signIn(request, 'editor');
    const reader = await signIn(request, 'reader');
    const outsider = await signIn(request, 'outsider');
    const cs = await read('cs', editor);
    const en = await read('en', editor);
    assert.equal(cs.contentObject.title, 'Původní případová studie');
    assert.equal(en.contentObject.title, 'Original case study');
    assert.equal(en.contentObject.published_at, '2026-07-14T14:15');
    assert.equal(en.contentObject.translation_key, cs.contentObject.translation_key);
    assert.equal((await read('en', reader)).sha, en.sha);

    const mediaPath = 'media/example.png';
    const imageBytes = (await sharp({create:{width:8,height:8,channels:4,background:'#345678'}}).png().toBuffer()).toString('base64');
    const uploadRoute = '/files/' + encodeURIComponent(mediaPath);
    const media = { type: 'media', name: 'default', content: imageBytes };
    const edited = { type: 'content', name: 'blog-en', sha: en.sha,
      content: { ...en.contentObject, title: 'Updated English title', body: 'English text saved from the CMS.', image: mediaPath } };
    const dispatch = {
      action: { name: 'publish', label: 'Publish', workflow: 'publikovat.yml' },
      context: { kind: 'entry', name: 'blog-en', path: localizedPaths.en },
    };
    assert.equal((await send(file('en'), edited)).status, 401);
    assert.equal((await send(file('en'), edited, editor, 'https://foreign.example.test')).status, 403);
    assert.equal((await send(file('en'), edited, reader)).status, 403);
    assert.equal((await send(uploadRoute, media, reader)).status, 403);
    assert.equal((await send('/actions', dispatch, reader)).status, 403);
    const foreign = `/api/${owner}/webs-obsah-other-fixture/main`;
    assert.equal((await request(foreign + entry('en'), { cookies: editor })).status, 403);
    assert.equal((await request(foreign + file('en'), { method: 'POST', body: edited, cookies: editor })).status, 403);
    assert.equal((await request(foreign + '/actions', { method: 'POST', body: dispatch, cookies: editor })).status, 403);
    assert.ok((await events()).every(event => event.type === 'foreign-repo' && event.method === 'GET'));
    assert.equal(Number((await db.query('select count(*) as count from action_run')).rows[0].count), 0);

    const { data: uploaded } = await expectJson(await send(uploadRoute, media, editor));
    assert.equal(uploaded.path, mediaPath);
    assert.equal((await events()).find(event => event.type === 'write' && event.file === mediaPath).base64, imageBytes);
    const { data: saved } = await expectJson(await send(file('en'), edited, editor));
    assert.equal(saved.path, localizedPaths.en);
    assert.notEqual(saved.sha, en.sha);
    const write = (await events()).find(event => event.type === 'write' && event.file === localizedPaths.en);
    assert.equal(saved.revision, digest(write.text));
    const frontmatter = YAML.parse(write.text.split('---')[1]);
    assert.equal(frontmatter.translation_key, 'paired-example');
    assert.equal(frontmatter.published_at, publishedAt, 'save preserves exact original publication instant');
    assert.equal(frontmatter.custom_source, 'en-original', 'save preserves frontmatter not shown by editor');
    assert.equal(frontmatter.image, '/' + mediaPath);
    assert.match(write.text, /English text saved from the CMS\./);
    const readBack = await read('en', editor);
    assert.equal(readBack.sha, saved.sha);
    assert.equal(readBack.revision, saved.revision);
    assert.equal(readBack.contentObject.title, edited.content.title);
    assert.equal(readBack.contentObject.image, mediaPath);
    assert.equal((await read('cs', editor)).sha, cs.sha, 'saving English must not touch the Czech translation');
    assert.equal((await send(file('en'), edited, editor)).status, 409, 'an old SHA cannot overwrite a newer save');
    assert.equal((await read('en', editor)).sha, saved.sha);

    const queued = await expectJson(await send('/webs-article', { path: localizedPaths.en, revision: saved.revision }, editor));
    assert.equal(queued.data.state, 'pending', 'saving is not publishing');
    const { data: run } = await expectJson(await send('/actions', dispatch, editor));
    assert.ok(run.id);
    const [dispatched] = (await events()).filter(event => event.type === 'dispatch');
    assert.deepEqual(dispatched.payload.context, { type: 'entry', name: 'blog-en', path: localizedPaths.en, data: {} });
    assert.equal(dispatched.payload.repository.repo, repo);
    assert.match(dispatched.payload.repository.sha, /^[a-f0-9]{40}$/);
    assert.equal(Number((await db.query('select count(*) as count from action_run')).rows[0].count), 1);
    const runPath = api + '/actions/' + run.id;
    const allowedRun = await expectJson(await request(runPath, { cookies: editor }));
    assert.equal(allowedRun.data.status, 'completed');
    assert.equal((await request(runPath, { cookies: outsider })).status, 403, 'completed workflows are repository-scoped');
    const stale = await expectJson(await send('/webs-article', { path: localizedPaths.en, revision: en.revision }, editor));
    const matching = await expectJson(await send('/webs-article', { path: localizedPaths.en, revision: saved.revision }, editor));
    assert.equal(stale.data.state, 'pending');
    assert.equal(matching.data.state, 'live');
    assert.equal(matching.data.publicUrl, 'https://quality.example.test/blog/en/case-study/');

    const trace = await events();
    assert.deepEqual(trace.filter(event => event.type === 'write').map(event => event.file), [mediaPath, localizedPaths.en]);
    assert.deepEqual(trace.filter(event => event.type === 'signed-receipt').map(event => event.revision), [saved.revision, en.revision, saved.revision]);
    assert.ok(!trace.some(event => event.type === 'unexpected'), JSON.stringify(trace.filter(event => event.type === 'unexpected')));

    const list = async (name, path, extra = '') => (await expectJson(await request(
      api + `/collections/${name}?path=${path}&fields=title&metadata=1${extra}`, { cookies: editor },
    ))).data.contents.sort((a, b) => a.path.localeCompare(b.path));
    const articles = await list('blog-cs', 'blog/cs');
    assert.ok(articles.length > 1);
    assert.ok(articles.every(article => !Object.hasOwn(article, 'content')));
    const warmStart = (await events()).length;
    assert.deepEqual(await list('blog-cs', 'blog/cs'), articles);
    assert.ok((await events()).slice(warmStart).every(event => !event.type.startsWith('collection-')));

    // Simulate a cache left by a previous branch revision with one outdated blob.
    await db.query("update cache_file_meta set commit_sha = $1 where repo = $2 and path = 'blog/cs' and context = 'collection'", ['0'.repeat(40), repo]);
    await db.query("update cache_file set sha = $1, content = 'stale text' where repo = $2 and path = $3", ['0'.repeat(40), repo, localizedPaths.cs]);
    const refreshStart = (await events()).length;
    assert.deepEqual(await list('blog-cs', 'blog/cs'), articles);
    assert.deepEqual((await events()).slice(refreshStart).filter(event => event.type.startsWith('collection-')), [
      { type: 'collection-tree', dir: 'blog/cs' },
      { type: 'collection-blobs', ids: [cs.sha] },
    ]);

    assert.deepEqual(await list('redakcni-stranky-en', 'stranky/redakcni/en'), []);
    const emptyStart = (await events()).length;
    assert.deepEqual(await list('redakcni-stranky-en', 'stranky/redakcni/en'), []);
    assert.ok((await events()).slice(emptyStart).every(event => !event.type.startsWith('collection-')));
    assert.deepEqual(await list('redakcni-stranky-en', 'stranky/redakcni/en', '&refresh=1'), []);
    assert.deepEqual((await events()).slice(emptyStart).filter(event => event.type.startsWith('collection-')), [
      { type: 'collection-tree', dir: 'stranky/redakcni/en' },
    ]);
  } catch (error) {
    t.diagnostic(logs());
    throw error;
  }
});

test('pilot visual workspace saves a page reference and protects hidden menu edits', { timeout: 180000, skip: process.env.CMS_VISUAL_PILOT !== '1' }, async t => {
  const { origin, request, events, logs } = await startCms(t, { pilot: true });
  const { chromium } = createRequire(import.meta.url)(process.env.CMS_VISUAL_PLAYWRIGHT || 'playwright');
  const browser = await chromium.launch({ executablePath: process.env.CMS_VISUAL_BROWSER, headless: true });
  t.after(() => browser.close());
  const cookie = await signIn(request, 'editor');
  try {
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, locale: 'cs-CZ' });
      await context.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
      await context.route(url => url.origin === 'https://review.example.test' && url.pathname === '/review/visual-fixture', route =>
        route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<main id="annotations"><h1>Náhled k anotování</h1></main>' }));
      await context.addCookies(cookie.split('; ').map(part => {
        const index = part.indexOf('=');
        return { name: part.slice(0, index), value: part.slice(index + 1), url: origin };
      }));
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      assert.ok((await page.goto(origin + '/demo/pages/cs', { waitUntil: 'domcontentloaded', timeout: 90000 }))?.ok());
      await page.getByRole('link', { name: 'Úvodní stránka', exact: true }).click();
      await page.waitForURL('**/demo/file/stranka-cs-index');
      const workspace = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Úvodní stránka', exact: true }) }).first();
      const tool = workspace.getByRole('button', { name: 'Navigace', exact: true });
      const panel = page.locator('#visual-page-navigation');
      if (width === 1440) {
        await tool.waitFor();
        assert.equal(await page.getByRole('link', { name: 'Vizuální editor', exact: true }).count(), 0);
        assert.equal(await page.getByRole('link', { name: 'Stránky', exact: true }).getAttribute('data-active'), 'true');
      }
      await workspace.getByRole('button', { name: 'Formulář', exact: true, pressed: true }).waitFor();
      await workspace.getByRole('button', { name: 'Vizuálně', exact: true }).click();
      await workspace.getByRole('button', { name: 'Vizuálně', exact: true, pressed: true }).waitFor();
      await tool.click();
      await panel.getByRole('button', { name: 'Patička', exact: true }).click();
      await panel.getByText('Právní údaje', { exact: true }).waitFor();
      await panel.getByRole('button', { name: 'Hlavička', exact: true }).click();
      if (width === 1440) {
        await panel.getByRole('button', { name: 'Přidat stránku', exact: true }).click();
        const choice = panel.locator('option[value^="page:"]').first();
        await choice.waitFor({ state: 'attached' });
        const pageRef = await choice.getAttribute('value');
        await panel.getByRole('combobox', { name: 'Kterou stránku přidat?' }).selectOption(pageRef);
        await panel.getByRole('button', { name: 'Přidat', exact: true }).click();
        await panel.getByRole('button', { name: 'Uložit menu', exact: true }).click();
        await panel.getByText('Uloženo. Na webu se projeví po nasazení.', { exact: true }).waitFor();
        assert.ok((await events()).some(item => item.type === 'write' && item.file === 'nastaveni/navigace.json' && item.text.includes(pageRef)));
      }
      await panel.getByRole('button', { name: /Kontakt v menu/ }).click();
      const label = panel.getByRole('textbox', { name: 'Text odkazu', exact: true });
      await label.fill('Rozepsaný odkaz ' + width);
      await tool.click();
      await panel.waitFor({ state: 'hidden' });
      await page.getByRole('link', { name: 'Administrace' }).click();
      const leave = page.getByRole('alertdialog', { name: 'Opustit editor?' });
      await leave.getByRole('button', { name: 'Zůstat v editoru' }).click();
      await tool.click();
      assert.equal(await label.inputValue(), 'Rozepsaný odkaz ' + width);
      assert.ok(!(await events()).some(item => item.type === 'write' && item.file.startsWith('stranky/')));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
      await workspace.getByRole('button', { name: 'Anotace na webu' }).click();
      const sheet = page.getByRole('dialog', { name: 'Anotace k náhledům' });
      const review = sheet.getByRole('link', { name: 'Otevřít náhled s anotacemi', exact: true });
      assert.equal(await review.getAttribute('href'), 'https://review.example.test/review/visual-fixture?details=1#annotations');
      const [preview] = await Promise.all([page.waitForEvent('popup'), review.click()]);
      await preview.waitForURL('https://review.example.test/review/visual-fixture?details=1#annotations');
      const marker = preview.locator('#annotations');
      await marker.waitFor({ timeout: 10000 });
      assert.equal(await marker.innerText(), 'Náhled k anotování');
      await preview.close();
      await context.close();
    }
  } catch (error) {
    t.diagnostic(logs().split('\n').filter(line => !line.includes('/callback/github')).slice(-35).join('\n'));
    throw error;
  }
});

test('real CMS renders the Statamic interface across desktop and mobile', { timeout: 480000, skip: !process.env.CMS_VISUAL_OUTPUT }, async t => {
  const legacy = process.env.CMS_VISUAL_LEGACY === '1';
  const target = process.env.CMS_VISUAL_TARGET;
  const targets = target?.split(",");
  const { origin, request, logs, events } = await startCms(t, { admin: !legacy, legacy });
  const { chromium } = createRequire(import.meta.url)(process.env.CMS_VISUAL_PLAYWRIGHT || 'playwright');
  const browser = await chromium.launch({ executablePath: process.env.CMS_VISUAL_BROWSER, headless: true });
  t.after(() => browser.close());
  const output = process.env.CMS_VISUAL_OUTPUT;
  await mkdir(output, { recursive: true });
  const authCookie = await signIn(request, 'editor');
  const adminCookie = !legacy && await signIn(request, 'reader');
  const browserCookies = header => header.split('; ').map(part => {
    const index = part.indexOf('=');
    return { name: part.slice(0, index), value: part.slice(index + 1), url: origin };
  });
  const base = `/${repo.replace(/^webs-obsah-/, '')}`;
  const first = await request(base, { cookies: authCookie });
  const firstHtml = await first.text();
  assert.equal(first.status, 200, `Fixture overview HTTP ${first.status} ${first.headers.get('location') ?? ''}\n${firstHtml.slice(0,250)}\n${logs()}`);
  const websiteTitle = firstHtml.match(/<title>([^<]+)<\/title>/g)?.find(title => title.endsWith(' | Mobilut</title>'));
  assert.ok(websiteTitle, 'Authenticated project metadata includes the website name and Mobilut');
  if (!legacy) assert.equal(websiteTitle, '<title>quality.example.test | Mobilut</title>');
  const checks = [];
  const cases = [
    ['home', base, '[data-site-overview] h1', 'Kavárna U Mlýna'],
    ['articles', base + '/collection/blog-cs', '#articles-heading', 'Články'],
    ['editor', base + '/collection/blog-cs/edit/' + encodeURIComponent(localizedPaths.cs), '[data-editor-section="content"] h2', 'Hlavní obsah'],
    ['draft', base + '/collection/blog-cs/edit/' + encodeURIComponent('blog/cs/koncept.md'), '[data-editor-section="content"] h2', 'Hlavní obsah'],
    ['pages', base + '/pages/cs', '#articles-heading', 'Stránky'],
    ['template', base + '/file/stranka-cs-kontakt', '[data-editor-section="content"] h2', 'Hlavní obsah'],
    ...(!legacy ? [
    ['page', base + '/collection/redakcni-stranky-cs/edit/' + encodeURIComponent(pagePath), '[data-editor-section="content"] h2', 'Hlavní obsah'],
    ['media', base + '/media/default', '.cms-page-heading', 'Média'],
    ['redirects', base + '/file/presmerovani', '.cms-page-heading', 'Přesměrování'],
    ['navigation', base + '/file/navigace-webu', '.cms-page-heading', 'Navigace'],
    ['settings', base + '/nastaveni-webu', '.cms-page-heading', 'Nastavení webu'],
    ['inbox', base + '/submissions', '.cms-page-heading', 'Poptávky'],
    ['forms', base + '/submissions/forms', '.cms-page-heading', 'Poptávky'],
    ['blocks', base + '/file/opakovatelne-bloky', '.cms-page-heading', 'Opakovatelné bloky'],
    ['admin', '/admin/weby', '[data-cms-portfolio] h1', 'Portfolio webů'],
    ['users', '/admin', '.cms-page-heading', 'Správa uživatelů'],
    ['login', '/sign-in', '[data-cms-login] h1', 'Přihlášení'],
    ] : []),
  ];
  assert.ok(!targets || targets.every(target => cases.some(([name]) => name === target)), `Unknown visual target: ${target}`);
  try {
    for (const width of [1440, 1000, 390, 320]) {
      const context = await browser.newContext({ viewport: { width, height: width > 500 ? 960 : 840 }, colorScheme: 'light', locale: 'cs-CZ' });
      await context.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
      await context.addCookies(browserCookies(authCookie));
      const screen = await context.newPage();
      screen.setDefaultTimeout(20000);
      if (!legacy) await screen.route('**/webs-submissions', async route => {
        const { op } = route.request().postDataJSON();
        const item = { id: 'fixture-enquiry', form: 'kontakt', processing_status: 'received', work_status: 'new',
          created_at: '2026-07-14 08:15:00', anonymized_at: null };
        const definition = { fields: { message: { label: 'Zpráva', privacy: 'normal' } } };
        const payload = op === 'forms' ? { forms: [{ form: 'kontakt', name: 'Kontaktní poptávka', count: 1, definition },
          { form: 'zadost', name: 'zadost', count: 0, definition }], role: 'operator' }
          : op === 'list' ? { items: [item], nextCursor: null }
          : op === 'detail' ? { id: item.id, form: item.form, createdAt: item.created_at, processingStatus: 'received',
            workStatus: 'new', anonymized: false, anonymizeAt: '2027-01-15', definition, fields: { message: 'Testovací zpráva' },
            provider: { name: 'Testovací partner', responses: [{ channel: 'handler', outcome: 'error', http_status: 422,
              body: { reason_code: 'test-partner-invalid' } }] }, delivery: { email: false },
            events: [{ kind: 'received', at: item.created_at, data: { status: 'accepted' } }] } : {};
        await route.fulfill({ json: payload });
      });
      screen.on('response', response => {
        if (response.status() >= 300 && response.status() < 400 && response.request().isNavigationRequest()) t.diagnostic(`Redirect ${response.status()} ${response.url()} -> ${response.headers().location}`);
      });
      for (const [name, url, selector, title] of cases) {
        if (targets && !targets.includes(name)) continue;
        if (width === 1000 && name !== 'articles') continue;
        t.diagnostic(`Visual check: ${name} at ${width}px`);
        if (name === 'admin' || name === 'users' || name === 'login') await context.clearCookies();
        if (name === 'admin' || name === 'users') await context.addCookies(browserCookies(adminCookie));
        const result = await screen.goto(origin + url, { timeout: 90000, waitUntil: 'domcontentloaded' });
        assert.ok(result?.ok(), `${name}: HTTP ${result?.status()}`);
        await screen.locator(selector).filter({ hasText: title }).waitFor({ state: 'visible', timeout: 25000 });
        if (['home', 'articles', 'pages'].includes(name)) {
          await screen.waitForFunction(expected => document.title === expected, websiteTitle.slice(7, -8));
          assert.ok(await screen.locator('head link[rel="icon"][href*="/icon.svg"]').count());
        }
        if (name === 'login') assert.equal(await screen.title(), 'Mobilut');
        if (name === 'articles') {
          const row = screen.getByRole('row').filter({ hasText: longTitle });
          const state = width <= 520 ? 'attached' : 'visible';
          const onlyWhenShown = locator => width <= 520 ? locator.first() : locator.filter({ visible: true }).first();
          await onlyWhenShown(row.getByText('Zveřejněno', { exact: true })).waitFor({ state });
          await onlyWhenShown(row.locator('time')).waitFor({ state });
          if (!legacy) await onlyWhenShown(row.getByText(longAuthor, { exact: true })).waitFor({ state });
          assert.equal(await screen.getByText('K vydání', { exact: true }).count(), 0);
          for (const label of ['Naplánováno', 'Koncept', 'Chybí datum', 'Soukromé']) {
            await onlyWhenShown(screen.locator('td').getByText(label, { exact: true })).waitFor({ state });
          }
          const overflow = await row.evaluate(element => {
            const violations = [];
            for (const cell of Array.from(element.cells)) {
              const rect = cell.getBoundingClientRect();
              if (!rect.width) continue;
              const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
              while (walker.nextNode()) {
                if (!walker.currentNode.textContent?.trim() || (innerWidth <= 520 && walker.currentNode.parentElement?.closest('.cms-list-secondary'))) continue;
                const range = document.createRange();
                range.selectNodeContents(walker.currentNode);
                for (const ink of range.getClientRects()) {
                  if (ink.width && (ink.left < rect.left - 1 || ink.right > rect.right + 1)) violations.push(cell.dataset.listField);
                }
              }
            }
            const table = element.closest('[data-slot="table-container"]');
            if (table.scrollWidth > table.clientWidth + 1) violations.push('table scroll');
            return violations;
          });
          assert.deepEqual(overflow, [], `table text at ${width}px`);
        }
        if (name === 'pages') {
          const list = screen.getByRole('table');
          await list.getByRole('link', { name: 'Úvodní stránka', exact: true }).waitFor();
          await list.locator('[data-list-field="title"] a[href*="/file/stranka-cs-kontakt"]').waitFor();
          assert.equal(await list.locator('[data-list-field="title"] a[href*="/file/stranka-"]').count(), 2);
          assert.equal(await list.locator('code[title^="stranky/"]').count(), 0);
          const sources = screen.locator('details').filter({ has: screen.getByText('Podklady webu', { exact: true }) });
          assert.equal(await sources.locator('a[href*="/file/stranka-"]').count(), 4);
          const home = list.getByRole('row').filter({ hasText: 'Úvodní stránka' });
          await home.locator('code[title="/"]').first().waitFor({ state: 'attached' });
          const contact = list.getByRole('link', { name: 'Kontakt', exact: true });
          const contactHrefs = [base + '/file/stranka-cs-kontakt', ...(!legacy
            ? [base + '/collection/redakcni-stranky-cs/edit/' + encodeURIComponent(pagePath)] : [])];
          for (const href of contactHrefs) await contact.and(screen.locator(`[href="${href}"]`)).waitFor();
          assert.deepEqual((await contact.evaluateAll(links => links.map(link => link.getAttribute('href')))).sort(), contactHrefs.sort());
          assert.equal(await screen.locator('.cms-collection-heading').getByRole('link', { name: 'Nová stránka', exact: true }).count(), legacy ? 0 : 1);
          const statusFilter = screen.getByRole('combobox', { name: 'Stav publikace' });
          await statusFilter.getByRole('option', { name: 'Soukromé' }).waitFor({ state: 'attached' });
          await statusFilter.getByRole('option', { name: 'Plánované' }).waitFor({ state: 'attached' });
          if (width === 1440) {
            const sidebar = screen.locator('.editorial-sidebar');
            assert.equal(await sidebar.getByRole('link', { name: 'Nový článek', exact: true }).getAttribute('href'), base + '/collection/blog-cs/new');
            assert.equal(await sidebar.getByRole('link', { name: 'Nová stránka', exact: true }).count(), legacy ? 0 : 1);
          }
          assert.equal(await screen.getByRole('button', { name: 'Pevné stránky', exact: true }).count(), 0);
          if (width > 767) assert.equal(await screen.getByRole('link', { name: 'Stránky', exact: true }).getAttribute('href'), base + '/pages/cs');
        }
        if (name === 'articles' || name === 'pages') {
          const tabs = screen.getByRole('group', { name: 'Stav obsahu' });
          assert.deepEqual((await tabs.getByRole('button').allTextContents()).slice(-3), ['Soukromé', 'Plánované', 'Publikované']);
          assert.equal(await screen.getByRole('link', { name: 'Plánované', exact: true }).count(), 0);
          await tabs.getByRole('button', { name: 'Plánované', exact: true }).click();
          await tabs.getByRole('button', { name: 'Plánované', pressed: true }).waitFor();
          assert.equal(new URL(screen.url()).pathname, base + (name === 'pages' ? '/pages/cs' : '/collection/blog-cs'));
          assert.equal(new URL(screen.url()).searchParams.get('status'), 'scheduled');
          if (legacy && name === 'pages') {
            await screen.getByRole('heading', { name: 'Žádné plánované stránky' }).waitFor();
          } else {
            const title = name === 'pages' ? 'Testovací plánovaná stránka' : 'Testovací plánovaný článek';
            await screen.getByRole('link', { name: title, exact: true }).waitFor();
            assert.equal(await screen.locator('tbody tr').count(), 1);
            await screen.locator('tbody time:visible').waitFor();
          }
          if (name === 'articles' && width === 1440) {
            await screen.goto(origin + base + '/scheduled/cs');
            await screen.waitForURL(`**${base}/collection/blog-cs?status=scheduled`);
            await tabs.getByRole('button', { name: 'Plánované', pressed: true }).waitFor();
          }
          await tabs.getByRole('button', { name: 'Vše', exact: true }).click();
          await tabs.getByRole('button', { name: 'Vše', pressed: true }).waitFor();
        }
        if (['template', 'editor', 'draft', 'page'].includes(name)) {
          const header = screen.locator('.cms-context-bar');
          const back = header.getByRole('link', { name: 'Zpět na seznam' });
          assert.equal(await back.getAttribute('href'), ['editor', 'draft'].includes(name) ? base + '/collection/blog-cs' : base + '/pages/cs');
          if (width === 1440) {
            if (name === 'editor') await screen.locator('[data-editor-links]').getByRole('link', { name: 'Otevřít web', exact: true }).waitFor();
            await header.getByRole('button', { name: 'Anotace na webu', exact: true }).click();
            await screen.getByRole('heading', { name: 'Anotace k náhledům' }).waitFor();
            if (name === 'template' || name === 'editor') {
              const sheet = screen.getByRole('dialog', { name: 'Anotace k náhledům' });
              assert.equal(await sheet.getByRole('link', { name: 'Otevřít náhled s anotacemi', exact: true }).getAttribute('href'),
                name === 'template' ? 'https://review.example.test/review/contact#annotations' : 'https://review.example.test/review/article#annotations');
            }
            if (name === 'draft') {
              const sheet = screen.getByRole('dialog', { name: 'Anotace k náhledům' });
              const shared = sheet.getByRole('link', { name: 'Náhled webu · Úprava webu' });
              assert.equal(await shared.getAttribute('href'), 'https://review.example.test/review/contact#annotations');
            }
            await screen.keyboard.press('Escape');
          }
          if (width === 390) {
            const templateText = name === 'template' && screen.getByLabel('Text pod nadpisem');
            if (templateText) await templateText.fill('Rozepsaný text pro náhled');
            const beforePreview = (await events()).filter(event => event.type === 'write').length;
            await screen.getByRole('button', { name: 'Náhled', exact: true }).click();
            const preview = screen.getByRole('dialog', { name: ['page', 'template'].includes(name) ? 'Náhled stránky' : 'Náhled článku' });
            await preview.waitFor();
            if (templateText) {
              await preview.getByText('Rozepsaný text pro náhled', { exact: true }).waitFor();
              assert.equal(await preview.getByRole('button', { name: 'Šablona webu' }).count(), 0);
            }
            await screen.keyboard.press('Escape');
            assert.equal((await events()).filter(event => event.type === 'write').length, beforePreview);
            if (templateText) await templateText.fill('Šablonový text');
          }
          if (name !== 'template' && await screen.getByRole('button', { name: 'SEO', exact: true }).count()) {
            await screen.getByRole('button', { name: 'SEO', exact: true }).click();
            await screen.locator('[data-editor-section="seo"]').waitFor({ state: 'visible' });
            await screen.getByRole('button', { name: 'Obsah', exact: true }).click();
          }
          const websiteStyle = screen.getByRole('button', { name: 'Ve vzhledu webu', exact: true });
          if (name === 'template') {
            if (!legacy) {
              await screen.getByRole('button', { name: 'SEO', exact: true }).click();
              const title = screen.getByLabel('Titulek v Googlu', { exact: true });
              await title.waitFor();
              assert.equal(await title.inputValue(), 'Contact');
              await screen.getByRole('button', { name: 'Obsah', exact: true }).click();
            }
            await screen.getByLabel('Text pod nadpisem').waitFor();
            assert.equal(await screen.getByLabel('Text pod nadpisem').inputValue(), 'Šablonový text');
            await websiteStyle.waitFor();
            await screen.locator('[data-editor-status]').getByText('Online').waitFor();
            assert.equal(await screen.getByRole('link', { name: 'Otevřít web', exact: true }).getAttribute('href'), 'https://quality.example.test/kontakt/');
          } else {
            await websiteStyle.waitFor();
            await screen.getByRole('switch', { name: 'Online', exact: true }).waitFor();
            if (width === 1440) {
              await websiteStyle.click();
              await screen.locator('[data-site-appearance]').waitFor();
              await screen.getByRole('button', { name: 'Formulář', exact: true }).click();
            }
          }
        }
        if (name === 'draft') await screen.locator('[data-editor-status]').getByText('Koncept', { exact: true }).waitFor();
        if (name === 'media') await screen.getByText('kavarna.png', { exact: true }).waitFor();
        if (name === 'admin' && width <= 390) {
          const filters = screen.locator('.cms-portfolio-filters');
          await filters.waitFor();
          assert.equal(await filters.evaluate(element => new Set([...element.children].map(child => child.offsetTop)).size), 1);
        }
        if (name === 'navigation' && width === 1440) {
          const locale = screen.getByRole('combobox', { name: 'Jazyk obsahu' });
          await screen.getByText('Kontakt v menu', { exact: true }).waitFor();
          await locale.selectOption('en');
          await screen.getByText('English menu item', { exact: true }).waitFor();
          assert.equal(await screen.getByText('Kontakt v menu', { exact: true }).count(), 0);
          await locale.selectOption('cs');
          await screen.getByText('Kontakt v menu', { exact: true }).waitFor();
        }
        if (name === 'redirects') {
          await screen.getByRole('table').getByRole('button', { name: '/puvodni/', exact: true }).waitFor();
          if (width === 1440) {
            await screen.getByRole('button', { name: 'Nové pravidlo', exact: true }).click();
            await screen.getByRole('textbox', { name: 'Původní cesta' }).fill('/cyklus');
            await screen.getByRole('textbox', { name: 'Cíl', exact: true }).fill('/cyklus');
            await screen.getByRole('button', { name: 'Uložit', exact: true }).click();
            await screen.getByRole('alert').getByText(/cyklus přesměrování/).waitFor();
            assert.equal((await events()).some(item => item.type === 'write' && item.file === 'nastaveni/presmerovani.json'), false);
            await screen.getByRole('textbox', { name: 'Cíl', exact: true }).fill('/kontakt/');
            await screen.getByRole('button', { name: 'Uložit', exact: true }).click();
            await screen.getByRole('table').getByRole('button', { name: '/cyklus', exact: true }).waitFor();
            const write = (await events()).find(item => item.type === 'write' && item.file === 'nastaveni/presmerovani.json');
            assert.equal(JSON.parse(write.text)[1].to, '/kontakt/');
          }
        }
        if (name === 'settings') {
          assert.equal(await screen.locator('a[href$="/file/nastaveni-stranky"]').count(), 0);
          await screen.locator('#seo select').selectOption('/kontakt/');
          assert.equal(await screen.getByLabel('Titulek v Googlu', { exact: true }).inputValue(), 'Contact');
          await screen.getByRole('textbox', { name: 'Telefon', exact: true }).waitFor();
          if (width === 1440) {
            await screen.getByRole('textbox', { name: 'Telefon', exact: true }).fill('+420 222 222 222');
            await screen.getByRole('textbox', { name: 'Text za titulkem' }).fill('| Testovací značka');
            await screen.getByText('Kontakt | Testovací značka', { exact: true }).waitFor();
            await screen.getByRole('button', { name: 'Uložit změny', exact: true }).click();
            await screen.getByText('Uloženo · Údaje o firmě, Výchozí titulky', { exact: true }).waitFor();
            assert.deepEqual((await events()).filter(item => item.type === 'write' && ['nastaveni/firma.json', 'nastaveni/web.json'].includes(item.file)).map(item => item.file),
              ['nastaveni/firma.json', 'nastaveni/web.json']);
          }
        }
        if (name === 'inbox') {
          const item = screen.getByRole('button', { name: 'Detail', exact: true });
          await item.click();
          const drawer = screen.getByRole('dialog', { name: 'Kontaktní poptávka' });
          await drawer.getByRole('heading', { name: 'Kontaktní poptávka' }).and(screen.locator(':focus')).waitFor();
          await drawer.getByText('HTTP 422', { exact: true }).waitFor();
          await drawer.getByText('test-partner-invalid', { exact: true }).waitFor();
          await drawer.getByRole('combobox', { name: 'Vyřízení' }).selectOption('in_progress');
          await screen.waitForFunction(() => document.querySelector('[role="dialog"] select')?.value === 'in_progress');
          assert.ok(await drawer.evaluate(element => element.getBoundingClientRect().width <= window.innerWidth));
          await drawer.screenshot({path:join(output,`submission-detail-${width}.png`)});
          await screen.keyboard.press('Escape');
          await drawer.waitFor({ state: 'hidden' });
          await item.and(screen.locator(':focus')).waitFor();

          // The same receipt can appear in the provider fields, delivery attempts and diagnostics.
          await screen.route('**/webs-submissions', async route => {
            if (route.request().postDataJSON().op !== 'detail') return route.fallback();
            await route.fulfill({ json: {
              id: 'fixture-enquiry', form: 'zadost', createdAt: '2026-12-14 08:35:00', processingStatus: 'accepted',
              workStatus: 'new', anonymized: false, anonymizeAt: '2027-01-15', definition: { fields: {} }, fields: {},
              provider: { origin_id: 'example-partner-reference', process_id: 'c4b998ca-5df3-44c6-9aa4-a5fce1fc47e2',
                status: 'completed', http_status: 202, responses: [{ channel: 'handler', outcome: 'delivered', http_status: 202 }],
                diagnostics: { offer: 'autozastava', post_ms: 4001, post: { http_status: 202, status: 'completed', has_redirect: true } } },
              delivery: { webhooks: [true] }, events: [{ kind: 'result', at: '2026-12-14 08:35:00', data: { status: 'accepted' } }],
            } });
          });
          await item.click();
          const receipt = screen.getByRole('dialog', { name: /Autozástava/ });
          await receipt.getByText('Dokončeno', { exact: true }).filter({ visible: true }).waitFor();
          assert.equal(await receipt.getByText('HTTP 202', { exact: true }).count(), 1);
          assert.equal(await receipt.getByText('4001').isVisible(), false);
          await receipt.screenshot({path:join(output, `receipt-${width}.png`)});
          await context.grantPermissions(['clipboard-write', 'clipboard-read'], { origin });
          await receipt.getByRole('button', { name: 'Kopírovat ID procesu' }).click();
          assert.equal(await screen.evaluate(() => navigator.clipboard.readText()), 'c4b998ca-5df3-44c6-9aa4-a5fce1fc47e2');
          await receipt.getByText('Technické údaje', { exact: true }).click();
          await receipt.getByText('4001').waitFor();
          assert.ok(await receipt.evaluate(el => el.scrollWidth <= el.clientWidth));
          await screen.keyboard.press('Escape');
          await receipt.waitFor({ state: 'hidden' });
          await screen.route('**/webs-submissions', async route => {
            if (route.request().postDataJSON().op !== 'detail') return route.fallback();
            await route.fulfill({ json: {
              id: 'fixture-enquiry', form: 'zadost', createdAt: '2026-12-14 08:35:00', processingStatus: 'rejected',
              workStatus: 'new', anonymized: false, anonymizeAt: '2027-01-15', definition: { fields: {} }, fields: {},
              provider: {}, delivery: {}, events: [{ kind: 'result', at: '2026-12-14 08:35:00',
                data: { diagnostics: { offer: 'autozastava', reason: 'site-vehicle-mileage' } } }],
            } });
          });
          await item.click();
          await receipt.getByText('Zamítnuto', { exact: true }).waitFor();
          await receipt.getByText('Kontrola na webu').waitFor();
          await receipt.getByText(/limit nájezdu/).filter({ visible: true }).waitFor();
          await receipt.screenshot({path:join(output, `rejection-${width}.png`)});
          await screen.keyboard.press('Escape');
          await receipt.waitFor({ state: 'hidden' });
        }
        if (name === 'forms') {
          const row = screen.getByRole('row').filter({ has: screen.getByRole('link', { name: 'Žádost', exact: true }) });
          await row.getByText('Pouze přijatá podání').filter({ visible:true }).waitFor();
          assert.equal(await row.getByRole('link', { name: 'Přijatá podání · Žádost' }).getAttribute('href'), base + '/submissions?form=zadost');
        }
        if (name === 'blocks') {
          const table = screen.getByRole('table');
          await table.getByText('oteviraci-doba', { exact: true }).waitFor();
          await table.getByText('/kontakt/ · pozice 2', { exact: true }).filter({ visible: true }).waitFor();
          await screen.getByText('1 položka', { exact: true }).waitFor();
          await screen.getByRole('searchbox', { name: 'Hledat bloky' }).fill('bez shody');
          await screen.getByText('Hledání neodpovídá žádný blok.').waitFor();
          await screen.getByRole('searchbox', { name: 'Hledat bloky' }).clear();
          const order = await screen.evaluate(() => {
            const heading = document.querySelector('.cms-page-heading');
            const tabs = heading.closest('section').querySelector('.cms-tabs');
            return heading.getBoundingClientRect().bottom <= tabs.getBoundingClientRect().top;
          });
          assert.ok(order, 'Block section title must precede tabs');
        }
        if (name === 'home') await screen.getByRole('heading', { name: 'Poptávky', exact: true }).waitFor();
        // Keep screenshots focused on the product surface, not Next's dev-only overlay
        // or the focus ring left behind by the dialog roundtrip above.
        await screen.addStyleTag({ content: 'nextjs-portal { display: none !important }' });
        await screen.evaluate(() => document.activeElement?.blur());
        await screen.evaluate(() => document.fonts.ready);
        const layout = await screen.evaluate(() => {
          const bar = document.querySelector('[data-cms-chrome]');
          const pane = document.querySelector('.cms-workspace');
          const editor = document.querySelector('.cms-editor-grid');
          const boxes = Object.fromEntries(Object.entries({
            workspace: '.cms-workspace', sidebar: '.editorial-sidebar [data-slot="sidebar-content"]',
            header: '[data-content-entry-header], .cms-title-row', headerActions: '.cms-entry-heading-actions, .cms-overview-actions',
            tabs: '.cms-tabs', filters: '[data-collection-filters], [data-media-tools]', table: '.cms-table',
            row: '.cms-table tbody tr', mcp: '.cms-mcp', guidance: '#manage-title',
            editor: '.cms-editor-grid', editorContent: '[data-editor-section="content"]', editorLinks: '[data-editor-links]',
            editorStatus: '[data-editor-status]', editorMetadata: '[data-editor-metadata]', toolbar: '.cms-writing-toolbar',
          }).map(([name, selector]) => {
            const rect = document.querySelector(selector)?.getBoundingClientRect();
            return [name, rect && rect.width ? [rect.x, rect.y, rect.width, rect.height].map(Math.round) : null];
          }));
          const toolbar = document.querySelector('.cms-writing-toolbar');
          const toolbarRows = toolbar ? new Set(Array.from(toolbar.children, el => Math.round((el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2) / 4))).size : null;
          return { width: document.documentElement.scrollWidth,
            chrome: bar ? getComputedStyle(bar).backgroundColor : null,
            paneX: pane ? Math.round(pane.getBoundingClientRect().x) : null,
            columns: editor ? getComputedStyle(editor).gridTemplateColumns.split(' ').length : null, boxes, toolbarRows,
          };
        });
        await screen.screenshot({ path: join(output, `${name}-${width}.png`), animations: 'disabled' });
        assert.ok(layout.width <= width + 1, `${name}: ${layout.width}px at ${width}px`);
        if (name !== 'login') {
          assert.equal(layout.chrome, 'rgb(37, 37, 39)', `${name}: themed top bar`);
          assert.equal(layout.paneX, width > 767 ? 192 : 5, `${name}: workspace inset ${layout.paneX}px at ${width}px`);
        }
        if (['editor', 'draft', 'page'].includes(name)) {
          assert.equal(layout.columns, width > 767 ? 2 : 1);
          const { editorContent, editorLinks, editorStatus, editorMetadata, tabs } = layout.boxes;
          assert.ok(!tabs || tabs[1] < editorLinks[1], 'section tabs precede preview controls');
          if (width < 500) {
            assert.ok(editorLinks[1] < editorStatus[1] && editorStatus[1] < editorContent[1] && editorContent[1] < editorMetadata[1]);
            assert.ok(layout.toolbarRows <= 2, `${name}: ${layout.toolbarRows} formatting rows at ${width}px`);
          } else {
            assert.equal(editorContent[1], editorLinks[1], 'preview aligns with the top of the form');
            assert.ok(editorContent[0] + editorContent[2] < editorLinks[0], 'preview and settings are in the right column');
          }
        }
        checks.push({ name, width, ...layout });
        if (legacy && name === 'template' && width === 320) {
          const field = screen.getByLabel('Text pod nadpisem');
          await field.fill('Upravený text šablony');
          await screen.getByRole('link', { name: 'Zpět na seznam' }).click();
          const leave = screen.getByRole('alertdialog', { name: 'Opustit editor?' });
          await leave.getByRole('button', { name: 'Zůstat v editoru' }).click();
          assert.equal(await field.inputValue(), 'Upravený text šablony');
          const saved = screen.waitForResponse(response => response.request().method() === 'POST' &&
            response.url().endsWith('/files/' + encodeURIComponent('stranky/cs/kontakt.json')));
          await screen.locator('.cms-context-bar').getByRole('button', { name: 'Uložit', exact: true }).click();
          assert.equal((await saved).status(), 200);
          const writes = (await events()).filter(event => event.type === 'write');
          assert.deepEqual(writes.map(event => event.file), ['stranky/cs/kontakt.json']);
          assert.deepEqual(JSON.parse(writes[0].text), { nadpis: 'Původní nadpis', text: 'Upravený text šablony' });
          assert.ok(!(await events()).some(event => event.type === 'dispatch'));
          await screen.getByRole('link', { name: 'Zpět na seznam' }).click();
          await screen.waitForURL(`**${base}/pages/cs`);
        }
        if (name === 'home' && width === 1440) {
          const theme = screen.getByRole('button', { name: 'Přepnout režim zobrazení' });
          await theme.click();
          await screen.waitForFunction(() => document.documentElement.classList.contains('dark'));
          assert.equal(await screen.locator('[data-cms-chrome]').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(22, 22, 25)');
          await screen.screenshot({ path: join(output, 'home-dark-1440.png'), animations: 'disabled' });
          await theme.click();
          await screen.waitForFunction(() => document.documentElement.classList.contains('light'));
        }
        if (name === 'home' && width < 500) {
          await screen.locator('[data-slot="sidebar-trigger"]').click();
          const navigation = screen.locator('[data-mobile="true"][data-sidebar="sidebar"]');
          await navigation.getByRole('link', { name: 'Stránky', exact: true }).waitFor();
          assert.equal(await navigation.getByRole('combobox', { name: 'Jazyk obsahu' }).count(), legacy ? 0 : 1);
          assert.equal(await navigation.getByRole('link', { name: 'Stránky', exact: true }).getAttribute('href'), base + '/pages/cs');
          await screen.keyboard.press('Escape');
          await navigation.waitFor({ state: 'hidden' });
        }
        if (name === 'media' && width === 1440) {
          const grid = screen.getByRole('button', { name: 'Karty' });
          await grid.click();
          assert.equal(await grid.getAttribute('aria-pressed'), 'true');
          await screen.getByText('kavarna.png', { exact: true }).waitFor();
        }
        if (name === 'blocks' && width === 1440) {
          assert.equal(await screen.getByRole('link', { name: 'Opakovatelné bloky', exact: true }).getAttribute('href'),
            base + '/file/opakovatelne-bloky');
          await screen.getByRole('button', { name: 'Otevírací doba' }).click();
          await screen.getByRole('textbox', { name: 'Interní název' }).waitFor();
          await screen.getByRole('button', { name: 'Zpět na seznam' }).click();
          await screen.getByRole('link', { name: 'Bannery v článcích', exact: true }).click();
          await screen.getByRole('table').getByText('Před 2. H2', { exact: true }).filter({ visible: true }).waitFor();
        }
      }
      if (!target && width === 1440) {
        await context.addCookies(browserCookies(authCookie));
        const receipt = screen.waitForResponse(response => response.url().endsWith('/webs-article') &&
          response.request().postDataJSON()?.path === longArticlePath);
        await screen.goto(origin + base + '/collection/blog-cs/edit/' + encodeURIComponent(longArticlePath));
        assert.equal((await receipt).status(), 200);
        const status = screen.getByRole('status');
        await status.getByText('Ověřuje se…').waitFor();
        assert.equal(await status.getByText('Online', { exact: true }).count(), 0);
        assert.ok((await events()).some(event => event.type === 'signed-receipt' && event.path === longArticlePath));
      }
      if (!target && width === 320 && !legacy) {
          await context.addCookies(browserCookies(authCookie));
          // Both schemas require a status without a default. Only the editor
          // workflow can supply it, since the field isn't directly editable.
          for (const [collection, path, title, action] of [
            ['blog-cs', 'blog/cs/novy-testovaci-clanek.md', 'Nový testovací článek', 'draft'],
            ['redakcni-stranky-cs', 'stranky/redakcni/cs/nova-testovaci-stranka.json', 'Nová testovací stránka', 'published'],
          ]) {
            await screen.goto(origin + base + '/collection/' + collection + '/new');
            await screen.locator('[data-editor-section="content"]').getByRole('textbox', { name: /Nadpis/ }).fill(title);
            await screen.locator('.tiptap[contenteditable="true"]').fill('Obsah nového záznamu.');
            const write = screen.waitForResponse(response => response.request().method() === 'POST' &&
              response.url().endsWith('/files/' + encodeURIComponent(path)));
            if (action === 'draft') {
              await screen.getByRole('button', { name: 'Uložit koncept', exact: true }).click();
            } else {
              await screen.getByRole('button', { name: 'Zveřejnit', exact: true }).click();
              const dialog = screen.getByRole('dialog', { name: 'Zveřejnění' });
              await dialog.getByRole('button', { name: 'Zveřejnit', exact: true }).click();
            }
            assert.equal((await write).status(), 200);
            const saved = (await events()).find(event => event.type === 'write' && event.file === path);
            assert.ok(saved, `written file ${path}`);
            assert.equal(action === 'draft' ? YAML.parse(saved.text.split('---')[1]).status : JSON.parse(saved.text).status, action);
            await screen.waitForURL(/\/edit\//);
          }
          const pageUrl = origin + base + '/collection/redakcni-stranky-cs/edit/' + encodeURIComponent(pagePath);
          await screen.goto(pageUrl);
          const title = screen.locator('[data-editor-section="content"]').getByRole('textbox', { name: /Nadpis/ });
          assert.equal(await title.inputValue(), 'Kontakt');
          await title.fill('Kontakt – aktualizováno');
          const update = screen.waitForResponse(response => response.request().method() === 'POST' &&
            response.url().endsWith('/files/' + encodeURIComponent(pagePath)));
          await screen.getByRole('button', { name: 'Zveřejnit změny', exact: true }).click();
          await screen.getByRole('dialog', { name: 'Zveřejnění' }).getByRole('button', { name: 'Zveřejnit změny', exact: true }).click();
          assert.equal((await update).status(), 200);
          const saved = (await events()).find(event => event.type === 'write' && event.file === pagePath);
          assert.equal(JSON.parse(saved.text).page_id, 'd4eae6d9-0630-417e-9af0-42e3533570fe');
          await screen.reload();
          assert.equal(await title.inputValue(), 'Kontakt – aktualizováno');
      }
      await context.close();
    }
    if (!target && legacy) {
      const path = 'blog/cs/soukromy.md';
      const response = await request(`/api/${owner}/${repo}/main/entries/${encodeURIComponent(path)}?name=blog-cs`, { cookies: authCookie });
      assert.equal((await expectJson(response)).data.contentObject.visibility, 'private');
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'cs-CZ' });
      await context.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
      await context.addCookies(browserCookies(authCookie));
      const screen = await context.newPage();
      await screen.goto(origin + base + '/collection/blog-cs/edit/' + encodeURIComponent(path));
      await screen.getByRole('button', { name: 'Uložit soukromě' }).waitFor();
      assert.equal(await screen.locator('[data-editor-links] a[href^="https://quality.example.test"]').count(), 0);
      await screen.evaluate(() => window.addEventListener('webs-open-chat', event => { window.__privateAnnotationPath = event.detail.path ?? null; }));
      await screen.locator('.cms-context-bar').getByRole('button', { name: 'Anotace na webu', exact: true }).click();
      assert.equal(await screen.evaluate(() => window.__privateAnnotationPath), null);
      await context.close();
    }
    await writeFile(join(output, 'checks.json'), JSON.stringify(checks, null, 2));
  } catch (error) {
    t.diagnostic(logs());
    throw error;
  }
});

test('company lookup finds a sole trader and fills the registered address', { timeout: 90000 }, async t => {
  const { request } = await startCms(t, { admin: true, client: true });
  const cookies = await signIn(request, 'reader');
  const endpoint = '/api/admin/client-company';
  const results = await expectJson(await request(endpoint + '?q=10579541', { cookies }));
  assert.deepEqual(results.companies, [{ ico: '10579541', name: 'Test Sole Trader' }]);

  const details = await expectJson(await request(endpoint + '?ico=10579541', { cookies }));
  assert.equal(details.name, 'Test Sole Trader');
  assert.equal(details.ico, '10579541');
  assert.equal(details.address, 'Testovací 1, 695 01 Hodonín');
  assert.equal(details.country, 'CZ');
});

test('superadmin can simulate client onboarding without contacting billing or writing invitations', {
  timeout: 180000, skip: process.env.CMS_TEST_ONBOARDING_DEMO !== '1',
}, async t => {
  const { db, request, origin, logs, events } = await startCms(t, { admin: true, client: true });
  const path = '/client-onboarding/ukazka';
  const demo = path + '?demo=1';
  const admin = await signIn(request, 'reader');
  const user = await signIn(request, 'editor');
  const anonymous = await request(demo);
  assert.match(anonymous.headers.get('location') ?? await anonymous.text(), /\/sign-in\?redirect=/);
  for (const [url, cookies] of [[demo, user], [path, admin]]) {
    const denied = await request(url, { cookies });
    if (denied.status !== 404) assert.match(await denied.text(), /NEXT_HTTP_ERROR_FALLBACK;404/);
  }

  const { chromium } = createRequire(import.meta.url)(process.env.CMS_VISUAL_PLAYWRIGHT || 'playwright');
  const browser = await chromium.launch({ executablePath: process.env.CMS_VISUAL_BROWSER, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 860 } });
  const unexpected = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || url.pathname.startsWith('/api/client-onboarding/') || route.request().method() !== 'GET') {
      unexpected.push(url.pathname);
      return route.abort();
    }
    return route.continue();
  });
  await page.context().addCookies(admin.split('; ').map(pair => ({
    name: pair.split('=')[0], value: pair.slice(pair.indexOf('=') + 1), url: origin,
  })));
  try {
    await page.goto(origin + demo);
    await page.getByRole('button', { name: 'Vytvořit ukázkovou pozvánku' }).click();
    await page.frameLocator('iframe[title="E-mailová pozvánka"]').getByRole('link',
      { name: 'Zkontrolovat údaje a přijmout pozvánku' }).click();
    await page.locator('input[data-input-otp]').fill('123456');
    await page.getByRole('button', { name: 'Ověřit kód' }).click();
    await page.getByRole('heading', { name: 'Mobilut ve zkratce' }).waitFor();
    const terms = page.getByRole('checkbox', { name: 'Souhlasím s podmínkami a zpracováním údajů.', exact: true });
    const checkout = page.getByRole('button', { name: 'Pokračovat k platbě' });
    assert.ok(await terms.isChecked());
    assert.equal(await page.getByRole('link', { name: 'podmínkami', exact: true }).getAttribute('href'), 'https://mobilut.com/obchodni-podminky/');
    assert.equal(await page.getByRole('link', { name: 'zpracováním údajů', exact: true }).getAttribute('href'), 'https://mobilut.com/ochrana-osobnich-udaju/');
    await terms.uncheck();
    assert.equal(await checkout.isEnabled(), false);
    await terms.check();
    const website = 'https://site-chata-roudny.crimson-bonus-69e4.workers.dev/';
    const openWebsite = page.getByRole('link', { name: 'Zobrazit web' });
    assert.equal(await openWebsite.getAttribute('href'), website);
    await page.context().route(website, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<title>Chata Roudný</title>' }));
    const [opened] = await Promise.all([page.waitForEvent('popup'), openWebsite.click()]);
    await opened.waitForURL(website);
    assert.equal(await opened.title(), 'Chata Roudný');
    await opened.close();
    const preview = page.getByRole('img', { name: 'Úvodní sekce webu Chata Roudný' });
    await preview.waitFor();
    await page.waitForFunction(() => document.querySelector('img[src="/images/onboarding-demo/hero.webp"]')?.naturalWidth > 0);
    const choices = page.getByRole('group', { name: 'Výběr tarifu' });
    assert.ok((await preview.boundingBox()).y < (await choices.boundingBox()).y);
    assert.equal(await page.getByRole('heading', { name: 'Čekáme na DNS' }).count(), 0);
    assert.equal(await choices.getByText(/DPH/i).count(), 0);
    await choices.getByText('Automatické měření webů pro reklamy').waitFor();
    await choices.getByText('5 článků měsíčně na zvolená témata').waitFor();
    const summaryText = page.getByText('Předplatné se automaticky obnovuje každý měsíc, dokud ho nezrušíte. Pokud platba neproběhne, připomeneme se.', { exact: true });
    await page.getByText('Náš AI bot vám je k dispozici s jakoukoliv úpravou. Je v ceně do limitu tarifu a další využití si můžete přikoupit.', { exact: true }).waitFor();
    assert.equal(await summaryText.evaluate(node => getComputedStyle(node).fontSize), '15px');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const portfolio = page.getByRole('radio', { name: 'Portfolio', exact: true });
    const managed = page.getByRole('radio', { name: 'Plná správa', exact: true });
    const managedCard = choices.locator('section').filter({ has: managed });
    await managedCard.click({ position: { x: 8, y: 8 } });
    assert.ok(await managed.isChecked());
    await page.setViewportSize({ width: 1280, height: 900 });
    assert.ok((await preview.boundingBox()).y < (await choices.boundingBox()).y);
    const portfolioBenefits = choices.getByText('Automatické měření webů pro reklamy');
    await portfolioBenefits.scrollIntoViewIfNeeded();
    const benefit = await portfolioBenefits.boundingBox();
    await page.mouse.click(benefit.x + 30, benefit.y + benefit.height / 2);
    assert.ok(await portfolio.isChecked());
    await page.getByRole('button', { name: 'Pokračovat k platbě' }).click();
    await page.getByRole('heading', { name: 'Ověřujeme platbu' }).waitFor();
    await page.getByRole('heading', { name: 'Čekáme na DNS' }).waitFor();
    await page.getByRole('heading', { name: 'Postup u VEDOS / WEDOS' }).waitFor();
    await page.waitForFunction(() => document.querySelector('img[src="/images/dns-guides/vedos.png"]')?.naturalWidth > 0);
    const providers = page.getByRole('combobox', { name: 'Registrátor' });
    assert.equal(await page.getByText('Registrátor pro tento návod', { exact: true }).count(), 0);
    const providerHeading = await page.getByRole('heading', { name: 'Postup u VEDOS / WEDOS' }).boundingBox();
    const providerInput = await providers.boundingBox();
    assert.ok(providerHeading.y < providerInput.y + providerInput.height && providerInput.y < providerHeading.y + providerHeading.height);
    assert.equal((await providers.locator('option').allTextContents()).length, 8);
    await providers.selectOption('forpsi');
    await page.getByRole('heading', { name: 'Postup u FORPSI' }).waitFor();
    assert.match(await page.getByRole('link', { name: 'Oficiální návod' }).getAttribute('href'), /support\.forpsi\.com\/kb\/a2429/);
    await page.waitForFunction(() => document.querySelector('img[src="/images/dns-guides/forpsi.png"]')?.naturalWidth > 0);
    await providers.selectOption('');
    await page.getByRole('heading', { name: 'Jak změnu provést' }).waitFor();
    assert.equal(await page.locator('img[src^="/images/dns-guides/"]').count(), 0);
    await providers.selectOption('webglobe');
    await page.getByRole('table', { name: 'Původní a připravené DNS záznamy' }).waitFor();
    const tags = await page.locator('td [data-status]').evaluateAll(nodes =>
      new Set(nodes.map(node => getComputedStyle(node).backgroundColor)).size);
    assert.equal(tags, 3);
    const mail = page.getByRole('heading', { name: 'Na doméně máte nastavenou poštu' });
    const verify = page.getByRole('heading', { name: 'Ověření nastavení' });
    await mail.waitFor();
    await verify.waitFor();
    assert.equal((await mail.boundingBox()).y, (await verify.boundingBox()).y);
    await page.setViewportSize({ width: 390, height: 860 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok((await mail.boundingBox()).y < (await verify.boundingBox()).y);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByRole('button', { name: 'Kopírovat NS 1' }).click();
    await page.getByText('Zkopírováno: ns1.example.net', { exact: true }).waitFor();
    await page.getByText(/Kontrolu můžete vyvolat i ručně tlačítkem níže/).waitFor();
    await page.getByRole('button', { name: 'Zkontrolovat DNS' }).click();
    await page.getByRole('heading', { name: 'Web běží' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Přejít na příští měsíc' }).count(), 0);
    assert.equal(await page.getByRole('heading', { name: 'Měsíční obnovení' }).count(), 0);
    await page.getByRole('button', { name: 'Otevřít administraci' }).click();
    await page.getByRole('heading', { name: 'Administrace webu' }).waitFor();
    assert.deepEqual(unexpected, []);
    assert.equal((await db.query('select * from client_invitation')).rows.length, 0);
    assert.equal((await db.query('select * from collaborator')).rows.length, 0);
    assert.ok(!(await events()).some(event => event.type === 'mail' || event.type === 'payment-return-probe'));
  } catch (error) {
    t.diagnostic(logs());
    throw error;
  }
});

test('client invitation requires verified email and explicit consent and payment before website access', {
  timeout: 180000, skip: process.env.CMS_TEST_ONBOARDING !== '1',
}, async t => {
  const { db, request, origin, events, logs, confirmPayment } = await startCms(t, { admin: true, client: true });
  const { chromium } = createRequire(import.meta.url)(process.env.CMS_VISUAL_PLAYWRIGHT || 'playwright');
  const browser = await chromium.launch({ executablePath: process.env.CMS_VISUAL_BROWSER, headless: true });
  t.after(() => browser.close());
  const admin = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const cookies = await signIn(request, 'reader');
  await admin.context().addCookies(cookies.split('; ').map(pair => ({
    name: pair.split('=')[0], value: pair.slice(pair.indexOf('=') + 1), url: origin,
  })));
  const client = await browser.newPage({ viewport: { width: 390, height: 860 } });
  const fits = async page => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const mail = async () => (await events()).filter(event => event.type === 'mail').at(-1);
  try {
    await admin.goto(origin + '/quality-fixture/pristupy', { timeout: 90000 });
    const permissions = admin.getByRole('table', { name: 'Oprávnění podle role' });
    const checkPermissions = async () => {
      await permissions.waitFor();
      assert.deepEqual(await permissions.locator('thead th').allTextContents(), ['Oprávnění', 'Správce', 'Editor', 'Čtenář']);
      const matrix = await permissions.locator('tbody tr').evaluateAll(rows =>
        rows.map(row => [...row.querySelectorAll('td')].map(cell => cell.textContent === 'Ano' ? 1 : 0).join('')));
      assert.deepEqual(matrix, ['111', '110', '110', '100', '100', '100', '111']);
      assert.equal(await permissions.getByText('Přístup přes MCP').count(), 1);
      assert.ok(await permissions.locator('th').evaluateAll(cells => cells.every(cell => cell.scrollWidth <= cell.clientWidth + 1)));
      await fits(admin);
    };
    await checkPermissions();
    const users = admin.getByRole('region', {name:'Uživatelé',exact:true});
    const tableBox = await permissions.boundingBox();
    assert.ok(tableBox.x + tableBox.width < (await users.boundingBox()).x);
    const permissionsCard = permissions.locator('..');
    const emptyUsers = users.locator('[data-slot="empty"]');
    await emptyUsers.getByText('Zatím žádní uživatelé', { exact: true }).waitFor();
    const permissionsBounds = await permissionsCard.boundingBox();
    const emptyBounds = await emptyUsers.boundingBox();
    assert.ok(Math.abs(permissionsBounds.y - emptyBounds.y) <= 1);
    assert.ok(Math.abs(permissionsBounds.height - emptyBounds.height) <= 1);
    const border = element => {
      const style = getComputedStyle(element);
      return [style.borderTop, style.borderTopLeftRadius];
    };
    assert.deepEqual(await emptyUsers.evaluate(border), await permissionsCard.evaluate(border));
    await admin.setViewportSize({ width: 390, height: 860 });
    const mobilePermissions = await permissionsCard.boundingBox();
    const mobileEmpty = await emptyUsers.boundingBox();
    assert.ok(mobileEmpty.y > mobilePermissions.y + mobilePermissions.height);
    await users.getByRole('button', { name: 'Pozvat uživatele', exact: true }).waitFor();
    await fits(admin);
    await admin.setViewportSize({ width: 1280, height: 900 });
    const overview = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await overview.context().addCookies(await admin.context().cookies());
    await overview.goto(origin + '/quality-fixture');
    await overview.getByRole('heading', { name: 'Kavárna U Mlýna' }).waitFor();
    assert.equal(await overview.getByRole('button', { name: 'Pozvat klienta' }).count(), 0);
    await overview.goto(origin + '/quality-fixture/stav-webu');
    await overview.getByRole('heading', { name: 'Web běží', exact: true }).waitFor();
    await overview.getByText('Hotové kontroly (1)', { exact: true }).waitFor();
    await overview.close();
    await admin.getByRole('button', { name: 'Pozvat klienta' }).click();
    const email = 'client@example.test';
    const companySearch = admin.getByRole('searchbox', { name: 'Název firmy nebo IČO' });
    await companySearch.fill('Test Comp');
    await admin.getByRole('button', { name: 'Test Company Two · 04458206 · Brno' }).waitFor();
    await admin.getByRole('button', { name: 'Test Company · 00006947 · Praha' }).waitFor();
    await companySearch.fill('00006947');
    await admin.getByRole('button', { name: 'Test Company · 00006947 · Praha' }).click();
    await admin.getByText('Plátce DPH', { exact: false }).waitFor();
    assert.equal(await admin.locator('input[name=registration]').inputValue(), '00006947');
    assert.equal(await admin.locator('input[name=vat]').inputValue(), 'CZ00006947');
    assert.equal(await admin.locator('input[name=company]').inputValue(), 'Test Company');
    assert.equal(await admin.locator('input[name=address]').inputValue(), 'Praha, Česká republika');
    assert.equal(await admin.getByLabel('Fakturační země').inputValue(), 'CZ');
    await admin.getByRole('dialog').getByText('firma.cz', { exact: true }).waitFor();
    assert.equal(await admin.locator('input[name=domain]').count(), 0);
    await admin.locator('input[name=email]').fill('unprepared@example.test');
    await admin.locator('[role=dialog] button[type=submit]').click();
    await admin.getByText('Pro tento web a e-mail klienta zatím není připravená platba. Pozvánka nebyla odeslána.', { exact: true }).waitFor();
    assert.equal((await db.query('select id from client_invitation')).rows.length, 0);
    assert.equal(await mail(), undefined);
    await admin.locator('input[name=email]').fill(email);
    await fits(admin);
    await admin.setViewportSize({ width: 390, height: 860 });
    await fits(admin);
    await admin.locator('[role=dialog] button[type=submit]').click();
    await admin.locator('[role=dialog]').waitFor({ state: 'hidden' });
    const id = (await db.query('select id from client_invitation')).rows[0].id;
    const url = origin + '/client-onboarding/' + id;
    assert.ok((await mail()).html.includes(url));
    await admin.goto(url);
    assert.ok(!(await admin.locator('body').innerText()).includes('Test Company'));
    await client.goto(url);
    await client.waitForURL('**/sign-in?redirect=*');
    const post = (path, data) => client.request.post(origin + '/api/auth/' + path, { data, headers: { origin } });
    assert.ok((await post('email-otp/send-verification-otp', { email, type: 'sign-in' })).ok());
    const otp = (await mail()).subject.match(/\d{6}/)[0];
    assert.ok((await post('sign-in/email-otp', { email, otp })).ok());
    await client.goto(url);
    await client.getByText('Test Company', { exact: false }).waitFor();
    await fits(client);
    const consent = client.locator('[name=terms]');
    assert.equal(await consent.isChecked(), false);
    await client.locator('button[type=submit]').click();
    assert.equal((await db.query('select * from collaborator')).rows.length, 0);
    await consent.check();
    await client.locator('button[type=submit]').click();
    await client.getByRole('button', { name: 'Pokračovat k platbě' }).waitFor();
    assert.equal(await client.getByRole('heading', { name: 'Čekáme na DNS' }).count(), 0);
    assert.equal(await client.getByRole('group', { name: 'Výběr tarifu' }).getByText(/DPH/i).count(), 0);
    await client.getByRole('radio', { name: 'Portfolio', exact: true }).check();
    assert.ok(await client.getByRole('radio', { name: 'Portfolio', exact: true }).isChecked());
    await fits(client);
    assert.equal((await db.query('select * from collaborator')).rows.length, 0);
    assert.equal(await client.getByText('Otevřít administraci').count(), 0);
    const privateEntry = origin + '/api/' + owner + '/' + repo + '/main/entries/' + encodeURIComponent(localizedPaths.en) + '?name=blog-en';
    assert.equal((await client.request.get(privateEntry)).status(), 403);
    await client.goto(origin + '/quality-fixture?payment=return');
    await client.waitForURL(url + '?payment=return');
    await client.getByRole('heading', { name: 'Ověřujeme platbu' }).waitFor();
    assert.equal((await db.query('select * from collaborator')).rows.length, 0);
    await confirmPayment();
    await client.waitForURL(origin + '/quality-fixture/stav-webu');
    await client.getByRole('heading', { name: 'Čekáme na DNS' }).waitFor();
    await client.getByText('CNAME www launch.example.test').waitFor();
    assert.equal(await client.getByRole('button', { name: 'Uložit doménu', exact: true }).count(), 0);
    assert.ok((await events()).some(event => event.type === 'payment-return-probe'));
    await fits(client);
    assert.equal((await db.query('select email from collaborator')).rows[0].email, email);
    assert.ok((await db.query('select terms_version from client_invitation')).rows[0].terms_version);
    await client.goto(origin + '/quality-fixture');
    await client.locator('.cms-mcp a').click();
    await client.getByText('Gemini:', { exact: true }).waitFor();
    await fits(client);
    await client.setViewportSize({ width: 1280, height: 900 });
    await fits(client);
    await client.goto(origin + '/quality-fixture/pristupy');
    const selfRole = client.getByLabel('Role pro ' + email);
    await selfRole.waitFor();
    await client.getByRole('heading', {name:'Uživatelé',exact:true}).waitFor();
    await client.getByRole('button', {name:'Pozvat uživatele',exact:true}).waitFor();
    await selfRole.selectOption('reader');
    await client.getByRole('button',{name:'Zrušit',exact:true}).click();
    assert.equal(await selfRole.inputValue(),'manager');
    assert.equal(await client.getByRole('button', { name: 'Pozvat klienta' }).count(), 0);
    await admin.goto(origin + '/quality-fixture/pristupy');
    const selectRole = admin.getByLabel('Role pro ' + email);
    await selectRole.waitFor();
    await checkPermissions();
    assert.ok((await permissions.boundingBox()).y + (await permissions.boundingBox()).height < (await users.boundingBox()).y);
    await fits(admin);
    const api = origin + '/api/' + owner + '/' + repo + '/main';
    const file = api + '/files/' + encodeURIComponent(localizedPaths.en);
    const data = (await (await client.request.get(api + '/entries/' + encodeURIComponent(localizedPaths.en) + '?name=blog-en')).json()).data;
    const edit = { type: 'content', name: 'blog-en', sha: data.sha, content: { ...data.contentObject, title: 'Editorial update' } };
    const send = (url, body) => client.request.post(url, { data: body, headers: { origin } });
    for (const role of ['reader', 'editor']) {
      if (role === 'reader') {
        await selfRole.selectOption('reader');
        await client.getByRole('button',{name:'Změnit vlastní roli',exact:true}).click();
        await client.waitForURL(origin + '/quality-fixture');
      }
      await admin.reload();
      await selectRole.waitFor();
      if (role === 'editor') await selectRole.selectOption(role);
      await admin.waitForFunction(role => document.querySelector('select[aria-label^="Role pro "]')?.value === role && !document.querySelector('select[aria-label^="Role pro "]').disabled, role);
      assert.equal((await db.query('select role from collaborator')).rows[0].role, role);
      const raw = JSON.stringify({ email, owners: [owner] });
      const time = String(Math.floor(Date.now() / 1000));
      const grants = await expectJson(await fetch(origin + '/api/internal/site-access', {
        method: 'POST', body: raw, headers: {
          'x-webs-timestamp': time,
          'x-webs-signature': createHmac('sha256', botSecret).update('site-access.' + time + '.' + raw).digest('hex'),
        },
      }));
      assert.equal(grants.roles[owner + '/' + repo], role);
      assert.deepEqual(grants.repositories, []);
      await client.goto(origin + '/quality-fixture');
      await client.getByRole('heading', { name: role === 'reader' ? 'Čtenář' : 'Editor', exact: true }).waitFor();
      assert.equal(await client.getByText('Uživatelé a přístupy', { exact: true }).count(), 0);
      assert.equal((await client.request.get(origin + '/api/collaborators/' + owner + '/' + repo)).status(), 403);
      for (const path of ['/webs-submissions','/webs-bot','/mobilut-launch','/webs-overview','/files/nastaveni%2Ffirma.json']) {
        assert.equal((await send(api + path,{ op: path === '/webs-bot' ? 'poll' : 'list',type:'content',name:'firma' })).status(),403,path);
      }
      assert.equal((await client.request.delete(file, {headers:{origin}})).status(),403);
      await client.goto(origin + '/quality-fixture/collection/blog-en/edit/' + encodeURIComponent(localizedPaths.en));
      if (role === 'reader') {
        await client.getByText('Pouze ke čtení', {exact:true}).waitFor();
        await client.setViewportSize({width:390,height:860});
        await fits(client);
      }
      const saved = await send(file,edit);
      assert.equal(saved.status(), role === 'editor' ? 200 : 403, (await saved.text()).slice(0,200));
    }

  } catch (error) {
    t.diagnostic(logs().slice(-1600));
    t.diagnostic((await client.locator('body').innerText()).slice(-450));
    throw error;
  }
});

test('the mobile account menu signs out of the CMS', {
  timeout: 90000, skip: process.env.CMS_TEST_ONBOARDING !== '1',
}, async t => {
  const { origin, request } = await startCms(t, { admin: true });
  const { chromium } = createRequire(import.meta.url)(process.env.CMS_VISUAL_PLAYWRIGHT || 'playwright');
  const browser = await chromium.launch({ executablePath: process.env.CMS_VISUAL_BROWSER, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 860 } });
  const cookies = await signIn(request, 'reader');
  await page.context().addCookies(cookies.split('; ').map(pair => ({
    name: pair.split('=')[0], value: pair.slice(pair.indexOf('=') + 1), url: origin,
  })));
  await page.goto(origin + '/settings');
  await page.getByRole('heading', { name: 'Nastavení účtu' }).waitFor();
  await page.getByRole('button', { name: 'Účet a předvolby' }).click();
  await page.getByRole('dialog', { name: 'Účet a předvolby' }).getByRole('button', { name: 'Odhlásit se' }).click();
  await page.waitForURL(origin + '/sign-in');
  await page.goto(origin + '/settings');
  await page.waitForURL('**/sign-in?redirect=*');
});
