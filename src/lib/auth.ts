const SUPABASE_URL = 'https://xrjoxbqaetkvtlseuzhs.supabase.co'
const SUPABASE_ANON_KEY = 'sb_publishable_QyBIZvAsWkof4EMrAEmrew_iHLI9G2V'
const SESSION_KEY = 'gradux_session'

export interface GraduxSession {
  access_token: string
  refresh_token: string
  user: { id: string; email: string }
}

function decodeToken(token: string): { exp?: number; sub?: string; email?: string } {
  try {
    return JSON.parse(atob(token.split('.')[1]))
  } catch {
    return {}
  }
}

function tokenExpiresAt(token: string): number {
  return (decodeToken(token).exp ?? 0) * 1000
}

export async function getSession(): Promise<GraduxSession | null> {
  const session: GraduxSession | null = await new Promise((resolve) => {
    chrome.storage.local.get(SESSION_KEY, (r) => resolve(r[SESSION_KEY] ?? null))
  })
  if (!session) return null
  // Refresh proactively if token expires within 10 minutes
  const exp = tokenExpiresAt(session.access_token)
  if (exp > 0 && Date.now() > exp - 10 * 60 * 1000) {
    return await refreshSession(session)
  }
  return session
}

async function saveSession(session: GraduxSession): Promise<void> {
  return new Promise((resolve) => {
    chrome.storage.local.set({ [SESSION_KEY]: session }, resolve)
  })
}

export async function clearSession(): Promise<void> {
  return new Promise((resolve) => {
    chrome.storage.local.remove(SESSION_KEY, resolve)
  })
}

// Revokes the refresh token at Supabase's Auth server, then clears the local
// copy. Without the first step, a token captured before sign-out (device
// compromise, shared machine) would remain valid indefinitely.
export async function signOut(session: GraduxSession | null): Promise<void> {
  if (session?.access_token) {
    try {
      await fetch(`${SUPABASE_URL}/auth/v1/logout?scope=global`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${session.access_token}`,
        },
      })
    } catch {
      // Best-effort — still clear the local session even if this fails
      // (e.g. offline), so the user isn't stuck signed in on this device.
    }
  }
  await clearSession()
}

export async function signIn(email: string, password: string): Promise<{ session: GraduxSession } | { error: string }> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
    body: JSON.stringify({ email, password }),
  })
  const data = await res.json()
  if (!res.ok) {
    return { error: data.error_description ?? data.error ?? 'Sign in failed' }
  }
  const session: GraduxSession = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    user: { id: data.user.id, email: data.user.email },
  }
  await saveSession(session)
  return { session }
}

export async function refreshSession(session: GraduxSession): Promise<GraduxSession | null> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
    body: JSON.stringify({ refresh_token: session.refresh_token }),
  })
  if (!res.ok) return null
  const data = await res.json()
  const fresh: GraduxSession = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    user: { id: data.user.id, email: data.user.email },
  }
  await saveSession(fresh)
  return fresh
}

// Google sign-in, via the browser's own OAuth window.
//
// The extension cannot hold a cookie the way the web app does, so it cannot
// reuse the site's /auth/callback route. `launchWebAuthFlow` is the platform
// feature for exactly this: the browser owns the popup, follows the redirects,
// and hands back the final URL. Supabase is the OAuth client throughout, so
// Google needs no extension-specific configuration.
//
// No PKCE parameters are sent, so Supabase replies with the tokens in the URL
// fragment rather than a code to exchange. That suits an extension, which has
// nowhere private to keep a client secret anyway.
export async function signInWithGoogle(): Promise<{ session: GraduxSession } | { error: string }> {
  const redirectUri = chrome.identity.getRedirectURL()
  const authUrl =
    `${SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectUri)}`

  let responseUrl: string
  try {
    responseUrl = await new Promise<string>((resolve, reject) => {
      chrome.identity.launchWebAuthFlow({ url: authUrl, interactive: true }, (result) => {
        if (chrome.runtime.lastError || !result) {
          reject(new Error(chrome.runtime.lastError?.message ?? 'Sign in was cancelled'))
          return
        }
        resolve(result)
      })
    })
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Sign in was cancelled' }
  }

  const params = new URLSearchParams(new URL(responseUrl).hash.slice(1))
  const access_token = params.get('access_token')
  const refresh_token = params.get('refresh_token')
  if (!access_token || !refresh_token) {
    return { error: params.get('error_description') ?? 'Sign in failed' }
  }

  const claims = decodeToken(access_token)
  if (!claims.sub) return { error: 'Sign in failed' }

  const session: GraduxSession = {
    access_token,
    refresh_token,
    user: { id: claims.sub, email: claims.email ?? '' },
  }
  await saveSession(session)
  return { session }
}
