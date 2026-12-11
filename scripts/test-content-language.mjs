import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import YAML from "yaml";
import {editorialLanguageMenu,editorialLocales,editorialRoute,pagesForLocale,scheduledCollections,switchEditorialRoute} from "../lib/webs/content-language.ts";

const root="/leadgen-labs-cz/webs-obsah-demo/main";
const locales=["cs","en","de","sk","pl","fr","es","it","hr","pt","nl","sv","da","hu","uk","sl","fi","et","en-gb","pt-br"];
const groups=locales.flatMap(locale=>["blog","kategorie","redakcni-stranky"].map(kind=>({type:"collection",name:`${kind}-${locale}`})));
groups.push({type:"group",name:"stranky",items:locales.map(locale=>({type:"file",name:`stranka-${locale}-index`}))},{type:"group",name:"nastaveni"},{type:"file",name:"custom"});

test("a multilingual website shows one article, category and page section at a time",()=>{
  assert.deepEqual(editorialLocales(groups),locales);
  const {sections,other,pages}=editorialLanguageMenu(groups,"pt-br",{blog:"Articles",kategorie:"Categories"});
  assert.deepEqual(sections.map(node=>[node.name,node.label]),[["blog-pt-br","Articles"],["kategorie-pt-br","Categories"]]);
  assert.equal(pages.editorial.name,"redakcni-stranky-pt-br");
  assert.deepEqual(pages.templates.map(node=>node.name),["stranka-pt-br-index"]);
  assert.deepEqual(other.map(node=>node.name),["custom"]);
});

test("switching from an article opens its destination-language list, not a guessed sibling slug",()=>{
  assert.equal(switchEditorialRoute(root+"/collection/blog-cs/clanek.md",root,"en-gb",groups),root+"/collection/blog-en-gb");
  assert.equal(switchEditorialRoute(root+"/file/stranka-pt-br-index",root,"cs",groups),root+"/file/stranka-cs-index");
  assert.equal(switchEditorialRoute(root+"/pages/cs",root,"pt-br",groups),root+"/pages/pt-br");
  assert.equal(switchEditorialRoute(root+"/scheduled/cs",root,"pt-br",groups),root+"/scheduled/pt-br");
  assert.equal(switchEditorialRoute(root+"/collection/redakcni-stranky-cs/edit/file",root,"pt-br",groups),root+"/pages/pt-br");
  assert.equal(switchEditorialRoute(root+"/submissions/forms",root,"cs",groups),undefined);
  assert.equal(editorialRoute(root+"/collection/kategorie-en-gb",root).locale,"en-gb");
});

test("the schedule uses only configured article and editable page collections in the selected language", () => {
  assert.deepEqual(scheduledCollections(groups,"pt-br"),["blog-pt-br","redakcni-stranky-pt-br"]);
  const nodes=[{type:"collection",name:"blog-cs"},{type:"file",name:"stranka-cs-index"},{type:"collection",name:"redakcni-stranky-en"}];
  assert.deepEqual(scheduledCollections(nodes,"cs"),["blog-cs"]);
  assert.deepEqual(scheduledCollections(nodes,"en"),["redakcni-stranky-en"]);
  assert.deepEqual(scheduledCollections(nodes,"fr"),[]);
});

test("the legacy Kesek shape has a pages list without a create collection or a Pages dropdown",()=>{
  const {content}=YAML.parse(readFileSync(new URL("./integration/fixtures/kesek-legacy.pages.yml",import.meta.url),"utf8"));
  const {sections,other,pages}=editorialLanguageMenu(content,"cs",{});
  assert.deepEqual(sections.map(node=>node.name),["blog-cs","kategorie-cs"]);
  assert.ok(!other.some(node=>node.name==="stranky"));
  assert.equal(pages.editorial,undefined);
  assert.deepEqual(pages.templates.map(node=>node.name),[
    "stranka-cs-index","stranka-cs-spolecne","stranka-cs-dekujeme","stranka-cs-kontakt","stranka-cs-odeslano","stranka-cs-zadost-zamitnuta",
  ]);
  assert.deepEqual(pagesForLocale(content,"pt-br").templates,[]);
});
