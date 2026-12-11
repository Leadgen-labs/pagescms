// node scripts/check-form-catalog-browser.mjs ../webs-visual-page-editor
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import esbuild from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import {parse} from "yaml";

const root=process.cwd();
const webs=resolve(process.argv[2]??"../webs-visual-page-editor");
const {chromium}=createRequire(resolve(webs,"package.json"))("playwright");
const {pagesYml}=await import(pathToFileURL(resolve(webs,"packages/kit/src/content-repo.ts")).href);
const configs=Object.fromEntries(["kesek","lukaskoucky"].map(slug=>{
  const site=JSON.parse(readFileSync(resolve(webs,`sites/${slug}/site.config.json`),"utf8"));
  const object=parse(pagesYml({slug,name:site.name,url:`https://${site.domains[0]}`,locales:site.i18n.locales,defaultLocale:site.i18n.defaultLocale,editorialContactForm:site.editorialContactForm,cmsFormCatalog:site.cmsFormCatalog}));
  return [slug,{owner:"leadgen-labs-cz",repo:`webs-obsah-${slug}`,branch:"main",object}];
}));
const mocks=new Map([
  ["next/link","export default function Link(props){return <a {...props}/>}"] ,
  ["@/contexts/config-context",`const configs=${JSON.stringify(configs)};const config=configs[location.pathname.split('/')[1]];export const useConfig=()=>({config})`],
  ["@/contexts/language-context",`const language=new URLSearchParams(location.search).has('en')?'en':'cs';const t=(cs,en)=>language==='en'?en:cs;export const useLanguage=()=>({language,t})`],
  ["@/lib/schema",`function find(items,key){for(const item of items??[]){if(item.name===key)return item;const child=find(item.items,key);if(child)return child}}export const getSchemaByName=(config,key)=>find(config.content,key)`],
  ["@/components/webs/booking-calendars","export const BookingCalendars=()=>null"],
]);
const built=await esbuild.build({
  stdin:{contents:`import {createRoot} from 'react-dom/client';import {FormCatalog} from './components/webs/form-catalog';import {FormInbox} from './components/webs/form-inbox';const part=location.pathname.split('/forms/')[1];const target=location.pathname.endsWith('/submissions')?<FormInbox initialForm={new URLSearchParams(location.search).get('form')??''}/>:<FormCatalog formId={part}/>;createRoot(document.querySelector('main')).render(target);`,resolveDir:root,loader:"tsx"},
  bundle:true,jsx:"automatic",write:false,define:{"process.env.NODE_ENV":"'production'"},
  plugins:[{name:"no-live-services",setup(build){
    build.onResolve({filter:/^(?:next\/link|@\/contexts\/(?:config|language)-context|@\/lib\/schema|@\/components\/webs\/booking-calendars)$/},args=>({path:args.path,namespace:"fixture"}));
    build.onLoad({filter:/.*/,namespace:"fixture"},args=>({contents:mocks.get(args.path),loader:"tsx",resolveDir:root}));
  }}],
});
const cssPath=resolve(root,"app/globals.css");
const css=(await postcss([tailwind({base:root})]).process(readFileSync(cssPath,"utf8"),{from:cssPath})).css;
const browser=await chromium.launch();
try {
  for (const width of [1280,390,320]) {
    const page=await browser.newPage({viewport:{width,height:800}});
    const errors=[],writes=[],filters=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/*",async route=>{
      const request=route.request(),url=new URL(request.url());
      if (url.origin!=="https://cms-fixture.example.test") return route.abort();
      if (url.pathname==="/fixture.js") return route.fulfill({contentType:"text/javascript",body:built.outputFiles[0].text});
      if (url.pathname==="/fixture.css") return route.fulfill({contentType:"text/css",body:css});
      if (url.pathname.endsWith("/webs-submissions")) {
        const {op,args}=request.postDataJSON();
        if (op==="list") {filters.push(args.form??"");return route.fulfill({json:{items:[],nextCursor:null}});}
        if (op!=="forms") writes.push(op);
        return route.fulfill({json:{role:"manager",forms:[]}});
      }
      return route.fulfill({contentType:"text/html; charset=utf-8",body:`<!doctype html><html lang="cs"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/fixture.css"><main style="padding:16px"></main><script defer src="/fixture.js"></script></html>`});
    });
    const origin="https://cms-fixture.example.test";
    const checkWidth=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`horizontal overflow at ${width}px`);
    await page.goto(`${origin}/kesek/submissions/forms`);
    await page.getByRole("link",{name:"Nastavení evidence"}).waitFor();
    assert.equal(await page.getByRole("row").count(),4);
    assert.equal(await page.getByRole("link",{name:"Upravit pole · Kontakt"}).getAttribute("href"),"/kesek/file/kontakt-pole");
    assert.equal(await page.getByRole("link",{name:/Upravit pole/}).count(),1);
    await checkWidth();
    await page.getByRole("link",{name:"Zobrazit detail · Žádost o autozástavu"}).click();
    await page.getByRole("heading",{name:"Žádost o autozástavu"}).waitFor();
    await page.getByRole("button",{name:"2. Kontakt"}).click();
    assert.ok(await page.getByText("Souhlas se zpracováním údajů",{exact:true}).isVisible());
    assert.equal(await page.getByRole("link",{name:"Společná podání žádosti"}).getAttribute("href"),"/kesek/submissions?form=zadost");
    assert.equal(await page.getByRole("link",{name:"Otevřít simulaci"}).getAttribute("href"),"https://kesek.cz/demo/?demo=autozastava");
    await page.getByRole("link",{name:"Žádost o půjčku",exact:true}).click();
    await page.getByRole("heading",{name:"Žádost o půjčku"}).waitFor();
    assert.ok(await page.getByRole("button",{name:"3. Bydliště"}).isVisible());
    await page.getByRole("button",{name:"5. Ověření"}).click();
    assert.ok(await page.getByText("Bankovní účet",{exact:true}).isVisible());
    assert.equal(await page.locator("input,select,textarea,form").count(),0);
    assert.equal(await page.getByRole("link",{name:"Otevřít simulaci"}).getAttribute("href"),"https://kesek.cz/demo/?demo=kaskada");
    await checkWidth();
    await page.getByRole("link",{name:"Společná podání žádosti"}).click();
    await page.getByText("Žádná podání pro tento výběr.").waitFor();
    assert.equal(await page.getByRole("combobox",{name:"Formulář"}).inputValue(),"zadost");
    assert.deepEqual(filters,["zadost"]);
    await Promise.all([
      page.waitForResponse(response=>response.url().endsWith("/webs-submissions")&&response.request().postDataJSON().op==="list"),
      page.getByRole("combobox",{name:"Formulář"}).selectOption(""),
    ]);
    assert.deepEqual(filters,["zadost",""]);
    await page.getByRole("link",{name:"Formuláře",exact:true}).click();
    await page.getByRole("link",{name:"Upravit pole · Kontakt"}).waitFor();
    await page.goto(`${origin}/lukaskoucky/submissions/forms`);
    await page.getByRole("link",{name:"Zobrazit detail · Poptávka spolupráce"}).waitFor();
    assert.equal(await page.getByRole("link",{name:/Upravit pole/}).count(),0);
    await checkWidth();
    await page.getByRole("link",{name:"Zobrazit detail · Rezervace konzultace"}).click();
    assert.equal(await page.getByRole("link",{name:"/konzultace/",exact:true}).getAttribute("href"),"https://lukaskoucky.cz/konzultace/");
    assert.ok(await page.getByText("Dostupný termín",{exact:true}).isVisible());
    assert.equal(await page.getByRole("link",{name:"Otevřít simulaci"}).count(),0);
    await checkWidth();
    assert.deepEqual(errors,[]);
    assert.deepEqual(writes,[]);
    await page.close();
  }
  console.log("Chromium 1280/390/320: separate applications and simulations, shared inbox filter at zero submissions, Kešek contact editor, Lukáš’s enquiry and booking, and no overflow or mutations.");
} finally {
  await browser.close();
}
