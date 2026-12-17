import assert from "node:assert/strict";
import {test} from "node:test";
import {catalogSimulationLink,catalogWebsiteLink,formCatalog} from "../lib/webs/form-catalog.ts";

const steps=[{name:"Kontakt",fields:["Jméno","E-mail"]}];
const kesek={website:"https://kesek.cz",items:[
  {id:"autozastava",name:"Žádost o autozástavu",mode:"paldock",paths:["/#zadost","/zadost/"],inbox:"zadost",onRejected:"pujcka",steps},
  {id:"pujcka",name:"Žádost o půjčku",mode:"paldock",paths:[],inbox:"zadost",steps},
]};

test("Kešek shows both applications before either receives a submission",()=>{
  const {items}=formCatalog(kesek,true,[]);
  assert.deepEqual(items.map(item=>item.name),["Kontakt","Žádost o autozástavu","Žádost o půjčku"]);
  assert.deepEqual(items.map(item=>item.mode),["managed","paldock","paldock"]);
  assert.equal(items[1].onRejected,items[2].id);
  assert.deepEqual(items[2].paths,[]);
});

test("shared application history does not create a duplicate catalog row",()=>{
  const {items}=formCatalog(kesek,true,[{form:"zadost",name:"Žádost"},{form:"kontakt",name:"Kontakt"},{form:"contact",name:"Contact"},{form:"older_form",name:"Dřívější formulář"}]);
  assert.deepEqual(items.map(item=>item.id),["kontakt","autozastava","pujcka","older_form"]);
  assert.equal(items.at(-1).mode,"observed");
  assert.equal(items[1].inbox,items[2].inbox);
});

test("a template does not acquire editing capability from submission history",()=>{
  const {items}=formCatalog(undefined,false,[{form:"kontakt",name:"Kontakt"}]);
  assert.equal(items[0].mode,"observed");
  assert.equal(formCatalog({items:[{...kesek.items[0],mode:"managed"}]},false).items.length,0);
});

test("website links stay on the configured HTTPS host",()=>{
  assert.equal(catalogWebsiteLink(kesek.website,"/#zadost"),"https://kesek.cz/#zadost");
  for (const target of ["javascript:alert(1)","//elsewhere.test/","/\\elsewhere.test","/%2f%2felsewhere.test","/\n/elsewhere.test"]) assert.equal(catalogWebsiteLink(kesek.website,target),undefined);
  assert.equal(catalogWebsiteLink("https://user:pass@kesek.cz","/"),undefined);
  assert.equal(catalogWebsiteLink("http://kesek.cz","/"),undefined);
  assert.equal(catalogSimulationLink(kesek.website,{path:"/demo/",variant:"kaskada"}),"https://kesek.cz/demo/?demo=kaskada");
  assert.equal(catalogSimulationLink(kesek.website,{path:"//elsewhere.test/",variant:"kaskada"}),undefined);
  assert.equal(catalogSimulationLink(kesek.website,{path:"/demo/",variant:"kaskada&redirect=other"}),undefined);
});
