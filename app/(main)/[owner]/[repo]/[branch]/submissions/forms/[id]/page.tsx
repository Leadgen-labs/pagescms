import { FormCatalog } from "@/components/webs/form-catalog";

export default async function Page({params}:{params:Promise<{id:string}>}) {
  return <FormCatalog formId={(await params).id}/>;
}
