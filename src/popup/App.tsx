import { useState, useEffect } from 'react'
import { getSession, signIn, signInWithGoogle, signOut, clearSession, refreshSession, GraduxSession } from '../lib/auth'
import { extractJob, listApplications, createApplication, listAssessments, saveScreenshot, extractCompanyIntel, saveCompanyIntel, ExtractedJob, AppStub, AssessmentStub, CompanyIntelResult, ProRequiredError, SessionExpiredError } from '../lib/api'
import { findDuplicates, DuplicateMatch } from '../lib/fuzzy'

// ── Exact dark mode tokens from globals.css ───────────────────────────────────
const T = {
  bg:         '#1c1b1a',   // --background dark
  card:       '#272524',   // --card dark
  popover:    '#322f2b',   // --popover dark
  fg:         '#f2ede2',   // --foreground dark
  muted:      '#2a2826',   // --muted dark
  mutedFg:    '#b0a89c',   // --muted-foreground dark
  border:     '#423d37',   // --border dark
  input:      '#2a2826',   // --input dark
  primary:    '#c79268',   // --primary dark (brightened copper)
  primaryFg:  '#20160e',   // --primary-foreground dark
  ring:       '#9fc2cc',   // --ring dark (steel)
  destructive:'#d6816a',   // --destructive dark
  success:    '#9bb389',   // --tertiary dark
}

const R = { sm: 6, md: 10, lg: 14, xl: 20, '2xl': 28, pill: 9999 }

const GLOBAL_CSS = `
  @font-face {
    font-family: 'Geist';
    src: url('fonts/geist.woff2') format('woff2');
    font-weight: 100 900;
    font-style: normal;
    font-display: swap;
  }
  @font-face {
    font-family: 'GeistMono';
    src: url('fonts/geist-mono.woff2') format('woff2');
    font-weight: 100 900;
    font-style: normal;
    font-display: swap;
  }
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  html, body, #root { width: 380px; background: ${T.bg}; }
  body {
    font-family: 'Geist', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    font-size: 14px;
    line-height: 1.5;
    color: ${T.fg};
    -webkit-font-smoothing: antialiased;
  }
  .popup-root { background: ${T.bg}; }
  input, textarea, button { font: inherit; }
  ::-webkit-scrollbar { width: 4px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: ${T.border}; border-radius: 2px; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes fadein { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: translateY(0); } }
  .fadein { animation: fadein 0.18s ease both; }
`

function GlobalStyle() {
  useEffect(() => {
    const el = document.createElement('style')
    el.textContent = GLOBAL_CSS
    document.head.appendChild(el)
    return () => el.remove()
  }, [])
  return null
}

// ── Types ─────────────────────────────────────────────────────────────────────
type View =
  | { id: 'loading' }
  | { id: 'login' }
  | { id: 'main'; tab: chrome.tabs.Tab | null }
  | { id: 'upgrade' }
  | { id: 'extracting' }
  | { id: 'preview'; job: ExtractedJob; tabUrl: string; dupes: DuplicateMatch[] }
  | { id: 'saving' }
  | { id: 'saved'; appId: string; company: string; role: string }
  | { id: 'screenshot-preview'; dataUrl: string; assessments: AssessmentStub[] }
  | { id: 'screenshot-saving' }
  | { id: 'screenshot-saved'; assessmentId: string }
  | { id: 'intel-extracting' }
  | { id: 'intel-preview'; intel: CompanyIntelResult; applications: AppStub[] }
  | { id: 'intel-saving' }
  | { id: 'intel-saved'; companyName: string; applicationId: string }

// ── Primitives ────────────────────────────────────────────────────────────────

function Logo() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
      <img src="icons/icon48.png" alt="" width={24} height={24} style={{ borderRadius: 7, display: 'block' }} />
      <span style={{
        fontFamily: 'GeistMono, ui-monospace, monospace',
        fontSize: 10, fontWeight: 500, letterSpacing: '0.2em',
        textTransform: 'uppercase', color: T.mutedFg,
      }}>Gradux</span>
    </div>
  )
}

