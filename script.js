/**
 * TUNGSTON — Unified Element 74 Workstation Engine
 * Architecture: Single Foundry combining Dashboard, AI Chat (Groq + Tavily Search + Projects + BYOK + Image Forge),
 * Supabase Authentication, and HTML App Playground.
 */

// ============================================================
// 1. PROCEDURAL AUDIO + CLOCK + THEME POLARITY
// ============================================================
let audioCtx = null;

function playMechanicalClick(pitch = 680) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(pitch, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(120, audioCtx.currentTime + 0.035);
    gain.gain.setValueAtTime(0.03, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.035);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.04);
  } catch (_) {}
}

function tickClock() {
  const el = document.getElementById('clock');
  if (!el) return;
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  el.textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}
tickClock();
setInterval(tickClock, 1000);

function toggleTheme() {
  playMechanicalClick(740);
  const isDark = document.documentElement.classList.toggle('dark');
  try {
    localStorage.setItem('tungston:theme', isDark ? 'dark' : 'light');
  } catch (_) {}
  updateThemeIcon();
}

function updateThemeIcon() {
  const icon = document.getElementById('theme-toggle-icon');
  if (!icon) return;
  const isDark = document.documentElement.classList.contains('dark');
  icon.innerHTML = isDark
    ? '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>'
    : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
}

// ============================================================
// 2. TOAST & INLINE BANNERS (ZERO NATIVE ALERT/CONFIRM/PROMPT)
// ============================================================
function showToast(msg) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = 'toast-item';
  toast.textContent = msg;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.18s';
    setTimeout(() => toast.remove(), 200);
  }, 2800);
}

function showRateLimitBanner(msg) {
  const box = document.getElementById('rate-limit-banner');
  const txt = document.getElementById('rate-limit-text');
  if (txt) txt.textContent = msg;
  if (box) box.style.display = 'flex';
}

function dismissRateLimitBanner() {
  const box = document.getElementById('rate-limit-banner');
  if (box) box.style.display = 'none';
}

// ============================================================
// 3. VIEW NAVIGATION & SHUTTER ANIMATION
// ============================================================
let currentView = 'dashboard';
let isTransitioning = false;

function switchView(viewId, skipShutter = false) {
  if (currentView === viewId || isTransitioning) return;
  if (!['dashboard', 'ai', 'playground'].includes(viewId)) viewId = 'dashboard';

  if (skipShutter) {
    applyViewChange(viewId);
    return;
  }

  const shutter = document.getElementById('matrix-shutter');
  const shutterText = document.getElementById('shutter-text');
  const labels = {
    dashboard: 'MOUNTING HOME...',
    ai: 'MOUNTING TUNGSTON AI...',
    playground: 'MOUNTING PLAYGROUND...'
  };

  if (!shutter) {
    applyViewChange(viewId);
    return;
  }

  isTransitioning = true;
  if (shutterText) shutterText.textContent = labels[viewId] || 'SWITCHING...';
  playMechanicalClick(520);
  shutter.classList.add('shutter-active');

  setTimeout(() => {
    applyViewChange(viewId);
    playMechanicalClick(780);
    setTimeout(() => {
      shutter.classList.remove('shutter-active');
      isTransitioning = false;
    }, 110);
  }, 110);
}

function applyViewChange(viewId, pushHistory = true) {
  currentView = viewId;
  document.body.dataset.view = viewId;
  if (typeof syncMalityLocation === 'function') syncMalityLocation();

  document.querySelectorAll('.app-view').forEach((el) => el.classList.remove('active'));
  const target = document.getElementById(`view-${viewId}`);
  if (target) target.classList.add('active');

  document.querySelectorAll('.switcher-btn').forEach((btn) => btn.classList.remove('active'));
  const tab = document.getElementById(`tab-${viewId}`);
  if (tab) tab.classList.add('active');

  const hash = `#${viewId}`;
  if (window.location.hash !== hash) {
    try {
      if (pushHistory) history.pushState({ view: viewId }, '', hash);
      else history.replaceState({ view: viewId }, '', hash);
    } catch (_) {}
  }

  if (viewId === 'ai') {
    scrollChatBottom();
    const input = document.getElementById('chat-input');
    if (input && window.innerWidth >= 768) input.focus();
  } else if (viewId === 'playground') {
    if (!currentHtml) {
      setPlaygroundMode('fresh', true);
      renderIframe('');
    } else {
      renderIframe(currentHtml);
    }
    if (window.innerWidth >= 1024) setDeskTab(playgroundDeskTab);
    else setMobilePlaygroundTab(playgroundMobileTab);
  }
}

function isSupabaseCallbackHash(rawHash = window.location.hash) {
  return /(access_token=|refresh_token=|error_description=|type=recovery|type=signup)/i.test(rawHash || '');
}

function initInitialRoute() {
  const path = window.location.pathname.toLowerCase();
  const rawHash = window.location.hash || '';
  if (isSupabaseCallbackHash(rawHash)) {
    applyViewChange('ai', false);
    return;
  }
  const hash = rawHash.toLowerCase().replace('#', '');
  if (hash === 'playground' || path.includes('playground') || path.includes('builder')) {
    applyViewChange('playground', false);
  } else if (hash === 'ai' || hash === 'chat' || path.includes('/ai') || path.includes('/chat')) {
    applyViewChange('ai', false);
  } else {
    applyViewChange('dashboard', false);
  }
}

function syncViewFromLocation() {
  const rawHash = window.location.hash || '';
  if (isSupabaseCallbackHash(rawHash)) return;
  const hash = rawHash.toLowerCase().replace('#', '');
  const target = ['ai', 'playground', 'dashboard'].includes(hash) ? hash : 'dashboard';
  if (target !== currentView) applyViewChange(target, false);
}
window.addEventListener('hashchange', syncViewFromLocation);
window.addEventListener('popstate', syncViewFromLocation);

// ============================================================
// 4. SUPABASE AUTHENTICATION (FULL MEMBER + GUEST PASS FLOW)
// ============================================================
const CONFIG_API_ENDPOINT = '/api/config';
const D1_SESSION_KEY = 'tungston:d1_session';

let supabaseClient = null;
let supabaseConfigured = false;
let d1AuthConfigured = false;
let authMode = 'none'; // 'supabase' | 'd1' | 'none'
let currentAuthSession = null;
let currentAuthUser = null;
let authModalTab = 'signin'; // 'signin' | 'signup' | 'reset' | 'update-password'

async function initSupabaseAuth() {
  const noticeEl = document.getElementById('auth-config-notice');
  const titleSpan = document.querySelector('#auth-modal-title span');
  const resetTabBtn = document.getElementById('tab-btn-reset');
  try {
    const cfgRes = await fetch(CONFIG_API_ENDPOINT, { cache: 'no-store' });
    const cfg = cfgRes.ok ? await cfgRes.json().catch(() => ({})) : {};
    const supaUrl = cfg?.supabaseUrl || '';
    const supaAnon = cfg?.supabaseAnonKey || '';
    supabaseConfigured = Boolean(cfg?.supabaseReady && supaUrl && supaAnon);
    d1AuthConfigured = Boolean(cfg?.d1AuthReady);

    if (supabaseConfigured && window.supabase && typeof window.supabase.createClient === 'function') {
      authMode = 'supabase';
      if (titleSpan) titleSpan.textContent = 'IDENTITY // SUPABASE';
      if (resetTabBtn) resetTabBtn.style.display = '';
      if (noticeEl) { noticeEl.textContent = ''; noticeEl.style.display = 'none'; }
      supabaseClient = window.supabase.createClient(supaUrl, supaAnon, {
        auth: {
          detectSessionInUrl: true,
          persistSession: true,
          autoRefreshToken: true,
        },
      });

      supabaseClient.auth.onAuthStateChange((event, session) => {
        currentAuthSession = session || null;
        currentAuthUser = session ? session.user : null;
        updateAuthUI();

        if (event === 'PASSWORD_RECOVERY') {
          authModalTab = 'update-password';
          setAuthModalTab('update-password');
          openAuthModal();
          setAuthInfo('Recovery active — enter your new password below.');
        } else if (event === 'SIGNED_IN') {
          showToast(`Signed in: ${session?.user?.email || 'Member'}`);
          closeAuthModal();
        } else if (event === 'SIGNED_OUT') {
          showToast('Signed out. Free Guest Pass active.');
        }
      });

      const { data, error } = await supabaseClient.auth.getSession();
      if (!error && data?.session) {
        currentAuthSession = data.session;
        currentAuthUser = data.session.user;
      }
      if (isSupabaseCallbackHash()) {
        try { history.replaceState({ view: 'ai' }, '', '#ai'); } catch (_) {}
      }
      updateAuthUI();
      return;
    }

    if (d1AuthConfigured) {
      authMode = 'd1';
      if (titleSpan) titleSpan.textContent = 'IDENTITY // CLOUDFLARE D1';
      if (resetTabBtn) resetTabBtn.style.display = 'none';
      if (noticeEl) { noticeEl.textContent = ''; noticeEl.style.display = 'none'; }
      try {
        const saved = JSON.parse(localStorage.getItem(D1_SESSION_KEY) || 'null');
        if (saved?.access_token) {
          const meRes = await fetch(`${API_BASE}/api/auth/me`, {
            headers: { Authorization: `Bearer ${saved.access_token}` },
          });
          if (meRes.ok) {
            const me = await meRes.json();
            currentAuthSession = { access_token: saved.access_token };
            currentAuthUser = me.user;
          } else {
            localStorage.removeItem(D1_SESSION_KEY);
          }
        }
      } catch (_) {}
      updateAuthUI();
      return;
    }
  } catch (_) {}

  authMode = 'none';
  supabaseClient = null;
  supabaseConfigured = false;
  d1AuthConfigured = false;
  if (noticeEl) {
    noticeEl.textContent = 'Member auth requires an active Supabase project or Cloudflare D1 binding. Continue immediately with Free Guest Pass below.';
    noticeEl.style.display = 'block';
  }
  updateAuthUI();
}

function updateAuthUI() {
  const dotEl = document.getElementById('auth-status-dot');
  const textEl = document.getElementById('auth-status-text');
  const loggedInView = document.getElementById('auth-modal-logged-in');
  const loggedOutView = document.getElementById('auth-modal-logged-out');
  const userEmailDisplay = document.getElementById('auth-user-email-display');
  const verifiedChip = document.getElementById('auth-verified-chip');
  const resendModalBtn = document.getElementById('auth-resend-modal-btn');
  const unverifiedBanner = document.getElementById('unverified-banner');
  const unverifiedEmail = document.getElementById('unverified-email-text');
  const welcomeStatus = document.getElementById('chat-welcome-status');

  if (currentAuthUser && currentAuthUser.email) {
    if (dotEl) dotEl.className = 'auth-dot member';
    if (textEl) textEl.textContent = currentAuthUser.email.split('@')[0].slice(0, 10).toUpperCase();
    if (loggedInView) loggedInView.style.display = 'block';
    if (loggedOutView) loggedOutView.style.display = 'none';
    if (userEmailDisplay) userEmailDisplay.textContent = currentAuthUser.email;

    const isVerified = Boolean(currentAuthUser.email_confirmed_at);
    if (verifiedChip) verifiedChip.textContent = isVerified ? 'VERIFIED' : 'UNVERIFIED';
    if (resendModalBtn) resendModalBtn.style.display = isVerified ? 'none' : 'block';
    if (unverifiedBanner) unverifiedBanner.style.display = isVerified ? 'none' : 'flex';
    if (unverifiedEmail) unverifiedEmail.textContent = currentAuthUser.email;
    if (welcomeStatus) {
      welcomeStatus.textContent = `Member authenticated (${currentAuthUser.email}). Groq + Google Gemini + Tavily live web search active.`;
    }
  } else {
    if (dotEl) dotEl.className = 'auth-dot guest';
    if (textEl) textEl.textContent = 'GUEST';
    if (loggedInView) loggedInView.style.display = 'none';
    if (loggedOutView) loggedOutView.style.display = 'block';
    if (unverifiedBanner) unverifiedBanner.style.display = 'none';
    if (welcomeStatus) {
      welcomeStatus.textContent = 'Free Guest Pass active. Groq + Google Gemini + Tavily live web search ready — no signup needed.';
    }
  }
}

function openAuthModal() {
  playMechanicalClick(620);
  const modal = document.getElementById('auth-modal');
  if (modal) {
    modal.classList.add('open');
    clearAuthMessages();
    const delBox = document.getElementById('delete-account-box');
    if (delBox) delBox.style.display = 'none';
    updateAuthUI();
  }
}

function closeAuthModal() {
  const modal = document.getElementById('auth-modal');
  if (modal) modal.classList.remove('open');
}

function setAuthModalTab(tab) {
  playMechanicalClick(680);
  authModalTab = tab;
  clearAuthMessages();

  ['signin', 'signup', 'reset'].forEach((t) => {
    const b = document.getElementById(`tab-btn-${t}`);
    if (b) b.classList.toggle('active', t === tab);
  });

  const emailGrp = document.getElementById('auth-email-group');
  const passGrp = document.getElementById('auth-pass-group');
  const confirmGrp = document.getElementById('auth-confirm-group');
  const submitLabel = document.getElementById('auth-submit-label');

  if (tab === 'signin') {
    if (emailGrp) emailGrp.style.display = 'flex';
    if (passGrp) passGrp.style.display = 'flex';
    if (confirmGrp) confirmGrp.style.display = 'none';
    if (submitLabel) submitLabel.textContent = 'SIGN IN TO FOUNDRY';
  } else if (tab === 'signup') {
    if (emailGrp) emailGrp.style.display = 'flex';
    if (passGrp) passGrp.style.display = 'flex';
    if (confirmGrp) confirmGrp.style.display = 'flex';
    if (submitLabel) submitLabel.textContent = 'CREATE MEMBER ACCOUNT';
  } else if (tab === 'reset') {
    if (emailGrp) emailGrp.style.display = 'flex';
    if (passGrp) passGrp.style.display = 'none';
    if (confirmGrp) confirmGrp.style.display = 'none';
    if (submitLabel) submitLabel.textContent = 'SEND RECOVERY LINK';
  } else if (tab === 'update-password') {
    if (emailGrp) emailGrp.style.display = 'none';
    if (passGrp) passGrp.style.display = 'flex';
    if (confirmGrp) confirmGrp.style.display = 'flex';
    if (submitLabel) submitLabel.textContent = 'UPDATE PASSWORD';
  }
}

function setAuthError(msg) {
  const err = document.getElementById('auth-error-msg');
  if (err) {
    err.textContent = msg;
    err.style.display = 'block';
  }
}

function setAuthInfo(msg) {
  const info = document.getElementById('auth-info-msg');
  if (info) {
    info.textContent = msg;
    info.style.display = 'block';
  }
}

function clearAuthMessages() {
  const err = document.getElementById('auth-error-msg');
  const info = document.getElementById('auth-info-msg');
  if (err) { err.textContent = ''; err.style.display = 'none'; }
  if (info) { info.textContent = ''; info.style.display = 'none'; }
}

