import assert from "node:assert/strict";
import {test} from "node:test";
import {editorialLanguageMenu,editorialLocales,editorialRoute,switchEditorialRoute} from "../lib/webs/content-language.ts";

const root="/leadgen-labs-cz/webs-obsah-demo/main";
const locales=["cs","en","de","sk","pl","fr","es","it","hr","pt","nl","sv","da","hu","uk","sl","fi","et","en-gb","pt-br"];
const groups=locales.flatMap(locale=>["blog","kategorie","redakcni-stranky"].map(kind=>({type:"collection",name:`${kind}-${locale}`})));
groups.push({type:"group",name:"stranky",items:locales.map(locale=>({type:"file",name:`stranka-${locale}-index`}))},{type:"group",name:"nastaveni"},{type:"file",name:"custom"});

test("a multilingual website shows one article, category and page section at a time",()=>{
  assert.deepEqual(editorialLocales(groups),locales);
  const {sections,other}=editorialLanguageMenu(groups,"pt-br",{blog:"Articles",kategorie:"Categories","redakcni-stranky":"Pages"});
  assert.deepEqual(sections.slice(0,3).map(node=>[node.name,node.label]),[["blog-pt-br","Articles"],["kategorie-pt-br","Categories"],["redakcni-stranky-pt-br","Pages"]]);
  assert.deepEqual(sections.at(-1).items.map(node=>node.name),["stranka-pt-br-index"]);
  assert.deepEqual(other.map(node=>node.name),["custom"]);
});

test("switching from an article opens its destination-language list, not a guessed sibling slug",()=>{
  assert.equal(switchEditorialRoute(root+"/collection/blog-cs/clanek.md",root,"en-gb",groups),root+"/collection/blog-en-gb");
  assert.equal(switchEditorialRoute(root+"/file/stranka-pt-br-index",root,"cs",groups),root+"/file/stranka-cs-index");
  assert.equal(switchEditorialRoute(root+"/submissions/forms",root,"cs",groups),undefined);
  assert.equal(editorialRoute(root+"/collection/kategorie-en-gb",root).locale,"en-gb");
});
