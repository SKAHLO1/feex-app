import { NextRequest, NextResponse } from "next/server";
export function proxy(req: NextRequest) {
  if (!process.env.FEEX_RENDER_ORIGIN) return NextResponse.next();
  const nonce = crypto.randomUUID().replaceAll("-", "");
  const workspace = req.nextUrl.pathname === "/workspace";
  const authScripts = workspace ? " https://apis.google.com" : "";
  const authConnections = workspace
    ? " https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://*.firebaseapp.com"
    : "";
  const authFrames = workspace ? " frame-src https://*.firebaseapp.com;" : "";
  const csp =
    "default-src 'self'; script-src 'self' 'nonce-" +
    nonce +
    "'" + authScripts +
    "; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'" +
    authConnections + ";" + authFrames +
    " object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
  const headers = new Headers(req.headers);
  headers.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Content-Security-Policy", csp);
  res.headers.set("Referrer-Policy", "no-referrer");
  res.headers.set("X-Content-Type-Options", "nosniff");
  if (workspace)
    res.headers.set("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  res.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  return res;
}
export const config = { matcher: ["/", "/workspace", "/check"] };
