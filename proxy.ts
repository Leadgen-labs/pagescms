import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { internalProjectPath, publicProjectPath } from "@/lib/project-url";

function isAllowedOrigin(originHeader: string, hostHeader: string): boolean {
	try {
		const originUrl = new URL(originHeader);
		return originUrl.host.toLowerCase() === hostHeader.toLowerCase();
	} catch {
		return false;
	}
}

export function proxy(request: NextRequest) {
	const pathname = request.nextUrl.pathname;
	if (process.env.NODE_ENV === "development" && process.env.CMS_TEST_CLIENT === "1" &&
		(request.method === "GET" || request.method === "HEAD") && request.nextUrl.hostname === "localhost" &&
		(pathname.startsWith("/client-onboarding/") || pathname === "/sign-in")) {
		// A local test invitation can continue on a different sandbox instance after an update.
		try {
			const { from, to } = JSON.parse(readFileSync(join(process.cwd(), ".next", "mobilut-sandbox-invite-redirect.json"), "utf8"));
			const invitationPath = pathname === "/sign-in" ? request.nextUrl.searchParams.get("redirect") : pathname;
			const target = new URL(to);
			if (from === invitationPath && target.origin !== request.nextUrl.origin &&
				target.protocol === "http:" && target.hostname === "localhost" &&
				/^\/client-onboarding\/[0-9a-f-]{36}$/.test(target.pathname)) {
				const response = NextResponse.redirect(target, 307);
				response.headers.set("Cache-Control", "no-store");
				return response;
			}
		} catch {
			// Fresh sandbox instances have no invitation to redirect.
		}
	}
	const internalPath = internalProjectPath(pathname);
	const publicPath = publicProjectPath(pathname);
	const isStaticAsset =
		pathname.startsWith("/_next/") ||
		pathname === "/favicon.ico" ||
		/\.[^/]+$/.test(pathname);

	if (pathname.startsWith("/api/") && pathname !== "/api/webhook/github" && pathname !== "/api/internal/language" && pathname !== "/api/internal/site-access" && request.method !== "GET") {
		const originHeader = request.headers.get("Origin");
		const hostHeader = request.headers.get("Host");
		if (!originHeader || !hostHeader || !isAllowedOrigin(originHeader, hostHeader)) {
			return new NextResponse(null, {
				status: 403
			});
		}
	}

	if (isStaticAsset && internalPath === pathname && publicPath === pathname) {
		return NextResponse.next();
	}

	// Canonicalize page GETs only. API calls and form/action POSTs keep their behavior.
	if ((request.method === "GET" || request.method === "HEAD") && publicPath !== pathname) {
		const destination = new URL(request.url);
		destination.pathname = publicPath;
		return NextResponse.redirect(destination, 307);
	}
	const requestHeaders = new Headers(request.headers);
	const returnTo = `${request.nextUrl.pathname}${request.nextUrl.search}`;
	requestHeaders.set("x-return-to", returnTo);

	if (internalPath !== pathname) {
		const destination = new URL(request.url);
		destination.pathname = internalPath;
		return NextResponse.rewrite(destination, { request: { headers: requestHeaders } });
	}

	return NextResponse.next({
		request: {
			headers: requestHeaders,
		},
	});
}

export const config = {
	matcher: "/:path*"
}