function Header({ email, onSignOut }: { email?: string; onSignOut?: () => void }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '14px 18px 10px',
    }}>
      <Logo />
      {email && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 11, color: T.mutedFg, maxWidth: 148, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{email}</span>
          {onSignOut && (
            <button
              onClick={onSignOut}
              style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 11, color: T.mutedFg, padding: 0 }}
              onMouseEnter={e => (e.currentTarget.style.color = T.fg)}
              onMouseLeave={e => (e.currentTarget.style.color = T.mutedFg)}
            >Sign out</button>
          )}
        </div>
      )}
    </div>
  )
}

function GoogleBtn({ onClick, disabled }: { onClick?: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        width: '100%',
        padding: '10px 16px',
        borderRadius: R.pill,
        border: `1px solid ${T.border}`,
        background: 'transparent',
        color: disabled ? T.mutedFg : T.fg,
        fontWeight: 600,
        fontSize: 13,
        cursor: disabled ? 'not-allowed' : 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
      }}
    >
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
        <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.4a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.6-5.2 3.6-8.8Z" />
        <path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.9-3a7.2 7.2 0 0 1-10.7-3.8h-4v3.1A12 12 0 0 0 12 24Z" />
        <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
        <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1A7.2 7.2 0 0 1 12 4.8Z" />
      </svg>
      Continue with Google
    </button>
  )
}

function CopperBtn({ children, onClick, disabled }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        width: '100%',
        padding: '11px 16px',
        borderRadius: R.pill,
        border: 'none',
        background: disabled ? T.muted : T.primary,
        color: disabled ? T.mutedFg : T.primaryFg,
        fontWeight: 600,
        fontSize: 13,
        cursor: disabled ? 'not-allowed' : 'pointer',
        transition: 'background 0.15s',
        letterSpacing: '0.01em',
      }}
      onMouseEnter={e => { if (!disabled) (e.currentTarget as HTMLButtonElement).style.background = '#d49f74' }}
      onMouseLeave={e => { if (!disabled) (e.currentTarget as HTMLButtonElement).style.background = T.primary }}
    >{children}</button>
  )
}

function OutlineBtn({ children, onClick, small }: { children: React.ReactNode; onClick?: () => void; small?: boolean }) {
  return (
    <button
      onClick={onClick}
      style={{
        background: 'none',
        border: `1px solid ${T.border}`,
        borderRadius: R.pill,
        padding: small ? '5px 14px' : '10px 16px',
        color: T.mutedFg,
        fontSize: small ? 12 : 13,
        cursor: 'pointer',
        transition: 'border-color 0.15s, color 0.15s',
        letterSpacing: '0.01em',
      }}
      onMouseEnter={e => {
        const b = e.currentTarget as HTMLButtonElement
        b.style.borderColor = T.mutedFg
        b.style.color = T.fg
      }}
      onMouseLeave={e => {
        const b = e.currentTarget as HTMLButtonElement
        b.style.borderColor = T.border
        b.style.color = T.mutedFg
      }}
    >{children}</button>
  )
}

function TextBtn({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: T.mutedFg, padding: 0 }}
      onMouseEnter={e => (e.currentTarget.style.color = T.fg)}
      onMouseLeave={e => (e.currentTarget.style.color = T.mutedFg)}
    >{children}</button>
  )
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      fontFamily: 'GeistMono, ui-monospace, monospace',
      fontSize: 9, fontWeight: 500,
      textTransform: 'uppercase', letterSpacing: '0.15em',
      color: T.mutedFg, marginBottom: 6,
    }}>{children}</div>
  )
}

const inputBase: React.CSSProperties = {
  width: '100%',
  background: T.input,
  border: `1px solid transparent`,
  borderRadius: R.pill,
  padding: '10px 16px',
  color: T.fg,
  fontSize: 13,
  outline: 'none',
  transition: 'border-color 0.15s',
}

