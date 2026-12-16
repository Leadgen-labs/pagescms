import {callWebsBot} from '@/lib/webs/bot';
import {hasAppOrigin} from '@/lib/base-url';
import {getToken} from '@/lib/token';
import {createHttpError,toErrorResponse} from '@/lib/api-error';
import {requireApiUserSession} from '@/lib/session-server';
import {canManageSubmissions} from '@/lib/webs/submissions-access';
import {NextResponse} from "next/server";
import {getBaseUrl} from "@/lib/base-url";
import {bookingCookie, bookingCookieOptions, validateGoogleStart} from "@/lib/webs/booking";

export const dynamic='force-dynamic';
export async function POST(request:Request,context:{params:Promise<{owner:string;repo:string;branch:string}>}){
 try{
  if(!hasAppOrigin(request))throw createHttpError('Neplatný původ požadavku.',403);
  const bot=(process.env.WEBS_BOT_URL??'').replace(/\/+$/,'');
  const secret=process.env.WEBS_BOT_SECRET;
  if(!bot||!secret)throw createHttpError('Evidence formulářů není připojena.',503);
  const session=await requireApiUserSession();if('response' in session)return session.response;
  const params=await context.params;
  const access=await getToken(session.user,params.owner,params.repo, "manage");
  if(!session.user.email)throw createHttpError('Účet nemá e-mail.',403);
  const input=await request.json();
  if(!['forms','list','detail','stats','enable','status','settings','access','booking-calendars','booking-google-start'].includes(input.op))throw createHttpError('Neplatná operace.',400);
  const manager=await canManageSubmissions(session.user,params.owner,params.repo,access);
  if (input.op.startsWith("booking-") && !manager) throw createHttpError("Kalendář spravuje správce webu.",403);
  if(input.op==='detail'&&input.args?.includeArchive===true&&!manager)throw createHttpError('Úplná žádost je dostupná správci webu.',403);
  const body=JSON.stringify({repo:`${params.owner}/${params.repo}`,email:session.user.email,...(manager?{cmsRole:'manager'}:{}),op:input.op,args:input.args??{}});
  if(body.length>30000)throw createHttpError('Požadavek je příliš velký.',413);
  const response=await callWebsBot('/cms/submissions',JSON.parse(body));
  if (input.op === "booking-google-start" && response.status === 200) {
   const started=validateGoogleStart(response.data);
   const answer=NextResponse.json({authorizationUrl:started.authorizationUrl},{headers:{"cache-control":"no-store"}});
   answer.cookies.set(bookingCookie,JSON.stringify({
    ...params, resource:input.args.resource, state:started.state, verifier:started.verifier, email:session.user.email.toLowerCase(),
   }),bookingCookieOptions(new URL(getBaseUrl()).protocol==="https:"));
   return answer;
  }
  return Response.json(response.data,{status:response.status,headers:{'cache-control':'no-store'}});
 }catch(error){return toErrorResponse(error);}
}
