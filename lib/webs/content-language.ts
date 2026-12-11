export type LocalizedNode = {type:string;name:string;label?:string;items?:LocalizedNode[]};
const localeId = "[a-z]{2}(?:-[a-z]{2})?";
const collection = new RegExp(`^(blog|kategorie|redakcni-stranky)-(${localeId})$`);
const file = new RegExp(`^stranka-(${localeId})(?:-|$)`);
const localePattern = new RegExp(`^${localeId}$`);

export function contentLocale(node:LocalisedKey) {
  return node.type === "collection" ? collection.exec(node.name)?.[2]
    : node.type === "file" ? file.exec(node.name)?.[1]
    : (node.type === "pages" || node.type === "scheduled") && localePattern.test(node.name) ? node.name : undefined;
}
type LocalisedKey=Pick<LocalizedNode,"type"|"name">;

export function templatePageLocale(name: string) {
  return contentLocale({ type: "file", name });
}

export function pagesForLocale<T extends LocalizedNode>(nodes: T[], locale: string) {
  const files = new Map<string, LocalizedNode>();
  const visit = (items: LocalizedNode[], withinPages = false) => {
    for (const node of items) {
      if (node.type === "file") {
        const language = contentLocale(node);
        if (language === locale || (withinPages && !language)) files.set(node.name, node);
      } else if (node.type === "group" && node.items) {
        visit(node.items, withinPages || node.name === "stranky");
      }
    }
  };
  visit(nodes);
  const editorial = nodes.find(node => node.type === "collection" && node.name === `redakcni-stranky-${locale}`);
  return { templates: [...files.values()], editorial };
}

export function scheduledCollections(nodes: LocalizedNode[], locale: string) {
  return [`blog-${locale}`, `redakcni-stranky-${locale}`].filter(name =>
    nodes.some(node => node.type === "collection" && node.name === name));
}

export function editorialLocales(nodes:LocalizedNode[]):string[] {
  return [...new Set(nodes.flatMap(node=>{
    const locale=contentLocale(node);
    return locale?[locale]:node.type==="group"&&node.items?editorialLocales(node.items):[];
  }))];
}

export function editorialLanguageMenu<T extends LocalizedNode>(nodes:T[],locale:string,labels:Record<string,string>) {
  const sections:T[]=[];
  const other:T[]=[];
  for (const node of nodes) {
    const match=node.type==="collection"&&collection.exec(node.name);
    if (match) {
      if (match[1]!=="redakcni-stranky"&&match[2]===locale) sections.push({...node,label:labels[match[1]!]??node.label});
    } else if(node.name!=="nastaveni"&&node.name!=="stranky"&&!(node.type==="file"&&contentLocale(node))) other.push(node);
  }
  return {sections,other,pages:pagesForLocale(nodes,locale)};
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
  if (route.type === "scheduled") return `${root}/scheduled/${target}`;
  const {sections,pages}=editorialLanguageMenu(nodes,target,{});
  const hasPages = pages.editorial || pages.templates.length;
  const same=route.type==="collection"
    ? sections.find(node=>node.type===route.type&&node.name===`${collection.exec(route.name)?.[1]}-${target}`)
    : route.type==="file" ? pages.templates.find(node=>node.name===`stranka-${target}${route.name.slice(`stranka-${route.locale}`.length)}`) : undefined;
  if (!same && hasPages && (route.type !== "collection" || route.name.startsWith("redakcni-stranky-"))) return `${root}/pages/${target}`;
  const destination=same ?? sections.find(node=>node.type==="collection") ?? (hasPages ? {type:"pages",name:target} : undefined);
  return destination ? `${root}/${destination.type}/${destination.name}` : root;
}