async function handleAuthSubmit(e) {
  e.preventDefault();
  clearAuthMessages();

  const email = (document.getElementById('auth-email')?.value || '').trim();
  const password = document.getElementById('auth-password')?.value || '';
  const confirmPass = document.getElementById('auth-confirm-password')?.value || '';
  const btn = document.getElementById('auth-submit-btn');

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  if (authModalTab !== 'update-password' && !emailValid) {
    return setAuthError('Enter a valid email address.');
  }

  if (authModalTab === 'signup' || authModalTab === 'update-password') {
    if (password.length < 8) return setAuthError('Password must be at least 8 characters.');
    if (password !== confirmPass) return setAuthError('Passwords do not match.');
  } else if (authModalTab === 'signin' && password.length < 6) {
    return setAuthError('Password must be at least 6 characters.');
  }

  if (authMode === 'none' || (authMode === 'supabase' && !supabaseClient)) {
    return setAuthError(
      supabaseConfigured
        ? 'Auth client failed to initialize. Reload or continue with Free Guest Pass.'
        : 'Auth service is not configured on this deployment yet. Use Free Guest Pass below.'
    );
  }

  if (btn) { btn.disabled = true; btn.style.opacity = '0.7'; }

  try {
    if (authMode === 'd1') {
      if (authModalTab === 'signin' || authModalTab === 'signup') {
        const endpoint = authModalTab === 'signup' ? '/api/auth/signup' : '/api/auth/signin';
        const res = await fetch(`${API_BASE}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password })
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Authentication failed.');
        currentAuthSession = { access_token: json.access_token };
        currentAuthUser = json.user;
        try { localStorage.setItem(D1_SESSION_KEY, JSON.stringify({ access_token: json.access_token })); } catch (_) {}
        updateAuthUI();
        closeAuthModal();
        showToast(authModalTab === 'signup' ? 'Member account created & active!' : `Signed in: ${email}`);
      } else {
        setAuthError('Password recovery requires Supabase SMTP. Use Sign In or Purge Account.');
      }
    } else if (authModalTab === 'signin') {
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) throw error;
      currentAuthSession = data.session;
      currentAuthUser = data.user;
      updateAuthUI();
      closeAuthModal();
      showToast(`Signed in: ${email}`);
    } else if (authModalTab === 'signup') {
      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin }
      });
      if (error) throw error;
      if (data.session) {
        currentAuthSession = data.session;
        currentAuthUser = data.user;
        updateAuthUI();
        closeAuthModal();
        showToast('Member account created & active!');
      } else {
        setAuthInfo('Account created! Check your email for verification link or continue as Guest.');
      }
    } else if (authModalTab === 'reset') {
      const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin
      });
      if (error) throw error;
      setAuthInfo(`Recovery link dispatched to ${email}.`);
    } else if (authModalTab === 'update-password') {
      const { error } = await supabaseClient.auth.updateUser({ password });
      if (error) throw error;
      setAuthInfo('Password updated! You can now sign in.');
      setAuthModalTab('signin');
    }
  } catch (err) {
    const rawMsg = err?.message || 'Authentication failed.';
    if (/fetch|network|resolve host/i.test(rawMsg)) {
      setAuthError('Auth server unreachable (Supabase project may be sleeping). Use Free Guest Pass to continue immediately.');
    } else {
      setAuthError(rawMsg);
    }
  } finally {
    if (btn) { btn.disabled = false; btn.style.opacity = '1'; }
  }
}

async function handleResendVerification() {
  if (!supabaseClient || !currentAuthUser?.email) return;
  try {
    const { error } = await supabaseClient.auth.resend({ type: 'signup', email: currentAuthUser.email });
    if (error) throw error;
    showToast(`Verification email sent to ${currentAuthUser.email}`);
  } catch (err) {
    showToast(err?.message || 'Failed to resend verification email');
  }
}

async function handleSignOut() {
  playMechanicalClick(460);
  if (authMode === 'd1' && currentAuthSession?.access_token) {
    try {
      await fetch(`${API_BASE}/api/auth/signout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${currentAuthSession.access_token}` }
      });
    } catch (_) {}
  }
  if (supabaseClient) {
    try { await supabaseClient.auth.signOut(); } catch (_) {}
  }
  try { localStorage.removeItem(D1_SESSION_KEY); } catch (_) {}
  currentAuthSession = null;
  currentAuthUser = null;
  updateAuthUI();
  closeAuthModal();
  showToast('Signed out. Guest Pass enabled.');
}

function activateGuestPass() {
  playMechanicalClick(650);
  try { localStorage.removeItem(D1_SESSION_KEY); } catch (_) {}
  currentAuthSession = null;
  currentAuthUser = null;
  updateAuthUI();
  closeAuthModal();
  showToast('Guest Pass active — full access enabled');
}

function openDeleteAccountSection() {
  const box = document.getElementById('delete-account-box');
  if (box) box.style.display = box.style.display === 'none' ? 'block' : 'none';
}

async function confirmDeleteAccount() {
  const inp = document.getElementById('delete-confirm-input');
  const errEl = document.getElementById('delete-acct-error');
  if (!inp || inp.value.trim().toUpperCase() !== 'DELETE') {
    if (errEl) {
      errEl.textContent = 'Type DELETE in uppercase to confirm.';
      errEl.style.display = 'block';
    }
    return;
  }

  try {
    if (currentAuthSession?.access_token) {
      const res = await fetch(`${API_BASE}/api/account/delete`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${currentAuthSession.access_token}` }
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Account purge failed.');
    }

    localStorage.removeItem(D1_SESSION_KEY);
    localStorage.removeItem(CONVERSATIONS_KEY);
    localStorage.removeItem(PROJECTS_KEY);
    localStorage.removeItem(ACTIVE_PROJ_KEY);
    localStorage.removeItem(BYOK_KEY);
    localStorage.removeItem(BYOK_TAVILY_KEY);
    if (supabaseClient) await supabaseClient.auth.signOut().catch(() => {});

    currentAuthSession = null;
    currentAuthUser = null;
    conversations = [createEmptySession('Initial Session')];
    activeConversationId = conversations[0].id;
    projects = [];
    activeProjectId = null;

    renderThreadsList();
    renderChatUI();
    updateAuthUI();
    closeAuthModal();
    showToast('Account & local state purged');
  } catch (err) {
    if (errEl) {
      errEl.textContent = err?.message || 'Delete failed';
      errEl.style.display = 'block';
    }
  }
}

// ============================================================
// 5. TUNGSTON AI ENGINE (CHAT + TAVILY WEB SEARCH + PROJECTS + IMAGE + FILES)
// ============================================================
const API_BASE = '';
const CHAT_API_ENDPOINT = `${API_BASE}/api/chat`;
const IMAGE_API_ENDPOINT = `${API_BASE}/api/image`;
const UPLOAD_API_ENDPOINT = `${API_BASE}/api/upload`;

const CONVERSATIONS_KEY = 'tungsten_ai_conversations_v2';
const PROJECTS_KEY = 'tungston:projects';
const ACTIVE_PROJ_KEY = 'tungston:active_project';
const BYOK_KEY = 'tungsten_byok_key';
const BYOK_PROVIDER_KEY = 'tungsten_byok_provider';
const BYOK_TAVILY_KEY = 'tungston_byok_tavily_key';
const MODEL_KEY = 'tungsten_selected_model';
const WEB_SEARCH_KEY = 'tungston:web_search';

let conversations = [];
let activeConversationId = null;
let isChatStreaming = false;
let chatAbortController = null;
let currentChatModel = 'qwen/qwen3.8-27b';
let webSearchMode = 'auto'; // 'auto' | 'on' | 'off'
let imageComposerMode = false;
let stagedAttachments = [];
let clearConfirmTimer = null;
let settingsClearTimer = null;

let projects = [];
let activeProjectId = null;
let snippetTargetProjectId = null;

function createEmptySession(title = 'New Session') {
  return {
    id: 'convo-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    title,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: []
  };
}

// Hydrate Persistent State
try {
  const savedConvos = JSON.parse(localStorage.getItem(CONVERSATIONS_KEY) || '[]');
  if (Array.isArray(savedConvos) && savedConvos.length) conversations = savedConvos;
} catch (_) {}
if (!conversations.length) conversations = [createEmptySession('Initial Session')];
activeConversationId = conversations[0].id;

try {
  const savedProjects = JSON.parse(localStorage.getItem(PROJECTS_KEY) || '[]');
  if (Array.isArray(savedProjects)) projects = savedProjects;
  activeProjectId = localStorage.getItem(ACTIVE_PROJ_KEY) || null;
  const savedModel = localStorage.getItem(MODEL_KEY);
  const allowedModels = [
    'openai/gpt-oss-20b',
    'qwen/qwen3.8-27b',
    'openai/gpt-oss-120b',
    'gemini-3-flash-preview',
    'gemini-flash-lite-latest',
    'gemini-flash-latest'
  ];
  if (savedModel && allowedModels.includes(savedModel)) {
    currentChatModel = savedModel;
  }
  const savedWs = localStorage.getItem(WEB_SEARCH_KEY);
  if (savedWs && ['auto', 'on', 'off'].includes(savedWs)) webSearchMode = savedWs;
} catch (_) {}

function getActiveConversation() {
  return conversations.find((c) => c.id === activeConversationId) || conversations[0];
}

function saveConversations() {
  try {
    localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(conversations.slice(0, 30)));
  } catch (_) {}
  updateSidebarBadge();
  renderThreadsList(document.getElementById('chat-search')?.value || '');
}

function setChatModel(modelId) {
  currentChatModel = modelId;
  playMechanicalClick(720);
  try { localStorage.setItem(MODEL_KEY, modelId); } catch (_) {}
  const sel = document.getElementById('chat-model-select');
  if (sel && sel.value !== modelId) sel.value = modelId;
}

function cycleWebSearchMode() {
  const order = ['auto', 'on', 'off'];
  webSearchMode = order[(order.indexOf(webSearchMode) + 1) % order.length];
  playMechanicalClick(webSearchMode === 'off' ? 460 : 780);
  try { localStorage.setItem(WEB_SEARCH_KEY, webSearchMode); } catch (_) {}
  updateWebSearchUI();
  const labels = {
    auto: 'Web Search: AUTO (smart detection)',
    on: 'Web Search: ALWAYS ON (Tavily + Groq)',
    off: 'Web Search: OFF'
  };
  showToast(labels[webSearchMode]);
}

function updateWebSearchUI() {
  const btn = document.getElementById('btn-web-search');
  const word = document.getElementById('web-search-mode-word');
  const lbl = document.getElementById('web-search-label');
  if (btn) btn.classList.toggle('active', webSearchMode !== 'off');
  if (word) word.textContent = webSearchMode.toUpperCase();
  else if (lbl) lbl.textContent = `SEARCH: ${webSearchMode.toUpperCase()}`;
}

function toggleImageComposerMode() {
  imageComposerMode = !imageComposerMode;
  playMechanicalClick(imageComposerMode ? 800 : 520);
  const btn = document.getElementById('btn-image-mode');
  const inp = document.getElementById('chat-input');
  if (btn) btn.classList.toggle('active', imageComposerMode);
  if (inp) {
    inp.placeholder = imageComposerMode
      ? 'Describe visual diagram to forge...'
      : 'Ask Tungston AI...';
    inp.focus();
  }
}

// Sidebar Controls
function toggleChatSidebar() {
  playMechanicalClick(520);
  const sidebar = document.getElementById('chat-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  if (!sidebar) return;

  if (window.innerWidth < 768) {
    sidebar.classList.toggle('open');
    if (backdrop) backdrop.classList.toggle('active', sidebar.classList.contains('open'));
  } else {
    sidebar.classList.toggle('closed');
  }
}

function closeMobileSidebar() {
  if (window.innerWidth < 768) {
    document.getElementById('chat-sidebar')?.classList.remove('open');
    document.getElementById('sidebar-backdrop')?.classList.remove('active');
  }
}

function updateSidebarBadge() {
  const badge = document.getElementById('sidebar-thread-badge');
  if (badge) badge.textContent = String(conversations.length);
}

function renderThreadsList(filterQuery = '') {
  const container = document.getElementById('chat-threads-container');
  if (!container) return;

  const q = filterQuery.toLowerCase().trim();
  const list = q ? conversations.filter((c) => (c.title || '').toLowerCase().includes(q)) : conversations;

  container.innerHTML = '';
  if (!list.length) {
    container.innerHTML = '<div class="empty-box">No matching sessions.</div>';
    return;
  }

  list.forEach((convo) => {
    const item = document.createElement('div');
    item.className = `thread-item ${convo.id === activeConversationId ? 'active' : ''}`;
    item.addEventListener('click', () => switchConversation(convo.id));

    const titleSpan = document.createElement('span');
    titleSpan.className = 'thread-title';
    titleSpan.textContent = convo.title || 'New Session';

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'thread-del-btn';
    delBtn.title = 'Delete';
    delBtn.textContent = '×';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteConversation(convo.id);
    });

    item.appendChild(titleSpan);
    item.appendChild(delBtn);
    container.appendChild(item);
  });
}

function filterChatThreads(q) {
  renderThreadsList(q);
}

function switchConversation(id) {
  if (activeConversationId === id) return;
  activeConversationId = id;
  playMechanicalClick(580);
  renderThreadsList();
  renderChatUI();
  updateContextGauge();
  closeMobileSidebar();
}

const UI_SVG = {
  trash: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>',
  globe: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
  clip: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>',
  download: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
  copy: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="9" y="9" width="13" height="13"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  refresh: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>',
  bolt: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>'
};

function newChat() {
  if (isChatStreaming) stopChatGeneration();
  const active = getActiveConversation();
  if (active && (!active.messages || active.messages.length === 0)) {
    closeMobileSidebar();
    document.getElementById('chat-input')?.focus();
    showToast('Current session is already blank');
    return;
  }
  const fresh = createEmptySession(`Session ${conversations.length + 1}`);
  conversations.unshift(fresh);
  activeConversationId = fresh.id;
  saveConversations();
  renderChatUI();
  updateContextGauge();
  closeMobileSidebar();
  playMechanicalClick(480);
  document.getElementById('chat-input')?.focus();
}

function deleteConversation(id) {
  if (conversations.length <= 1) {
    conversations[0].messages = [];
    conversations[0].title = 'Initial Session';
  } else {
    conversations = conversations.filter((c) => c.id !== id);
    if (activeConversationId === id) activeConversationId = conversations[0].id;
  }
  saveConversations();
  renderChatUI();
  updateContextGauge();
  playMechanicalClick(350);
}

function handleClearAllClick() {
  const btn = document.getElementById('btn-clear-all-chats');
  if (!btn) return;
  if (btn.dataset.armed !== 'true') {
    btn.dataset.armed = 'true';
    btn.innerHTML = '<span>[!] TAP AGAIN</span>';
    clearTimeout(clearConfirmTimer);
    clearConfirmTimer = setTimeout(() => {
      btn.dataset.armed = 'false';
      btn.innerHTML = `${UI_SVG.trash}<span>CLEAR ALL</span>`;
    }, 3000);
    return;
  }
  clearTimeout(clearConfirmTimer);
  btn.dataset.armed = 'false';
  btn.innerHTML = `${UI_SVG.trash}<span>CLEAR ALL</span>`;
  purgeAllChats();
}

function purgeAllChats() {
  conversations = [createEmptySession('Initial Session')];
  activeConversationId = conversations[0].id;
  saveConversations();
  renderChatUI();
  updateContextGauge();
  showToast('All chat history cleared');
}

// ============================================================
// 6. ATTACHMENTS IN COMPOSER (Files & Images)
// ============================================================
const MAX_COMPOSER_FILES = 5;
const MAX_COMPOSER_TOTAL_TEXT_BYTES = 64 * 1024;