function GInput({ label, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
  const [focused, setFocused] = useState(false)
  return (
    <div>
      {label && <Label>{label}</Label>}
      <input
        {...props}
        onFocus={e => { setFocused(true); props.onFocus?.(e) }}
        onBlur={e => { setFocused(false); props.onBlur?.(e) }}
        style={{ ...inputBase, borderColor: focused ? T.ring : 'transparent', ...props.style }}
      />
    </div>
  )
}

function GTextarea({ label, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string }) {
  const [focused, setFocused] = useState(false)
  return (
    <div>
      {label && <Label>{label}</Label>}
      <textarea
        {...props}
        onFocus={e => { setFocused(true); props.onFocus?.(e) }}
        onBlur={e => { setFocused(false); props.onBlur?.(e) }}
        style={{ ...inputBase, borderRadius: R.xl, resize: 'vertical', borderColor: focused ? T.ring : 'transparent', ...props.style }}
      />
    </div>
  )
}

function Err({ msg }: { msg: string }) {
  return (
    <div style={{
      padding: '8px 12px',
      background: `rgba(214,129,106,0.08)`,
      border: `1px solid rgba(214,129,106,0.2)`,
      borderRadius: R.md,
      fontSize: 12, color: T.destructive,
    }}>{msg}</div>
  )
}

function Spinner() {
  return (
    <div style={{
      width: 20, height: 20,
      border: `2px solid ${T.border}`,
      borderTopColor: T.primary,
      borderRadius: '50%',
      animation: 'spin 0.75s linear infinite',
    }} />
  )
}

function Divider() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <div style={{ flex: 1, height: 1, background: T.border }} />
      <span style={{ fontSize: 11, color: T.mutedFg }}>or</span>
      <div style={{ flex: 1, height: 1, background: T.border }} />
    </div>
  )
}

