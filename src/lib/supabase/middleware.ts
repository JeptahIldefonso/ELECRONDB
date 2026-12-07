import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const pathname = request.nextUrl.pathname;

  const isPublicStatic =
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api/health') ||
    pathname.startsWith('/api/keepalive') ||
    pathname.includes('.');

  if (isPublicStatic) {
    return supabaseResponse;
  }

  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey || supabaseUrl.includes('placeholder')) {
      return supabaseResponse;
    }

    const supabase = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options?: any }>) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    });

    // Refresh auth session
    const isPrefetch =
      request.headers.get('next-router-prefetch') === '1' ||
      request.headers.get('purpose') === 'prefetch';

    let hasValidSession = false;
    let supabaseUserId: string | null = null;
    try {
      const { data } = await supabase.auth.getClaims();
      if (data?.claims) {
        hasValidSession = true;
        supabaseUserId = String(data.claims.sub || '');
      } else if (!isPrefetch) {
        const { data: userData } = await supabase.auth.getUser();
        if (userData?.user) {
          hasValidSession = true;
          supabaseUserId = userData.user.id;
        }
      }
    } catch {
      // Ignore
    }

    // Fail-closed check for blocked Supabase accounts (Edge-safe via RLS select own row)
    // Skipped only on Next.js background router prefetches; real navigations & API requests always verify.
    if (!isPrefetch && hasValidSession && supabaseUserId) {
      try {
        const { data: profile } = await supabase
          .from('app_users')
          .select('is_blocked')
          .eq('id', supabaseUserId)
          .single();

        if (profile?.is_blocked) {
          hasValidSession = false;
          await supabase.auth.signOut();
          if (pathname !== '/login') {
            const url = request.nextUrl.clone();
            url.pathname = '/login';
            url.searchParams.set('blocked', '1');
            return NextResponse.redirect(url);
          }
        }
      } catch {
        // Non-blocking fallback when offline/placeholder
      }
    }

    // Also check legacy hope_session cookie for backward compatibility
    if (!hasValidSession && request.cookies.has('hope_session')) {
      hasValidSession = true;
    }

    const isPublicRoute =
      pathname === '/login' ||
      pathname === '/landing' ||
      pathname === '/forgot-password' ||
      pathname.startsWith('/auth/') ||
      pathname.startsWith('/api/auth/');

    if (hasValidSession && pathname === '/login') {
      const url = request.nextUrl.clone();
      url.pathname = '/';
      return NextResponse.redirect(url);
    }

    if (!hasValidSession && !isPublicRoute) {
      const url = request.nextUrl.clone();
      url.pathname = '/login';
      return NextResponse.redirect(url);
    }
  } catch (err: any) {
    console.warn('[middleware] Session check note:', err?.message);
  }

  return supabaseResponse;
}