async function handleComposerFileAttach(inputEl) {
  const files = inputEl.files;
  if (!files || !files.length) return;

  const remaining = MAX_COMPOSER_FILES - stagedAttachments.length;
  if (remaining <= 0) {
    showToast(`Maximum of ${MAX_COMPOSER_FILES} attachments per prompt.`);
    inputEl.value = '';
    return;
  }

  const batch = Array.from(files);
  if (batch.length > remaining) {
    showToast(`Only ${remaining} more file(s) allowed (max ${MAX_COMPOSER_FILES} per prompt).`);
  }

  let runningTextBytes = stagedAttachments.reduce(
    (sum, a) => sum + (a.textContent ? (a.sizeBytes || a.textContent.length) : 0),
    0
  );

  for (const file of batch.slice(0, remaining)) {
    const isText = file.type.startsWith('text/') || /\.(md|txt|json|csv|js|ts|tsx|py|html|css)$/i.test(file.name);
    if (isText) {
      if (file.size > 48 * 1024) {
        showToast(`Skipped ${file.name} (exceeds 48KB text cap)`);
        continue;
      }
      if (runningTextBytes + file.size > MAX_COMPOSER_TOTAL_TEXT_BYTES) {
        showToast(`Skipped ${file.name} (64KB total staged text limit)`);
        continue;
      }
      try {
        const textContent = await file.text();
        runningTextBytes += file.size;
        stagedAttachments.push({
          id: 'att-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          name: file.name,
          mimeType: file.type || 'text/plain',
          textContent,
          sizeBytes: file.size
        });
        renderStagedAttachments();
        showToast(`Attached: ${file.name}`);
      } catch (_) {
        showToast(`Could not read ${file.name}`);
      }
    } else if (file.type.startsWith('image/')) {
      if (file.size > 5 * 1024 * 1024) {
        showToast(`Skipped ${file.name} (max 5MB image)`);
        continue;
      }
      try {
        const form = new FormData();
        form.append('files', file);
        const res = await fetch(UPLOAD_API_ENDPOINT, { method: 'POST', body: form });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Upload failed');
        if (json.attachments?.length) {
          stagedAttachments.push(...json.attachments);
          renderStagedAttachments();
          const byokKey = localStorage.getItem(BYOK_KEY);
          const byokProv = (localStorage.getItem(BYOK_PROVIDER_KEY) || 'groq').toLowerCase();
          if (byokKey && byokProv === 'openrouter') {
            showToast(`Attached image: ${file.name}`);
          } else {
            showToast(`Attached ${file.name} (pixel vision requires OpenRouter BYOK in Settings)`);
          }
        }
      } catch (err) {
        showToast(err?.message || 'File upload failed');
      }
    } else {
      showToast(`Unsupported file type: ${file.name}`);
    }
  }
  inputEl.value = '';
}

function removeStagedAttachment(id) {
  stagedAttachments = stagedAttachments.filter((a) => a.id !== id);
  renderStagedAttachments();
}

function renderStagedAttachments() {
  const bar = document.getElementById('staged-attachments-bar');
  if (!bar) return;
  if (!stagedAttachments.length) {
    bar.style.display = 'none';
    bar.innerHTML = '';
    return;
  }
  bar.style.display = 'flex';
  bar.innerHTML = '';
  stagedAttachments.forEach((a) => {
    const chip = document.createElement('div');
    chip.className = 'staged-chip';
    const label = document.createElement('span');
    label.textContent = a.name || 'file';
    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.textContent = '×';
    rmBtn.addEventListener('click', () => removeStagedAttachment(a.id));
    chip.appendChild(label);
    chip.appendChild(rmBtn);
    bar.appendChild(chip);
  });
}

// ============================================================
// 7. MARKDOWN, CITATIONS, STREAMING CHAT & IMAGE RENDERING
// ============================================================
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function isSafeHref(url) {
  if (!url) return false;
  const trimmed = String(url).trim().toLowerCase();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('mailto:') ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('/')
  );
}

const SAFE_MD_TAGS = new Set([
  'P', 'BR', 'HR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE',
  'STRONG', 'B', 'EM', 'I', 'U', 'S', 'DEL', 'MARK', 'KBD', 'SUB', 'SUP',
  'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TH', 'TD',
  'DIV', 'SPAN', 'A', 'IMG', 'INPUT'
]);
const SAFE_MD_ATTRS = new Set(['href', 'title', 'alt', 'src', 'class', 'colspan', 'rowspan', 'start', 'type', 'checked', 'disabled']);
const SAFE_MD_CLASS_RE = /^(?:language-[a-z0-9_-]+|contains-task-list|task-list-item|task-list-item-checkbox)$/i;

function isSafeMarkdownImgSrc(url) {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  return isSafeImageDataUrl(trimmed, false);
}

function sanitizeRenderedHtml(rawHtml, sources = null) {
  const tpl = document.createElement('template');
  tpl.innerHTML = rawHtml;

  // Enforce strict tag allowlist to block svg/math/style/base/noscript/template/form/iframe mXSS vectors
  const nodes = Array.from(tpl.content.querySelectorAll('*'));
  for (const el of nodes) {
    if (!tpl.content.contains(el)) continue;
    const tag = el.tagName.toUpperCase();
    if (!SAFE_MD_TAGS.has(tag)) {
      el.remove();
      continue;
    }
    if (tag === 'INPUT') {
      if ((el.getAttribute('type') || '').toLowerCase() !== 'checkbox') {
        el.remove();
        continue;
      }
      el.setAttribute('type', 'checkbox');
      el.setAttribute('disabled', '');
    }

    Array.from(el.attributes).forEach((attr) => {
      const name = attr.name.toLowerCase();
      if (!SAFE_MD_ATTRS.has(name) || name.startsWith('on')) {
        el.removeAttribute(attr.name);
        return;
      }
      if (name === 'class') {
        const cleanClasses = attr.value
          .split(/\s+/)
          .filter((cls) => SAFE_MD_CLASS_RE.test(cls))
          .join(' ');
        if (cleanClasses) el.setAttribute('class', cleanClasses);
        else el.removeAttribute('class');
      } else if (name === 'href') {
        if (tag !== 'A' || !isSafeHref(attr.value)) el.setAttribute('href', '#');
      } else if (name === 'src') {
        if (tag !== 'IMG' || !isSafeMarkdownImgSrc(attr.value)) el.removeAttribute('src');
      }
    });

    if (tag === 'A') {
      const href = el.getAttribute('href') || '';
      if (href.startsWith('http://') || href.startsWith('https://')) {
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'noopener noreferrer');
      }
    }
  }

  if (sources && Array.isArray(sources.results) && sources.results.length) {
    const sourceMap = new Map(sources.results.map((s) => [String(s.index), s]));
    const walker = document.createTreeWalker(tpl.content, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) {
      const pTag = node.parentElement?.tagName;
      if (pTag === 'CODE' || pTag === 'PRE' || pTag === 'A') continue;
      if (/\[\d+\]/.test(node.nodeValue || '')) textNodes.push(node);
    }
    textNodes.forEach((txtNode) => {
      const val = txtNode.nodeValue || '';
      const frag = document.createDocumentFragment();
      let lastIdx = 0;
      const rx = /\[(\d+)\]/g;
      let m;
      while ((m = rx.exec(val)) !== null) {
        if (m.index > lastIdx) frag.appendChild(document.createTextNode(val.slice(lastIdx, m.index)));
        const src = sourceMap.get(m[1]);
        if (src && isSafeHref(src.url)) {
          const a = document.createElement('a');
          a.href = src.url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.className = 'inline-cite';
          a.title = src.title || src.domain || m[0];
          a.textContent = m[0];
          frag.appendChild(a);
        } else {
          frag.appendChild(document.createTextNode(m[0]));
        }
        lastIdx = rx.lastIndex;
      }
      if (lastIdx < val.length) frag.appendChild(document.createTextNode(val.slice(lastIdx)));
      txtNode.parentNode.replaceChild(frag, txtNode);
    });
  }

  return tpl.innerHTML;
}

