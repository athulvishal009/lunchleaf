import { NextResponse, type NextRequest } from "next/server";

/**
 * Supabase Auth redirect/callback handler.
 *
 * Because this app uses browser-side `@supabase/supabase-js` with PKCE
 * (`detectSessionInUrl: true`, verifier stored in browser localStorage),
 * this route safely forwards `code`, `type`, and error query parameters to
 * the client destination so the browser client can complete session exchange.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const rawNext = searchParams.get("next") || "/login";
  const safeNext =
    rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/login";

  const redirectUrl = new URL(safeNext, origin);

  searchParams.forEach((value, key) => {
    if (key !== "next") {
      redirectUrl.searchParams.set(key, value);
    }
  });

  return NextResponse.redirect(redirectUrl);
}
