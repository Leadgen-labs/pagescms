import { createHash, createHmac } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import YAML from 'yaml';

export const owner = 'leadgen-labs-cz';
export const repo = 'webs-obsah-quality-fixture';
export const pilotRepo = 'webs-obsah-demo';
export const botOrigin = 'https://quality-bot.example.test';
export const botSecret = 'isolated-cms-receipt-fixture';
export const localizedPaths = { cs: 'blog/cs/pripadova-studie.md', en: 'blog/en/case-study.md' };
export const pagePath = 'stranky/redakcni/cs/kontakt.json';
export const longArticlePath = 'blog/cs/' + 'nezalomitelna-adresa'.repeat(7) + '.md';
export const longTitle = 'Průvodce ' + 'DlouhýČeskýNadpis'.repeat(16);
export const longAuthor = 'Tým ' + 'DlouhéJménoAutora'.repeat(12);
const fixtureSite = {
  slug: 'quality-fixture', name: 'Kavárna U Mlýna', domain: 'quality.example.test',
  status: 'live', url: 'https://quality.example.test', domainActive: true, reachable: true, indexable: true,
  links: { site: 'https://quality.example.test', preview: 'https://preview-quality.example.test', ga4: 'https://analytics.google.com/', gsc: 'https://search.google.com/' },
  measurement: { gtm: false, gtmOwner: 'agency', ga4: true, gsc: true, clientAccess: 1 },
  openRequest: { state: 'preview', previewUrl: 'https://preview-quality.example.test/kontakt/' },
  leads: { last7: 4, last30: 18, failed30: 0 },
  checks: [{ id: 'web', label: 'Web je schválený', state: 'done' }],
  lastDeployAt: '2026-07-14T12:15:35.561Z', missing: [], aiSpendMonthUsd: 4.8,
};
const accounts = {
  editor: { id: 4242, login: 'fixture-editor', name: 'Fixture Editor', email: 'editor@example.test' },
  reader: { id: 4243, login: 'fixture-reader', name: 'Fixture Reader', email: 'reader@example.test' },
  outsider: { id: 4244, login: 'fixture-outsider', name: 'Fixture Outsider', email: 'outsider@example.test' },
};
const schemas = ['cs', 'en'].map(locale => ({
  name: `blog-${locale}`, label: `Articles (${locale})`, type: 'collection', path: `blog/${locale}`,
  filename: '{primary}.md', extension: 'md', format: 'yaml-frontmatter', subfolders: false,
  fields: [
    { name: 'title', label: 'Nadpis', type: 'string', required: true },
    { name: 'description', label: 'Perex', type: 'text' },
    { name: 'status', type: 'string', required: true },
    { name: 'translation_key', type: 'string' },
    { name: 'published_at', type: 'date', options: { time: true } },
    { name: 'image', type: 'image' },
    { name: 'visibility', type: 'select', options: { values: ['public', 'private'] } },
    { name: 'author', type: 'select', options: { values: [{ value: 'team', label: longAuthor }] } },
    { name: 'body', label: 'Obsah', type: 'rich-text' },
    { name: 'seo_title', label: 'SEO titulek', type: 'string' },
    { name: 'seo_description', label: 'SEO popis', type: 'text' },
  ],
}));
const page = { ...schemas[0], name: 'redakcni-stranky-cs', label: 'Stránky', path: 'stranky/redakcni/cs',
  filename: '{primary}.json', extension: 'json', format: 'json' };
const emptyPageCollection = { ...page, name: 'redakcni-stranky-en', path: 'stranky/redakcni/en' };
const category = { name: 'kategorie-cs', label: 'Kategorie', type: 'collection', path: 'kategorie/cs', extension: 'md',
  format: 'yaml-frontmatter', fields: [{ name: 'title', label: 'Název', type: 'string' }] };
const reusableBlocks = { name: 'opakovatelne-bloky', label: 'Opakovatelné bloky', type: 'file', path: 'nastaveni/bloky.json',
  format: 'json', list: true, fields: [
    { name: 'id', type: 'string' }, { name: 'nazev', type: 'string' }, { name: 'jazyk', type: 'string' },
    { name: 'text', type: 'rich-text' }, { name: 'mista', type: 'text' }, { name: 'aktivni', type: 'boolean' }, { name: 'predH2', type: 'number' },
  ] };