function isSafeImageDataUrl(url, allowSvg = true) {
  if (typeof url !== 'string') return false;
  const m = url.trim().match(/^data:(image\/(?:png|jpeg|webp|gif|svg\+xml));base64,([A-Za-z0-9+/=]+)$/i);
  if (!m) return false;
  const mime = m[1].toLowerCase();
  if (mime === 'image/svg+xml') {
    if (!allowSvg) return false;
    try {
      const decoded = atob(m[2]);
      if (/<\s*(?:script|foreignobject|iframe|object|embed|style|animate|set|handler|listener|use|image|feimage)\b|\bon[a-z0-9_-]*\s*=|(?:javascript|vbscript):/i.test(decoded)) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
}

function extractProtectedMath(rawText) {
  const sentinel = Math.random().toString(36).slice(2, 10);
  const mathTokens = [];
  const stash = (expr, displayMode) => {
    const idx = mathTokens.length;
    mathTokens.push({ expr: expr.trim(), displayMode });
    return displayMode ? `\n\n\uE000TMATH_${sentinel}_${idx}\uE001\n\n` : `\uE000TMATH_${sentinel}_${idx}\uE001`;
  };

  // Protect fenced code blocks and inline code spans first so $vars or \frac inside code aren't touched
  const codeSegments = [];
  let text = String(rawText).replace(/```[\s\S]*?```|`[^`\n]+`/g, (m) => {
    const idx = codeSegments.length;
    codeSegments.push(m);
    return `\uE000TCODE_${sentinel}_${idx}\uE001`;
  });

  // Display math: $$...$$ and \[...\]
  text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) => stash(expr, true));
  text = text.replace(/\\\[([\s\S]+?)\\\]/g, (_, expr) => stash(expr, true));

  // Inline math: \(...\) and $...$ (avoid matching currency like $5 or $10 + $20)
  text = text.replace(/\\\(([\s\S]+?)\\\)/g, (_, expr) => stash(expr, false));
  text = text.replace(/(^|[^\\$])\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/g, (full, prefix, expr) => {
    // Skip currency ranges like "$5 or $10"
    if (/^\d[\d,.\s]*$/.test(expr.trim()) || /^\d+(?:[.,]\d+)?\s+[a-z]/i.test(expr.trim())) return full;
    return prefix + stash(expr, false);
  });

  // Restore protected code spans before marked parses Markdown
  const codeRe = new RegExp(`\\uE000TCODE_${sentinel}_(\\d+)\\uE001`, 'g');
  text = text.replace(codeRe, (_, idx) => codeSegments[Number(idx)] || '');
  return { text, mathTokens, sentinel };
}

function injectRenderedMath(html, mathTokens, sentinel) {
  if (!mathTokens.length) return html;
  const mathRe = new RegExp(`\\uE000TMATH_${sentinel}_(\\d+)\\uE001`, 'g');
  return html.replace(mathRe, (_, idxStr) => {
    const item = mathTokens[Number(idxStr)];
    if (!item) return '';
    if (window.katex && typeof window.katex.renderToString === 'function') {
      try {
        return window.katex.renderToString(item.expr, {
          displayMode: item.displayMode,
          throwOnError: false,
          strict: false
        });
      } catch (_) {}
    }
    return `<code>${escapeHtml(item.expr)}</code>`;
  });
}

function renderMarkdown(rawText, sources = null) {
  if (!rawText) return '<span class="cursor-blink"></span>';
  try {
    if (window.marked) {
      if (typeof window.marked.setOptions === 'function') {
        window.marked.setOptions({ gfm: true, breaks: true });
      }
      const { text, mathTokens, sentinel } = extractProtectedMath(rawText);
      const safeHtml = sanitizeRenderedHtml(window.marked.parse(text), sources);
      return injectRenderedMath(safeHtml, mathTokens, sentinel);
    }
  } catch (_) {}
  return `<p>${escapeHtml(rawText)}</p>`;
}

function renderSourcesHtml(sources) {
  if (!sources || !Array.isArray(sources.results) || !sources.results.length) return '';
  const chips = sources.results
    .map(
      (s) =>
        `<a href="${escapeHtml(isSafeHref(s.url) ? s.url : '#')}" target="_blank" rel="noopener noreferrer" class="source-chip" title="${escapeHtml(s.title)}">
          <span class="source-num">[${Number.isFinite(Number(s.index)) ? Number(s.index) : 0}]</span>
          <span class="source-label">${escapeHtml(s.domain || s.title)}</span>
        </a>`
    )
    .join('');

  return `
    <div class="sources-strip">
      <div class="sources-strip__head">
        <span class="inline-flex items-center gap-1.5">${UI_SVG.globe}<span>VERIFIED WEB SOURCES (${sources.results.length})</span></span>
        <span class="opacity-70 truncate max-w-[220px]">${escapeHtml(sources.query || '')}</span>
      </div>
      <div class="sources-grid">${chips}</div>
    </div>
  `;
}

function decorateCodeBlocks(container) {
  container.querySelectorAll('pre').forEach((pre) => {
    if (pre.closest('.code-block-wrap') || pre.closest('.pg-code-wrap')) return;
    const code = pre.querySelector('code');
    const match = code ? code.className.match(/language-([a-zA-Z0-9_-]+)/) : null;
    const lang = match ? match[1].toUpperCase() : 'CODE';
    const rawCode = code ? code.innerText : pre.innerText;
    const lineCount = rawCode.split('\n').length;

    const wrap = document.createElement('div');
    wrap.className = 'code-block-wrap';
    wrap.innerHTML = `
      <div class="code-block-head">
        <div><span class="code-lang-tag">${escapeHtml(lang)}</span><span class="code-lines-tag">${lineCount}L</span></div>
        <button type="button" class="code-copy-btn">COPY CODE</button>
      </div>
    `;
    const copyBtn = wrap.querySelector('.code-copy-btn');
    copyBtn.addEventListener('click', () => {
      navigator.clipboard.writeText(rawCode).then(() => {
        copyBtn.textContent = 'COPIED';
        copyBtn.style.background = '#FFB800';
        copyBtn.style.color = '#0B0C0D';
        setTimeout(() => {
          copyBtn.textContent = 'COPY CODE';
          copyBtn.style.background = '';
          copyBtn.style.color = '';
        }, 1800);
      });
    });
    pre.parentNode.insertBefore(wrap, pre);
    wrap.appendChild(pre);
  });

  container.querySelectorAll('table').forEach((table) => {
    if (table.closest('.table-scroll')) return;
    const wrap = document.createElement('div');
    wrap.className = 'table-scroll';
    table.parentNode.insertBefore(wrap, table);
    wrap.appendChild(table);
  });
}

function renderChatUI() {
  const welcomeHero = document.getElementById('chat-welcome');
  const list = document.getElementById('chat-message-list');
  if (!list) return;

  const convo = getActiveConversation();
  const msgs = convo.messages || [];

  if (!msgs.length) {
    if (welcomeHero) welcomeHero.style.display = 'block';
    list.innerHTML = '';
    return;
  }

  if (welcomeHero) welcomeHero.style.display = 'none';
  list.innerHTML = '';

  msgs.forEach((msg, idx) => {
    const row = document.createElement('div');
    const isLatest = idx === msgs.length - 1;

    if (msg.role === 'user') {
      row.className = 'msg-item msg-item--user';
      const attHtml = msg.attachments?.length
        ? `<div class="msg-attachments-row">${msg.attachments.map((a) => `<span class="msg-att-chip inline-flex items-center gap-1">${UI_SVG.clip}<span>${escapeHtml(a.name)}</span></span>`).join('')}</div>`
        : '';
      row.innerHTML = `
        ${attHtml}
        <div class="msg-bubble-user">
          <div class="msg-header"><span>YOU</span><span>${escapeHtml(msg.time || '')}</span></div>
          <div class="whitespace-pre-wrap">${escapeHtml(msg.content)}</div>
        </div>
      `;
    } else if (msg.isImage) {
      const safeImg = isSafeImageDataUrl(msg.imageUrl) ? msg.imageUrl : '';
      const dlExt = safeImg.startsWith('data:image/png') ? 'png'
        : safeImg.startsWith('data:image/jpeg') ? 'jpg'
          : safeImg.startsWith('data:image/webp') ? 'webp'
            : safeImg.startsWith('data:image/gif') ? 'gif' : 'svg';
      row.className = 'msg-item msg-item--assistant';
      row.innerHTML = `
        <div class="msg-bubble-assistant">
          <div class="msg-header">
            <span class="msg-tag-assistant"><span class="dot"></span>W-74 // VISUAL SYNTHESIS</span>
            <span>${escapeHtml(msg.time || '')}</span>
          </div>
          <div class="image-result-card">
            ${safeImg
              ? `<img src="${escapeHtml(safeImg)}" alt="${escapeHtml(msg.prompt || 'Render')}" class="image-result-img" onclick="openImageLightboxByIndex(${idx})" />
                 <div class="image-result-meta">
                   <span class="truncate mr-2">${escapeHtml(msg.prompt || '')}</span>
                   <a href="${escapeHtml(safeImg)}" download="tungston-${Date.now()}.${dlExt}" class="inline-flex items-center gap-1 border border-[#FFB800] px-2 py-0.5 bg-[#FFB800] text-[#0B0C0D] font-black text-[10px]">${UI_SVG.download}<span>SAVE</span></a>
                 </div>`
              : '<div class="text-xs text-[#FF3B30] font-bold">Blocked invalid or corrupted image data.</div>'}
          </div>
        </div>
      `;
    } else {
      row.className = 'msg-item msg-item--assistant';
      const sourcesHtml = renderSourcesHtml(msg.sources);
      const warnHtml = msg.searchWarn
        ? `<div class="form-info mb-2">[i] ${escapeHtml(msg.searchWarn)}</div>`
        : '';
      const actionsHtml =
        !msg.streaming && msg.content
          ? `<div class="msg-actions">
              <button type="button" class="msg-action-btn inline-flex items-center gap-1" onclick="copyAssistantMessage(${idx})">${UI_SVG.copy}<span>COPY</span></button>
              ${isLatest ? `<button type="button" class="msg-action-btn inline-flex items-center gap-1" onclick="regenerateLastMessage()">${UI_SVG.refresh}<span>REGENERATE</span></button>` : ''}
            </div>`
          : '';

      const bodyHtml = !msg.content && msg.streaming
        ? `<span class="stream-status-pill"><span class="stream-status-dot"></span><span>${escapeHtml(msg.statusLabel || 'Thinking...')}</span></span>`
        : renderMarkdown(msg.content, msg.sources) + (msg.streaming ? '<span class="cursor-blink"></span>' : '');

      row.innerHTML = `
        <div class="msg-bubble-assistant">
          <div class="msg-header">
            <span class="msg-tag-assistant"><span class="dot"></span>W-74 // TUNGSTON AI</span>
            <span>${escapeHtml((msg.model || currentChatModel).toUpperCase())}</span>
          </div>
          <div id="msg-sources-${idx}">${sourcesHtml}${warnHtml}</div>
          <div class="msg-body" id="msg-body-${idx}">${bodyHtml}</div>
          ${actionsHtml}
        </div>
      `;
    }
    list.appendChild(row);
  });

  decorateCodeBlocks(list);
  scrollChatBottom();
}

function copyAssistantMessage(idx) {
  const msg = getActiveConversation().messages[idx];
  if (!msg?.content) return;
  navigator.clipboard.writeText(msg.content).then(() => showToast('Response copied to clipboard'));
}

function regenerateLastMessage() {
  if (isChatStreaming) return;
  const convo = getActiveConversation();
  if (!convo.messages.length) return;
  if (convo.messages[convo.messages.length - 1].role === 'assistant') {
    convo.messages.pop();
  }
  const lastUser = [...convo.messages].reverse().find((m) => m.role === 'user');
  if (!lastUser) return;
  // Pop lastUser too so handleChatSubmit re-pushes and streams cleanly
  convo.messages.pop();
  submitChatPrompt(lastUser.content, lastUser.attachments || []);
}

function scrollChatBottom(force = false) {
  const el = document.getElementById('chat-scroll');
  if (!el) return;
  if (force || el.scrollHeight - el.scrollTop - el.clientHeight < 160) {
    el.scrollTop = el.scrollHeight;
  }
}

function toggleChatControls(streaming) {
  const sendBtn = document.getElementById('chat-btn-send');
  const stopBtn = document.getElementById('chat-btn-stop');
  if (sendBtn) sendBtn.style.display = streaming ? 'none' : 'inline-flex';
  if (stopBtn) stopBtn.style.display = streaming ? 'inline-flex' : 'none';
}

function stopChatGeneration() {
  if (chatAbortController) chatAbortController.abort();
}

function sendPromptSuggestion(text) {
  const textarea = document.getElementById('chat-input');
  if (textarea) {
    textarea.value = text;
    handleChatSubmit();
  }
}

function handleHomeChatSubmit(e) {
  if (e) e.preventDefault();
  const homeInp = document.getElementById('home-chat-input');
  const text = (homeInp?.value || '').trim();
  if (!text) {
    switchView('ai');
    return;
  }
  homeInp.value = '';
  launchHomePreset(text);
}

function triggerHomeFileUpload() {
  applyViewChange('ai');
  const inp = document.getElementById('chat-file-input');
  if (inp) inp.click();
}

function launchHomePreset(text) {
  applyViewChange('ai');
  const chatInp = document.getElementById('chat-input');
  if (chatInp) {
    chatInp.value = text;
    handleChatSubmit();
  }
}

async function handleChatSubmit(e) {
  if (e) e.preventDefault();
  if (isChatStreaming) return;
  const textarea = document.getElementById('chat-input');
  if (!textarea) return;
  const prompt = textarea.value.trim();
  if (!prompt) return;

  textarea.value = '';
  textarea.style.height = 'auto';

  const attachmentsToSend = [...stagedAttachments];
  stagedAttachments = [];
  renderStagedAttachments();

  // Check Image Mode or /image command
  if (imageComposerMode || prompt.toLowerCase().startsWith('/image')) {
    const imgPrompt = prompt.replace(/^\/image\s*/i, '').trim();
    if (!imgPrompt) {
      showToast('Provide a prompt after /image');
      return;
    }
    if (imageComposerMode) toggleImageComposerMode();
    await generateChatImage(imgPrompt);
    return;
  }

  await submitChatPrompt(prompt, attachmentsToSend);
}

async function generateChatImage(prompt) {
  const convo = getActiveConversation();
  const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (!convo.messages.length) convo.title = `IMG: ${prompt.slice(0, 26)}`;

  convo.messages.push({ role: 'user', content: `/image ${prompt}`, time: nowStr });
  const pendingIdx = convo.messages.length;
  convo.messages.push({ role: 'assistant', content: 'Synthesizing visual matrix...', time: nowStr, streaming: true });
  renderChatUI();
  toggleChatControls(true);

  try {
    const headers = { 'Content-Type': 'application/json' };
    const byokKey = localStorage.getItem(BYOK_KEY);
    if (byokKey) headers['x-byok-key'] = byokKey;

    const res = await fetch(IMAGE_API_ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify({ prompt })
    });
    const json = await res.json();
    if (!res.ok || !json.images?.length) throw new Error(json.error || 'Image synthesis failed');

    convo.messages[pendingIdx] = {
      role: 'assistant',
      isImage: true,
      imageUrl: json.images[0],
      prompt,
      time: nowStr
    };
    saveConversations();
    renderChatUI();
    showToast('Visual synthesized');
  } catch (err) {
    convo.messages[pendingIdx] = {
      role: 'assistant',
      content: `**[IMAGE ERROR]**: ${err?.message || 'Unable to generate image'}`,
      time: nowStr
    };
    saveConversations();
    renderChatUI();
  } finally {
    toggleChatControls(false);
  }
}

async function submitChatPrompt(prompt, attachments = []) {
  dismissRateLimitBanner();
  const now = new Date();
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const convo = getActiveConversation();

  if (!convo.messages.length) {
    convo.title = prompt.replace(/^\/search\s+/i, '').slice(0, 32) + (prompt.length > 32 ? '...' : '');
  }

  convo.messages.push({
    role: 'user',
    content: prompt,
    attachments: attachments.map((a) => ({ id: a.id, name: a.name, mimeType: a.mimeType, dataUrl: a.dataUrl, textContent: a.textContent })),
    time: timeStr
  });

  const isExplicitSearch = webSearchMode === 'on' || prompt.trim().toLowerCase().startsWith('/search');
  const initialStatus = isExplicitSearch
    ? 'Searching live web...'
    : webSearchMode === 'auto'
      ? 'Checking live web & thinking...'
      : 'Thinking...';

  const assistantIdx = convo.messages.length;
  convo.messages.push({
    role: 'assistant',
    content: '',
    model: currentChatModel,
    time: timeStr,
    streaming: true,
    statusLabel: initialStatus
  });

  renderChatUI();
  updateContextGauge();
  requestAnimationFrame(() => scrollChatBottom(true));

  isChatStreaming = true;
  toggleChatControls(true);
  chatAbortController = new AbortController();

  let rawStreamBuffer = '';
  let parsedSources = null;
  let parsedWarn = null;
  let cleanBodyText = '';
  let streamRenderTimer = null;

  const parseStreamBuffer = (buf) => {
    let working = buf;
    while (true) {
      const srcMatch = working.match(/^\[\[TUNGSTON_SOURCES\]\]([\s\S]*?)\[\[\/TUNGSTON_SOURCES\]\]\n?/);
      if (srcMatch) {
        try { parsedSources = JSON.parse(srcMatch[1]); } catch (_) {}
        working = working.slice(srcMatch[0].length);
        continue;
      }
      const warnMatch = working.match(/^\[\[TUNGSTON_WARN\]\]([\s\S]*?)\[\[\/TUNGSTON_WARN\]\]\n?/);
      if (warnMatch) {
        parsedWarn = warnMatch[1].trim();
        working = working.slice(warnMatch[0].length);
        continue;
      }
      break;
    }

    if (working.startsWith('[')) {
      const prefixes = ['[[TUNGSTON_SOURCES]]', '[[TUNGSTON_WARN]]'];
      if (prefixes.some((p) => p.startsWith(working))) return '';
      if (working.startsWith('[[TUNGSTON_SOURCES]]') || working.startsWith('[[TUNGSTON_WARN]]')) return '';
    }
    return working;
  };

  try {
    let projectContext = null;
    const activeProj = projects.find((p) => p.id === activeProjectId);
    if (activeProj?.files?.length) {
      projectContext =
        `=== PROJECT: [${activeProj.name}] ===\n` +
        activeProj.files.map((f) => `--- FILE: ${f.name} ---\n${f.content}`).join('\n\n');
    }

    const byokKey = localStorage.getItem(BYOK_KEY);
    const byokProvider = (localStorage.getItem(BYOK_PROVIDER_KEY) || 'groq').toLowerCase();
    const byokTavily = localStorage.getItem(BYOK_TAVILY_KEY);
    const openRouterVision = Boolean(byokKey && byokProvider === 'openrouter');

    const wireMessages = convo.messages.slice(0, -1).map((m) => {
      let content = m.content;
      const textAtts = (m.attachments || []).filter((a) => a.textContent);
      if (textAtts.length) {
        content += '\n\n' + textAtts.map((a) => `--- ATTACHED FILE: ${a.name} ---\n${a.textContent}`).join('\n\n');
      }
      const mediaAtts = (m.attachments || [])
        .filter((a) => a.mimeType?.startsWith('image/') || a.dataUrl)
        .map((a) => ({
          name: a.name,
          mimeType: a.mimeType,
          ...(openRouterVision && a.dataUrl ? { dataUrl: a.dataUrl } : {})
        }));
      return {
        role: m.role,
        content,
        attachments: mediaAtts
      };
    });

    const headers = { 'Content-Type': 'application/json' };
    if (currentAuthSession?.access_token) headers['Authorization'] = `Bearer ${currentAuthSession.access_token}`;
    if (byokKey) {
      headers['x-byok-key'] = byokKey;
      headers['x-byok-provider'] = byokProvider;
    }
    if (byokTavily) headers['x-tavily-key'] = byokTavily;

    const res = await fetch(CHAT_API_ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        messages: wireMessages,
        modelOverride: currentChatModel,
        projectContext,
        webSearch: webSearchMode
      }),
      signal: chatAbortController.signal
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      const errMsg = errJson.error || `Server error (${res.status})`;
      if (res.status === 429) showRateLimitBanner(errMsg);
      throw new Error(errMsg);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let renderedSourcesOnce = false;

    const flushStreamingBody = () => {
      streamRenderTimer = null;
      if (activeConversationId !== convo.id) return;
      if ((parsedSources || parsedWarn) && !renderedSourcesOnce) {
        renderedSourcesOnce = true;
        const srcContainer = document.getElementById(`msg-sources-${assistantIdx}`);
        if (srcContainer) {
          srcContainer.innerHTML =
            renderSourcesHtml(parsedSources) +
            (parsedWarn ? `<div class="form-info mb-2">[i] ${escapeHtml(parsedWarn)}</div>` : '');
        }
      }
      const bodyEl = document.getElementById(`msg-body-${assistantIdx}`);
      if (bodyEl && cleanBodyText) {
        bodyEl.innerHTML = renderMarkdown(cleanBodyText, parsedSources || convo.messages[assistantIdx].sources) + '<span class="cursor-blink"></span>';
        decorateCodeBlocks(bodyEl);
        scrollChatBottom();
      }
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      rawStreamBuffer += decoder.decode(value, { stream: true });
      cleanBodyText = parseStreamBuffer(rawStreamBuffer);

      convo.messages[assistantIdx].content = cleanBodyText;
      if (parsedSources) convo.messages[assistantIdx].sources = parsedSources;
      if (parsedWarn) convo.messages[assistantIdx].searchWarn = parsedWarn;

      if ((parsedSources || parsedWarn) && !renderedSourcesOnce) {
        flushStreamingBody();
      } else if (!streamRenderTimer) {
        streamRenderTimer = setTimeout(flushStreamingBody, 55);
      }
    }

    if (streamRenderTimer) {
      clearTimeout(streamRenderTimer);
      streamRenderTimer = null;
    }
    convo.messages[assistantIdx].streaming = false;
    delete convo.messages[assistantIdx].statusLabel;
    convo.updatedAt = Date.now();
    saveConversations();
    renderChatUI();
    updateContextGauge();
    requestAnimationFrame(() => scrollChatBottom(true));
  } catch (err) {
    if (streamRenderTimer) {
      clearTimeout(streamRenderTimer);
      streamRenderTimer = null;
    }
    convo.messages[assistantIdx].streaming = false;
    delete convo.messages[assistantIdx].statusLabel;
    convo.messages[assistantIdx].content =
      err.name === 'AbortError'
        ? (cleanBodyText || '') + '\n\n*[Generation halted]*'
        : `**[TRANSMISSION ERROR]**: ${err?.message || String(err)}`;
    saveConversations();
    renderChatUI();
    updateContextGauge();
  } finally {
    isChatStreaming = false;
    chatAbortController = null;
    toggleChatControls(false);
    scrollChatBottom(true);
  }
}

// Context Gauge Calculation
function updateContextGauge() {
  const convo = getActiveConversation();
  let totalChars = 1200;
  (convo.messages || []).forEach((m) => {
    totalChars += (m.content || '').length;
  });
  const activeProj = projects.find((p) => p.id === activeProjectId);
  if (activeProj) {
    (activeProj.files || []).forEach((f) => {
      totalChars += (f.content || '').length;
    });
  }

  const tokens = Math.round(totalChars / 3.8);
  const pct = Math.min(100, Math.max(1, Math.round((tokens / 128000) * 100)));
  const fmt = tokens >= 1000 ? `${(tokens / 1000).toFixed(1)}K` : String(tokens);

  ['context-gauge-fill', 'settings-gauge-fill'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.width = pct + '%';
  });
  const lbl = document.getElementById('context-gauge-label');
  if (lbl) lbl.textContent = `${fmt} / 128K`;
  const sLbl = document.getElementById('settings-gauge-label');
  if (sLbl) sLbl.textContent = `${fmt} / 128K TOKENS`;
}

// ============================================================
// 8. PROJECTS KNOWLEDGE WORKSPACES (NO BROWSER PROMPT/ALERT)
// ============================================================
function saveProjects() {
  try {
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
    if (activeProjectId) localStorage.setItem(ACTIVE_PROJ_KEY, activeProjectId);
    else localStorage.removeItem(ACTIVE_PROJ_KEY);
  } catch (_) {}
  updateActiveProjectBadge();
  renderProjectsModal();
  updateContextGauge();
}

function openProjectsModal() {
  playMechanicalClick(600);
  closeInlineSnippet();
  renderProjectsModal();
  document.getElementById('projects-modal')?.classList.add('open');
}

function closeProjectsModal() {
  document.getElementById('projects-modal')?.classList.remove('open');
}

function updateActiveProjectBadge() {
  const lbl = document.getElementById('active-project-label');
  const btn = document.getElementById('btn-project-context');
  const active = projects.find((p) => p.id === activeProjectId);
  if (lbl) lbl.textContent = active ? active.name.toUpperCase().slice(0, 10) : 'PROJECT';
  if (btn) btn.classList.toggle('active', Boolean(active));
}

const MAX_FILES_PER_PROJECT = 5;
const MAX_PROJECT_FILE_BYTES = 48 * 1024;
const MAX_TOTAL_PROJECT_BYTES = 64 * 1024;

function renderProjectsModal() {
  const countEl = document.getElementById('modal-proj-count');
  const activeNameEl = document.getElementById('modal-active-proj-name');
  const detachBtn = document.getElementById('btn-detach-project');
  const list = document.getElementById('projects-list-container');

  if (countEl) countEl.textContent = String(projects.length);
  const activeProj = projects.find((p) => p.id === activeProjectId);
  if (activeNameEl) {
    activeNameEl.textContent = activeProj ? `${activeProj.name.toUpperCase()} (${activeProj.files.length}/${MAX_FILES_PER_PROJECT} FILES)` : 'NONE (GENERAL MODE)';
  }
  if (detachBtn) detachBtn.style.display = activeProj ? 'inline-block' : 'none';
  if (!list) return;

  if (!projects.length) {
    list.innerHTML = '<div class="empty-box">No workspaces created yet. Create one above.</div>';
    return;
  }

  list.innerHTML = '';
  projects.forEach((proj) => {
    const isAct = proj.id === activeProjectId;
    const atLimit = proj.files.length >= MAX_FILES_PER_PROJECT;
    const totalKb = (proj.files.reduce((s, f) => s + (f.sizeBytes || 0), 0) / 1024).toFixed(1);
    const card = document.createElement('div');
    card.className = 'member-card space-y-2';
    const safeProjId = escapeHtml(proj.id);
    const filesHtml = proj.files.length
      ? proj.files
          .map(
            (f, idx) =>
              `<div class="flex items-center justify-between border border-current/20 px-2 py-1 text-[11px]">
                <span class="truncate mr-2 font-bold">${escapeHtml(f.name)} (${(f.sizeBytes / 1024).toFixed(1)}KB)</span>
                <button type="button" data-action="rm-file" data-idx="${idx}" class="text-[#FF3B30] font-black" title="Remove file">[X]</button>
              </div>`
          )
          .join('')
      : '<div class="text-[11px] opacity-65">No files attached (.md, .txt — max 5 files, 64KB total).</div>';

    card.innerHTML = `
      <div class="flex items-center justify-between gap-2 pb-1.5 border-b border-current/15">
        <div>
          <span class="font-black text-xs">${escapeHtml(proj.name)}</span>
          <span class="text-[10px] opacity-65 ml-1.5">(${proj.files.length}/${MAX_FILES_PER_PROJECT} · ${totalKb}/64KB)</span>
        </div>
        <div class="flex gap-1.5">
          <button type="button" data-action="select-proj" class="subbar-btn ${isAct ? 'subbar-btn--accent' : ''}">${isAct ? 'ACTIVE' : 'ENGAGE'}</button>
          <button type="button" data-action="del-proj" class="btn-danger-outline px-2 inline-flex items-center" title="Delete workspace">${UI_SVG.trash}</button>
        </div>
      </div>
      <div class="space-y-1">${filesHtml}</div>
      <div class="flex gap-1.5 pt-1">
        <input type="file" id="proj-upload-${safeProjId}" accept=".md,.txt,.json,.csv,.js,.ts,.py,text/markdown,text/plain" multiple class="hidden" />
        <button type="button" data-action="trigger-upload" class="subbar-btn" ${atLimit ? 'disabled style="opacity:0.45;cursor:not-allowed;" title="Max 5 files reached"' : ''}>+ UPLOAD .MD/.TXT</button>
        <button type="button" data-action="open-snippet" class="subbar-btn" ${atLimit ? 'disabled style="opacity:0.45;cursor:not-allowed;" title="Max 5 files reached"' : ''}>+ PASTE TEXT</button>
      </div>
    `;
    const fileInput = card.querySelector('input[type="file"]');
    fileInput?.addEventListener('change', () => handleProjectFileUpload(proj.id, fileInput));
    card.querySelector('[data-action="select-proj"]')?.addEventListener('click', () => selectProject(proj.id));
    card.querySelector('[data-action="del-proj"]')?.addEventListener('click', () => deleteProject(proj.id));
    card.querySelector('[data-action="trigger-upload"]')?.addEventListener('click', () => fileInput?.click());
    card.querySelector('[data-action="open-snippet"]')?.addEventListener('click', () => openInlineSnippet(proj.id));
    card.querySelectorAll('[data-action="rm-file"]').forEach((btn) => {
      btn.addEventListener('click', () => removeProjectFile(proj.id, Number(btn.dataset.idx)));
    });
    list.appendChild(card);
  });
}

function createProject() {
  const inp = document.getElementById('new-project-name-input');
  const name = inp?.value.trim();
  if (!name) return;
  projects.unshift({ id: 'proj-' + Date.now(), name, files: [], createdAt: Date.now() });
  inp.value = '';
  saveProjects();
  showToast(`Workspace created: ${name}`);
}

function selectProject(id) {
  activeProjectId = id;
  saveProjects();
  updateAuthUI();
  showToast('Project context engaged');
}

function detachActiveProject() {
  activeProjectId = null;
  saveProjects();
  showToast('Project context detached');
}

function deleteProject(id) {
  projects = projects.filter((p) => p.id !== id);
  if (activeProjectId === id) activeProjectId = null;
  saveProjects();
  showToast('Project removed');
}

async function handleProjectFileUpload(projId, inputEl) {
  const proj = projects.find((p) => p.id === projId);
  if (!proj || !inputEl.files?.length) return;

  const incoming = Array.from(inputEl.files);
  if (proj.files.length + incoming.length > MAX_FILES_PER_PROJECT) {
    showToast(`Maximum of ${MAX_FILES_PER_PROJECT} files allowed per project.`);
    inputEl.value = '';
    return;
  }

  let runningBytes = proj.files.reduce((sum, f) => sum + (f.sizeBytes || 0), 0);

  for (const file of incoming) {
    const isText = file.type.startsWith('text/') || /\.(md|txt|json|csv|js|ts|py)$/i.test(file.name);
    if (!isText) {
      showToast(`Unsupported file: ${file.name} (use .md or .txt)`);
      continue;
    }
    if (file.size > MAX_PROJECT_FILE_BYTES) {
      showToast(`${file.name} exceeds 48KB limit`);
      continue;
    }
    if (runningBytes + file.size > MAX_TOTAL_PROJECT_BYTES) {
      showToast(`Adding ${file.name} exceeds 64KB total project cap`);
      continue;
    }
    if (proj.files.length >= MAX_FILES_PER_PROJECT) break;
    try {
      const content = await file.text();
      runningBytes += file.size;
      proj.files.push({ name: file.name, content, sizeBytes: file.size });
      saveProjects();
      showToast(`Attached: ${file.name}`);
    } catch (_) {
      showToast(`Could not read ${file.name}`);
    }
  }
  inputEl.value = '';
}

function openInlineSnippet(projId) {
  snippetTargetProjectId = projId;
  const proj = projects.find((p) => p.id === projId);
  const nameEl = document.getElementById('snippet-target-proj-name');
  if (nameEl) nameEl.textContent = proj ? proj.name : '';
  const box = document.getElementById('inline-snippet-box');
  if (box) box.style.display = 'block';
  document.getElementById('snippet-title-input')?.focus();
}

function closeInlineSnippet() {
  snippetTargetProjectId = null;
  const box = document.getElementById('inline-snippet-box');
  if (box) box.style.display = 'none';
}

function saveInlineSnippet() {
  const proj = projects.find((p) => p.id === snippetTargetProjectId);
  const title = (document.getElementById('snippet-title-input')?.value || '').trim();
  const content = (document.getElementById('snippet-content-input')?.value || '').trim();
  if (!proj || !title || !content) {
    showToast('Enter both title and content');
    return;
  }
  if (proj.files.length >= MAX_FILES_PER_PROJECT) {
    showToast(`Maximum of ${MAX_FILES_PER_PROJECT} files allowed per project.`);
    return;
  }
  const sizeBytes = new TextEncoder().encode(content).length;
  const existingBytes = proj.files.reduce((sum, f) => sum + (f.sizeBytes || 0), 0);
  if (sizeBytes > MAX_PROJECT_FILE_BYTES || existingBytes + sizeBytes > MAX_TOTAL_PROJECT_BYTES) {
    showToast('Snippet exceeds 48KB file or 64KB project cap');
    return;
  }
  const cleanTitle = title.endsWith('.md') || title.endsWith('.txt') ? title : `${title}.md`;
  proj.files.push({ name: cleanTitle, content, sizeBytes });
  document.getElementById('snippet-title-input').value = '';
  document.getElementById('snippet-content-input').value = '';
  closeInlineSnippet();
  saveProjects();
  showToast(`Attached: ${cleanTitle}`);
}

function removeProjectFile(projId, idx) {
  const proj = projects.find((p) => p.id === projId);
  if (!proj) return;
  proj.files.splice(idx, 1);
  saveProjects();
}

// ============================================================
// 9. UNIFIED SETTINGS & TOOLS MODAL (BYOK + EXPORT + COMMANDS)
// ============================================================
function openSettingsModal(tab = 'keys') {
  playMechanicalClick(620);
  const modal = document.getElementById('settings-modal');
  const kInp = document.getElementById('byok-key-input');
  const pSel = document.getElementById('byok-provider-select');
  const tInp = document.getElementById('byok-tavily-input');

  if (kInp) kInp.value = localStorage.getItem(BYOK_KEY) || '';
  if (pSel) pSel.value = localStorage.getItem(BYOK_PROVIDER_KEY) || 'groq';
  if (tInp) tInp.value = localStorage.getItem(BYOK_TAVILY_KEY) || '';

  setSettingsTab(tab);
  updateContextGauge();
  modal?.classList.add('open');
}

function closeSettingsModal() {
  document.getElementById('settings-modal')?.classList.remove('open');
}

function setSettingsTab(tab) {
  ['keys', 'session', 'guide'].forEach((t) => {
    document.getElementById(`set-tab-${t}`)?.classList.toggle('active', t === tab);
    document.getElementById(`settings-pane-${t}`)?.classList.toggle('hidden', t !== tab);
  });
}

function saveByokKeys() {
  const key = (document.getElementById('byok-key-input')?.value || '').trim();
  const prov = document.getElementById('byok-provider-select')?.value || 'groq';
  const tavKey = (document.getElementById('byok-tavily-input')?.value || '').trim();

  if (key) {
    localStorage.setItem(BYOK_KEY, key);
    localStorage.setItem(BYOK_PROVIDER_KEY, prov);
  } else {
    localStorage.removeItem(BYOK_KEY);
    localStorage.removeItem(BYOK_PROVIDER_KEY);
  }

  if (tavKey) localStorage.setItem(BYOK_TAVILY_KEY, tavKey);
  else localStorage.removeItem(BYOK_TAVILY_KEY);

  updateByokStatusBadge();
  closeSettingsModal();
  showToast('API keys saved in browser localStorage');
}

function clearByokKeys() {
  localStorage.removeItem(BYOK_KEY);
  localStorage.removeItem(BYOK_PROVIDER_KEY);
  localStorage.removeItem(BYOK_TAVILY_KEY);
  const kInp = document.getElementById('byok-key-input');
  const tInp = document.getElementById('byok-tavily-input');
  if (kInp) kInp.value = '';
  if (tInp) tInp.value = '';
  updateByokStatusBadge();
  showToast('Reset to Tungston shared key pool');
}

function updateByokStatusBadge() {
  const badge = document.getElementById('byok-status-badge');
  const meta = document.getElementById('composer-status-meta');
  const hasLlm = Boolean(localStorage.getItem(BYOK_KEY));
  const hasTav = Boolean(localStorage.getItem(BYOK_TAVILY_KEY));

  if (badge) {
    badge.textContent = hasLlm ? 'BYOK ON' : 'SETTINGS';
    badge.style.color = hasLlm ? 'var(--filament)' : '';
  }
  if (meta) {
    meta.textContent = hasLlm
      ? `BYOK ACTIVE${hasTav ? ' + PERSONAL TAVILY' : ''}`
      : 'LIVE WEB SEARCH + FILE UPLOAD READY';
  }
}

function handleClearAllFromSettings() {
  const btn = document.getElementById('btn-settings-clear');
  if (!btn) return;
  if (btn.dataset.armed !== 'true') {
    btn.dataset.armed = 'true';
    btn.textContent = '[!] CLICK AGAIN TO PERMANENTLY PURGE ALL CHATS';
    clearTimeout(settingsClearTimer);
    settingsClearTimer = setTimeout(() => {
      btn.dataset.armed = 'false';
      btn.textContent = 'PURGE ALL CONVERSATION SESSIONS';
    }, 3000);
    return;
  }
  clearTimeout(settingsClearTimer);
  btn.dataset.armed = 'false';
  btn.textContent = 'PURGE ALL CONVERSATION SESSIONS';
  purgeAllChats();
  closeSettingsModal();
}

function exportChat() {
  const convo = getActiveConversation();
  if (!convo.messages?.length) {
    showToast('No messages in this session to export');
    return;
  }
  let md = `# TUNGSTON AI — ${convo.title}\nExported: ${new Date().toISOString()}\n\n---\n\n`;
  convo.messages.forEach((m) => {
    md += `### ${m.role.toUpperCase()}\n\n${m.content}\n\n`;
  });
  downloadFile(`tungston-chat-${Date.now()}.md`, md, 'text/markdown;charset=utf-8;');
  showToast('Active session exported (.md)');
}

function exportAllChats() {
  let md = `# TUNGSTON AI — COMPLETE ARCHIVE\nExported: ${new Date().toISOString()}\n\n---\n\n`;
  conversations.forEach((c) => {
    md += `## ${c.title}\n\n`;
    c.messages.forEach((m) => {
      md += `### ${m.role.toUpperCase()}\n\n${m.content}\n\n`;
    });
    md += '---\n\n';
  });
  downloadFile(`tungston-archive-${Date.now()}.md`, md, 'text/markdown;charset=utf-8;');
  showToast('Full archive exported (.md)');
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function openImageLightboxByIndex(idx) {
  const msg = getActiveConversation().messages?.[idx];
  if (msg?.imageUrl) openImageLightbox(msg.imageUrl);
}

function openImageLightbox(url) {
  if (!isSafeImageDataUrl(url)) {
    showToast('Blocked unsafe image source');
    return;
  }
  const modal = document.getElementById('image-lightbox-modal');
  const img = document.getElementById('lightbox-img');
  const dl = document.getElementById('lightbox-download');
  if (img) img.src = url;
  if (dl) dl.href = url;
  modal?.classList.add('open');
}

function closeImageLightbox() {
  document.getElementById('image-lightbox-modal')?.classList.remove('open');
}

// ============================================================
// 10. HTML APP PLAYGROUND STUDIO
// ============================================================
const PLAYGROUND_API = `${API_BASE}/api/playground/generate`;

const BLANK_CANVAS_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Tungston Playground — Blank Canvas</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: #141518;
      color: #EEEEE6;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .canvas-card {
      max-width: 440px;
      width: 100%;
      border: 2px solid #3D4249;
      background: #1A1C1F;
      padding: 28px 24px;
      text-align: center;
      box-shadow: 5px 5px 0 #000;
    }
    .tag {
      display: inline-block;
      background: #FFB800;
      color: #0B0C0D;
      font-weight: 900;
      font-size: 11px;
      letter-spacing: 0.08em;
      padding: 3px 9px;
      margin-bottom: 14px;
    }
    h1 { font-size: 18px; margin: 0 0 8px; letter-spacing: 0.02em; }
    p { font-size: 12px; line-height: 1.6; color: #9A9B94; margin: 0; }
  </style>
</head>
<body>
  <div class="canvas-card">
    <span class="tag">W-74 // FRESH CANVAS</span>
    <h1>BLANK WORKSPACE READY</h1>
    <p>Describe any app, calculator, dashboard, or game in the prompt box — or pick a Blueprint — and click <strong>BUILD APP</strong>.</p>
  </div>
</body>
</html>`;

const BLUEPRINTS = [
  { icon: '01', title: 'Pomodoro & Task Board', desc: 'Timer intervals & localStorage task queue', prompt: 'Create a brutalist Pomodoro Timer with sound alert and localStorage task tracker.' },
  { icon: '02', title: 'Invoice & Tax Builder', desc: 'Line items, subtotal/tax & print layout', prompt: 'Build an interactive client invoice generator with tax calculations and Print-to-PDF layout.' },
  { icon: '03', title: 'Kanban Drag & Drop', desc: '3-column interactive task workflow', prompt: 'Create a 3-column Kanban board (To Do, Doing, Done) with drag and drop and localStorage saving.' },
  { icon: '04', title: 'WCAG Contrast Tester', desc: 'Palette contrast checker against AAA', prompt: 'Build a WCAG AA/AAA foreground-background color contrast calculator with live UI preview.' },
  { icon: '05', title: 'Markdown Scratchpad', desc: 'Live preview, word count & export', prompt: 'Create a clean split-screen Markdown editor with live HTML preview and export.' },
  { icon: '06', title: 'Retro Canvas Game', desc: 'Keyboard arcade game + score saving', prompt: 'Build an interactive HTML5 canvas arcade game with Web Audio sound effects and high score tracker.' }
];

let currentHtml = '';
let isPlaygroundGenerating = false;
let playgroundGenerationMode = 'fresh';
let playgroundDeskTab = 'studio';
let playgroundMobileTab = 'builder';
let playgroundVersion = 0;
let playgroundHistory = [];

function initBlueprints() {
  const c = document.getElementById('blueprints-container');
  if (!c || c.children.length) return;
  BLUEPRINTS.forEach((b) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bp-card';
    btn.innerHTML = `<div class="font-bold text-xs"><span class="bg-[#0B0C0D] text-[#FFB800] px-1 mr-1">${escapeHtml(b.icon)}</span> ${escapeHtml(b.title)}</div><div class="text-[11px] opacity-70 mt-1">${escapeHtml(b.desc)}</div>`;
    btn.onclick = () => {
      const inp = document.getElementById('prompt-input');
      if (inp) inp.value = b.prompt;
      setPlaygroundMode('fresh');
      updatePromptUIState();
      handlePlaygroundGenerate(b.prompt);
    };
    c.appendChild(btn);
  });
}

function setPlaygroundMode(mode, silent = false) {
  playgroundGenerationMode = mode;
  if (!silent) playMechanicalClick(520);
  document.getElementById('mode-btn-refine')?.classList.toggle('active', mode === 'refine');
  document.getElementById('mode-btn-fresh')?.classList.toggle('active', mode === 'fresh');
  if (!silent && mode === 'fresh' && currentHtml) {
    currentHtml = '';
    renderIframe('');
    showToast('Fresh blank canvas ready');
  }
}

function updatePromptUIState() {
  const inp = document.getElementById('prompt-input');
  const cnt = document.getElementById('char-count');
  if (inp && cnt) cnt.textContent = `${inp.value.length} / 4000`;
}

function setDeskTab(tab) {
  playgroundDeskTab = tab;
  playMechanicalClick(600);
  ['studio', 'preview', 'code'].forEach((t) => {
    document.getElementById(`btn-tab-${t}`)?.classList.toggle('active', t === tab);
  });

  const left = document.getElementById('left-pane');
  const right = document.getElementById('right-pane');
  const split = document.getElementById('drag-splitter');
  const prev = document.getElementById('preview-wrapper');
  const code = document.getElementById('code-wrapper');

  right?.classList.remove('hidden');

  if (tab === 'studio') {
    left?.classList.remove('hidden');
    split?.classList.remove('hidden');
    prev?.classList.remove('hidden');
    code?.classList.add('hidden');
  } else if (tab === 'preview') {
    left?.classList.add('hidden');
    split?.classList.add('hidden');
    prev?.classList.remove('hidden');
    code?.classList.add('hidden');
  } else if (tab === 'code') {
    left?.classList.add('hidden');
    split?.classList.add('hidden');
    prev?.classList.add('hidden');
    code?.classList.remove('hidden');
  }
}

function setMobilePlaygroundTab(tab) {
  playgroundMobileTab = tab;
  playMechanicalClick(560);
  ['builder', 'preview', 'code'].forEach((t) => {
    document.getElementById(`mob-tab-${t}`)?.classList.toggle('active', t === tab);
  });
  if (window.innerWidth >= 1024) return;

  const left = document.getElementById('left-pane');
  const right = document.getElementById('right-pane');
  const prev = document.getElementById('preview-wrapper');
  const code = document.getElementById('code-wrapper');

  if (tab === 'builder') {
    left?.classList.remove('hidden');
    right?.classList.add('hidden');
  } else if (tab === 'preview') {
    left?.classList.add('hidden');
    right?.classList.remove('hidden');
    prev?.classList.remove('hidden');
    code?.classList.add('hidden');
  } else {
    left?.classList.add('hidden');
    right?.classList.remove('hidden');
    prev?.classList.add('hidden');
    code?.classList.remove('hidden');
  }
}

function toggleFocusMode() {
  const on = document.body.classList.toggle('canvas-focus-mode');
  playMechanicalClick(on ? 800 : 500);
}

function switchLeftTab(tab) {
  document.getElementById('left-tab-blueprints')?.classList.toggle('active', tab === 'blueprints');
  document.getElementById('left-tab-revisions')?.classList.toggle('active', tab === 'revisions');
  document.getElementById('blueprints-pane')?.classList.toggle('hidden', tab !== 'blueprints');
  document.getElementById('revisions-pane')?.classList.toggle('hidden', tab !== 'revisions');
}

function initSplitterDrag() {
  const splitter = document.getElementById('drag-splitter');
  const ws = document.getElementById('workspace-container');
  const leftPane = document.getElementById('left-pane');
  if (!splitter || !ws || !leftPane) return;

  let dragging = false;
  const apply = (clientX) => {
    if (window.innerWidth < 1024) return;
    const rect = ws.getBoundingClientRect();
    const pct = Math.min(72, Math.max(22, ((clientX - rect.left) / rect.width) * 100));
    leftPane.style.width = `${pct.toFixed(1)}%`;
  };

  splitter.addEventListener('mousedown', () => {
    dragging = true;
    document.body.classList.add('resizing');
  });
  splitter.addEventListener('touchstart', () => {
    dragging = true;
    document.body.classList.add('resizing');
  }, { passive: true });
  window.addEventListener('mousemove', (e) => dragging && apply(e.clientX));
  window.addEventListener('touchmove', (e) => {
    if (dragging && e.touches?.[0]) apply(e.touches[0].clientX);
  }, { passive: true });
  window.addEventListener('mouseup', () => {
    if (dragging) { dragging = false; document.body.classList.remove('resizing'); }
  });
  window.addEventListener('touchend', () => {
    if (dragging) { dragging = false; document.body.classList.remove('resizing'); }
  });
}

function stripHtmlFences(raw) {
  let out = String(raw || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenceStart = out.match(/^```(?:html|htm)?\s*\n?/i);
  if (fenceStart) out = out.slice(fenceStart[0].length);
  out = out.replace(/\n?```\s*$/i, '').trim();
  const docIdx = out.search(/<!DOCTYPE\s+html|<html[\s>]/i);
  if (docIdx > 0) out = out.slice(docIdx);
  const closeIdx = out.toLowerCase().lastIndexOf('</html>');
  if (closeIdx !== -1) out = out.slice(0, closeIdx + 7);
  return out.trim();
}

function updateCodeDisplayOnly(html) {
  const code = document.getElementById('code-display');
  if (code) code.textContent = html;
  const bytes = new TextEncoder().encode(html).length;
  const len = document.getElementById('code-length-display');
  if (len) len.textContent = `${bytes} bytes`;
  const pgBytes = document.getElementById('pg-stream-bytes');
  if (pgBytes) pgBytes.textContent = `${bytes} bytes streamed`;
}

const PREVIEW_DB_PREFIX = 'tungston:preview_db:';

const TUNGSTON_PREVIEW_SHIM = `<script>(function(){var p=new Map(),s=0;window.addEventListener('message',function(e){var m=e&&e.data;if(!m||m.__tungston_db_res!==true)return;var entry=p.get(m.reqId);if(!entry)return;p.delete(m.reqId);clearTimeout(entry.t);if(m.ok)entry.res(m.result);else entry.rej(new Error(m.error||'Tungston DB error'));});function callHost(action,col,data,opts){return new Promise(function(resolve,reject){if(typeof col!=='string'||!col.trim()){reject(new Error('Collection name must be a non-empty string.'));return;}var cleanCol=col.trim();var payloadData=undefined;if(action==='save'){if(data===undefined){reject(new Error('Tungston.save requires data to save.'));return;}try{payloadData=data===null?null:JSON.parse(JSON.stringify(data));}catch(err){reject(new Error('Data must be JSON-serializable.'));return;}}if(!window.parent||window.parent===window){reject(new Error('Tungston host unavailable.'));return;}var reqId='tdb_'+(++s)+'_'+Math.random().toString(36).slice(2,7);var t=setTimeout(function(){if(p.has(reqId)){p.delete(reqId);reject(new Error('Tungston DB request timed out.'));}},15000);p.set(reqId,{res:resolve,rej:reject,t:t});window.parent.postMessage({__tungston_db:true,reqId:reqId,action:action,collection:cleanCol,data:payloadData,options:opts||null},'*');});}window.Tungston={save:function(collection,data){return callHost('save',collection,data);},load:function(collection,options){return callHost('load',collection,undefined,options);}};})();<\/script>`;

function injectPreviewTungstonShim(htmlCode) {
  const html = String(htmlCode || '');
  if (/<head\b[^>]*>/i.test(html)) {
    return html.replace(/<head\b[^>]*>/i, (m) => m + TUNGSTON_PREVIEW_SHIM);
  }
  if (/<html\b[^>]*>/i.test(html)) {
    return html.replace(/<html\b[^>]*>/i, (m) => m + TUNGSTON_PREVIEW_SHIM);
  }
  if (/<!doctype\b[^>]*>/i.test(html)) {
    return html.replace(/<!doctype\b[^>]*>/i, (m) => m + TUNGSTON_PREVIEW_SHIM);
  }
  return TUNGSTON_PREVIEW_SHIM + html;
}

window.addEventListener('message', (ev) => {
  const previewFrame = document.getElementById('preview-iframe');
  if (!previewFrame || ev.source !== previewFrame.contentWindow) return;
  const msg = ev.data;
  if (!msg || msg.__tungston_db !== true || !msg.reqId) return;

  const reply = (ok, result, error) => {
    try {
      previewFrame.contentWindow.postMessage(
        { __tungston_db_res: true, reqId: msg.reqId, ok, result, error },
        '*'
      );
    } catch (_) {}
  };

  try {
    const col = typeof msg.collection === 'string' ? msg.collection.trim() : '';
    if (!/^[a-zA-Z0-9 _.-]{1,64}$/.test(col)) {
      return reply(false, null, 'Invalid collection name.');
    }
    const storageKey = `${PREVIEW_DB_PREFIX}${col}`;
    let list = [];
    try {
      const parsed = JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (Array.isArray(parsed)) list = parsed;
    } catch (_) {}

    if (msg.action === 'save') {
      const rawJson = JSON.stringify(msg.data ?? null);
      if (!rawJson || rawJson.length > 16384) {
        return reply(false, null, 'Record payload too large (16 KB max).');
      }
      const rec = {
        id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        collection: col,
        data: msg.data,
        created_at: Date.now()
      };
      list.unshift(rec);
      try {
        localStorage.setItem(storageKey, JSON.stringify(list.slice(0, 500)));
      } catch (_) {}
      return reply(true, rec);
    }

    if (msg.action === 'load') {
      const order = msg.options?.order === 'asc' ? 'asc' : 'desc';
      const limit = Math.min(Math.max(Number(msg.options?.limit) || 200, 1), 500);
      const out = (order === 'asc' ? [...list].reverse() : list).slice(0, limit);
      return reply(true, out);
    }

    return reply(false, null, 'Unsupported Tungston DB action.');
  } catch (err) {
    return reply(false, null, err?.message || 'Preview database error.');
  }
});

let lastRenderedIframeHtml = null;

function renderIframe(html) {
  const hasAppHtml = Boolean(html && html.trim());
  const effectiveHtml = hasAppHtml ? html : BLANK_CANVAS_HTML;
  const iframe = document.getElementById('preview-iframe');
  if (iframe && effectiveHtml !== lastRenderedIframeHtml) {
    lastRenderedIframeHtml = effectiveHtml;
    const fresh = iframe.cloneNode(false);
    fresh.srcdoc = hasAppHtml ? injectPreviewTungstonShim(effectiveHtml) : effectiveHtml;
    iframe.replaceWith(fresh);
  }
  updateCodeDisplayOnly(hasAppHtml ? html : '<!-- Blank canvas: describe an app to generate standalone HTML5 -->');
}

async function handlePlaygroundGenerate(explicitPrompt = null) {
  if (isPlaygroundGenerating) return;
  const inp = document.getElementById('prompt-input');
  const prompt = (explicitPrompt || inp?.value || '').trim();
  if (!prompt) {
    showToast('Describe what app to build first');
    return;
  }

  isPlaygroundGenerating = true;
  const btn = document.getElementById('generate-btn');
  const overlay = document.getElementById('pg-build-overlay');
  if (btn) { btn.disabled = true; btn.textContent = 'BUILDING APP...'; }
  overlay?.classList.remove('hidden');

  if (window.innerWidth < 1024) setMobilePlaygroundTab('preview');

  let accumulated = '';
  const isRefine = playgroundGenerationMode === 'refine' && Boolean(currentHtml && currentHtml.trim());

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (currentAuthSession?.access_token) headers['Authorization'] = `Bearer ${currentAuthSession.access_token}`;
    const byokKey = localStorage.getItem(BYOK_KEY);
    const byokProvider = (localStorage.getItem(BYOK_PROVIDER_KEY) || 'groq').toLowerCase();
    if (byokKey) {
      headers['x-byok-key'] = byokKey;
      headers['x-byok-provider'] = byokProvider;
    }

    const res = await fetch(PLAYGROUND_API, {
      method: 'POST',
      headers,
      body: JSON.stringify({ prompt, existingHtml: isRefine ? currentHtml : null })
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Build failed (${res.status})`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      accumulated += decoder.decode(value, { stream: true });
      updateCodeDisplayOnly(accumulated);
    }

    const cleanedHtml = stripHtmlFences(accumulated);
    if (cleanedHtml && (cleanedHtml.toLowerCase().includes('<html') || cleanedHtml.toLowerCase().includes('<!doctype'))) {
      currentHtml = cleanedHtml;
      renderIframe(currentHtml);
      playgroundVersion++;
      playgroundHistory.unshift({ version: playgroundVersion, prompt, html: currentHtml, mode: playgroundGenerationMode });
      renderRevisionsList();
      showToast(`App v${playgroundVersion} built cleanly`);
    } else if (accumulated.trim()) {
      showToast('Build returned incomplete HTML; previous preview preserved');
    }
  } catch (err) {
    showToast(err?.message || 'App build failed');
  } finally {
    isPlaygroundGenerating = false;
    overlay?.classList.add('hidden');
    if (btn) { btn.disabled = false; btn.innerHTML = `${UI_SVG.bolt}<span>BUILD APP</span>`; }
  }
}

