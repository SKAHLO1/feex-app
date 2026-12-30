import { NextRequest, NextResponse } from "next/server";
export function proxy(req: NextRequest) {
  if (!process.env.FEEX_RENDER_ORIGIN) return NextResponse.next();
  const nonce = crypto.randomUUID().replaceAll("-", "");
  const csp =
    "default-src 'self'; script-src 'self' 'nonce-" +
    nonce +
    "'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
  const headers = new Headers(req.headers);
  headers.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Content-Security-Policy", csp);
  res.headers.set("Referrer-Policy", "no-referrer");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  return res;
}
export const config = { matcher: ["/", "/workspace", "/check"] };
