import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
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

async function startCms(t, { admin = false, legacy = false, pilot = false } = {}) {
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
    origin, request, db, logs: () => logs,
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
      await context.addCookies(cookie.split('; ').map(part => {
        const index = part.indexOf('=');
        return { name: part.slice(0, index), value: part.slice(index + 1), url: origin };
      }));
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      assert.ok((await page.goto(origin + '/demo/file/stranka-cs-index', { waitUntil: 'domcontentloaded', timeout: 90000 }))?.ok());
      const workspace = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Úvodní stránka', exact: true }) }).first();
      const tool = workspace.getByRole('button', { name: 'Navigace', exact: true });
      const panel = page.locator('#visual-page-navigation');
      if (width === 1440) {
        await tool.waitFor();
        assert.equal(await page.getByRole('link', { name: 'Vizuální editor', exact: true }).getAttribute('data-active'), 'true');
        assert.notEqual(await page.getByRole('link', { name: 'Stránky', exact: true }).getAttribute('data-active'), 'true');
      }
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
      await page.evaluate(() => window.addEventListener('webs-open-chat', event => { window.__annotationFixture = event.detail; }));
      await workspace.getByRole('button', { name: 'Anotace', exact: true }).click();
      assert.deepEqual(await page.evaluate(() => window.__annotationFixture), { annotations: true, path: '/' });
      await context.close();
    }
  } catch (error) {
    t.diagnostic(logs().split('\n').filter(line => !line.includes('/callback/github')).slice(-35).join('\n'));
    throw error;
  }
});