function renderRevisionsList() {
  const c = document.getElementById('revisions-container');
  const b = document.getElementById('revision-count-badge');
  if (b) b.textContent = `(${playgroundHistory.length})`;
  if (!c) return;
  if (!playgroundHistory.length) {
    c.innerHTML = '<div class="empty-box">No builds generated yet.</div>';
    return;
  }
  c.innerHTML = playgroundHistory
    .map(
      (r, idx) =>
        `<div class="bp-card space-y-1.5">
          <div class="flex justify-between text-[10px] font-bold"><span>v${escapeHtml(r.version)}</span><span>${escapeHtml(String(r.mode || '').toUpperCase())}</span></div>
          <div class="text-xs truncate">${escapeHtml(r.prompt)}</div>
          <div class="flex gap-1.5 pt-0.5">
            <button type="button" onclick="restoreRevisionSnapshot(${idx})" class="subbar-btn subbar-btn--accent text-[10px]">RESTORE</button>
            <button type="button" onclick="editRevisionPrompt(${idx})" class="subbar-btn text-[10px]">EDIT PROMPT</button>
          </div>
        </div>`
    )
    .join('');
}

function editRevisionPrompt(idx) {
  const r = playgroundHistory[idx];
  const inp = document.getElementById('prompt-input');
  if (!r || !inp) return;
  inp.value = r.prompt;
  updatePromptUIState();
  inp.focus();
}