const articleBanners = { ...reusableBlocks, name: 'bannery-clanku', label: 'Bannery v článcích', path: 'nastaveni/bannery.json' };
const pilotNavigationPath = 'nastaveni/navigace.json';
const pilotNavigation = { name:'navigace-webu', label:'Navigace', type:'file', path:pilotNavigationPath, format:'json', list:true,
  fields:[{name:'locale',type:'string'},{name:'placement',type:'string'},{name:'label',type:'string'},
    {name:'href',type:'string'},{name:'pageRef',type:'string'}] };
const redirects = { name:'presmerovani', label:'Přesměrování', type:'file', path:'nastaveni/presmerovani.json', format:'json', list:true,
  fields:Object.entries({id:'string',from:'string',to:'string',status:'number',enabled:'boolean',mode:'string',query:'string',ignoreCase:'boolean',ignoreTrailing:'boolean'}).map(([name,type])=>({name,type})) };
const firm = {name:'nastaveni-firma',label:'Údaje o firmě',type:'file',path:'nastaveni/firma.json', format:'json',fields:[{name:'phone',type:'string'}]};
const brand = {name:'nastaveni-web',label:'Výchozí titulky',type:'file',path:'nastaveni/web.json', format:'json',fields:[{name:'suffix',type:'string'},{name:'brand',type:'boolean'}]};
const pageSeo = { name: 'nastaveni-stranky', label: 'Titulky a popisy stránek', type: 'file', path: 'nastaveni/stranky.json',
  format: 'json', list: true, fields: [
    { name: 'path', type: 'string', readonly: true },
    { name: 'title', type: 'seo-title' },
    { name: 'description', type: 'seo-description', options: { preview: { title: 'title', path_field: 'path', url: fixtureSite.url } } },
  ] };
const settings = { name: 'nastaveni', label: 'Nastavení', type: 'group', items: [reusableBlocks, articleBanners, pilotNavigation, redirects, firm, brand, pageSeo] };
const legacyConfig = YAML.parse(readFileSync(new URL('./fixtures/kesek-legacy.pages.yml', import.meta.url), 'utf8'));
const templateGroup = legacyConfig.content.find(item => item.name === 'stranky');
const config = YAML.stringify({ settings: { cache: false, content: { merge: true } }, content: [...schemas, page, emptyPageCollection, category, templateGroup, settings],
  media: { label: 'Média', input: 'media', output: '/media', extensions: ['png'] },
  actions: [{ name: 'publish', label: 'Publish', workflow: 'publikovat.yml' }] });