function FieldRow({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null
  return (
    <div>
      <div style={{ fontFamily: 'GeistMono, ui-monospace, monospace', fontSize: 9, textTransform: 'uppercase', letterSpacing: '0.15em', color: T.mutedFg, marginBottom: 2 }}>{label}</div>
      <div style={{ fontSize: 13, color: T.fg }}>{value}</div>
    </div>
  )
}

function W({ children }: { children: React.ReactNode }) {
  return (
    <>
      <GlobalStyle />
      <div className="popup-root">{children}</div>
    </>
  )
}

// ── App ───────────────────────────────────────────────────────────────────────

export function App() {
  const [view, setView] = useState<View>({ id: 'loading' })
  const [session, setSession] = useState<GraduxSession | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loginPending, setLoginPending] = useState(false)

  const [ssAssessmentId, setSsAssessmentId] = useState('')
  const [ssNewTitle, setSsNewTitle] = useState('')
  const [ssDisplayName, setSsDisplayName] = useState('')
  const [ssMode, setSsMode] = useState<'pick' | 'new'>('pick')

  const [intelAppId, setIntelAppId] = useState('')
  const [intelSection, setIntelSection] = useState<'project' | 'talking_point' | 'note'>('note')
  const [intelCategory, setIntelCategory] = useState('Other')
  const [intelNoteType, setIntelNoteType] = useState<'research' | 'news' | 'interview'>('research')

  useEffect(() => {
    chrome.runtime.sendMessage({ type: 'POPUP_OPENED' })
    init()
  }, [])

  async function init() {
    const s = await getSession()
    if (!s) { setView({ id: 'login' }); return }
    setSession(s)
    await loadMain(s)
  }

  async function loadMain(s: GraduxSession) {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
    setView({ id: 'main', tab: tabs[0] ?? null })
  }

  async function handleLogin() {
    if (!email || !password) return
    setLoginPending(true); setError(null)
    const res = await signIn(email, password)
    setLoginPending(false)
    if ('error' in res) { setError(res.error); return }
    setSession(res.session)
    await loadMain(res.session)
  }

  async function handleGoogleLogin() {
    setError(null)
    setLoginPending(true)
    const res = await signInWithGoogle()
    setLoginPending(false)
    if ('error' in res) {
      setError(res.error)
      return
    }
    setSession(res.session)
    await loadMain(res.session)
  }

  async function handleSessionExpired() {
    if (!session) { setView({ id: 'login' }); return }
    const fresh = await refreshSession(session)
    if (fresh) { setSession(fresh); return }
    await clearSession(); setSession(null); setView({ id: 'login' })
  }

  async function handleCapture(tab: chrome.tabs.Tab | null) {
    if (!session || !tab?.url) return
    setError(null); setView({ id: 'extracting' })
    try {
      const [job, apps] = await Promise.all([
        extractJob(session.access_token, tab.url),
        listApplications(session.access_token),
      ])
      const dupes = job.company_name && job.role_title
        ? findDuplicates(apps as AppStub[], job.company_name, job.role_title) : []
      setView({ id: 'preview', job, tabUrl: tab.url, dupes })
    } catch (e) {
      if (e instanceof SessionExpiredError) { await handleSessionExpired(); return }
      if (e instanceof ProRequiredError) { setView({ id: 'upgrade' }); return }
      setError(e instanceof Error ? e.message : 'Extraction failed')
      setView({ id: 'main', tab })
    }
  }

  async function handleSaveJob(job: ExtractedJob, tabUrl: string) {
    if (!session) return
    setView({ id: 'saving' })
    try {
      const res = await createApplication(session.access_token, { ...job, job_url: tabUrl })
      setView({ id: 'saved', appId: res.id, company: res.company_name, role: res.role_title })
    } catch (e) {
      if (e instanceof SessionExpiredError) { await handleSessionExpired(); return }
      if (e instanceof ProRequiredError) { setView({ id: 'upgrade' }); return }
      setError(e instanceof Error ? e.message : 'Save failed')
      setView({ id: 'main', tab: null })
    }
  }

  async function handleScreenshot() {
    if (!session) return
    setError(null)
    try {
      const [dataUrl, assessments] = await Promise.all([
        new Promise<string>((res, rej) =>
          chrome.tabs.captureVisibleTab({ format: 'png' }, url => {
            if (chrome.runtime.lastError) rej(new Error(chrome.runtime.lastError.message))
            else res(url)
          })
        ),
        listAssessments(session.access_token).catch(() => [] as AssessmentStub[]),
      ])
      setSsAssessmentId(assessments[0]?.id ?? '')
      setSsNewTitle('')
      setSsDisplayName('')
      setSsMode(assessments.length > 0 ? 'pick' : 'new')
      setView({ id: 'screenshot-preview', dataUrl, assessments })
    } catch (e) {
      if (e instanceof SessionExpiredError) { await handleSessionExpired(); return }
      if (e instanceof ProRequiredError) { setView({ id: 'upgrade' }); return }
      setError(e instanceof Error ? e.message : 'Capture failed')
    }
  }

  async function handleSaveScreenshot(dataUrl: string) {
    if (!session) return
    setView({ id: 'screenshot-saving' })
    try {
      const payload = ssMode === 'new'
        ? { screenshot: dataUrl, assessment_title: ssNewTitle.trim() || 'Screenshot', display_name: ssDisplayName.trim() || undefined }
        : { screenshot: dataUrl, assessment_id: ssAssessmentId, display_name: ssDisplayName.trim() || undefined }
      const res = await saveScreenshot(session.access_token, payload)
      setView({ id: 'screenshot-saved', assessmentId: res.assessment_id })
    } catch (e) {
      if (e instanceof SessionExpiredError) { await handleSessionExpired(); return }
      if (e instanceof ProRequiredError) { setView({ id: 'upgrade' }); return }
      setError(e instanceof Error ? e.message : 'Save failed')
      setView({ id: 'main', tab: null })
    }
  }

  async function handleCaptureIntel(tab: chrome.tabs.Tab | null) {
    if (!session || !tab?.url) return
    setError(null)
    setView({ id: 'intel-extracting' })
    try {
      const [intel, apps] = await Promise.all([
        extractCompanyIntel(session.access_token, tab.url, tab.title ?? undefined),
        listApplications(session.access_token).catch(() => [] as AppStub[]),
      ])
      setIntelAppId(apps[0]?.id ?? '')
      setIntelSection(intel.section)
      setIntelCategory(intel.category ?? 'Other')
      setIntelNoteType(intel.note_type ?? 'research')
      setView({ id: 'intel-preview', intel, applications: apps })
    } catch (e) {
      if (e instanceof SessionExpiredError) { await handleSessionExpired(); return }
      if (e instanceof ProRequiredError) { setView({ id: 'upgrade' }); return }
      setError(e instanceof Error ? e.message : 'Could not extract intel from this page')
      setView({ id: 'main', tab })
    }
  }

  async function handleSaveIntel(intel: CompanyIntelResult) {
    if (!session || !intelAppId) return
    setView({ id: 'intel-saving' })
    try {
      const res = await saveCompanyIntel(session.access_token, {
        application_id: intelAppId,
        section: intelSection,
        content: intel.content,
        title: intel.title,
        detail: intel.detail,
        category: intelCategory,
        note_type: intelNoteType,
        source_url: intel.source_url,
      })
      setView({ id: 'intel-saved', companyName: res.company_name, applicationId: res.application_id })
    } catch (e) {
      if (e instanceof SessionExpiredError) { await handleSessionExpired(); return }
      if (e instanceof ProRequiredError) { setView({ id: 'upgrade' }); return }
      setError(e instanceof Error ? e.message : 'Save failed')
      setView({ id: 'main', tab: null })
    }
  }

  const pad: React.CSSProperties = { padding: '10px 18px 22px' }

  // Loading
  if (view.id === 'loading') return (
    <W>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 200 }}>
        <Spinner />
      </div>
    </W>
  )

  // Login
  if (view.id === 'login') return (
    <W>
      <Header />
      <div style={{ ...pad, display: 'flex', flexDirection: 'column', gap: 14 }} className="fadein">
        <div>
          <div style={{ fontSize: 16, fontWeight: 600, color: T.fg, marginBottom: 4 }}>Sign in to Gradux</div>
          <div style={{ fontSize: 13, color: T.mutedFg }}>Capture jobs and evidence from any page.</div>
        </div>
        <GInput label="Email" type="email" value={email} onChange={e => setEmail(e.target.value)}
          placeholder="you@example.com" onKeyDown={e => e.key === 'Enter' && handleLogin()} />
        <GInput label="Password" type="password" value={password} onChange={e => setPassword(e.target.value)}
          placeholder="••••••••" onKeyDown={e => e.key === 'Enter' && handleLogin()} />
        {error && <Err msg={error} />}
        <CopperBtn onClick={handleLogin} disabled={!email || !password || loginPending}>
          {loginPending ? 'Signing in...' : 'Sign in'}
        </CopperBtn>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ flex: 1, height: 1, background: T.border }} />
          <span style={{ fontSize: 11, color: T.mutedFg }}>or</span>
          <span style={{ flex: 1, height: 1, background: T.border }} />
        </div>
        <GoogleBtn onClick={handleGoogleLogin} disabled={loginPending} />
      </div>
    </W>
  )

  // Main
  if (view.id === 'main') {
    const { tab } = view
    const domain = tab?.url ? (() => { try { return new URL(tab.url!).hostname.replace(/^www\./, '') } catch { return null } })() : null
    return (
      <W>
        <Header email={session?.user.email} onSignOut={async () => { await signOut(session); setSession(null); setView({ id: 'login' }) }} />
        <div style={{ ...pad, display: 'flex', flexDirection: 'column', gap: 12 }} className="fadein">

          {domain && (
            <div style={{ background: T.card, borderRadius: R.xl, padding: '12px 14px' }}>
              <Label>Current page</Label>
              <div style={{ fontSize: 12, color: T.mutedFg }}>{domain}</div>
              {tab?.title && <div style={{ fontSize: 13, color: T.fg, marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tab.title}</div>}
            </div>
          )}

          {error && <Err msg={error} />}

          <CopperBtn onClick={() => handleCapture(tab)} disabled={!tab?.url}>
            Capture job from this page
          </CopperBtn>

          <Divider />

          <OutlineBtn onClick={() => handleCaptureIntel(tab)}>
            Capture company intel from this page
          </OutlineBtn>

          <OutlineBtn onClick={handleScreenshot}>
            Screenshot to assessment vault
          </OutlineBtn>
        </div>
      </W>
    )
  }

  // Extracting / Saving
  if (view.id === 'extracting' || view.id === 'saving') return (
    <W>
      <Header email={session?.user.email} />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: '52px 20px' }}>
        <Spinner />
        <span style={{ fontSize: 12, color: T.mutedFg }}>{view.id === 'extracting' ? 'Extracting job details...' : 'Adding to pipeline...'}</span>
      </div>
    </W>
  )

  // Preview
  if (view.id === 'preview') {
    const { job, tabUrl, dupes } = view
    return (
      <W>
        <Header email={session?.user.email} />
        <div style={{ ...pad, display: 'flex', flexDirection: 'column', gap: 12, maxHeight: 500, overflowY: 'auto' }} className="fadein">
          <div style={{ background: T.card, borderRadius: R.xl, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <FieldRow label="Company" value={job.company_name} />
            <FieldRow label="Role" value={job.role_title} />
            <FieldRow label="Location" value={job.location} />
            <FieldRow label="Salary" value={job.salary_range} />
            <FieldRow label="Deadline" value={job.application_deadline} />
          </div>

          {dupes.length > 0 && (
            <div style={{ background: 'rgba(199,146,104,0.08)', borderRadius: R.xl, padding: '12px 14px' }}>
              <div style={{ fontFamily: 'GeistMono, monospace', fontSize: 9, textTransform: 'uppercase', letterSpacing: '0.15em', color: T.primary, marginBottom: 6 }}>Similar role exists</div>
              {dupes.map(d => <div key={d.id} style={{ fontSize: 12, color: T.mutedFg }}>{d.company_name} / {d.role_title}</div>)}
              <div style={{ fontSize: 11, color: T.mutedFg, marginTop: 6 }}>Still want to add this?</div>
            </div>
          )}

          {error && <Err msg={error} />}

          <div style={{ display: 'flex', gap: 8 }}>
            <OutlineBtn small onClick={() => setView({ id: 'main', tab: null })}>Back</OutlineBtn>
            <div style={{ flex: 1 }}>
              <CopperBtn onClick={() => handleSaveJob(job, tabUrl)}>Add to pipeline</CopperBtn>
            </div>
          </div>
        </div>
      </W>
    )
  }

  // Saved
  if (view.id === 'saved') {
    const { appId, company, role } = view
    return (
      <W>
        <Header email={session?.user.email} />
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, padding: '36px 20px', textAlign: 'center' }} className="fadein">
          <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'rgba(155,179,137,0.12)', border: `1px solid rgba(155,179,137,0.28)`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, color: T.success }}>✓</div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 600, color: T.fg }}>Added to pipeline</div>
            <div style={{ fontSize: 12, color: T.mutedFg, marginTop: 3 }}>{company} / {role}</div>
          </div>
          <a href={`https://gradux.app/applications/${appId}`} target="_blank" rel="noreferrer" style={{ fontSize: 13, color: T.primary }}>Open workspace →</a>
          <TextBtn onClick={() => loadMain(session!)}>Done</TextBtn>
        </div>
      </W>
    )
  }

  // Upgrade
  if (view.id === 'upgrade') return (
    <W>
      <Header email={session?.user.email} onSignOut={async () => { await signOut(session); setSession(null); setView({ id: 'login' }) }} />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18, padding: '32px 20px', textAlign: 'center' }} className="fadein">
        <img src="icons/icon48.png" alt="" width={44} height={44} style={{ borderRadius: 12 }} />
        <div>
          <div style={{ fontSize: 15, fontWeight: 600, color: T.fg, marginBottom: 6 }}>Gradux Pro required</div>
          <div style={{ fontSize: 13, color: T.mutedFg, lineHeight: 1.65 }}>
            The extension is a Pro feature. Activate your 14-day free trial or subscribe to unlock job capture, evidence saving, and pipeline access from any page.
          </div>
        </div>
        <a
          href="https://gradux.app/pricing"
          target="_blank"
          rel="noreferrer"
          style={{ width: '100%', display: 'block', padding: '11px 16px', borderRadius: R.pill, background: T.primary, color: T.primaryFg, fontWeight: 600, fontSize: 13, textDecoration: 'none', textAlign: 'center' }}
        >View pricing</a>
        <TextBtn onClick={() => loadMain(session!)}>Back</TextBtn>
      </div>
    </W>
  )

  // Screenshot preview
  if (view.id === 'screenshot-preview') {
    const { dataUrl, assessments } = view
    const canSave = ssMode === 'new' ? true : !!ssAssessmentId
    return (
      <W>
        <Header email={session?.user.email} />
        <div style={{ ...pad, display: 'flex', flexDirection: 'column', gap: 12, maxHeight: 540, overflowY: 'auto' }} className="fadein">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button onClick={() => setView({ id: 'main', tab: null })}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: T.mutedFg, fontSize: 18, lineHeight: 1, padding: 0 }}
              onMouseEnter={e => (e.currentTarget.style.color = T.fg)}
              onMouseLeave={e => (e.currentTarget.style.color = T.mutedFg)}>←</button>
            <span style={{ fontSize: 14, fontWeight: 600, color: T.fg }}>Save screenshot</span>
          </div>

          <img src={dataUrl} alt="Screenshot preview" style={{ width: '100%', borderRadius: R.xl, border: `1px solid ${T.border}`, display: 'block' }} />

          <div style={{ display: 'flex', gap: 6 }}>
            <button
              onClick={() => setSsMode('pick')}
              style={{ flex: 1, padding: '7px 0', borderRadius: R.pill, border: `1px solid ${ssMode === 'pick' ? T.primary : T.border}`, background: ssMode === 'pick' ? `rgba(199,146,104,0.1)` : 'none', color: ssMode === 'pick' ? T.primary : T.mutedFg, fontSize: 12, cursor: 'pointer' }}
            >Existing assessment</button>
            <button
              onClick={() => setSsMode('new')}
              style={{ flex: 1, padding: '7px 0', borderRadius: R.pill, border: `1px solid ${ssMode === 'new' ? T.primary : T.border}`, background: ssMode === 'new' ? `rgba(199,146,104,0.1)` : 'none', color: ssMode === 'new' ? T.primary : T.mutedFg, fontSize: 12, cursor: 'pointer' }}
            >New assessment</button>
          </div>

          {ssMode === 'pick' && (
            assessments.length === 0 ? (
              <div style={{ fontSize: 12, color: T.mutedFg, textAlign: 'center' }}>No assessments yet. Switch to "New assessment".</div>
            ) : (
              <div>
                <Label>Assessment</Label>
                <select
                  value={ssAssessmentId}
                  onChange={e => setSsAssessmentId(e.target.value)}
                  style={{ ...inputBase, borderRadius: R.lg, appearance: 'none', cursor: 'pointer' }}
                >
                  {assessments.map(a => (
                    <option key={a.id} value={a.id}>{a.title} ({a.assessment_type})</option>
                  ))}
                </select>
              </div>
            )
          )}

          {ssMode === 'new' && (
            <GInput label="Assessment title" value={ssNewTitle} onChange={e => setSsNewTitle(e.target.value)} placeholder="e.g. McKinsey Solve, KPMG SHL" />
          )}

          <GInput label="Caption (optional)" value={ssDisplayName} onChange={e => setSsDisplayName(e.target.value)} placeholder="e.g. Question 3 result" />

          {error && <Err msg={error} />}

          <CopperBtn onClick={() => handleSaveScreenshot(dataUrl)} disabled={!canSave}>
            Save to assessment vault
          </CopperBtn>
        </div>
      </W>
    )
  }

  if (view.id === 'screenshot-saving') return (
    <W>
      <Header email={session?.user.email} />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: '52px 20px' }}>
        <Spinner />
        <span style={{ fontSize: 12, color: T.mutedFg }}>Saving screenshot...</span>
      </div>
    </W>
  )

  if (view.id === 'screenshot-saved') return (
    <W>
      <Header email={session?.user.email} />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, padding: '36px 20px', textAlign: 'center' }} className="fadein">
        <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'rgba(155,179,137,0.12)', border: `1px solid rgba(155,179,137,0.28)`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, color: T.success }}>✓</div>
        <div>
          <div style={{ fontSize: 15, fontWeight: 600, color: T.fg }}>Screenshot saved</div>
          <div style={{ fontSize: 12, color: T.mutedFg, marginTop: 3 }}>Added to assessment vault</div>
        </div>
        <a href={`https://gradux.app/vault/assessments/${view.assessmentId}`} target="_blank" rel="noreferrer" style={{ fontSize: 13, color: T.primary }}>Open assessment →</a>
        <TextBtn onClick={() => loadMain(session!)}>Done</TextBtn>
      </div>
    </W>
  )

  // Intel extracting / saving
  if (view.id === 'intel-extracting' || view.id === 'intel-saving') return (
    <W>
      <Header email={session?.user.email} />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: '52px 20px' }}>
        <Spinner />
        <span style={{ fontSize: 12, color: T.mutedFg }}>{view.id === 'intel-extracting' ? 'Reading this page...' : 'Saving to workspace...'}</span>
      </div>
    </W>
  )

  // Intel preview
  if (view.id === 'intel-preview') {
    const { intel, applications } = view
    const canSave = !!intelAppId
    const SECTIONS = [
      { id: 'project' as const, label: 'Project' },
      { id: 'talking_point' as const, label: 'Talking point' },
      { id: 'note' as const, label: 'Note' },
    ]
    const NOTE_TYPES: Array<'research' | 'news' | 'interview'> = ['research', 'news', 'interview']
    const CATEGORIES = ['Industry Trend', 'Company Challenge', 'Recent Initiative', 'Growth Area', 'Important Project', 'Other']
    return (
      <W>
        <Header email={session?.user.email} />
        <div style={{ ...pad, display: 'flex', flexDirection: 'column', gap: 12, maxHeight: 560, overflowY: 'auto' }} className="fadein">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button onClick={() => setView({ id: 'main', tab: null })}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: T.mutedFg, fontSize: 18, lineHeight: 1, padding: 0 }}
              onMouseEnter={e => (e.currentTarget.style.color = T.fg)}
              onMouseLeave={e => (e.currentTarget.style.color = T.mutedFg)}>←</button>
            <span style={{ fontSize: 14, fontWeight: 600, color: T.fg }}>Company intel</span>
          </div>

          <div style={{ display: 'flex', gap: 5 }}>
            {SECTIONS.map(s => (
              <button key={s.id} onClick={() => setIntelSection(s.id)} style={{
                flex: 1, padding: '6px 0', borderRadius: R.pill, fontSize: 11,
                border: `1px solid ${intelSection === s.id ? T.primary : T.border}`,
                background: intelSection === s.id ? `rgba(199,146,104,0.1)` : 'none',
                color: intelSection === s.id ? T.primary : T.mutedFg, cursor: 'pointer',
              }}>{s.label}</button>
            ))}
          </div>

          <div style={{ background: T.card, borderRadius: R.xl, padding: '13px 15px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {intelSection === 'project' && intel.title && (
              <div style={{ fontSize: 12, fontWeight: 600, color: T.fg }}>{intel.title}</div>
            )}
            <p style={{ fontSize: 12, color: T.fg, lineHeight: 1.65, margin: 0 }}>{intel.content}</p>
            {intelSection === 'project' && intel.detail && (
              <p style={{ fontSize: 11, color: T.mutedFg, lineHeight: 1.6, margin: 0, borderTop: `1px solid ${T.border}`, paddingTop: 8 }}>{intel.detail}</p>
            )}
          </div>

          {intelSection === 'talking_point' && (
            <div>
              <Label>Category</Label>
              <select value={intelCategory} onChange={e => setIntelCategory(e.target.value)}
                style={{ ...inputBase, borderRadius: R.lg, appearance: 'none', cursor: 'pointer' }}>
                {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          )}
          {intelSection === 'note' && (
            <div>
              <Label>Type</Label>
              <select value={intelNoteType} onChange={e => setIntelNoteType(e.target.value as typeof intelNoteType)}
                style={{ ...inputBase, borderRadius: R.lg, appearance: 'none', cursor: 'pointer' }}>
                {NOTE_TYPES.map(t => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
              </select>
            </div>
          )}

          {applications.length === 0 ? (
            <div style={{ fontSize: 12, color: T.mutedFg, textAlign: 'center' }}>No applications in pipeline yet.</div>
          ) : (
            <div>
              <Label>Workspace</Label>
              <select value={intelAppId} onChange={e => setIntelAppId(e.target.value)}
                style={{ ...inputBase, borderRadius: R.lg, appearance: 'none', cursor: 'pointer' }}>
                {applications.map(a => (
                  <option key={a.id} value={a.id}>{a.company_name} / {a.role_title}</option>
                ))}
              </select>
            </div>
          )}

          {error && <Err msg={error} />}
          <CopperBtn onClick={() => handleSaveIntel(intel)} disabled={!canSave}>Save to workspace</CopperBtn>
        </div>
      </W>
    )
  }

  // Intel saved
  if (view.id === 'intel-saved') return (
    <W>
      <Header email={session?.user.email} />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, padding: '36px 20px', textAlign: 'center' }} className="fadein">
        <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'rgba(155,179,137,0.12)', border: `1px solid rgba(155,179,137,0.28)`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, color: T.success }}>✓</div>
        <div>
          <div style={{ fontSize: 15, fontWeight: 600, color: T.fg }}>Saved to Company Intel</div>
          <div style={{ fontSize: 12, color: T.mutedFg, marginTop: 3 }}>{view.companyName}</div>
        </div>
        <a href={`https://gradux.app/applications/${view.applicationId}`} target="_blank" rel="noreferrer" style={{ fontSize: 13, color: T.primary }}>Open workspace →</a>
        <TextBtn onClick={() => loadMain(session!)}>Done</TextBtn>
      </div>
    </W>
  )

  return null
}