test('real CMS renders the Statamic interface across desktop and mobile', { timeout: 360000, skip: !process.env.CMS_VISUAL_OUTPUT }, async t => {
  const legacy = process.env.CMS_VISUAL_LEGACY === '1';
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
  assert.equal(first.status, 200, `Fixture overview HTTP ${first.status} ${first.headers.get('location') ?? ''}\n${(await first.text()).slice(0,250)}\n${logs()}`);
  const checks = [];
  const cases = [
    ['home', base, '[data-site-overview] h1', 'Kavárna U Mlýna'],
    ['articles', base + '/collection/blog-cs', '#articles-heading', 'Články'],
    ['editor', base + '/collection/blog-cs/edit/' + encodeURIComponent(localizedPaths.cs), '[data-editor-section="content"] h2', 'Hlavní obsah'],
    ['pages', base + '/pages/cs', '#articles-heading', 'Stránky'],
    ['template', base + '/file/stranka-cs-kontakt', '[data-editor-section="content"] h2', 'Hlavní obsah'],
    ...(!legacy ? [
    ['page', base + '/collection/redakcni-stranky-cs/edit/' + encodeURIComponent(pagePath), '[data-editor-section="content"] h2', 'Hlavní obsah'],
    ['media', base + '/media/default', '.cms-page-heading', 'Média'],
    ['admin', '/admin/weby', '[data-cms-portfolio] h1', 'Portfolio webů'],
    ['login', '/sign-in', '[data-cms-login] h1', 'Přihlášení'],
    ] : []),
  ];
  try {
    for (const width of [1440, 1000, 390, 320]) {
      const context = await browser.newContext({ viewport: { width, height: width > 500 ? 960 : 840 }, colorScheme: 'light', locale: 'cs-CZ' });
      await context.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
      await context.addCookies(browserCookies(authCookie));
      const screen = await context.newPage();
      screen.setDefaultTimeout(20000);
      screen.on('response', response => {
        if (response.status() >= 300 && response.status() < 400 && response.request().isNavigationRequest()) t.diagnostic(`Redirect ${response.status()} ${response.url()} -> ${response.headers().location}`);
      });
      for (const [name, url, selector, title] of cases) {
        if (width === 1000 && name !== 'articles') continue;
        t.diagnostic(`Visual check: ${name} at ${width}px`);
        if (name === 'admin' || name === 'login') await context.clearCookies();
        if (name === 'admin') await context.addCookies(browserCookies(adminCookie));
        const result = await screen.goto(origin + url, { timeout: 90000, waitUntil: 'domcontentloaded' });
        assert.ok(result?.ok(), `${name}: HTTP ${result?.status()}`);
        await screen.locator(selector).filter({ hasText: title }).waitFor({ state: 'visible', timeout: 25000 });
        if (name === 'articles') {
          const row = screen.getByRole('row').filter({ hasText: longTitle });
          await row.getByText('Zveřejněno', { exact: true }).filter({ visible: true }).waitFor();
          await row.locator('time:visible').waitFor();
          if (!legacy) await row.getByText(longAuthor, { exact: true }).filter({ visible: true }).waitFor();
          assert.equal(await screen.getByText('K vydání', { exact: true }).count(), 0);
          for (const label of ['Naplánováno', 'Koncept', 'Chybí datum', 'Soukromé']) {
            await screen.locator('td').getByText(label, { exact: true }).filter({ visible: true }).first().waitFor();
          }
          const overflow = await row.evaluate(element => {
            const violations = [];
            for (const cell of Array.from(element.cells)) {
              const rect = cell.getBoundingClientRect();
              if (!rect.width) continue;
              const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
              while (walker.nextNode()) {
                if (!walker.currentNode.textContent?.trim()) continue;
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
          await list.getByRole('link', { name: 'Úvodní stránka' }).waitFor();
          assert.equal(await list.locator('a[href*="/file/stranka-"]').count(), 6);
          const contact = list.getByRole('link', { name: 'Kontakt', exact: true });
          const editorialContact = base + '/collection/redakcni-stranky-cs/edit/' + encodeURIComponent(pagePath);
          if (!legacy) await contact.and(list.locator(`[href="${editorialContact}"]`)).waitFor();
          assert.deepEqual((await contact.evaluateAll(links => links.map(link => link.getAttribute('href')))).sort(),
            [base + '/file/stranka-cs-kontakt', ...(!legacy ? [editorialContact] : [])].sort());
          assert.equal(await screen.getByRole('link', { name: 'Nová stránka', exact: true }).count(), legacy ? 0 : 1);
          assert.equal(await screen.getByRole('button', { name: 'Pevné stránky', exact: true }).count(), 0);
          if (width > 767) assert.equal(await screen.getByRole('link', { name: 'Stránky', exact: true }).getAttribute('href'), base + '/pages/cs');
        }
        if (['template', 'editor', 'page'].includes(name)) {
          const header = screen.locator('.cms-context-bar');
          const back = header.getByRole('link', { name: 'Zpět na seznam' });
          assert.equal(await back.getAttribute('href'), name === 'editor' ? base + '/collection/blog-cs' : base + '/pages/cs');
          const annotations = header.getByRole('button', { name: 'Anotace', exact: true });
          await annotations.waitFor();
          if (width === 1440) {
            await annotations.click();
            await screen.getByRole('heading', { name: 'Anotace k náhledům' }).waitFor();
            await screen.keyboard.press('Escape');
          }
          const websiteStyle = screen.getByRole('button', { name: 'Ve vzhledu webu', exact: true });
          if (name === 'template') {
            await screen.getByLabel('Text pod nadpisem').waitFor();
            assert.equal(await screen.getByLabel('Text pod nadpisem').inputValue(), 'Šablonový text');
            assert.equal(await websiteStyle.count(), 0);
          } else {
            await websiteStyle.waitFor();
            if (width === 1440) {
              await websiteStyle.click();
              await screen.locator('[data-site-appearance]').waitFor();
              await screen.getByRole('button', { name: 'Formulář', exact: true }).click();
            }
          }
        }
        if (name === 'media') await screen.getByText('kavarna.png', { exact: true }).waitFor();
        await screen.evaluate(() => document.fonts.ready);
        const layout = await screen.evaluate(() => {
          const bar = document.querySelector('[data-cms-chrome]');
          const pane = document.querySelector('.cms-workspace');
          const editor = document.querySelector('#entry-form');
          return { width: document.documentElement.scrollWidth,
            chrome: bar ? getComputedStyle(bar).backgroundColor : null,
            paneX: pane ? Math.round(pane.getBoundingClientRect().x) : null,
            columns: editor ? getComputedStyle(editor).gridTemplateColumns.split(' ').length : null,
          };
        });
        await screen.screenshot({ path: join(output, `${name}-${width}.png`), animations: 'disabled' });
        assert.ok(layout.width <= width + 1, `${name}: ${layout.width}px at ${width}px`);
        if (name !== 'login') {
          assert.equal(layout.chrome, 'rgb(37, 37, 39)', `${name}: themed top bar`);
          assert.equal(layout.paneX, width > 767 ? 192 : 5, `${name}: workspace inset ${layout.paneX}px at ${width}px`);
        }
        if (name === 'editor' || name === 'page') assert.equal(layout.columns, width > 767 ? 2 : 1);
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
      }
      if (width === 1440) {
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
      await context.close();
    }
    if (legacy) {
      const path = 'blog/cs/soukromy.md';
      const response = await request(`/api/${owner}/${repo}/main/entries/${encodeURIComponent(path)}?name=blog-cs`, { cookies: authCookie });
      assert.equal((await expectJson(response)).data.contentObject.visibility, 'private');
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'cs-CZ' });
      await context.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
      await context.addCookies(browserCookies(authCookie));
      const screen = await context.newPage();
      await screen.goto(origin + base + '/collection/blog-cs/edit/' + encodeURIComponent(path));
      await screen.getByRole('button', { name: 'Uložit soukromě' }).waitFor();
      assert.equal(await screen.locator('.cms-context-bar a[href^="https://quality.example.test"]').count(), 0);
      await screen.evaluate(() => window.addEventListener('webs-open-chat', event => { window.__privateAnnotationPath = event.detail.path ?? null; }));
      await screen.locator('.cms-context-bar').getByRole('button', { name: 'Anotace', exact: true }).click();
      assert.equal(await screen.evaluate(() => window.__privateAnnotationPath), null);
      await context.close();
    }
    await writeFile(join(output, 'checks.json'), JSON.stringify(checks, null, 2));
  } catch (error) {
    t.diagnostic(logs());
    throw error;
  }
});
