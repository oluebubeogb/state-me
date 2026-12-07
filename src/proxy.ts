import { NextResponse, type NextRequest } from "next/server";

/** Pass the path to server layouts (used for the first-run setup redirect and nav highlighting). */
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-sme-path", request.nextUrl.pathname);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!api/|_next/|brand/|vendor/|sw\\.js|manifest\\.webmanifest|favicon\\.ico|.*\\.(?:png|jpg|jpeg|webp|svg|ico|js|css|txt|xml)$).*)"],
};
