import {FormInbox} from '@/components/webs/form-inbox';
export default async function Page({searchParams}:{searchParams:Promise<{form?:string|string[]}>}) {
  const {form}=await searchParams;
  const initialForm=typeof form==="string" && /^[a-z][a-z0-9_-]{0,63}$/.test(form) ? form : "";
  return <FormInbox key={initialForm} initialForm={initialForm}/>;
}
