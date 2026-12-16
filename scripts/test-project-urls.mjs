import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import ts from 'typescript';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { internalProjectPath, publicProjectPath } = require('../lib/project-url.ts');
const { staticPageUrl, annotationPath, annotationReviewUrl, legacyMarkdownPageBody } = require('../lib/webs/site-navigation.ts');
const { NextRequest } = require('next/server');
const source = ts.transpileModule(fs.readFileSync(new URL('../proxy.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const compiledModule = { exports: {} };
new Function('require', 'module', 'exports', source)(name => name === '@/lib/project-url' ? { internalProjectPath, publicProjectPath } : require(name), compiledModule, compiledModule.exports);
const { proxy } = compiledModule.exports;
const base = '/leadgen-labs-cz/webs-obsah-kesek/main';
const legacyBase = '/leadgen-labs/webs-obsah-kesek/main';

test('annotation paths match trailing slashes and use a safe approval link without dropping its query', () => {
  assert.equal(annotationPath('/kontakt/?tab=1'), '/kontakt');
  assert.equal(annotationPath('/'), '/');
  assert.equal(annotationPath('//different.example/'), undefined);
  assert.equal(annotationPath('/\\different.example/'), undefined);
  assert.equal(annotationReviewUrl('https://review.example.test/review/1?view=details#old'), 'https://review.example.test/review/1?view=details#annotations');
  assert.equal(annotationReviewUrl('javascript:alert(1)'), undefined);
});

test('legacy markdown editing is limited to templates that render the field as markdown', () => {
  assert.equal(legacyMarkdownPageBody('webs-obsah-do5minut', 'stranky/cs/informace-o-cookies-puvodni.json'), 'text');
  assert.equal(legacyMarkdownPageBody('webs-obsah-do5minut', 'stranky/cs/ochrana-osobnich-udaju-puvodni.json'), 'text');
  assert.equal(legacyMarkdownPageBody('webs-obsah-do5minut', 'stranky/cs/kontakt-puvodni.json'), undefined);
  assert.equal(legacyMarkdownPageBody('webs-obsah-kesek', 'stranky/cs/informace-o-cookies-puvodni.json'), undefined);
});

test('static page links use deployed website paths and skip shared content and missing routes', () => {
  const site = { url: 'https://example.test/', defaultLocale: 'cs', routes: ['/', '/en/services/'] };
  assert.equal(staticPageUrl(site, 'stranky/cs/index.json'), 'https://example.test/');
  assert.equal(staticPageUrl(site, 'stranky/en/services/index.json'), 'https://example.test/en/services/');
  assert.equal(staticPageUrl(site, 'stranky/cs/spolecne.json'), null);
  assert.equal(staticPageUrl(site, 'stranky/en/missing.json'), null);
  assert.equal(staticPageUrl(site, 'stranky/cs/../index.json'), null);
  assert.equal(staticPageUrl({ ...site, url: 'https://user@example.test/' }, 'stranky/cs/index.json'), null);
});

test('do5minut legacy source aliases only resolve if the site exposes the real route', () => {
  const site = { url: 'https://do5minut.cz', defaultLocale: 'cs',
    routes: ['/ilona-mala/', '/informace-o-cookies/', '/odeslani-zadosti', '/home-sections/'] };
  assert.equal(staticPageUrl(site, 'stranky/cs/migrace/ilona-mala.json', 'webs-obsah-do5minut'), 'https://do5minut.cz/ilona-mala/');
  assert.equal(staticPageUrl(site, 'stranky/cs/informace-o-cookies-puvodni.json', 'webs-obsah-do5minut'), 'https://do5minut.cz/informace-o-cookies/');
  assert.equal(staticPageUrl(site, 'stranky/cs/odeslani-zadosti-puvodni.json', 'webs-obsah-do5minut'), 'https://do5minut.cz/odeslani-zadosti/');
  assert.equal(staticPageUrl(site, 'stranky/cs/home-sections.json', 'webs-obsah-do5minut'), null);
  assert.equal(staticPageUrl(site, 'stranky/cs/informace-o-cookies-puvodni.json', 'webs-obsah-another'), null);
  assert.equal(staticPageUrl({ ...site, routes: [] }, 'stranky/cs/odeslani-zadosti-puvodni.json', 'webs-obsah-do5minut'), null);
});

test('short overview, access section, nested entries and other projects round-trip', () => {
  for (const [short, internal] of [['/kesek',base+'/prehled'],['/kesek/pristupy',base+'/collaborators'],['/kesek/collection/blog/cs/clanek.md',base+'/collection/blog/cs/clanek.md'],['/kesek/media/default',base+'/media/default'],['/demo/submissions','/leadgen-labs-cz/webs-obsah-demo/main/submissions'],['/nevolame','/leadgen-labs-cz/webs-obsah-nevolame/main/prehled']]) {
    assert.equal(internalProjectPath(short), internal);
    assert.equal(publicProjectPath(internal), short);
  }
  assert.equal(internalProjectPath('/kesek/'),base+'/prehled');
  assert.equal(publicProjectPath(base),'/kesek');
});

test('system pages, API, unrelated repositories and non-main branches stay untouched', () => {
  for (const path of ['/','/sign-in','/auth/callback','/settings','/admin/weby','/api/repos/leadgen-labs','/_next/static/chunk.js','/leadgen-labs/repo/main','/another/webs-obsah-kesek/main',base.replace('/main','/draft')]) {
    assert.equal(internalProjectPath(path),path);
    assert.equal(publicProjectPath(path),path);
  }
});

test('old page URL redirects without dropping query parameters', () => {
  const response=proxy(new NextRequest('https://cms.mobilut.com'+legacyBase+'/collaborators?tab=users'));
  assert.equal(response.status,307);
  assert.equal(response.headers.get('location'),'https://cms.mobilut.com/kesek/pristupy?tab=users');
});

test('short URLs rewrite to existing authorized pages and preserve login return URL', () => {
  const response=proxy(new NextRequest('https://cms.mobilut.com/kesek/?view=all'));
  assert.equal(response.headers.get('x-middleware-rewrite'),'https://cms.mobilut.com'+base+'/prehled?view=all');
  assert.equal(response.headers.get('x-middleware-request-x-return-to'),'/kesek/?view=all');
});

test('the unified page list short URL keeps the full locale tag', () => {
  const short = '/kesek/pages/pt-br';
  const response = proxy(new NextRequest('https://cms.mobilut.com' + short));
  assert.equal(response.headers.get('x-middleware-rewrite'), 'https://cms.mobilut.com' + base + '/pages/pt-br');
  assert.equal(publicProjectPath(base + '/pages/pt-br'), short);
});

test('entries with file extensions are rewritten, assets are not', () => {
  const response=proxy(new NextRequest('https://cms.mobilut.com/kesek/file/nastaveni/web.json'));
  assert.equal(response.headers.get('x-middleware-rewrite'),'https://cms.mobilut.com'+base+'/file/nastaveni/web.json');
  const asset=proxy(new NextRequest('https://cms.mobilut.com/icon.svg'));
  assert.equal(asset.headers.get('x-middleware-rewrite'),null);
});

test('server action POST is rewritten without a redirect and old POST is preserved', () => {
  const response=proxy(new NextRequest('https://cms.mobilut.com/kesek/pristupy',{method:'POST',headers:{origin:'https://cms.mobilut.com','next-action':'example'}}));
  assert.equal(response.headers.get('location'),null);
  assert.equal(response.headers.get('x-middleware-rewrite'),'https://cms.mobilut.com'+base+'/collaborators');
  const old=proxy(new NextRequest('https://cms.mobilut.com'+base+'/collaborators',{method:'POST'}));
  assert.equal(old.headers.get('location'),null);
  assert.equal(old.headers.get('x-middleware-rewrite'),null);
});

test('API origin checks and original API paths remain in effect', () => {
  const path='/api/leadgen-labs/webs-obsah-kesek/main/webs-submissions';
  const unsafe=proxy(new NextRequest('https://cms.mobilut.com'+path,{method:'POST',headers:{host:'cms.mobilut.com',origin:'https://other.example'}}));
  assert.equal(unsafe.status,403);
  const safe=proxy(new NextRequest('https://cms.mobilut.com'+path,{method:'POST',headers:{host:'cms.mobilut.com',origin:'https://cms.mobilut.com'}}));
  assert.equal(safe.headers.get('x-middleware-next'),'1');
  assert.equal(safe.headers.get('x-middleware-rewrite'),null);
});

test('repository file routes enforce the same origin policy as other API writes', () => {
  const path = '/api' + base + '/files/' + encodeURIComponent('blog/cs/editorial.md');
  for (const [origin, status] of [[undefined, 403], ['https://other.example', 403], ['https://cms.mobilut.com', 200]]) {
    const request = new NextRequest('https://cms.mobilut.com' + path, {
      method: 'POST', headers: { host: 'cms.mobilut.com', ...(origin ? { origin } : {}) },
    });
    assert.equal(proxy(request).status, status);
  }
});

test('export/import short URLs reach the original authorized project route', () => {
  for (const slug of ['kesek', 'demo']) {
    const internal = `/leadgen-labs-cz/webs-obsah-${slug}/main/transfer`;
    const short = `/${slug}/transfer`;
    assert.equal(publicProjectPath(internal), short);
    assert.equal(internalProjectPath(short), internal);
    assert.equal(internalProjectPath(short + '/'), internal);
    const redirect = proxy(new NextRequest('https://cms.mobilut.com' + internal + '?tab=content'));
    assert.equal(redirect.status, 307);
    assert.equal(redirect.headers.get('location'), 'https://cms.mobilut.com' + short + '?tab=content');
    const rewritten = proxy(new NextRequest(redirect.headers.get('location')));
    assert.equal(rewritten.headers.get('x-middleware-rewrite'), 'https://cms.mobilut.com' + internal + '?tab=content');
    assert.equal(rewritten.headers.get('x-middleware-request-x-return-to'), short + '?tab=content');
  }
});

test('form catalog and shared application submissions preserve project and filter',()=>{
  const details=proxy(new NextRequest('https://cms.mobilut.com/kesek/submissions/forms/pujcka'));
  assert.equal(details.headers.get('x-middleware-rewrite'),'https://cms.mobilut.com'+base+'/submissions/forms/pujcka');
  const history=proxy(new NextRequest('https://cms.mobilut.com/kesek/submissions?form=zadost'));
  assert.equal(history.headers.get('x-middleware-rewrite'),'https://cms.mobilut.com'+base+'/submissions?form=zadost');
  assert.equal(history.headers.get('x-middleware-request-x-return-to'),'/kesek/submissions?form=zadost');
});