function restoreRevisionSnapshot(idx) {
  const r = playgroundHistory[idx];
  if (!r) return;
  currentHtml = r.html;
  renderIframe(currentHtml);
  showToast(`Restored v${r.version}`);
}

function copyPlaygroundHtml() {
  if (!currentHtml) {
    showToast('Build an app first to copy its HTML');
    return;
  }
  navigator.clipboard.writeText(currentHtml).then(() => showToast('HTML copied to clipboard'));
}

function exportPlaygroundHtml() {
  if (!currentHtml) {
    showToast('Build an app first to export');
    return;
  }
  downloadFile(`tungston-app-${Date.now()}.html`, currentHtml, 'text/html;charset=utf-8;');
  showToast('Exported standalone HTML5 file');
}

// ============================================================
// 11. EVENT LISTENERS & BOOTSTRAP
// ============================================================
window.addEventListener('click', (e) => {
  ['auth-modal', 'projects-modal', 'settings-modal', 'image-lightbox-modal', 'publish-modal', 'drop-modal'].forEach((id) => {
    const el = document.getElementById(id);
    if (el && e.target === el) el.classList.remove('open');
  });
  if (!document.getElementById('drop-modal')?.classList.contains('open')) stopDropCountdown();
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (document.body.classList.contains('canvas-focus-mode')) toggleFocusMode();
    ['auth-modal', 'projects-modal', 'settings-modal', 'image-lightbox-modal', 'publish-modal', 'drop-modal'].forEach((id) => {
      document.getElementById(id)?.classList.remove('open');
    });
    stopDropCountdown();
  }
});