const frontmatter = (data, body) => `---\n${YAML.stringify(data)}---\n\n${body}\n`;
export const publishedAt = '2026-07-14T12:15:35.561Z';
const seed = {
  '.pages.yml': config,
  ...Object.fromEntries(templateGroup.items.map(({ path }) => [path, JSON.stringify({
    ...(path.endsWith('/index.json') ? { hero: { nadpis: 'Vítejte' } } : { nadpis: 'Původní nadpis', text: 'Šablonový text' }),
  })])),
  [longArticlePath]: `---\ntitle: ${longTitle}\nstatus: published\nauthor: team\npublished_at: !!timestamp 2021-10-29T15:27:35.561Z\n---\n\nČeský text.`,
  'blog/cs/koncept.md': frontmatter({ title: 'Testovací koncept', status: 'draft' }, 'Text.'),
  'blog/cs/soukromy.md': frontmatter({ title: 'Testovací soukromý článek', status: 'published', visibility: 'private', published_at: publishedAt }, 'Text.'),
  'blog/cs/naplanovany.md': frontmatter({ title: 'Testovací plánovaný článek', status: 'published', published_at: '2099-12-01T10:00' }, 'Text.'),
  'blog/cs/bez-data.md': frontmatter({ title: 'Testovací článek bez data', status: 'published' }, 'Text.'),
  [localizedPaths.cs]: frontmatter({ title: 'Původní případová studie', status: 'published',
    translation_key: 'paired-example', published_at: publishedAt, custom_source: 'cs-original' }, 'Český text před úpravou.'),
  [localizedPaths.en]: frontmatter({ title: 'Original case study', status: 'published',
    translation_key: 'paired-example', published_at: publishedAt, custom_source: 'en-original' }, 'English text before editing.'),
  [pagePath]: JSON.stringify({ title: 'Kontakt', description: 'Kde nás najdete', status: 'published',
    page_id: 'd4eae6d9-0630-417e-9af0-42e3533570fe', published_at: publishedAt, body: 'Otevřeno máme každý všední den.' }),
  'stranky/redakcni/cs/planovana.json': JSON.stringify({ title: 'Testovací plánovaná stránka', status: 'published',
    published_at: '2099-11-30T09:00', body: 'Obsah k vydání.' }),
  [reusableBlocks.path]: JSON.stringify([{ id: 'oteviraci-doba', nazev: 'Otevírací doba', text: '**Všední dny**', jazyk: 'cs', mista:'/kontakt/ · pozice 2' }]),
  [articleBanners.path]: JSON.stringify([{ id: 'rezervace', nazev: 'Rezervace', jazyk: 'cs', aktivni: true, predH2: 2 }]),
  [pilotNavigationPath]: JSON.stringify([
    {locale:'cs',placement:'header',label:'Kontakt v menu',href:'/kontakt/'},
    {locale:'cs',placement:'footer',label:'Právní údaje',href:'/podminky/'},
    {locale:'en',placement:'header',label:'English menu item',href:'/en/about/'},
  ]),
  [redirects.path]: JSON.stringify([{id:'old',from:'/puvodni/',to:'/kontakt/',status:301,enabled:true,mode:'http',query:'ignore',ignoreCase:false,ignoreTrailing:false}]),
  [firm.path]: JSON.stringify({phone:'+420 111 111 111'}),
  [pageSeo.path]: JSON.stringify([{ path: '/', title: 'Home', description: '' }, { path: '/kontakt/', title: 'Contact', description: 'Reach us' }]),
  [brand.path]: JSON.stringify({suffix:'| Kavárna',brand:true}),
  'kategorie/cs/kava.md': frontmatter({ title: 'Káva' }, ''),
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

export function installProviderFixture({ origin, trace, legacy, pilot }) {
  const files = new Map(Object.entries(seed).map(([path, text]) => [path, Buffer.from(text)]));
  const projectRepo = pilot ? pilotRepo : repo;
  if (legacy) {
    files.set('.pages.yml', Buffer.from(YAML.stringify(legacyConfig)));
    files.delete(pagePath);
  }
  files.set('media/kavarna.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZlWQAAAAASUVORK5CYII=', 'base64'));
  const publishedFiles = new Map(files);
  const repoPath = `/repos/${owner}/${projectRepo}`;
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
    if (process.env.CMS_TEST_CLIENT === '1') {
      if (url.origin === "https://virtalist.com" && url.searchParams.get("q") === "10579541") {
        if (path === "/api/company-suggest" || path === "/api/register/suggest") {
          return Response.json({ companies: [] });
        }
        if (path === "/api/soletraders/suggest") {
          const address = url.searchParams.get("include") === "address"
            ? { address: "Testovací 1, 695 01 Hodonín" } : {};
          return Response.json({ companies: [{
            id: "10579541", name: "Test Sole Trader", note: "IČO 10579541 · Hodonín · Živnostník", ...address,
          }] });
        }
      }
      if (url.origin === "https://virtalist.com" && path === "/api/company-suggest") {
        if (url.searchParams.get("locale") !== "cs-CZ") return error(400, "Incorrect locale");
        const match = { ico: "00006947", name: "Test Company", city: "Praha" };
        const alternate = { ico: "04458206", name: "Test Company Two", city: "Brno" };
        return Response.json({ companies: url.searchParams.get("q") === "Test Comp" ? [match, alternate] : [match] });
      }
      if (url.origin === "https://virtalist.com" && path === "/api/register/suggest" && url.searchParams.get("q") === "00006947") {
        return Response.json({ companies: [{ id: "00006947", name: "Test Company", note: "IČO 00006947 · Praha, Česká republika" }] });
      }
      if (url.origin === "https://adisrws.mfcr.cz") {
        return new Response('<ns:status statusCode="0"/><ns:statusSubjektu dic="00006947" typSubjektu="PLATCE_DPH"><ns:nazevSubjektu>Test Company</ns:nazevSubjektu></ns:statusSubjektu>');
      }
      if (url.hostname === 'api.resend.com') {
        const { subject, html } = await request.json();
        log({ type: 'mail', subject, html });
        return Response.json({ id: 'test' });
      }
      if (url.hostname === 'api.github.com' && path === repoPath + '/installation') return Response.json({ id: 9 });
      if (url.hostname === 'api.github.com' && path.toLowerCase() === '/orgs/' + owner.toLowerCase() + '/installation') {
        return Response.json({ id: 9 });
      }
      if (url.hostname === 'api.github.com' && path === '/app/installations/9/access_tokens') {
        return Response.json({ token: 'fixture-editor', expires_at: new Date(Date.now() + 3600000).toISOString() });
      }
    }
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
      if (path === '/user/installations' && method === 'GET') return Response.json({ total_count: 0, installations: [] });
      if (path === '/user/repos' && method === 'GET') return Response.json([]);
      if (path === '/graphql' && method === 'POST') {
        const { query, variables: { owner: graphOwner, repo: graphRepo, expression, ...variables } = {} } = await request.json();
        if (role === 'outsider' || graphOwner !== owner || graphRepo !== projectRepo) return error(404, 'Not Found');
        if (query.includes('blob0: object(expression: $oid0)')) {
          const ids = Object.values(variables);
          log({ type: 'collection-blobs', ids });
          const blobs = new Map([...files.values()].map(bytes => [oid(bytes), bytes]));
          const repository = Object.fromEntries(ids.map((sha, index) => {
            const bytes = blobs.get(sha);
            return [`blob${index}`, bytes ? { oid: sha, text: bytes.toString('utf8'), byteSize: bytes.length } : null];
          }));
          return Response.json({ data: { repository } });
        }
        const prefix = head + ':';
        if (!query.includes('... on Tree') || !expression?.startsWith(prefix)) return error(422, 'Invalid fixture query');
        const dir = expression.slice(prefix.length);
        log({ type: 'collection-tree', dir });
        const entries = [...files].filter(([key]) => key.startsWith(dir + '/') && !key.slice(dir.length + 1).includes('/'))
          .map(([path, bytes]) => ({ name: path.split('/').at(-1), path, type: 'blob', oid: oid(bytes) }));
        return Response.json({ data: { repository: { object: entries.length ? { entries } : null } } });
      }
      if (path === repoPath && method === 'GET') {
        if (role === 'outsider') return error(404, 'Not Found');
        return Response.json({ id: 42, name: projectRepo, owner: { login: owner, id: 4401 }, private: true, default_branch: 'main',
          permissions: { push: role === 'editor', pull: true } });
      }
      if (!path.startsWith(repoPath + '/')) {
        log({ type: 'foreign-repo', method, path });
        return error(404, 'Not Found');
      }
      if (role === 'outsider') return error(404, 'Not Found');
      if (method === 'GET' && path.startsWith(repoPath + '/git/blobs/')) {
        const sha = path.slice(repoPath.length + '/git/blobs/'.length);
        const bytes = [...files.values()].find(content => oid(content) === sha);
        if (!bytes) return error(404, 'Blob not found');
        return Response.json({ sha, size: bytes.length, encoding: 'base64', content: bytes.toString('base64') });
      }
      if (path.startsWith(repoPath + '/contents/')) {
        const file = path.slice(repoPath.length + '/contents/'.length);
        const previous = files.get(file);
        if (method === 'GET' && url.searchParams.get('ref') === 'main') {
          if (previous) return Response.json(fileInfo(file, previous));
          const contents = new Map();
          for (const [candidate, bytes] of files) {
            if (!candidate.startsWith(file + '/')) continue;
            const name = candidate.slice(file.length + 1).split('/')[0];
            const child = file + '/' + name;
            contents.set(name, child === candidate ? fileInfo(candidate, bytes) : { type: 'dir', name, path: child, sha: oid(Buffer.from(child)) });
          }
          return contents.size ? Response.json([...contents.values()]) : error(404, 'Not Found');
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
      if (path === repoPath + '/branches' && method === 'GET') return Response.json([{ name: 'main', commit: { sha: head } }]);
      if (path === repoPath + '/commits' && method === 'GET') return Response.json([]);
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

    if (pilot && url.origin === botOrigin && path === '/cms/visual-page' && method === 'POST') {
      return Response.json({ baseSha: 'b'.repeat(40),
        current: {version:1,blocks:[{id:'home-heading',type:'heading',heading:'Kavárna'}]},
        html:'<!doctype html><main data-visual-base data-visual-flow="root"><section data-visual-block="home-heading"><h2 data-visual-field="heading">Kavárna</h2></section></main><template data-visual-template="group"><div></div></template>',
        draft:null,proposal:{state:'review',reviewUrl:'https://review.example.test/review/visual-fixture?details=1'} });
    }
    if (url.origin === botOrigin && path === '/cms/overview' && method === 'POST') {
      const { op } = await request.json();
      if (op === 'configured_domain') return Response.json({ domain: 'firma.cz' });
      if (op === 'navigation') return Response.json({ url: fixtureSite.url, defaultLocale: 'cs', routes: ['/', '/kontakt/'] });
      if (op === 'all') {
        log({type:'portfolio-overview'});
        return Response.json({ sites: [fixtureSite], alerts: [], checkedForSeconds: 300 });
      }
      return Response.json({ site: fixtureSite });
    }
    if (url.origin === botOrigin && path === '/cms/chat' && method === 'POST') return Response.json({
      requests: pilot ? [] : [
        { id:'contact', kind:'Úprava webu', channel:'administrace', state_label:'Ke schválení',
          annotation_path:'/kontakt', annotation_url:'https://review.example.test/review/contact#annotations' },
        { id:'article', kind:'Úprava článku', channel:'administrace', state_label:'Ke schválení',
          annotation_path:'/blog/cs/pripadova-studie', annotation_url:'https://review.example.test/review/article#annotations' },
      ], messages: [],
    });
    if (url.origin === botOrigin && path === '/api/mobilut/orders/cms' && method === 'POST') {
      const input = JSON.parse(await request.text());
      if (input.email !== 'client@example.test' || input.repo !== owner + '/' + repo) return error(404, 'No fixture order');
      if (input.op === 'prepare_invite' && input.admin && input.sandbox === false) {
        if (input.domain || input.billingCountry !== 'CZ') return error(400, 'Billing details required');
        return Response.json({ launch: { state: 'ready', domain: 'firma.cz', canCheckout: true, test: false, adminPilot: false } });
      }
      if (input.admin) return error(404, 'No fixture order');
      if (input.op !== 'status') return error(400, 'Fixture accepts status only');
      const paid = existsSync(trace + '.paid');
      if (input.paymentReturn) log({ type: 'payment-return-probe' });
      return Response.json({ launch: { state: paid ? 'dns' : 'checkout', interval: null, amount: 299, totalWithVat: 361.79, plan: 'standard',
        offers: [{ tier: 'self', amount: 29900, baseAmount: 29900 }, { tier: 'portfolio', amount: 59900, baseAmount: 59900 }, { tier: 'managed', amount: 99900, baseAmount: 99900 }],
        domain: 'firma.cz', dns: paid ? 'CNAME www launch.example.test' : null,
        canCheckout: !paid, test: false, taxExclusive: true, adminPilot: false } });
    }

    if (url.origin === botOrigin && path === '/cms/article' && method === 'POST') {
      const body = await request.text();
      const timestamp = request.headers.get('x-webs-timestamp');
      const signature = createHmac('sha256', botSecret).update(`${timestamp}.${body}`).digest('hex');
      if (!/^\d{10}$/.test(timestamp ?? '') || Math.abs(Date.now() / 1000 - Number(timestamp)) > 60
          || request.headers.get('x-webs-signature') !== signature) return error(401, 'Invalid fixture signature');
      const receipt = JSON.parse(body);
      if (receipt.appearance) return Response.json({ html: '<style>h1 {color:#35535f}</style><h1>WEBSTOKEN_TITLE</h1><p>WEBSTOKEN_DESCRIPTION</p><article data-editorial-site-body>Text</article>' });
      const file = files.get(receipt.path);
      if (receipt.owner !== owner || receipt.repo !== projectRepo || receipt.branch !== 'main' || !file) {
        return error(404, 'Wrong receipt identity');
      }
      log({ type: 'signed-receipt', path: receipt.path, revision: receipt.revision });
      const published = publishedFiles.get(receipt.path);
      if (published && receipt.revision === revision(file) && receipt.revision === revision(published)) {
        const saved = receipt.path.endsWith('.json') ? JSON.parse(file.toString()) : YAML.parse(file.toString().split('---')[1]);
        if (saved.status === 'draft') return Response.json({ state: 'draft', publicUrl: null, previewUrl: null });
        if (saved.visibility === 'private') return Response.json({ state: 'archived', publicUrl: null, previewUrl: null });
      }
      const live = receipt.path !== longArticlePath && published && receipt.revision === revision(file) && receipt.revision === revision(published);
      return Response.json({ state: live ? 'live' : 'pending', publishedAt: live ? publishedAt : null,
        previewUrl: null, publicUrl: live ? 'https://quality.example.test/' + receipt.path.replace(/\.md$/, '/') : null });
    }

    log({ type: 'unexpected', method, origin: url.origin, path });
    throw new Error(`Fixture blocked an unhandled request: ${method} ${url.origin}${path}`);
  };
}
