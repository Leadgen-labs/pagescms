export type LocalizedNode = {type:string;name:string;label?:string;items?:LocalizedNode[]};
const localeId = "[a-z]{2}(?:-[a-z]{2})?";
const collection = new RegExp(`^(blog|kategorie|redakcni-stranky)-(${localeId})$`);
const file = new RegExp(`^stranka-(${localeId})(?:-|$)`);

export function contentLocale(node:LocalisedKey) {
  return node.type === "collection" ? collection.exec(node.name)?.[2] : node.type === "file" ? file.exec(node.name)?.[1] : undefined;
}
type LocalisedKey=Pick<LocalizedNode,"type"|"name">;

export function editorialLocales(nodes:LocalizedNode[]):string[] {
  return [...new Set(nodes.flatMap(node=>{
    const locale=contentLocale(node);
    return locale?[locale]:node.name==="stranky"&&node.items?editorialLocales(node.items):[];
  }))];
}

export function editorialLanguageMenu<T extends LocalizedNode>(nodes:T[],locale:string,labels:Record<string,string>) {
  const sections:T[]=[];
  const other:T[]=[];
  for (const node of nodes) {
    const match=node.type==="collection"&&collection.exec(node.name);
    if (match) {
      if (match[2]===locale) sections.push({...node,label:labels[match[1]!]??node.label});
    } else if (node.type==="group"&&node.name==="stranky") {
      const items=node.items?.filter(child=>!contentLocale(child)||contentLocale(child)===locale);
      if (items?.length) sections.push({...node,label:labels.stranky??node.label,items});
    } else if(node.name!=="nastaveni") other.push(node);
  }
  return {sections,other};
}

export function editorialRoute(path:string,root:string) {
  if (!root || !path.startsWith(`${root}/`)) return undefined;
  const [type,name]=path.slice(root.length+1).split("/");
  if(!type||!name) return undefined;
  const locale=contentLocale({type,name});
  return locale ? {type,name,locale} : undefined;
}

export function switchEditorialRoute(path:string,root:string,target:string,nodes:LocalizedNode[]) {
  const route=editorialRoute(path,root);
  if (!route || route.locale===target) return undefined;
  const {sections}=editorialLanguageMenu(nodes,target,{});
  const same=route.type==="collection"
    ? sections.find(node=>node.type===route.type&&node.name===`${collection.exec(route.name)?.[1]}-${target}`)
    : sections.flatMap(node=>node.items??[]).find(node=>node.name===`stranka-${target}${route.name.slice(`stranka-${route.locale}`.length)}`);
  const destination=same ?? sections.find(node=>node.type==="collection") ?? sections.flatMap(node=>node.items??[])[0];
  return destination ? `${root}/${destination.type}/${destination.name}` : root;
}