window.addEventListener('resize', () => {
  if (window.innerWidth >= 1024) {
    setDeskTab(playgroundDeskTab);
  } else {
    setMobilePlaygroundTab(playgroundMobileTab);
  }
});

const chatInputEl = document.getElementById('chat-input');
if (chatInputEl) {
  chatInputEl.addEventListener('input', function () {
    this.style.height = 'auto';
    this.style.height = Math.min(this.scrollHeight, 160) + 'px';
  });
  chatInputEl.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleChatSubmit();
    }
  });
}

window.addEventListener('DOMContentLoaded', () => {
  updateThemeIcon();
  initSupabaseAuth();
  initBlueprints();
  initSplitterDrag();

  setChatModel(currentChatModel);
  updateWebSearchUI();
  renderThreadsList();
  updateSidebarBadge();
  updateActiveProjectBadge();
  updateByokStatusBadge();
  updateContextGauge();
  renderChatUI();
  renderIframe(currentHtml);
  initInitialRoute();
});
function openPublishModal(data) {
  const modal = document.getElementById('publish-modal');
  const pubInp = document.getElementById('publish-public-url');
  const pubOpen = document.getElementById('publish-public-open');
  const admInp = document.getElementById('publish-admin-url');
  const admOpen = document.getElementById('publish-admin-open');

  const publicUrl = data?.url || '';
  const adminUrl = data?.adminUrl || (publicUrl ? `${publicUrl}/admin` : '');

  if (pubInp) pubInp.value = publicUrl;
  if (pubOpen && publicUrl) pubOpen.href = publicUrl;
  if (admInp) admInp.value = adminUrl;
  if (admOpen && adminUrl) admOpen.href = adminUrl;
  modal?.classList.add('open');
}

function closePublishModal() {
  document.getElementById('publish-modal')?.classList.remove('open');
}

function copyPublishField(inputId, toastMsg) {
  const inp = document.getElementById(inputId);
  if (!inp?.value) return;
  navigator.clipboard.writeText(inp.value).then(() => showToast(toastMsg || 'Copied to clipboard')).catch(() => {});
}

