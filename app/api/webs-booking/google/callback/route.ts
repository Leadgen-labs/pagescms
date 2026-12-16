import {NextRequest, NextResponse} from "next/server";
import {getBaseUrl} from "@/lib/base-url";
import {requireApiUserSession} from "@/lib/session-server";
import {getToken} from "@/lib/token";
import {canManageSubmissions} from "@/lib/webs/submissions-access";
import {callWebsBot} from "@/lib/webs/bot";
import {bookingCookie, bookingCookieOptions, bookingSession} from "@/lib/webs/booking";

export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const base=new URL(getBaseUrl());
  const redirect=(path:string)=>NextResponse.redirect(new URL(path,base),{
    status:303,headers:{"cache-control":"no-store","referrer-policy":"no-referrer"},
  });
  const raw=request.cookies.get(bookingCookie)?.value;
  const state=request.nextUrl.searchParams.get("state");
  let pending;
  try { pending=bookingSession.parse(JSON.parse(raw ?? "null")); }
  catch { return redirect("/"); }
  if(state!==pending.state) return redirect("/");
  const {owner,repo,branch,resource,verifier,email}=pending;
  const back=(status:string)=>{
    const response=redirect(`/${owner}/${repo}/${encodeURIComponent(branch)}/submissions/settings?bookingGoogle=${status}`);
    response.cookies.set(bookingCookie,"",{...bookingCookieOptions(base.protocol==="https:"),maxAge:0});
    return response;
  };
  try {
    const session=await requireApiUserSession();
    if("response" in session || session.user.email?.toLowerCase()!==email) return back("expired");
    const access=await getToken(session.user,owner,repo, "manage");
    if(!await canManageSubmissions(session.user,owner,repo,access)) return back("expired");
    const code=request.nextUrl.searchParams.get("code");
    const error=request.nextUrl.searchParams.has("error") ? "denied" : undefined;
    if((!code && !error) || (code && code.length>2048)) return back("expired");
    const response=await callWebsBot("/cms/submissions",{
      repo:`${owner}/${repo}`,email,cmsRole:"manager",op:"booking-google-complete",
      args:{resource,state,verifier,...(code?{code}:{}),...(error?{error}:{})},
    });
    const status=response.data.status;
    return back(response.status===200 && ["connected","expired","cancelled","unavailable"].includes(status) ? status : "unavailable");
  } catch { return back("unavailable"); }
}
