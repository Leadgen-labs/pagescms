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
import { botOrigin, botSecret, localizedPaths, owner, pagePath, publishedAt, repo } from './provider-fixture.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const digest = value => createHash('sha256').update(value).digest('hex').slice(0, 32);

async function startCms(t) {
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
      ...(process.env.CMS_VISUAL_OUTPUT ? { ADMIN_EMAILS: 'reader@example.test' } : {}),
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
  } catch (error) {
    t.diagnostic(logs());
    throw error;
  }
});

test('real CMS renders the Statamic interface across desktop and mobile', { timeout: 360000, skip: !process.env.CMS_VISUAL_OUTPUT }, async t => {
  const { origin, request, logs } = await startCms(t);
  const { chromium } = createRequire(import.meta.url)(process.env.CMS_VISUAL_PLAYWRIGHT || 'playwright');
  const browser = await chromium.launch({ executablePath: process.env.CMS_VISUAL_BROWSER, headless: true });
  t.after(() => browser.close());
  const output = process.env.CMS_VISUAL_OUTPUT;
  await mkdir(output, { recursive: true });
  const authCookie = await signIn(request, 'editor');
  const adminCookie = await signIn(request, 'reader');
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
    ['pages', base + '/collection/redakcni-stranky-cs', '#articles-heading', 'Stránky'],
    ['page', base + '/collection/redakcni-stranky-cs/edit/' + encodeURIComponent(pagePath), '[data-editor-section="content"] h2', 'Hlavní obsah'],
    ['media', base + '/media/default', '.cms-page-heading', 'Média'],
    ['admin', '/admin/weby', '[data-cms-portfolio] h1', 'Portfolio webů'],
    ['login', '/sign-in', '[data-cms-login] h1', 'Přihlášení'],
  ];
  try {
    for (const width of [1440, 390, 320]) {
      const context = await browser.newContext({ viewport: { width, height: width > 500 ? 960 : 840 }, colorScheme: 'light', locale: 'cs-CZ' });
      await context.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
      await context.addCookies(browserCookies(authCookie));
      const screen = await context.newPage();
      screen.setDefaultTimeout(20000);
      screen.on('response', response => {
        if (response.status() >= 300 && response.status() < 400 && response.request().isNavigationRequest()) t.diagnostic(`Redirect ${response.status()} ${response.url()} -> ${response.headers().location}`);
      });
      for (const [name, url, selector, title] of cases) {
        t.diagnostic(`Visual check: ${name} at ${width}px`);
        if (name === 'admin' || name === 'login') await context.clearCookies();
        if (name === 'admin') await context.addCookies(browserCookies(adminCookie));
        const result = await screen.goto(origin + url, { timeout: 90000, waitUntil: 'domcontentloaded' });
        assert.ok(result?.ok(), `${name}: HTTP ${result?.status()}`);
        await screen.waitForFunction(({ selector, title }) => Array.from(document.querySelectorAll(selector)).some(el => el.textContent.includes(title)), { selector, title }, { timeout: 25000 });
        if (name === 'articles') await screen.getByText('Původní případová studie', { exact: true }).waitFor();
        if (name === 'pages') await screen.getByText('Kontakt', { exact: true }).waitFor();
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
        assert.ok(layout.width <= width + 1, `${name}: ${layout.width}px at ${width}px`);
        if (name !== 'login') {
          assert.equal(layout.chrome, 'rgb(37, 37, 39)', `${name}: themed top bar`);
          assert.equal(layout.paneX, width > 767 ? 192 : 5, `${name}: workspace inset`);
        }
        if (name === 'editor' || name === 'page') assert.equal(layout.columns, width > 767 ? 2 : 1);
        await screen.screenshot({ path: join(output, `${name}-${width}.png`), animations: 'disabled' });
        checks.push({ name, width, ...layout });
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
          await navigation.getByRole('combobox', { name: 'Jazyk obsahu' }).waitFor();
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
      await context.close();
    }
    await writeFile(join(output, 'checks.json'), JSON.stringify(checks, null, 2));
  } catch (error) {
    t.diagnostic(logs());
    throw error;
  }
});