async function sharePlaygroundHtml() {
  const btn = document.getElementById('share-app-btn');
  const codeEl = document.getElementById('code-display');

  const html =
    (currentHtml && currentHtml.trim()) ||
    (codeEl && codeEl.textContent && !codeEl.textContent.startsWith('<!-- Blank canvas') && codeEl.textContent.trim()) ||
    '';

  if (!html || html.length < 20) {
    if (typeof showToast === 'function') showToast('Build an app in the Playground first.');
    return;
  }

  const prevLabel = btn ? btn.textContent : 'SHARE LINK';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'SHARING...';
  }

  try {
    const promptInput = document.getElementById('prompt-input');
    const title = (promptInput && promptInput.value ? promptInput.value.trim().slice(0, 60) : '') || 'Tungston App';
    const headers = { 'Content-Type': 'application/json' };
    if (currentAuthSession?.access_token) headers['Authorization'] = `Bearer ${currentAuthSession.access_token}`;

    const res = await fetch('/api/publish', {
      method: 'POST',
      headers,
      body: JSON.stringify({ html, title }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) {
      throw new Error(data.error || 'Could not publish link.');
    }

    if (data.id && data.adminKey) {
      try { localStorage.setItem(`tungston:app_admin:${data.id}`, data.adminKey); } catch (_) {}
    }

    try {
      await navigator.clipboard.writeText(data.url);
    } catch (_) {}

    openPublishModal(data);

    if (typeof showToast === 'function') {
      showToast(`Link copied: ${data.url}`);
    }
    if (btn) btn.textContent = 'COPIED!';
    setTimeout(() => {
      if (btn) btn.textContent = prevLabel;
    }, 2500);
  } catch (err) {
    if (typeof showToast === 'function') {
      showToast(err?.message || 'Failed to create share link.');
    }
    if (btn) btn.textContent = prevLabel;
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ============================================================
// 12. TUNGSTON DROP (3-HOUR EPHEMERAL WEBSITE SLOTS)
// ============================================================
let dropPoolCache = [];
let dropSimulatorMode = false;
let dropRequiresAuth = false;
let dropAuthenticated = false;
let dropCountdownTimer = null;

function formatRemainingHms(ms) {
  const totalSec = Math.max(0, Math.floor(Number(ms || 0) / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function stopDropCountdown() {
  if (dropCountdownTimer) {
    clearInterval(dropCountdownTimer);
    dropCountdownTimer = null;
  }
}

function startDropCountdown() {
  stopDropCountdown();
  dropCountdownTimer = setInterval(() => {
    if (!document.getElementById('drop-modal')?.classList.contains('open')) {
      stopDropCountdown();
      return;
    }
    const now = Date.now();
    let expiredAny = false;
    dropPoolCache.forEach((s) => {
      if (s.status === 'active' && s.expires_at && s.expires_at <= now) expiredAny = true;
    });
    if (expiredAny) {
      fetchDropSlots();
    } else {
      renderDropSlots();
    }
  }, 1000);
}

function buildDropAuthHeaders(json = true) {
  const headers = {};
  if (json) headers['Content-Type'] = 'application/json';
  if (currentAuthSession?.access_token) headers['Authorization'] = `Bearer ${currentAuthSession.access_token}`;
  return headers;
}

function renderDropSlots() {
  const box = document.getElementById('drop-slots-container');
  const summary = document.getElementById('drop-pool-summary');
  const simAllBtn = document.getElementById('drop-sim-expire-all');
  const authBanner = document.getElementById('drop-auth-notice');
  if (simAllBtn) simAllBtn.classList.toggle('hidden', !dropSimulatorMode);
  if (authBanner) authBanner.classList.toggle('hidden', !(dropRequiresAuth && !dropAuthenticated));

  const freeCount = dropPoolCache.filter((s) => s.status !== 'active').length;
  if (summary) summary.textContent = `${freeCount} / ${dropPoolCache.length} BLANK & READY`;
  if (!box) return;

  if (!dropPoolCache.length) {
    box.innerHTML = '<div class="empty-box text-xs">No slots registered.</div>';
    return;
  }

  const now = Date.now();
  box.innerHTML = dropPoolCache
    .map((slot) => {
      const remMs = slot.status === 'active' && slot.expires_at ? Math.max(0, slot.expires_at - now) : 0;
      const isActive = slot.status === 'active' && remMs > 0;
      const safeUrl = /^https?:\/\//i.test(String(slot.url || '')) ? slot.url : '#';
      const badgeCls = isActive
        ? 'bg-[#FFB800] text-[#0B0C0D]'
        : 'bg-[#16A34A] text-white';
      const statusText = isActive ? `LIVE · ${formatRemainingHms(remMs)} LEFT` : 'BLANK · READY';
      const titleText = isActive ? (slot.app_title || 'Deployed App') : 'Empty blank website awaiting drop';
      const canWipe = slot.owned_by_me || dropSimulatorMode;

      return `<div class="bp-card flex flex-col gap-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="px-1.5 py-0.5 text-[10px] font-black ${badgeCls}">${statusText}</span>
            <span class="text-xs font-bold truncate">${escapeHtml(slot.label)}</span>
          </div>
          <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="subbar-btn subbar-btn--accent text-[10px]">OPEN SITE ↗</a>
        </div>
        <div class="text-[11px] opacity-80 truncate">${escapeHtml(titleText)} — <span class="opacity-70">${escapeHtml(safeUrl)}</span></div>
        ${
          isActive && (canWipe || dropSimulatorMode)
            ? `<div class="flex flex-wrap gap-1.5 pt-0.5">
                ${canWipe ? `<button type="button" class="subbar-btn text-[10px]" data-drop-action="release" data-slot-id="${escapeHtml(slot.slot_id)}">WIPE BACK TO BLANK</button>` : ''}
                ${
                  dropSimulatorMode
                    ? `<button type="button" class="subbar-btn text-[10px]" data-drop-action="expire" data-slot-id="${escapeHtml(slot.slot_id)}">TEST: EXPIRE 3H NOW</button>`
                    : ''
                }
              </div>`
            : ''
        }
      </div>`;
    })
    .join('');

  box.querySelectorAll('[data-drop-action="release"]').forEach((el) => {
    el.addEventListener('click', () => releaseDropSlot(el.dataset.slotId));
  });
  box.querySelectorAll('[data-drop-action="expire"]').forEach((el) => {
    el.addEventListener('click', () => simulateDropExpiry(el.dataset.slotId));
  });
}

async function fetchDropSlots() {
  try {
    const res = await fetch('/api/drop/slots', {
      headers: buildDropAuthHeaders(false),
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not load slot pool.');
    dropPoolCache = Array.isArray(data.slots) ? data.slots : [];
    dropSimulatorMode = Boolean(data.simulator);
    dropRequiresAuth = Boolean(data.requiresAuth);
    dropAuthenticated = Boolean(data.authenticated);
    renderDropSlots();
  } catch (err) {
    const box = document.getElementById('drop-slots-container');
    if (box) box.innerHTML = `<div class="empty-box text-xs">${escapeHtml(err?.message || 'Pool unavailable')}</div>`;
  }
}

function openDropModal() {
  const modal = document.getElementById('drop-modal');
  const promptEl = document.getElementById('prompt-input');
  const dropPromptEl = document.getElementById('drop-prompt-input');
  if (dropPromptEl && !dropPromptEl.value.trim() && promptEl?.value?.trim()) {
    dropPromptEl.value = promptEl.value.trim();
  }
  modal?.classList.add('open');
  fetchDropSlots().then(startDropCountdown);
}

function closeDropModal() {
  document.getElementById('drop-modal')?.classList.remove('open');
  stopDropCountdown();
}

async function deployHtmlToBlankSlot(html, title) {
  const res = await fetch('/api/drop/deploy', {
    method: 'POST',
    headers: buildDropAuthHeaders(true),
    body: JSON.stringify({ html, title }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && data.requiresAuth) {
    dropRequiresAuth = true;
    dropAuthenticated = false;
    renderDropSlots();
    openAuthModal();
    throw new Error(data.error || 'Sign in required to claim a temporary Vercel site.');
  }
  if (!res.ok || !data.slot) {
    throw new Error(data.error || 'Failed to deploy onto blank slot.');
  }
  dropPoolCache = Array.isArray(data.slots) ? data.slots : dropPoolCache;
  renderDropSlots();
  try { await navigator.clipboard.writeText(data.slot.url); } catch (_) {}
  showToast(`Live for 3h at ${data.slot.url}`);
  return data.slot;
}

async function dropCurrentPlaygroundApp() {
  const codeEl = document.getElementById('code-display');
  const html =
    (currentHtml && currentHtml.trim()) ||
    (codeEl && codeEl.textContent && !codeEl.textContent.startsWith('<!-- Blank canvas') && codeEl.textContent.trim()) ||
    '';
  if (!html || html.length < 20) {
    showToast('Build an app first or enter a Gemini prompt above');
    return;
  }
  const btn = document.getElementById('drop-current-btn');
  const prev = btn?.textContent || 'DROP ACTIVE CANVAS (3H)';
  if (btn) { btn.disabled = true; btn.textContent = 'DEPLOYING...'; }
  try {
    const title = (document.getElementById('drop-prompt-input')?.value || document.getElementById('prompt-input')?.value || 'Tungston Drop App').trim().slice(0, 60);
    await deployHtmlToBlankSlot(html, title);
  } catch (err) {
    showToast(err?.message || 'Drop failed');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = prev; }
  }
}

async function buildWithGeminiAndDrop() {
  const dropInp = document.getElementById('drop-prompt-input');
  const prompt = (dropInp?.value || document.getElementById('prompt-input')?.value || '').trim();
  if (!prompt) {
    showToast('Describe the frontend you want Gemini to build');
    return;
  }
  const btn = document.getElementById('drop-build-btn');
  const prev = btn?.textContent || 'GEMINI BUILD & DROP';
  if (btn) { btn.disabled = true; btn.textContent = 'GENERATING...'; }
  try {
    const pgInp = document.getElementById('prompt-input');
    if (pgInp) { pgInp.value = prompt; updatePromptUIState(); }
    setPlaygroundMode('fresh', true);
    await handlePlaygroundGenerate(prompt);
    if (!currentHtml || currentHtml.length < 20) {
      throw new Error('Gemini did not return complete HTML');
    }
    if (btn) btn.textContent = 'DROPPING...';
    await deployHtmlToBlankSlot(currentHtml, prompt.slice(0, 60));
  } catch (err) {
    showToast(err?.message || 'Build & Drop failed');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = prev; }
  }
}

async function releaseDropSlot(slotId) {
  try {
    const res = await fetch('/api/drop/release', {
      method: 'POST',
      headers: buildDropAuthHeaders(true),
      body: JSON.stringify({ slotId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not reset slot.');
    dropPoolCache = Array.isArray(data.slots) ? data.slots : [];
    renderDropSlots();
    showToast(`${slotId} wiped back to blank`);
  } catch (err) {
    showToast(err?.message || 'Reset failed');
  }
}

async function simulateDropExpiry(slotId) {
  try {
    const res = await fetch('/api/drop/test-expire', {
      method: 'POST',
      headers: buildDropAuthHeaders(true),
      body: JSON.stringify(slotId ? { slotId } : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not simulate expiry.');
    dropPoolCache = Array.isArray(data.slots) ? data.slots : [];
    renderDropSlots();
    const n = Array.isArray(data.reaped) ? data.reaped.length : 0;
    showToast(n ? `Simulated 3h expiry -> ${n} slot(s) auto-blanked` : 'No active slots to expire');
  } catch (err) {
    showToast(err?.message || 'Expiry test failed');
  }
}

// ============================================================
// 8. GROQ WHISPER SPEECH-TO-TEXT (TUNGSTON AI & PLAYGROUND)
// ============================================================
let activeVoiceSession = null;

function setVoiceBtnState(btnId, mode) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  const label = btn.querySelector('.tool-toggle__label') || btn.querySelector('span');
  btn.classList.remove('is-recording', 'is-busy');
  btn.disabled = false;
  if (mode === 'recording') {
    btn.classList.add('is-recording');
    if (label) label.textContent = 'STOP REC';
  } else if (mode === 'busy') {
    btn.classList.add('is-busy');
    btn.disabled = true;
    if (label) label.textContent = 'TRANSCRIBING';
  } else {
    if (label) label.textContent = 'VOICE';
  }
}

function stopActiveVoiceRecording() {
  if (!activeVoiceSession) return;
  const { mediaRecorder, stopTimer } = activeVoiceSession;
  if (stopTimer) clearTimeout(stopTimer);
  try {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      mediaRecorder.stop();
    }
  } catch (_) {}
}

async function uploadVoiceForTranscription(blob, mimeType, targetId, btnId) {
  setVoiceBtnState(btnId, 'busy');
  try {
    if (!blob || blob.size < 64) {
      showToast('Voice clip was too short');
      return;
    }
    const ext = mimeType.includes('ogg') ? 'ogg' : mimeType.includes('mp4') ? 'm4a' : mimeType.includes('wav') ? 'wav' : 'webm';
    const form = new FormData();
    form.append('audio', blob, `voice.${ext}`);

    const headers = {};
    if (currentAuthSession?.access_token) {
      headers.Authorization = `Bearer ${currentAuthSession.access_token}`;
    }
    const byokKey = localStorage.getItem(BYOK_KEY);
    const byokProv = (localStorage.getItem(BYOK_PROVIDER_KEY) || 'groq').toLowerCase();
    if (byokKey && byokProv === 'groq') {
      headers['x-byok-key'] = byokKey;
      headers['x-byok-provider'] = 'groq';
    }

    const res = await fetch('/api/transcribe', {
      method: 'POST',
      headers,
      body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Voice transcription failed');
    }

    const transcript = String(data.text || '').trim();
    if (!transcript) {
      showToast('No speech detected');
      return;
    }

    const target = document.getElementById(targetId);
    if (target) {
      const existing = target.value || '';
      const spacer = existing && !/\s$/.test(existing) ? ' ' : '';
      const maxLen = Number(target.getAttribute('maxlength')) || 4000;
      target.value = `${existing}${spacer}${transcript}`.slice(0, maxLen);
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.focus();
    }
    showToast('Voice transcribed cleanly');
  } catch (err) {
    showToast(err?.message || 'Speech-to-text error');
  } finally {
    setVoiceBtnState(btnId, 'idle');
  }
}

async function toggleVoicePrompt(targetId, btnId) {
  if (activeVoiceSession) {
    const sameBtn = activeVoiceSession.btnId === btnId;
    stopActiveVoiceRecording();
    if (sameBtn) return;
  }

  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    showToast('Browser microphone recording is not supported here');
    return;
  }

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    const msg = err?.name === 'NotAllowedError'
      ? 'Microphone permission denied in browser settings'
      : 'Could not access microphone';
    showToast(msg);
    return;
  }

  const preferredMimes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
  const mimeType = preferredMimes.find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
  const chunks = [];

  let recorder;
  try {
    recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  } catch (_) {
    stream.getTracks().forEach((t) => t.stop());
    showToast('Could not initialize audio recorder');
    return;
  }

  const session = {
    targetId,
    btnId,
    mediaRecorder: recorder,
    stream,
    stopTimer: null,
  };
  activeVoiceSession = session;

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  recorder.onerror = () => {
    stream.getTracks().forEach((t) => t.stop());
    if (activeVoiceSession === session) activeVoiceSession = null;
    setVoiceBtnState(btnId, 'idle');
    showToast('Microphone recording interrupted');
  };

  recorder.onstop = () => {
    if (session.stopTimer) clearTimeout(session.stopTimer);
    stream.getTracks().forEach((t) => t.stop());
    if (activeVoiceSession === session) activeVoiceSession = null;
    const finalMime = recorder.mimeType || mimeType || 'audio/webm';
    const audioBlob = new Blob(chunks, { type: finalMime });
    uploadVoiceForTranscription(audioBlob, finalMime, targetId, btnId);
  };

  setVoiceBtnState(btnId, 'recording');
  recorder.start(250);
  session.stopTimer = setTimeout(() => {
    if (activeVoiceSession === session) stopActiveVoiceRecording();
  }, 60_000);
  showToast('Listening... click mic again to stop');
}

// ============================================================
// 9. MALITY PERSISTENT NAVIGATION HELPER (GPT-OSS 120B)
// ============================================================
const MALITY_ACTION_META = {
  'NAV:dashboard': { label: 'Go to Home ->' },
  'NAV:ai': { label: 'Open Tungston AI ->' },
  'NAV:playground': { label: 'Open Playground ->' },
  'OPEN:drop': { label: 'Open 3h Vercel Drop ->' },
  'OPEN:settings': { label: 'Open API Keys ->' },
  'OPEN:auth': { label: 'Open Sign In ->' },
  'OPEN:projects': { label: 'Open Projects ->' },
  'ACTION:newchat': { label: 'Start New Chat ->' },
};

let malityMessages = [];
let malityIsOpen = false;
let malityBusy = false;

function syncMalityLocation() {
  document.body.dataset.view = currentView;
  const root = document.getElementById('mality-root');
  if (root) root.dataset.view = currentView;
}

function executeMalityAction(token) {
  if (!MALITY_ACTION_META[token]) return;
  if (token === 'NAV:dashboard') return switchView('dashboard');
  if (token === 'NAV:ai') return switchView('ai');
  if (token === 'NAV:playground') return switchView('playground');
  if (token === 'OPEN:settings') return openSettingsModal('keys');
  if (token === 'OPEN:auth') return openAuthModal();
  if (token === 'OPEN:drop') {
    if (currentView !== 'playground') switchView('playground', true);
    return openDropModal();
  }
  if (token === 'OPEN:projects') {
    if (currentView !== 'ai') switchView('ai', true);
    return openProjectsModal();
  }
  if (token === 'ACTION:newchat') {
    if (currentView !== 'ai') switchView('ai', true);
    return newChat();
  }
}

function appendSafeMalityText(container, text) {
  const parts = String(text || '').split(/(\*\*[^*]{1,120}\*\*)/g);
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      const strong = document.createElement('strong');
      strong.textContent = part.slice(2, -2);
      container.appendChild(strong);
    } else {
      const lines = part.split('\n');
      lines.forEach((line, idx) => {
        if (idx > 0) container.appendChild(document.createElement('br'));
        container.appendChild(document.createTextNode(line));
      });
    }
  }
}

function renderMalityMessages() {
  const box = document.getElementById('mality-messages');
  if (!box) return;
  box.textContent = '';

  if (!malityMessages.length) {
    const welcome = document.createElement('div');
    welcome.className = 'mality-welcome';

    const p = document.createElement('div');
    const viewName = currentView === 'ai' ? 'Tungston AI' : currentView === 'playground' ? 'Playground' : 'Home';
    p.textContent = `Hi! I'm Mality (on ${viewName}). Ask me where anything is or how to build and deploy.`;
    welcome.appendChild(p);

    const chips = document.createElement('div');
    chips.className = 'mality-quick-list';
    [
      'Where is voice speech-to-text?',
      'How do I use 3h Vercel Drop?',
      'Help me navigate Tungston',
    ].forEach((q) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mality-quick-btn';
      btn.textContent = q;
      btn.onclick = () => sendMalityPrompt(q);
      chips.appendChild(btn);
    });
    welcome.appendChild(chips);
    box.appendChild(welcome);
    return;
  }

  for (const msg of malityMessages) {
    const bubble = document.createElement('div');
    bubble.className = `mality-msg ${msg.role === 'user' ? 'mality-msg--user' : 'mality-msg--bot'}`;

    if (msg.role === 'user') {
      bubble.textContent = msg.content;
    } else {
      const tokens = [];
      const tokenRegex = /\[\[(NAV:[a-z]+|OPEN:[a-z]+|ACTION:[a-z]+)\]\]/g;
      const cleanText = String(msg.content || '')
        .replace(tokenRegex, (_, tag) => {
          if (MALITY_ACTION_META[tag] && !tokens.includes(tag)) tokens.push(tag);
          return '';
        })
        .trim();

      const textWrap = document.createElement('div');
      appendSafeMalityText(textWrap, cleanText || (malityBusy ? '...' : ''));
      bubble.appendChild(textWrap);

      if (tokens.length) {
        const chipRow = document.createElement('div');
        chipRow.className = 'mality-chips';
        tokens.forEach((tag) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'mality-action-chip';
          btn.textContent = MALITY_ACTION_META[tag].label;
          btn.onclick = () => executeMalityAction(tag);
          chipRow.appendChild(btn);
        });
        bubble.appendChild(chipRow);
      }
    }

    box.appendChild(bubble);
  }
  box.scrollTop = box.scrollHeight;
}

function toggleMalityPanel(forceState) {
  const next = typeof forceState === 'boolean' ? forceState : !malityIsOpen;
  malityIsOpen = next;
  const panel = document.getElementById('mality-panel');
  const fab = document.getElementById('mality-fab');
  if (panel) {
    panel.classList.toggle('open', next);
    panel.setAttribute('aria-hidden', next ? 'false' : 'true');
  }
  if (fab) fab.setAttribute('aria-expanded', next ? 'true' : 'false');
  if (next) {
    renderMalityMessages();
    setTimeout(() => document.getElementById('mality-input')?.focus(), 40);
  }
}

function resetMalityChat() {
  if (malityBusy) return;
  malityMessages = [];
  renderMalityMessages();
}

async function sendMalityPrompt(rawText) {
  const text = String(rawText || '').trim().slice(0, 600);
  if (!text || malityBusy) return;

  malityBusy = true;
  const sendBtn = document.getElementById('mality-send-btn');
  if (sendBtn) sendBtn.disabled = true;

  malityMessages.push({ role: 'user', content: text });
  const assistantMsg = { role: 'assistant', content: '' };
  malityMessages.push(assistantMsg);
  renderMalityMessages();

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (currentAuthSession?.access_token) {
      headers.Authorization = `Bearer ${currentAuthSession.access_token}`;
    }

    const res = await fetch('/api/mality', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        currentView,
        userSignedIn: Boolean(currentAuthSession?.user),
        messages: malityMessages.slice(0, -1).slice(-10),
      }),
    });

    if (!res.ok || !res.body) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Mality could not respond right now.');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      assistantMsg.content += decoder.decode(value, { stream: true });
      renderMalityMessages();
    }
    assistantMsg.content += decoder.decode();
    renderMalityMessages();
  } catch (err) {
    assistantMsg.content = err?.message || 'Mality could not respond right now.';
    renderMalityMessages();
  } finally {
    malityBusy = false;
    if (sendBtn) sendBtn.disabled = false;
  }
}

function handleMalitySubmit(e) {
  e.preventDefault();
  const inp = document.getElementById('mality-input');
  if (!inp) return;
  const val = inp.value.trim();
  if (!val || malityBusy) return;
  inp.value = '';
  sendMalityPrompt(val);
}

syncMalityLocation();
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && malityIsOpen) toggleMalityPanel(false);
});
