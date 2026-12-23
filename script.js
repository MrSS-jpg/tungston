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

const ALLOWED_TONES = ['gold', 'cobalt', 'vermilion', 'phosphor', 'violet', 'mono'];
let lastPublishedApp = null;

function syncPopoverAria() {
  document.querySelectorAll('.popover-wrap').forEach((wrap) => {
    const btn = wrap.querySelector('button[aria-expanded]');
    const pop = wrap.querySelector('.brutalist-popover');
    if (btn && pop) btn.setAttribute('aria-expanded', pop.classList.contains('open') ? 'true' : 'false');
  });
}

function clampPopoverToViewport(menu) {
  if (!menu) return;
  menu.style.left = '';
  menu.style.right = '';
  menu.style.transform = '';
  const r = menu.getBoundingClientRect();
  const vw = window.innerWidth;
  if (r.right > vw - 8) {
    menu.style.transform = `translateX(${Math.round(vw - 8 - r.right)}px)`;
  } else if (r.left < 8) {
    menu.style.transform = `translateX(${Math.round(8 - r.left)}px)`;
  }
}

function closeMenuPopovers(exceptId = null) {
  document.querySelectorAll('.brutalist-popover.open').forEach((menu) => {
    if (!exceptId || menu.id !== exceptId) {
      menu.classList.remove('open');
      menu.style.transform = '';
    }
  });
  syncPopoverAria();
}

function toggleMenuPopover(id) {
  const menu = document.getElementById(id);
  if (!menu) return;
  const wasOpen = menu.classList.contains('open');
  closeMenuPopovers(wasOpen ? null : id);
  menu.classList.toggle('open', !wasOpen);
  if (!wasOpen) requestAnimationFrame(() => clampPopoverToViewport(menu));
  syncPopoverAria();
  playMechanicalClick(wasOpen ? 540 : 720);
}

window.addEventListener('scroll', () => {
  if (document.querySelector('.brutalist-popover.open')) closeMenuPopovers();
}, { passive: true });

async function copyTextSafely(text) {
  const str = String(text ?? '');
  if (!str) return false;
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(str);
      return true;
    } catch (_) {}
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = str;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return Boolean(ok);
  } catch (_) {
    return false;
  }
}

function toggleToneMenu() {
  toggleMenuPopover('tone-popover');
}

function updateToneUI() {
  const isDark = document.documentElement.classList.contains('dark');
  const modeWord = document.getElementById('theme-mode-word');
  if (modeWord) modeWord.textContent = isDark ? 'DARK' : 'LIGHT';
  const activeTone = document.documentElement.dataset.tone || 'gold';
  document.querySelectorAll('.tone-swatch[data-tone-opt]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.toneOpt === activeTone);
  });
}

function syncPreferenceCookie() {
  try {
    const prefs = {
      theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
      tone: document.documentElement.dataset.tone || 'gold',
      christmas: document.documentElement.dataset.christmas === 'on' ? 'on' : 'off',
    };
    const sec = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `tg_prefs=${encodeURIComponent(JSON.stringify(prefs))}; Path=/; Max-Age=31536000; SameSite=Lax${sec}`;
  } catch (_) {}
}

function setColorTone(tone) {
  const clean = ALLOWED_TONES.includes(tone) ? tone : 'gold';
  playMechanicalClick(760);
  document.documentElement.dataset.tone = clean;
  try {
    localStorage.setItem('tungston:tone', clean);
  } catch (_) {}
  syncPreferenceCookie();
  updateToneUI();
}

function toggleTheme() {
  playMechanicalClick(740);
  const isDark = document.documentElement.classList.toggle('dark');
  try {
    localStorage.setItem('tungston:theme', isDark ? 'dark' : 'light');
  } catch (_) {}
  syncPreferenceCookie();
  updateThemeIcon();
}

function updateThemeIcon() {
  updateToneUI();
}

/* ============================================================
   CHRISTMAS FESTIVE THEME (REMOVABLE MODULE)
   ============================================================ */
function updateChristmasUI() {
  const isOn = document.documentElement.dataset.christmas === 'on';
  const word = document.getElementById('xmas-toggle-word');
  const btn = document.getElementById('xmas-toggle-btn');
  const pill = document.getElementById('xmas-top-pill');
  if (word) word.textContent = isOn ? 'ON' : 'OFF';
  if (btn) btn.classList.toggle('active', isOn);
  if (pill) pill.classList.toggle('hidden', !isOn);
  const layer = document.getElementById('xmas-snow-layer');
  if (!layer) return;
  if (!isOn) {
    layer.textContent = '';
    return;
  }
  if (layer.childElementCount > 0) return;
  const variants = ['a', 'b', 'c'];
  for (let i = 0; i < 18; i++) {
    const flake = document.createElement('span');
    flake.className = `xmas-flake xmas-flake--${variants[i % 3]}`;
    const size = 5 + (i % 4) * 2;
    flake.style.width = `${size}px`;
    flake.style.height = `${size}px`;
    flake.style.left = `${(i * 5.6 + (i % 3) * 2.1) % 97}%`;
    flake.style.animationDuration = `${6.5 + (i % 5) * 2}s`;
    flake.style.animationDelay = `${-(i * 0.75)}s`;
    layer.appendChild(flake);
  }
}

function toggleChristmasTheme() {
  const wasOn = document.documentElement.dataset.christmas === 'on';
  playMechanicalClick(wasOn ? 520 : 840);
  if (wasOn) {
    delete document.documentElement.dataset.christmas;
    try { localStorage.setItem('tungston:christmas', 'off'); } catch (_) {}
    showToast('Festive Christmas UI turned off');
  } else {
    document.documentElement.dataset.christmas = 'on';
    try { localStorage.setItem('tungston:christmas', 'on'); } catch (_) {}
    showToast('Festive Christmas UI active (turn off anytime in TONE)');
  }
  syncPreferenceCookie();
  updateChristmasUI();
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
let shutterSwapTimer = null;
let shutterDoneTimer = null;

function switchView(viewId, skipShutter = false) {
  if (!['dashboard', 'ai', 'playground', 'forgery'].includes(viewId)) viewId = 'dashboard';
  const shutter = document.getElementById('matrix-shutter');

  if (skipShutter) {
    if (shutterSwapTimer) { clearTimeout(shutterSwapTimer); shutterSwapTimer = null; }
    if (shutterDoneTimer) { clearTimeout(shutterDoneTimer); shutterDoneTimer = null; }
    isTransitioning = false;
    if (shutter) shutter.classList.remove('shutter-active');
    if (currentView !== viewId) applyViewChange(viewId);
    return;
  }

  if (currentView === viewId || isTransitioning) return;

  const shutterText = document.getElementById('shutter-text');
  const labels = {
    dashboard: 'MOUNTING HOME...',
    ai: 'MOUNTING TUNGSTON AI...',
    playground: 'MOUNTING PLAYGROUND...',
    forgery: 'MOUNTING FORGERY...'
  };

  if (!shutter) {
    applyViewChange(viewId);
    return;
  }

  isTransitioning = true;
  if (shutterText) shutterText.textContent = labels[viewId] || 'SWITCHING...';
  playMechanicalClick(520);
  shutter.classList.add('shutter-active');

  shutterSwapTimer = setTimeout(() => {
    shutterSwapTimer = null;
    applyViewChange(viewId);
    playMechanicalClick(780);
    shutterDoneTimer = setTimeout(() => {
      shutterDoneTimer = null;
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
  if (window.location.hash !== hash && !isSupabaseCallbackHash(window.location.hash)) {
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
  } else if (viewId === 'forgery') {
    if (!window.__fgSkipAutoInit && typeof initForgeryStudio === 'function') initForgeryStudio();
  }
}

function isSupabaseCallbackHash(rawHash = window.location.hash) {
  return /(access_token=|refresh_token=|error_description=|type=recovery|type=signup|google-auth=|google-setup-needed|google-auth-cancelled|google-auth-error)/i.test(rawHash || '');
}

function initInitialRoute() {
  const path = window.location.pathname.toLowerCase();
  const rawHash = window.location.hash || '';
  if (isSupabaseCallbackHash(rawHash)) {
    applyViewChange('ai', false);
    return;
  }
  const hash = rawHash.toLowerCase().replace('#', '');
  if (hash === 'forgery' || path.includes('forgery')) {
    applyViewChange('forgery', false);
  } else if (hash === 'playground' || path.includes('playground') || path.includes('builder')) {
    applyViewChange('playground', false);
  } else if (hash === 'ai' || hash === 'chat' || path.includes('/ai') || path.includes('/chat')) {
    applyViewChange('ai', false);
  } else {
    applyViewChange('dashboard', false);
  }
}

function syncViewFromLocation() {
  const rawHash = window.location.hash || '';
  if (isSupabaseCallbackHash(rawHash)) {
    if (/^#google-(?:setup-needed|auth-cancelled|auth-error)$/i.test(rawHash)) {
      handleGoogleCallbackHashes();
    }
    return;
  }
  const hash = rawHash.toLowerCase().replace('#', '');
  const target = ['ai', 'playground', 'forgery', 'dashboard'].includes(hash) ? hash : 'dashboard';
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
let googleAuthConfigured = false;
let turnstileSiteKey = null;
let authMode = 'none'; // 'supabase' | 'd1' | 'none'
let currentAuthSession = null;
let currentAuthUser = null;
let authModalTab = 'signin'; // 'signin' | 'signup' | 'reset' | 'update-password'

function handleGoogleCallbackHashes() {
  const hash = window.location.hash || '';
  if (hash === '#google-setup-needed') {
    try { history.replaceState({ view: 'ai' }, '', '#ai'); } catch (_) {}
    openAuthModal();
    const notice = document.getElementById('auth-config-notice');
    if (notice) {
      notice.textContent = `Google Sign-In needs GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET in Cloudflare Pages secrets (Callback URL: ${window.location.origin}/api/auth/google/callback).`;
      notice.style.display = 'block';
    }
    return 'handled';
  }
  if (hash === '#google-auth-cancelled' || hash === '#google-auth-error') {
    const msg = hash === '#google-auth-cancelled'
      ? 'Google sign-in was cancelled. You can retry anytime or use Guest Pass.'
      : 'Google sign-in could not be verified. Please try again.';
    try { history.replaceState({ view: 'ai' }, '', '#ai'); } catch (_) {}
    openAuthModal();
    setAuthError(msg);
    return 'handled';
  }
  if (hash === '#google-auth=ready') {
    return 'exchange';
  }
  return null;
}

function signInWithGoogle() {
  playMechanicalClick(720);
  clearAuthMessages();
  if (!d1AuthConfigured) {
    return setAuthError('Cloudflare D1 database is not bound on this deployment.');
  }
  if (!googleAuthConfigured) {
    const notice = document.getElementById('auth-config-notice');
    if (notice) {
      notice.textContent = `Add GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET in Cloudflare Pages -> Settings -> Variables & Secrets (Redirect URI: ${window.location.origin}/api/auth/google/callback).`;
      notice.style.display = 'block';
    }
    return showToast('Google Client ID/Secret not set in Cloudflare yet');
  }
  const btn = document.getElementById('google-signin-btn');
  if (btn) { btn.disabled = true; btn.style.opacity = '0.7'; }
  const targetView = ['dashboard', 'ai', 'playground', 'forgery'].includes(currentView) ? currentView : 'ai';
  window.location.href = `${API_BASE}/api/auth/google?view=${encodeURIComponent(targetView)}`;
}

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
    googleAuthConfigured = Boolean(cfg?.googleAuthReady);
    turnstileSiteKey = cfg?.turnstileSiteKey || null;
    ensureFeedbackTurnstile();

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
          syncFromCloud();
        } else if (event === 'SIGNED_OUT') {
          showToast('Signed out. Free Guest Pass active.');
          if (typeof updateSyncStatusBadge === 'function') updateSyncStatusBadge(false);
        }
      });

      const { data, error } = await supabaseClient.auth.getSession();
      if (!error && data?.session) {
        currentAuthSession = data.session;
        currentAuthUser = data.session.user;
        syncFromCloud();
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
      if (resetTabBtn) resetTabBtn.style.display = '';
      if (noticeEl) { noticeEl.textContent = ''; noticeEl.style.display = 'none'; }
      handleD1AuthTokenHashes();
      const gState = handleGoogleCallbackHashes();
      if (gState === 'exchange') {
        try {
          const exRes = await fetch(`${API_BASE}/api/auth/google/exchange`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
          });
          const exData = await exRes.json().catch(() => ({}));
          if (exRes.ok && exData?.user) {
            currentAuthSession = { mode: 'cookie', sessionId: exData.sessionId || null };
            currentAuthUser = exData.user;
            try { localStorage.removeItem(D1_SESSION_KEY); } catch (_) {}
            const dest = ['dashboard', 'ai', 'playground', 'forgery'].includes(exData.view) ? exData.view : 'ai';
            try { history.replaceState({ view: dest }, '', `#${dest}`); } catch (_) {}
            if (dest !== currentView) applyViewChange(dest, false);
            updateAuthUI();
            closeAuthModal();
            showToast(`Signed in with Google: ${exData.user.email}`);
            syncFromCloud();
            return;
          }
          try { history.replaceState({ view: 'ai' }, '', '#ai'); } catch (_) {}
          openAuthModal();
          setAuthError(exData?.error || 'Google sign-in session expired. Try again.');
        } catch (_) {
          try { history.replaceState({ view: 'ai' }, '', '#ai'); } catch (_) {}
          openAuthModal();
          setAuthError('Could not complete Google sign-in. Try again.');
        }
      }
      try {
        // Prefer HttpOnly tg_session cookie automatically; support one-time legacy Bearer migration cleanly
        const legacySaved = JSON.parse(localStorage.getItem(D1_SESSION_KEY) || 'null');
        const meHeaders = legacySaved?.access_token ? { Authorization: `Bearer ${legacySaved.access_token}` } : {};
        const meRes = await fetch(`${API_BASE}/api/auth/me`, {
          headers: meHeaders,
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (meRes.ok) {
          const me = await meRes.json();
          currentAuthSession = legacySaved?.access_token && !me.sessionId
            ? { access_token: legacySaved.access_token }
            : { mode: 'cookie', sessionId: me.sessionId || null };
          if (me.sessionId) try { localStorage.removeItem(D1_SESSION_KEY); } catch (_) {}
          currentAuthUser = me.user;
          syncFromCloud();
        } else {
          try { localStorage.removeItem(D1_SESSION_KEY); } catch (_) {}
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

function isMemberSignedIn() {
  return Boolean(currentAuthUser && (currentAuthSession?.mode === 'cookie' || currentAuthSession?.access_token));
}

function getAuthHeaders(extra = {}) {
  const h = { ...extra };
  if (currentAuthSession?.access_token) h.Authorization = `Bearer ${currentAuthSession.access_token}`;
  return h;
}

async function loadCloudSessions() {
  const box = document.getElementById('auth-sessions-box');
  const listEl = document.getElementById('auth-sessions-list');
  if (!box || !listEl) return;
  if (authMode !== 'd1' || !isMemberSignedIn()) {
    box.classList.add('hidden');
    return;
  }
  box.classList.remove('hidden');
  listEl.innerHTML = '<div class="opacity-70">Checking active cloud sessions...</div>';
  try {
    const res = await fetch(`${API_BASE}/api/auth/sessions`, {
      headers: getAuthHeaders(),
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    const list = Array.isArray(data?.sessions) ? data.sessions : [];
    if (!res.ok || !list.length) {
      listEl.innerHTML = '<div class="opacity-70">No other active sessions found.</div>';
      return;
    }
    listEl.innerHTML = '';
    for (const ses of list) {
      const row = document.createElement('div');
      row.className = 'flex items-center justify-between gap-2 p-1.5 border border-[var(--line)] bg-[var(--concrete)]';
      const left = document.createElement('div');
      left.className = 'min-w-0';
      const title = document.createElement('div');
      title.className = 'font-bold truncate';
      title.textContent = `${ses.device || 'Browser'} (${String(ses.auth_provider || 'd1').toUpperCase()})`;
      const meta = document.createElement('div');
      meta.className = 'text-[10px] opacity-75';
      const when = ses.last_seen_at ? new Date(ses.last_seen_at).toLocaleString() : 'Active';
      meta.textContent = `${ses.is_current ? 'Current device · ' : ''}${when}`;
      left.appendChild(title);
      left.appendChild(meta);

      const actBtn = document.createElement('button');
      actBtn.type = 'button';
      actBtn.className = 'subbar-btn text-[10px] shrink-0';
      actBtn.textContent = ses.is_current ? 'THIS' : 'REVOKE';
      actBtn.disabled = Boolean(ses.is_current);
      if (!ses.is_current) {
        actBtn.onclick = () => revokeCloudSessionById(ses.id);
      }
      row.appendChild(left);
      row.appendChild(actBtn);
      listEl.appendChild(row);
    }
  } catch (_) {
    listEl.innerHTML = '<div class="opacity-70">Could not load cloud sessions.</div>';
  }
}

async function revokeCloudSessionById(sessionId) {
  if (!sessionId) return;
  try {
    const res = await fetch(`${API_BASE}/api/auth/sessions/revoke`, {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      credentials: 'same-origin',
      body: JSON.stringify({ sessionId }),
    });
    if (res.ok) {
      showToast('Cloud session revoked');
      loadCloudSessions();
    }
  } catch (_) {}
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
    const labelName = currentAuthUser.name || currentAuthUser.email.split('@')[0];
    if (dotEl) dotEl.className = 'auth-dot member';
    if (textEl) textEl.textContent = labelName.slice(0, 10).toUpperCase();
    if (loggedInView) loggedInView.style.display = 'block';
    if (loggedOutView) loggedOutView.style.display = 'none';
    if (userEmailDisplay) {
      userEmailDisplay.textContent = currentAuthUser.name
        ? `${currentAuthUser.name} (${currentAuthUser.email})`
        : currentAuthUser.email;
    }

    const isVerified = Boolean(currentAuthUser.email_confirmed_at);
    const isGoogle = currentAuthUser.auth_provider === 'google';
    if (verifiedChip) verifiedChip.textContent = isVerified ? (isGoogle ? 'GOOGLE VERIFIED' : 'VERIFIED') : 'UNVERIFIED';
    if (resendModalBtn) resendModalBtn.style.display = isVerified ? 'none' : 'block';
    if (unverifiedBanner) unverifiedBanner.style.display = isVerified ? 'none' : 'flex';
    if (unverifiedEmail) unverifiedEmail.textContent = currentAuthUser.email;
    if (welcomeStatus) {
      welcomeStatus.textContent = `Signed in as ${currentAuthUser.email}. Your chats sync automatically — web search, files, and image creation are ready.`;
    }
  } else {
    if (dotEl) dotEl.className = 'auth-dot guest';
    if (textEl) textEl.textContent = 'Sign in';
    if (loggedInView) loggedInView.style.display = 'none';
    if (loggedOutView) loggedOutView.style.display = 'block';
    document.getElementById('auth-sessions-box')?.classList.add('hidden');
    const sesList = document.getElementById('auth-sessions-list');
    if (sesList) sesList.textContent = '';
    if (unverifiedBanner) unverifiedBanner.style.display = 'none';
    if (welcomeStatus) {
      welcomeStatus.textContent = 'Ask anything in plain English. I can search the live web, read PDFs or photos, and create images automatically when you ask.';
    }
  }
}

function resetGoogleButtonState() {
  const gBtn = document.getElementById('google-signin-btn');
  if (gBtn) {
    gBtn.disabled = false;
    gBtn.style.opacity = '';
  }
}
window.addEventListener('pageshow', resetGoogleButtonState);

function openAuthModal() {
  playMechanicalClick(620);
  resetGoogleButtonState();
  const modal = document.getElementById('auth-modal');
  if (modal) {
    modal.classList.add('open');
    clearAuthMessages();
    const delBox = document.getElementById('delete-account-box');
    if (delBox) delBox.style.display = 'none';
    updateAuthUI();
    if (authMode === 'd1' && isMemberSignedIn()) loadCloudSessions();
    if (authModalTab === 'signup') mountTurnstile('auth-turnstile-wrap', 'auth');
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
  const tsWrap = document.getElementById('auth-turnstile-wrap');
  if (tsWrap) {
    tsWrap.classList.toggle('hidden', tab !== 'signup' || !turnstileSiteKey);
    if (tab === 'signup') mountTurnstile('auth-turnstile-wrap', 'auth');
  }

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
    if (submitLabel) submitLabel.textContent = 'Sign in to Tungston';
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
        const payload = { email, password };
        if (authModalTab === 'signup' && turnstileSiteKey) {
          payload.turnstileToken = getTurnstileToken('auth');
        }
        const res = await fetch(`${API_BASE}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(payload)
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (authModalTab === 'signup') resetTurnstile('auth');
          throw new Error(json.error || 'Authentication failed.');
        }
        currentAuthSession = { mode: 'cookie', sessionId: json.sessionId || null };
        currentAuthUser = json.user;
        try { localStorage.removeItem(D1_SESSION_KEY); } catch (_) {}
        updateAuthUI();
        closeAuthModal();
        showToast(
          authModalTab === 'signup'
            ? (json.verificationSent ? 'Account created! Check your email to verify.' : 'Member account & cloud session active!')
            : `Signed in: ${email}`
        );
        syncFromCloud();
      } else if (authModalTab === 'reset') {
        const res = await fetch(`${API_BASE}/api/auth/reset`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ email }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Could not send reset email.');
        setAuthInfo(json.message || `If an account exists for ${email}, a reset link has been sent.`);
      } else if (authModalTab === 'update-password') {
        if (!pendingResetToken) throw new Error('Reset token missing or expired. Request a new reset link.');
        const res = await fetch(`${API_BASE}/api/auth/update-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ token: pendingResetToken, password }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Could not update password.');
        pendingResetToken = '';
        setAuthInfo('Password updated! You can now sign in with your new password.');
        setAuthModalTab('signin');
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

let pendingResetToken = '';

async function handleD1AuthTokenHashes() {
  const hash = window.location.hash || '';
  if (hash.startsWith('#verify-email=')) {
    const token = decodeURIComponent(hash.slice('#verify-email='.length)).trim();
    try { history.replaceState({ view: 'ai' }, '', '#ai'); } catch (_) {}
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/api/auth/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ token }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        if (currentAuthUser) {
          currentAuthUser.email_confirmed_at = 'verified';
          updateAuthUI();
        }
        showToast('Email verified!');
      } else {
        showToast(json.error || 'Verification link invalid or expired.');
      }
    } catch (_) {
      showToast('Could not verify email right now.');
    }
  } else if (hash.startsWith('#reset-token=')) {
    pendingResetToken = decodeURIComponent(hash.slice('#reset-token='.length)).trim();
    try { history.replaceState({ view: 'ai' }, '', '#ai'); } catch (_) {}
    if (!pendingResetToken) return;
    setAuthModalTab('update-password');
    openAuthModal();
    setAuthInfo('Enter your new password below.');
  }
}

async function handleResendVerification() {
  if (authMode === 'd1') {
    try {
      const res = await fetch(`${API_BASE}/api/auth/resend-verification`, {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'same-origin',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not send verification email.');
      showToast('Verification email sent!');
    } catch (err) {
      showToast(err?.message || 'Failed to resend verification email');
    }
    return;
  }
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
  if (authMode === 'd1' && isMemberSignedIn()) {
    try {
      await fetch(`${API_BASE}/api/auth/signout`, {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'same-origin',
      });
    } catch (_) {}
  }
  if (supabaseClient) {
    try { await supabaseClient.auth.signOut(); } catch (_) {}
  }
  try { localStorage.removeItem(D1_SESSION_KEY); } catch (_) {}
  try { localStorage.removeItem(SYNC_TS_KEY); } catch (_) {}
  currentAuthSession = null;
  currentAuthUser = null;
  if (typeof updateSyncStatusBadge === 'function') updateSyncStatusBadge(false);
  updateAuthUI();
  closeAuthModal();
  showToast('Signed out. Guest Pass enabled.');
}

async function handleSignOutAll() {
  playMechanicalClick(420);
  if (authMode === 'd1' && isMemberSignedIn()) {
    try {
      await fetch(`${API_BASE}/api/auth/signout-all`, {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'same-origin',
      });
    } catch (_) {}
  }
  if (supabaseClient) {
    try { await supabaseClient.auth.signOut({ scope: 'global' }); } catch (_) {}
  }
  try { localStorage.removeItem(D1_SESSION_KEY); } catch (_) {}
  try { localStorage.removeItem(SYNC_TS_KEY); } catch (_) {}
  currentAuthSession = null;
  currentAuthUser = null;
  if (typeof updateSyncStatusBadge === 'function') updateSyncStatusBadge(false);
  updateAuthUI();
  closeAuthModal();
  showToast('Signed out of all devices.');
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
    if (isMemberSignedIn()) {
      const res = await fetch(`${API_BASE}/api/account/delete`, {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'same-origin',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Account purge failed.');
    }

    localStorage.removeItem(D1_SESSION_KEY);
    localStorage.removeItem(SYNC_TS_KEY);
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
let currentChatModel = 'jev-auto';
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
    'jev-auto',
    'openai/gpt-oss-20b',
    'qwen/qwen3.8-27b',
    'openai/gpt-oss-120b',
    'gemini-3-flash-preview',
    'gemini-flash-lite-latest',
    'gemini-flash-latest',
    'nvidia/nemotron-3.5-lightning:free',
    'nvidia/nemotron-3.5-super-vl:free',
    'kilo-auto/free',
    'openrouter/free',
    '@cf/zai-org/glm-4.7-flash'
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

let storageWarnedOnce = false;
function saveConversations() {
  try {
    localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(conversations.slice(0, 30)));
  } catch (_) {
    if (!storageWarnedOnce) {
      storageWarnedOnce = true;
      showToast('Browser storage nearly full — delete old image chats or sign in for cloud sync');
    }
  }
  updateSidebarBadge();
  renderThreadsList(document.getElementById('chat-search')?.value || '');
}

const ADVANCED_CHAT_MODELS = [
  ['qwen/qwen3.8-27b', 'Qwen 27B'],
  ['gemini-3-flash-preview', 'Gemini 3 Flash'],
  ['gemini-flash-lite-latest', 'Gemini Flash Lite'],
  ['gemini-flash-latest', 'Gemini Flash'],
  ['nvidia/nemotron-3.5-lightning:free', 'Nemotron Lightning'],
  ['nvidia/nemotron-3.5-super-vl:free', 'Nemotron Super VL'],
  ['kilo-auto/free', 'Kilo Auto Free'],
  ['@cf/zai-org/glm-4.7-flash', 'GLM 4.7 Flash'],
  ['openrouter/free', 'OpenRouter Auto'],
];

function unlockMoreModelsInSelect() {
  const sel = document.getElementById('chat-model-select');
  if (!sel || document.getElementById('chat-more-models')) return;
  const grp = document.createElement('optgroup');
  grp.id = 'chat-more-models';
  grp.label = 'Advanced Models';
  ADVANCED_CHAT_MODELS.forEach(([val, label]) => {
    const o = document.createElement('option');
    o.value = val;
    o.textContent = label;
    grp.appendChild(o);
  });
  sel.appendChild(grp);
  sel.querySelector('option[value="__more__"]')?.remove();
}

function setChatModel(modelId) {
  currentChatModel = modelId;
  playMechanicalClick(720);
  try { localStorage.setItem(MODEL_KEY, modelId); } catch (_) {}
  const sel = document.getElementById('chat-model-select');
  if (sel) {
    if (ADVANCED_CHAT_MODELS.some(([id]) => id === modelId)) unlockMoreModelsInSelect();
    if (sel.value !== modelId) sel.value = modelId;
  }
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
  const plusBtn = document.getElementById('btn-plus-tools');
  const meta = document.getElementById('composer-status-meta');
  const inp = document.getElementById('chat-input');
  const imgEng = document.getElementById('image-engine-select');
  if (btn) btn.classList.toggle('active', imageComposerMode);
  if (plusBtn) plusBtn.classList.toggle('active', imageComposerMode);
  if (imgEng) imgEng.classList.toggle('hidden', !imageComposerMode);
  if (meta) {
    meta.textContent = imageComposerMode
      ? 'Image mode ON — describe what you want to create'
      : 'Tip: Say "draw a..." for images, or click Attach for PDFs & photos';
  }
  if (inp) {
    inp.placeholder = imageComposerMode
      ? 'Describe the image you want to create...'
      : "Ask anything, or say 'draw a...' to make an image...";
    inp.focus();
  }
}

// Sidebar Controls
function toggleChatSidebar() {
  playMechanicalClick(520);
  const sidebar = document.getElementById('chat-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  if (!sidebar) return;

  if (window.innerWidth <= 767) {
    sidebar.classList.toggle('open');
    if (backdrop) backdrop.classList.toggle('active', sidebar.classList.contains('open'));
  } else {
    sidebar.classList.toggle('closed');
  }
}

function closeMobileSidebar() {
  if (window.innerWidth <= 767) {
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
    container.innerHTML = '<div class="empty-box">No chats match that search.</div>';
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
  bolt: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
  speaker: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>'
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
  if (id === activeConversationId && isChatStreaming && chatAbortController) {
    try { chatAbortController.abort(); } catch (_) {}
  }
  if (conversations.length <= 1) {
    conversations[0].messages = [];
    conversations[0].title = 'Initial Session';
  } else {
    conversations = conversations.filter((c) => c.id !== id);
    if (activeConversationId === id) activeConversationId = conversations[0].id;
  }
  saveConversations();
  syncDeleteThreadCloud(id);
  renderChatUI();
  updateContextGauge();
  playMechanicalClick(350);
}

function handleClearAllClick() {
  const btn = document.getElementById('btn-clear-all-chats');
  if (!btn) return;
  if (btn.dataset.armed !== 'true') {
    btn.dataset.armed = 'true';
    btn.innerHTML = '<span>Tap again to delete</span>';
    clearTimeout(clearConfirmTimer);
    clearConfirmTimer = setTimeout(() => {
      btn.dataset.armed = 'false';
      btn.innerHTML = `${UI_SVG.trash}<span>Delete All</span>`;
    }, 3000);
    return;
  }
  clearTimeout(clearConfirmTimer);
  btn.dataset.armed = 'false';
  btn.innerHTML = `${UI_SVG.trash}<span>Delete All</span>`;
  purgeAllChats();
}

function purgeAllChats() {
  if (isChatStreaming && chatAbortController) {
    try { chatAbortController.abort(); } catch (_) {}
  }
  conversations = [createEmptySession('Initial Session')];
  activeConversationId = conversations[0].id;
  saveConversations();
  syncPurgeThreadsCloud();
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
  const files = inputEl?.files;
  if (!files || !files.length) return;
  await stageComposerFiles(files);
  inputEl.value = '';
}

async function stageComposerFiles(fileList) {
  const files = Array.from(fileList || []).filter(Boolean);
  if (!files.length) return;

  const remaining = MAX_COMPOSER_FILES - stagedAttachments.length;
  if (remaining <= 0) {
    showToast(`Maximum of ${MAX_COMPOSER_FILES} attachments per prompt.`);
    return;
  }

  if (files.length > remaining) {
    showToast(`Only ${remaining} more file(s) allowed (max ${MAX_COMPOSER_FILES} per prompt).`);
  }

  let runningTextBytes = stagedAttachments.reduce(
    (sum, a) => sum + (a.textContent ? (a.sizeBytes || a.textContent.length) : 0),
    0
  );

  for (const file of files.slice(0, remaining)) {
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    const isText = file.type.startsWith('text/') || /\.(md|txt|json|csv|js|ts|tsx|py|html|css)$/i.test(file.name);
    if (isPdf) {
      if (file.size > 4 * 1024 * 1024) {
        showToast(`Skipped ${file.name} (max 4MB PDF)`);
        continue;
      }
      try {
        const extracted = await extractPdfText(file);
        if (!extracted || extracted.length < 10) {
          showToast('No text extracted (if scanned PDF, attach page screenshots instead)');
          continue;
        }
        const trimmed = extracted.slice(0, 36_000);
        if (runningTextBytes + trimmed.length > MAX_COMPOSER_TOTAL_TEXT_BYTES) {
          showToast(`Skipped ${file.name} (64KB staged text cap)`);
          continue;
        }
        runningTextBytes += trimmed.length;
        stagedAttachments.push({
          id: 'att-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          name: file.name,
          mimeType: 'text/plain',
          textContent: trimmed,
          sizeBytes: trimmed.length
        });
        renderStagedAttachments();
        showToast(`Extracted PDF text: ${file.name}`);
      } catch (_) {
        showToast(`Could not parse PDF: ${file.name}`);
      }
    } else if (isText) {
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
      if (file.size > 8 * 1024 * 1024) {
        showToast(`Skipped ${file.name} (max 8MB image)`);
        continue;
      }
      try {
        const uploadFile = await downscaleImageForVision(file);
        const form = new FormData();
        form.append('files', uploadFile);
        const res = await fetch(UPLOAD_API_ENDPOINT, { method: 'POST', body: form });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || `Upload rejected (${res.status})`);
        if (json.attachments?.length) {
          stagedAttachments.push(...json.attachments);
          renderStagedAttachments();
          const isVisionModel = currentChatModel === 'jev-auto' || /gemini|super-vl|openrouter\/free/i.test(currentChatModel || '');
          showToast(
            isVisionModel
              ? `Image ready — tell AI how to edit it or ask a question!`
              : `Attached ${file.name} — switch model to Auto or Gemini to edit/inspect`
          );
        }
      } catch (err) {
        showToast(err?.message || 'File upload failed');
      }
    } else {
      showToast(`Unsupported file type: ${file.name}`);
    }
  }
}

async function editChatImageByIndex(idx) {
  const msg = getActiveConversation().messages?.[idx];
  if (!msg?.imageUrl || !isSafeImageDataUrl(msg.imageUrl)) return;
  if (stagedAttachments.length >= MAX_COMPOSER_FILES) {
    return showToast(`Maximum of ${MAX_COMPOSER_FILES} attachments per prompt.`);
  }
  const safeUrl = msg.imageUrl;
  if (safeUrl.startsWith('data:image/svg+xml')) {
    return showToast('SVG diagrams cannot be edited directly — paste a PNG/JPG photo.');
  }
  stagedAttachments.push({
    id: `att_edit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: 'image-to-edit.jpg',
    mimeType: (safeUrl.match(/^data:(image\/[a-z0-9+.-]+);/i)?.[1] || 'image/jpeg').toLowerCase(),
    dataUrl: safeUrl,
  });
  renderStagedAttachments();
  const inp = document.getElementById('chat-input');
  if (inp) {
    inp.focus();
    inp.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  showToast('Image loaded — describe the edit you want!');
}

function extractPastedImages(clipboardData) {
  if (!clipboardData) return [];
  const imgs = [];
  if (clipboardData.items) {
    for (const item of clipboardData.items) {
      if (item.kind === 'file' && String(item.type || '').startsWith('image/')) {
        const f = item.getAsFile();
        if (f) imgs.push(f);
      }
    }
  }
  if (!imgs.length && clipboardData.files) {
    for (const f of clipboardData.files) {
      if (String(f.type || '').startsWith('image/')) imgs.push(f);
    }
  }
  return imgs;
}

async function downscaleImageForVision(file) {
  // Shrink oversized mobile camera shots cleanly so base64 payloads stay crisp and inside edge limits
  if (file.size <= 310 * 1024 || file.type === 'image/gif') return file;
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = dataUrl;
    });
    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.84));
    if (blob && blob.size > 0 && blob.size < file.size) {
      return new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' });
    }
  } catch (_) {}
  return file;
}

function removeStagedAttachment(id) {
  stagedAttachments = stagedAttachments.filter((a) => a.id !== id);
  renderStagedAttachments();
}

function renderStagedAttachments() {
  const bar = document.getElementById('staged-attachments-bar');
  const inp = document.getElementById('chat-input');
  const hasImg = stagedAttachments.some((a) => a && a.dataUrl && String(a.mimeType || '').startsWith('image/'));
  if (inp && !imageComposerMode) {
    inp.placeholder = hasImg
      ? 'Tell AI how to edit this image, or ask about it...'
      : 'Ask anything, or paste an image to edit it...';
  }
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
    if (a.dataUrl && isSafeImageDataUrl(a.dataUrl)) {
      const thumb = document.createElement('img');
      thumb.src = a.dataUrl;
      thumb.alt = a.name || 'Pasted image';
      thumb.className = 'staged-chip__thumb';
      chip.appendChild(thumb);
    }
    const label = document.createElement('span');
    label.textContent = a.name || 'file';
    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.setAttribute('aria-label', 'Remove attachment');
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

    const isHtmlSnippet = lang === 'HTML' || lang === 'HTM' || /<(?:!doctype\s+html|html)\b/i.test(rawCode);
    const wrap = document.createElement('div');
    wrap.className = 'code-block-wrap';
    wrap.innerHTML = `
      <div class="code-block-head">
        <div><span class="code-lang-tag">${escapeHtml(lang)}</span><span class="code-lines-tag">${lineCount}L</span></div>
        <div class="code-head-actions">
          ${isHtmlSnippet ? '<button type="button" class="code-pg-btn">OPEN IN PLAYGROUND -></button>' : ''}
          <button type="button" class="code-copy-btn">COPY CODE</button>
        </div>
      </div>
    `;
    const pgBtn = wrap.querySelector('.code-pg-btn');
    if (pgBtn) {
      pgBtn.addEventListener('click', () => sendHtmlToPlayground(rawCode));
    }
    const copyBtn = wrap.querySelector('.code-copy-btn');
    copyBtn.addEventListener('click', () => {
      copyTextSafely(rawCode).then((ok) => {
        if (!ok) return showToast('Copy blocked here — select text manually');
        copyBtn.textContent = 'COPIED';
        copyBtn.style.background = 'var(--filament)';
        copyBtn.style.color = 'var(--filament-ink)';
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

  if (msgs.length >= 20) {
    const notice = document.createElement('div');
    notice.className = 'notice-banner notice-banner--warn';
    notice.style.marginBottom = '10px';
    notice.innerHTML = '<span>[i] Long thread (' + msgs.length + ' msgs) — the AI keeps the latest 24 messages in memory. Click <strong>+ NEW</strong> anytime for a fresh topic.</span>';
    list.appendChild(notice);
  }

  msgs.forEach((msg, idx) => {
    const row = document.createElement('div');
    const isLatest = idx === msgs.length - 1;

    if (msg.role === 'user') {
      row.className = 'msg-item msg-item--user';
      const attHtml = msg.attachments?.length
        ? `<div class="msg-attachments-row">${msg.attachments.map((a, attIdx) => {
            if (a.dataUrl && isSafeImageDataUrl(a.dataUrl)) {
              return `<img src="${escapeHtml(a.dataUrl)}" alt="${escapeHtml(a.name || 'Image')}" class="msg-att-thumb" onclick="openUserAttachmentLightbox(${idx}, ${attIdx})" />`;
            }
            return `<span class="msg-att-chip inline-flex items-center gap-1">${UI_SVG.clip}<span>${escapeHtml(a.name)}</span></span>`;
          }).join('')}</div>`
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
      const canEditImg = safeImg && !safeImg.startsWith('data:image/svg+xml');
      row.className = 'msg-item msg-item--assistant';
      const rightMeta = msg.modelBadge ? `${msg.modelBadge} · ${msg.time || ''}` : (msg.time || '');
      row.innerHTML = `
        <div class="msg-bubble-assistant">
          <div class="msg-header">
            <span class="msg-tag-assistant"><span class="dot"></span>${escapeHtml(msg.headerTag || 'W-74 // VISUAL SYNTHESIS')}</span>
            <span>${escapeHtml(rightMeta)}</span>
          </div>
          <div class="image-result-card">
            ${safeImg
              ? `<img src="${escapeHtml(safeImg)}" alt="${escapeHtml(msg.prompt || 'Render')}" class="image-result-img" onclick="openImageLightboxByIndex(${idx})" />
                 <div class="image-result-meta">
                   <span class="truncate mr-2">${escapeHtml(msg.prompt || '')}</span>
                   <div class="inline-flex items-center gap-1.5 shrink-0">
                     ${canEditImg ? `<button type="button" onclick="editChatImageByIndex(${idx})" class="inline-flex items-center gap-1 border border-[#FFB800] px-2 py-0.5 bg-transparent text-[#FFB800] hover:bg-[#FFB800] hover:text-[#0B0C0D] font-black text-[10px] cursor-pointer">EDIT</button>` : ''}
                     <a href="${escapeHtml(safeImg)}" download="tungston-${Date.now()}.${dlExt}" class="inline-flex items-center gap-1 border border-[#FFB800] px-2 py-0.5 bg-[#FFB800] text-[#0B0C0D] font-black text-[10px]">${UI_SVG.download}<span>SAVE</span></a>
                   </div>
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
              <button type="button" class="msg-action-btn inline-flex items-center gap-1" onclick="speakAssistantMessage(${idx})">${UI_SVG.speaker}<span>LISTEN</span></button>
              <button type="button" class="msg-action-btn inline-flex items-center gap-1" onclick="buildAppFromMessage(${idx})" title="Turn this reply into an interactive HTML app in Playground"><span>BUILD APP ↗</span></button>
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
            <span id="msg-model-${idx}">${escapeHtml((msg.model || currentChatModel).toUpperCase())}</span>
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
  copyTextSafely(msg.content).then((ok) => showToast(ok ? 'Response copied to clipboard' : 'Copy blocked here'));
}

function buildAppFromMessage(idx) {
  const msg = getActiveConversation().messages[idx];
  if (!msg?.content) return;
  const spec = msg.content.replace(/```[\s\S]*?```/g, (m) => m.slice(0, 600)).trim().slice(0, 3200);
  switchView('playground', true);
  const inp = document.getElementById('prompt-input');
  if (inp) {
    inp.value = `Build an interactive web app based on this specification:\n\n${spec}`;
    if (typeof updatePromptUIState === 'function') updatePromptUIState();
  }
  if (typeof handlePlaygroundGenerate === 'function') {
    handlePlaygroundGenerate();
  }
}

function regenerateLastMessage() {
  if (isChatStreaming) return;
  const convo = getActiveConversation();
  if (!convo.messages.length) return;
  if (convo.messages[convo.messages.length - 1].role === 'assistant') {
    convo.messages.pop();
  }
  let userIdx = -1;
  for (let i = convo.messages.length - 1; i >= 0; i--) {
    if (convo.messages[i].role === 'user') { userIdx = i; break; }
  }
  if (userIdx === -1) return;
  const [lastUser] = convo.messages.splice(userIdx, 1);
  const attach = lastUser.attachments || [];
  const lower = String(lastUser.content || '').toLowerCase();
  const imgAttUrls = attach
    .filter((a) => a && a.dataUrl && /^data:image\/(png|jpeg|webp);base64,/i.test(a.dataUrl))
    .map((a) => a.dataUrl);
  if (lower.startsWith('/edit') && imgAttUrls.length) {
    const ep = lastUser.content.replace(/^\/edit\s*/i, '').trim();
    if (ep) { generateChatImage(ep, { userDisplay: lastUser.content, inputImages: imgAttUrls, userAttachments: attach, isEdit: true, autoDetected: false }); return; }
  } else if (imgAttUrls.length && shouldAutoEditImage(lastUser.content, attach, currentChatModel)) {
    generateChatImage(lastUser.content, { userDisplay: lastUser.content, inputImages: imgAttUrls, userAttachments: attach, isEdit: true, autoDetected: true });
    return;
  } else if (lower.startsWith('/image')) {
    const ip = lastUser.content.replace(/^\/image\s*/i, '').trim();
    if (ip) { generateChatImage(ip, { userDisplay: lastUser.content, autoDetected: false }); return; }
  } else if (shouldAutoGenerateImage(lastUser.content, attach, currentChatModel)) {
    generateChatImage(extractAutoImagePrompt(lastUser.content), { userDisplay: lastUser.content, autoDetected: true });
    return;
  }
  submitChatPrompt(lastUser.content, attach);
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

let homeBoxMode = 'ai';

const HOME_STARTERS = {
  ai: [
    { label: "Today's tech news", prompt: '/search What are the biggest tech and AI news stories today?' },
    { label: 'Explain quantum computing', prompt: 'Explain quantum computing in simple everyday terms.' },
    { label: 'Write a polite email', prompt: 'Write a short, polite follow-up email asking for a project update.' },
  ],
  app: [
    { label: 'Tip calculator', prompt: 'Build a clean tip & bill splitter calculator with dark mode.' },
    { label: 'Study timer', prompt: 'Build a simple Pomodoro study timer with 25 min focus and 5 min break alerts.' },
    { label: 'Portfolio page', prompt: 'Build a personal portfolio landing page with projects, bio, and contact button.' },
  ],
  img: [
    { label: 'Retro coffee poster', prompt: 'Cozy retro coffee shop at sunset in bold editorial poster style' },
    { label: 'Minimalist mountain logo', prompt: 'Minimalist geometric mountain peak logo badge on off-white paper' },
    { label: 'Rainy neon alley', prompt: 'Quiet rainy alley at night with warm lantern reflections, clean illustration' },
  ],
};

function renderHomeStarters() {
  const wrap = document.getElementById('home-starters');
  if (!wrap) return;
  const list = HOME_STARTERS[homeBoxMode] || HOME_STARTERS.ai;
  wrap.innerHTML = `<span class="home-starters__label">Try:</span>` + list
    .map((s, idx) => `<button type="button" class="starter-pill" onclick="runHomeStarter(${idx})">${escapeHtml(s.label)}</button>`)
    .join('');
}

function runHomeStarter(idx) {
  const list = HOME_STARTERS[homeBoxMode] || HOME_STARTERS.ai;
  const item = list[Number(idx)];
  if (!item) return;
  const inp = document.getElementById('home-chat-input');
  if (inp) inp.value = item.prompt;
  handleHomeChatSubmit();
}

function dismissOnboardingStrip() {
  const el = document.getElementById('onboarding-strip');
  if (el) el.style.display = 'none';
  try { localStorage.setItem('tungston:onboarding_dismissed', '1'); } catch (_) {}
}

function fillPlaygroundStarter(prompt) {
  const inp = document.getElementById('prompt-input');
  if (!inp) return;
  inp.value = prompt;
  if (typeof updatePromptUIState === 'function') updatePromptUIState();
  inp.focus();
  showToast('Example loaded — click Build App!');
}

function setHomeBoxMode(mode) {
  homeBoxMode = mode === 'app' ? 'app' : mode === 'img' ? 'img' : 'ai';
  document.getElementById('home-mode-ai')?.classList.toggle('active', homeBoxMode === 'ai');
  document.getElementById('home-mode-app')?.classList.toggle('active', homeBoxMode === 'app');
  document.getElementById('home-mode-img')?.classList.toggle('active', homeBoxMode === 'img');
  const inp = document.getElementById('home-chat-input');
  const btn = document.getElementById('home-composer-submit');
  if (inp) {
    inp.placeholder = homeBoxMode === 'app'
      ? "Describe an app to build (e.g. 'A clean Pomodoro timer')..."
      : homeBoxMode === 'img'
        ? "Describe an image to create (e.g. 'Cozy coffee shop poster')..."
        : "Ask anything, or say 'draw a...' to create an image...";
  }
  if (btn) btn.textContent = homeBoxMode === 'app' ? 'Build App ↵' : homeBoxMode === 'img' ? 'Create Image ↵' : 'Ask AI ↵';
  renderHomeStarters();
}

document.addEventListener('DOMContentLoaded', () => {
  try {
    if (localStorage.getItem('tungston:onboarding_dismissed') === '1') {
      const strip = document.getElementById('onboarding-strip');
      if (strip) strip.style.display = 'none';
    }
  } catch (_) {}
  renderHomeStarters();
});

window.runHomeStarter = runHomeStarter;
window.dismissOnboardingStrip = dismissOnboardingStrip;
window.fillPlaygroundStarter = fillPlaygroundStarter;

function handleHomeChatSubmit(e) {
  if (e) e.preventDefault();
  const homeInp = document.getElementById('home-chat-input');
  const text = (homeInp?.value || '').trim();
  if (!text) {
    switchView(homeBoxMode === 'app' ? 'playground' : 'ai');
    if (homeBoxMode === 'img' && !imageComposerMode) toggleImageComposerMode();
    return;
  }
  homeInp.value = '';
  if (homeBoxMode === 'app') {
    applyViewChange('playground');
    const pgInp = document.getElementById('prompt-input');
    if (pgInp) {
      pgInp.value = text;
      if (typeof updatePromptUIState === 'function') updatePromptUIState();
    }
    if (typeof handlePlaygroundGenerate === 'function') handlePlaygroundGenerate(text);
    return;
  }
  if (homeBoxMode === 'img') {
    applyViewChange('ai');
    generateChatImage(text, { userDisplay: text, autoDetected: false });
    return;
  }
  launchHomePreset(text);
}

function handleChatModelSelectChange(sel) {
  if (!sel) return;
  if (sel.value === '__more__') {
    unlockMoreModelsInSelect();
    sel.value = currentChatModel || 'jev-auto';
    showToast('All models unlocked in dropdown');
    return;
  }
  setChatModel(sel.value);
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

function shouldAutoEditImage(prompt, attachments = [], modelId = 'jev-auto') {
  if ((modelId || 'jev-auto').trim().toLowerCase() !== 'jev-auto') return false;
  const raw = String(prompt || '').trim();
  if (!raw || raw.length < 3 || raw.length > 600) return false;
  if (raw.startsWith('/')) return false;
  const hasRaster = Array.isArray(attachments) && attachments.some(
    (a) => a && typeof a.dataUrl === 'string' && /^data:image\/(png|jpeg|webp);base64,/i.test(a.dataUrl)
  );
  if (!hasRaster) return false;

  const lower = raw.toLowerCase();
  // Defer analysis / Q&A / OCR / coding prompts to vision chat
  if (/^\s*(?:what\b|who\b|where\b|when\b|why\b|how\s+(?:many|much|old|tall|big|do|does|can|to)|is\s+this|are\s+these|can\s+you\s+(?:explain|read|tell|describe|identify|summarize|translate|solve|debug|check|count|find|write\s+code|convert\s+to\s+html)|describe\b|explain\b|analyze\b|analyse\b|read\b|ocr\b|transcribe\b|translate\b|summarize\b|identify\b|detect\b|count\b|solve\b|debug\b|review\b|rate\b|critique\b|check\b|tell\s+me\b|help\s+me\s+(?:understand|solve|debug|read))\b/i.test(lower)) {
    return false;
  }
  if (/\b(?:write\s+(?:code|html|css|js|python)|convert\s+(?:this\s+)?to\s+(?:html|code|css|react|tailwind)|build\s+a\s+(?:website|app|page))\b/i.test(lower)) {
    return false;
  }
  // Natural image-editing cues
  return /\b(?:edit|modify|change|replace|remove|erase|delete|add|put|place|turn\s+(?:this|it|him|her|the|them)|make\s+(?:this|it|him|her|the|them|me|my)|transform|restyle|style\s+(?:this|it)|colorize|recolor|brighten|darken|lighten|blur|unblur|sharpen|restore|retouch|fix|enhance|upscale|cartoonize|pixelate|swap|wear|wearing|give\s+(?:him|her|it|me|them)|crop|flip|mirror|background|sky|sunset|nighttime|daytime|black\s+and\s+white|b&w|grayscale|greyscale|sepia|vintage|retro|cyberpunk|neon|anime|oil\s+painting|watercolor|sketch|pencil|comic|3d|cinematic|snow|rain|sunglasses|hat|jacket|hair|color|colour|lighting|shadows?|filter|aesthetic|minimalist|glowing|gold|red|blue|green|purple|pink|yellow|white|black|dark|bright|warm|cool)\b/i.test(lower);
}

function shouldAutoGenerateImage(prompt, attachments = [], modelId = 'jev-auto') {
  if ((modelId || 'jev-auto').trim().toLowerCase() !== 'jev-auto') return false;
  const raw = String(prompt || '').trim();
  if (!raw || raw.length < 4 || raw.length > 500) return false;
  if (raw.startsWith('/')) return false;
  if (/```[\s\S]*```/.test(raw)) return false;
  if (Array.isArray(attachments) && attachments.some((a) => a && (a.dataUrl || String(a.mimeType || '').startsWith('image/')))) {
    return false;
  }

  const lower = raw.toLowerCase();
  if (/\b(website|webpage|web\s*app|webapp|landing\s*page|portfolio|dashboard|html|css|javascript|typescript|python|react|vue|svelte|tailwind|regex|sql|api|script|code|function|component|tag|<img>|ascii|mermaid|flowchart|codebase|markdown|latex|equation|spreadsheet)\b/i.test(lower)) {
    return false;
  }
  if (/^\s*(?:how\s+(?:do|to|can|does)|what\s+(?:is|are|does)|why\s+(?:is|are|do|does)|when\s+|where\s+|who\s+|explain|describe|analyze|analyse|summarize|compare|identify|inspect|detect|classify|find\s+(?:an?\s+)?(?:image|picture|photo)|search\s+(?:for\s+)?(?:images?|pictures?|photos?)|resize|compress|convert|crop|upscale|encode|decode|base64)\b/i.test(lower)) {
    return false;
  }
  if (/\b(?:draw\s+(?:conclusions?|comparisons?|parallels?|lines?\s+between|attention)|paint\s+(?:a\s+)?(?:clear\s+)?picture\s+of\s+(?:the\s+)?(?:economy|situation|market)|big\s+picture|mental\s+picture|(?:in|from|on)\s+this\s+(?:image|photo|picture)|attached\s+(?:image|photo|picture)|uploaded\s+(?:image|photo|picture))\b/i.test(lower)) {
    return false;
  }

  const verbs = '(?:generate|create|make|draw|paint|sketch|render|illustrate|design|craft|produce|imagine|visualize|visualise|depict)';
  const nouns = '(?:images?|pictures?|pics?|photos?|photographs?|illustrations?|paintings?|drawings?|sketches?|artworks?|portraits?|avatars?|pfps?|wallpapers?|banners?|posters?|logos?|icons?|stickers?|memes?|thumbnails?|concept\\s*art|3d\\s*renders?|digital\\s*art)';

  if (new RegExp(`\\b${verbs}\\s+(?:me\\s+)?(?:an?\\s+|some\\s+|more\\s+|another\\s+)?(?:[a-z0-9-]+\\s+){0,4}${nouns}\\b`, 'i').test(lower)) {
    return true;
  }
  if (/^(?:(?:can|could|would)\s+you\s+(?:please\s+)?)?(?:please\s+|pls\s+|just\s+|now\s+)?(?:draw|paint|sketch|illustrate|visualize|visualise)\s+(?:me\s+)?(?:an?\s+|the\s+)?\S+/i.test(lower)) {
    return true;
  }
  if (new RegExp(`^(?:(?:i\\s+(?:want|need)|give\\s+me|show\\s+me|let'?s\\s+(?:make|create|generate|see)|can\\s+i\\s+get)\\s+)?(?:an?\\s+)?(?:[a-z0-9-]+\\s+){0,3}${nouns}\\s+(?:of|for|showing|with|featuring|depicting|about)\\b`, 'i').test(lower)) {
    return true;
  }
  return new RegExp(`^${nouns}\\s*[:\\-]\\s*\\S+`, 'i').test(lower);
}

function extractAutoImagePrompt(prompt) {
  let out = String(prompt || '').trim();
  out = out.replace(/^(?:(?:hey|hi)\s+(?:tungston|ai)[,!\s]+)?(?:can|could|would|will)\s+you\s+(?:please\s+)?|(?:please|pls)\s+/i, '').trim();
  out = out.replace(/^(?:i\s+(?:want|need)|give\s+me|show\s+me|can\s+i\s+get|let'?s\s+(?:make|create|generate))\s+/i, '').trim();
  out = out.replace(
    /^(?:(?:generate|create|make|draw|paint|sketch|render|illustrate|design|craft|produce|imagine|visualize|visualise|depict)\s+(?:me\s+)?)?(?:an?\s+|some\s+)?(?:images?|pictures?|pics?|photos?|photographs?|artworks?)\s+(?:of|showing|with|featuring|depicting|about)\s+/i,
    ''
  ).trim();
  out = out.replace(/^(?:generate|create|make|draw|design|craft|produce|render|imagine|visualize|visualise|depict)\s+(?:me\s+)?/i, '').trim();
  out = out.replace(/[?.!]+$/, '').trim();
  return out || String(prompt || '').trim();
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

  // Secret Easter Egg slash commands (local, zero API cost — preserve staged attachments!)
  const lowerCmd = prompt.toLowerCase();
  if (['/coffee', '/tungsten', '/74', '/flip', '/roll', '/matrix', '/party', '/disco', '/retro', '/confetti'].includes(lowerCmd)) {
    const convo = getActiveConversation();
    const nowEgg = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    convo.messages.push({ role: 'user', content: prompt, time: nowEgg });
    let reply = '';
    if (lowerCmd === '/coffee') {
      reply = '```\n   ( (\n    ) )\n  ........\n  |      |]\n  \\      /\n   `----\'\n```\n**Fresh espresso brewed at 3,422°C.** Back to shipping!';
      triggerConfettiEgg(18);
    } else if (lowerCmd === '/flip') {
      const flipped = document.documentElement.classList.toggle('tungston-flipped');
      reply = flipped ? 'Gravity reversed! Type `/flip` again to fix.' : 'Gravity restored! Welcome back right-side up.';
    } else if (lowerCmd === '/roll') {
      triggerBarrelRoll();
      reply = 'Doing a W-74 barrel roll!';
    } else if (lowerCmd === '/matrix') {
      triggerMatrixRainEgg();
      reply = 'Entering the W-74 Matrix (click anywhere on the rain to exit early).';
    } else if (lowerCmd === '/party' || lowerCmd === '/disco') {
      triggerDiscoEgg();
      reply = 'Disco mode activated across all 6 Brutalist tones!';
    } else if (lowerCmd === '/retro') {
      const crtOn = document.documentElement.classList.toggle('tungston-crt');
      reply = crtOn ? 'Retro CRT scanlines **ON**. Type `/retro` again to turn off.' : 'Retro CRT scanlines **OFF**.';
    } else if (lowerCmd === '/confetti') {
      triggerConfettiEgg(55);
      reply = 'Confetti launched!';
    } else {
      triggerConfettiEgg(30);
      reply = '**ELEMENT 74 // WOLFRAM (W)**\n- **Melting Point:** 3,422°C (highest of all pure metals)\n- **Density:** 19.25 g/cm³\n- **Built For:** Running heavy-duty AI & instant apps without melting.';
    }
    convo.messages.push({ role: 'assistant', content: reply, model: 'W-74 EASTER EGG', time: nowEgg });
    saveConversations();
    renderChatUI();
    if (typeof playMechanicalClick === 'function') playMechanicalClick(780);
    return;
  }

  const attachmentsToSend = [...stagedAttachments];
  stagedAttachments = [];
  renderStagedAttachments();

  // Check Image Editing (/edit or pasted image + edit instruction), Image Mode, /image, or natural AUTO image intent
  const lowerPrompt = prompt.toLowerCase();
  const pastedRasterUrls = attachmentsToSend
    .filter((a) => a && typeof a.dataUrl === 'string' && /^data:image\/(png|jpeg|webp);base64,/i.test(a.dataUrl))
    .map((a) => a.dataUrl);
  const isExplicitEditCmd = lowerPrompt.startsWith('/edit');
  const isAutoEditIntent = !isExplicitEditCmd && !lowerPrompt.startsWith('/image') && shouldAutoEditImage(prompt, attachmentsToSend, currentChatModel);

  if ((isExplicitEditCmd || isAutoEditIntent) && pastedRasterUrls.length) {
    const editPrompt = isExplicitEditCmd
      ? prompt.replace(/^\/edit\s*/i, '').trim()
      : prompt;
    if (!editPrompt) {
      showToast('Describe what to change after /edit');
      return;
    }
    if (imageComposerMode) toggleImageComposerMode();
    await generateChatImage(editPrompt, {
      userDisplay: prompt,
      userAttachments: attachmentsToSend,
      inputImages: pastedRasterUrls,
      isEdit: true,
      autoDetected: isAutoEditIntent,
    });
    return;
  }

  const isExplicitImageCmd = imageComposerMode || lowerPrompt.startsWith('/image');
  const isAutoImageIntent = !isExplicitImageCmd && shouldAutoGenerateImage(prompt, attachmentsToSend, currentChatModel);

  if (isExplicitImageCmd || isAutoImageIntent) {
    const imgPrompt = isExplicitImageCmd
      ? prompt.replace(/^\/image\s*/i, '').trim()
      : extractAutoImagePrompt(prompt);
    if (!imgPrompt) {
      showToast('Provide a prompt after /image');
      return;
    }
    if (imageComposerMode) toggleImageComposerMode();
    await generateChatImage(imgPrompt, {
      userDisplay: prompt,
      autoDetected: isAutoImageIntent,
    });
    return;
  }

  await submitChatPrompt(prompt, attachmentsToSend);
}

async function generateChatImage(prompt, options = {}) {
  const convo = getActiveConversation();
  const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const displayPrompt = options.userDisplay || prompt;
  const isAutoDetected = Boolean(options.autoDetected);
  const inputImages = Array.isArray(options.inputImages) ? options.inputImages : [];
  const isEdit = Boolean(options.isEdit && inputImages.length);
  const userAttachments = Array.isArray(options.userAttachments) ? options.userAttachments : [];
  if (!convo.messages.length) convo.title = `${isEdit ? 'EDIT' : 'IMG'}: ${prompt.slice(0, 26)}`;

  convo.messages.push({
    role: 'user',
    content: displayPrompt,
    attachments: userAttachments.length
      ? userAttachments.map((a) => ({ id: a.id, name: a.name, mimeType: a.mimeType, dataUrl: a.dataUrl }))
      : undefined,
    time: nowStr,
  });
  const pendingIdx = convo.messages.length;
  convo.messages.push({
    role: 'assistant',
    content: '',
    model: isEdit ? 'IMAGE EDIT' : isAutoDetected ? 'JEV -> AUTO IMAGE' : 'VISUAL SYNTHESIS',
    time: nowStr,
    streaming: true,
    statusLabel: isEdit
      ? 'Editing your image with AI...'
      : isAutoDetected ? 'Auto-detected image · Creating visual...' : 'Synthesizing visual matrix...',
  });
  renderChatUI();
  isChatStreaming = true;
  toggleChatControls(true);
  chatAbortController = new AbortController();

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (currentAuthSession?.access_token) headers['Authorization'] = `Bearer ${currentAuthSession.access_token}`;
    const byokKey = localStorage.getItem(BYOK_KEY);
    const byokProv = (localStorage.getItem(BYOK_PROVIDER_KEY) || 'groq').toLowerCase();
    const byokTav = localStorage.getItem(BYOK_TAVILY_KEY);
    if (byokKey && (byokProv === 'gemini' || byokProv === 'groq')) {
      headers['x-byok-key'] = byokKey;
      headers['x-byok-provider'] = byokProv;
    }
    if (byokTav) headers['x-tavily-key'] = byokTav;

    const imgEngine = document.getElementById('image-engine-select')?.value || 'auto';
    const payload = {
      prompt,
      engine: imgEngine,
      webSearch: isEdit ? 'off' : webSearchMode,
      groqModel: currentChatModel,
    };
    if (isEdit) payload.inputImages = inputImages;

    const res = await fetch(IMAGE_API_ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: chatAbortController.signal,
    });
    const json = await res.json();
    if (!res.ok || !json.images?.length) throw new Error(json.error || (isEdit ? 'Image editing failed' : 'Image synthesis failed'));

    const engineLabel = json.engine === 'cloudflare-flux-2-edit'
      ? 'FLUX.2 EDIT'
      : json.engine === 'gemini-image-edit'
        ? 'GEMINI EDIT'
        : json.engine === 'gemini-image'
          ? 'GEMINI IMAGE'
          : json.engine === 'svg-diagram'
            ? 'SVG'
            : 'FLUX.1';
    convo.messages[pendingIdx] = {
      role: 'assistant',
      isImage: true,
      imageUrl: json.images[0],
      headerTag: isEdit ? 'EDITED IMAGE' : isAutoDetected ? 'AUTO IMAGE' : 'GENERATED IMAGE',
      modelBadge: isAutoDetected ? `AUTO -> ${engineLabel}` : engineLabel,
      prompt: json.webGrounded ? `${prompt} (Web Grounded · ${engineLabel})` : prompt,
      time: nowStr
    };
    saveConversations();
    scheduleThreadSync(convo);
    renderChatUI();
    showToast(isEdit ? 'Image edited!' : 'Image created!');
  } catch (err) {
    convo.messages[pendingIdx] = err?.name === 'AbortError'
      ? { role: 'assistant', content: '[Generation stopped by user]', time: nowStr }
      : { role: 'assistant', content: `**[IMAGE ERROR]**: ${err?.message || 'Unable to process image'}`, time: nowStr };
    saveConversations();
    renderChatUI();
  } finally {
    isChatStreaming = false;
    chatAbortController = null;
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
    ? 'Searching the web...'
    : webSearchMode === 'auto'
      ? 'Checking & typing...'
      : 'On it...';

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
  let parsedRoute = null;
  let cleanBodyText = '';
  let streamRenderTimer = null;

  const parseStreamBuffer = (buf) => {
    let working = buf;
    while (true) {
      const routeMatch = working.match(/^\[\[TUNGSTON_ROUTE\]\]([\s\S]*?)\[\[\/TUNGSTON_ROUTE\]\]\n?/);
      if (routeMatch) {
        try { parsedRoute = JSON.parse(routeMatch[1]); } catch (_) {}
        working = working.slice(routeMatch[0].length);
        continue;
      }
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
      const prefixes = ['[[TUNGSTON_ROUTE]]', '[[TUNGSTON_SOURCES]]', '[[TUNGSTON_WARN]]'];
      if (prefixes.some((p) => p.startsWith(working))) return '';
      if (prefixes.some((p) => working.startsWith(p))) return '';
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
    const supportsImageBytes = Boolean(!byokKey || ['openrouter', 'gemini', 'kilo'].includes(byokProvider));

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
          ...(supportsImageBytes && a.dataUrl ? { dataUrl: a.dataUrl } : {})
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
      if (parsedRoute) {
        const badgeText = `JEV -> ${parsedRoute.model} [${parsedRoute.tier}]`.toUpperCase();
        convo.messages[assistantIdx].model = badgeText;
        const modelEl = document.getElementById(`msg-model-${assistantIdx}`);
        if (modelEl && modelEl.textContent !== badgeText) modelEl.textContent = badgeText;
      }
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
      if (done) {
        const tail = decoder.decode();
        if (tail) {
          rawStreamBuffer += tail;
          cleanBodyText = parseStreamBuffer(rawStreamBuffer);
          convo.messages[assistantIdx].content = cleanBodyText;
        }
        break;
      }
      rawStreamBuffer += decoder.decode(value, { stream: true });
      cleanBodyText = parseStreamBuffer(rawStreamBuffer);

      convo.messages[assistantIdx].content = cleanBodyText;
      if (parsedRoute) convo.messages[assistantIdx].model = `JEV -> ${parsedRoute.model} [${parsedRoute.tier}]`.toUpperCase();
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
    scheduleThreadSync(convo);
    if (continuousVoiceReplies && convo.messages[assistantIdx].content) {
      speakRawText(convo.messages[assistantIdx].content);
    }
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
    const cleanErr = /failed to fetch|networkerror|load failed/i.test(err?.message || '')
      ? 'Connection dropped before finishing — hit Regenerate or try again.'
      : (err?.message || 'Unable to reach AI right now — please try again.');
    convo.messages[assistantIdx].content =
      err.name === 'AbortError'
        ? (cleanBodyText || '') + '\n\n*[Generation halted]*'
        : `**Couldn't finish reply**: ${cleanErr}`;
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
  scheduleWorkSync();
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
  if (lbl) lbl.textContent = active ? active.name.toUpperCase().slice(0, 10) : 'Notes';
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
  if (tab === 'connectors') loadConnectors();
}

function closeSettingsModal() {
  document.getElementById('settings-modal')?.classList.remove('open');
}

function setSettingsTab(tab) {
  ['keys', 'connectors', 'session', 'guide'].forEach((t) => {
    document.getElementById(`set-tab-${t}`)?.classList.toggle('active', t === tab);
    document.getElementById(`settings-pane-${t}`)?.classList.toggle('hidden', t !== tab);
  });
  if (tab === 'connectors') loadConnectors();
}

function saveByokKeys() {
  const key = (document.getElementById('byok-key-input')?.value || '').trim();
  const prov = document.getElementById('byok-provider-select')?.value || 'groq';
  const tavKey = (document.getElementById('byok-tavily-input')?.value || '').trim();

  if (key) {
    const rule = {
      groq: /^gsk_[A-Za-z0-9_-]{16,}$/,
      gemini: /^(?:AIza|AQ\.)[A-Za-z0-9_-]{18,}$/,
      openrouter: /^sk-or-[A-Za-z0-9_-]{16,}$/,
      kilo: /^kilo_[A-Za-z0-9_-]{16,}$/,
      cerebras: /^csk-[A-Za-z0-9_-]{16,}$/,
    }[prov];
    if (rule && !rule.test(key)) {
      showToast(`Key doesn't match ${prov.toUpperCase()} format — check provider dropdown`);
      return;
    }
    localStorage.setItem(BYOK_KEY, key);
    localStorage.setItem(BYOK_PROVIDER_KEY, prov);
  } else {
    localStorage.removeItem(BYOK_KEY);
    localStorage.removeItem(BYOK_PROVIDER_KEY);
  }

  if (tavKey) {
    if (!/^tvly-[A-Za-z0-9_-]{12,}$/.test(tavKey)) {
      showToast('Tavily key should start with tvly-');
      return;
    }
    localStorage.setItem(BYOK_TAVILY_KEY, tavKey);
  } else {
    localStorage.removeItem(BYOK_TAVILY_KEY);
  }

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
    badge.textContent = hasLlm ? 'KEY ON' : 'OPEN';
    badge.style.color = hasLlm ? 'var(--filament)' : '';
  }
  if (meta) {
    meta.textContent = hasLlm
      ? `Using your personal API key${hasTav ? ' + web search key' : ''}`
      : 'Tip: Paste an image to edit it, or say "draw a..." for a new one';
  }
}

function handleClearAllFromSettings() {
  const btn = document.getElementById('btn-settings-clear');
  if (!btn) return;
  if (btn.dataset.armed !== 'true') {
    btn.dataset.armed = 'true';
    btn.textContent = 'Click again to delete all chats';
    clearTimeout(settingsClearTimer);
    settingsClearTimer = setTimeout(() => {
      btn.dataset.armed = 'false';
      btn.textContent = 'Delete All Saved Chats';
    }, 3000);
    return;
  }
  clearTimeout(settingsClearTimer);
  btn.dataset.armed = 'false';
  btn.textContent = 'Delete All Saved Chats';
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

function exportAllChatsJson() {
  const payload = {
    source: 'tungston',
    exportedAt: new Date().toISOString(),
    conversations: conversations.slice(0, 30),
  };
  downloadFile(`tungston-chats-${Date.now()}.json`, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8;');
  showToast('Full archive exported (.json)');
}

const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024;
const MAX_IMPORT_SESSIONS = 8;
const MAX_IMPORT_MSGS = 30;
const MAX_IMPORT_MSG_CHARS = 12000;
const MAX_IMPORT_THREAD_JSON = 72000;

function extractChatGptMappingMessages(mapping, currentNode) {
  if (!mapping || typeof mapping !== 'object') return [];
  const orderedNodes = [];
  if (currentNode && mapping[currentNode]) {
    let cur = mapping[currentNode];
    const seen = new Set();
    while (cur && cur.id && !seen.has(cur.id)) {
      seen.add(cur.id);
      orderedNodes.push(cur);
      cur = cur.parent ? mapping[cur.parent] : null;
    }
    orderedNodes.reverse();
  } else {
    orderedNodes.push(
      ...Object.values(mapping).sort((a, b) => (a?.message?.create_time || 0) - (b?.message?.create_time || 0))
    );
  }
  const out = [];
  for (const node of orderedNodes) {
    const msg = node?.message;
    const roleRaw = msg?.author?.role;
    if (roleRaw !== 'user' && roleRaw !== 'assistant') continue;
    const parts = Array.isArray(msg?.content?.parts) ? msg.content.parts : typeof msg?.content?.text === 'string' ? [msg.content.text] : [];
    const text = parts
      .map((p) => (typeof p === 'string' ? p : p?.text || ''))
      .filter(Boolean)
      .join('\n')
      .trim();
    if (!text) continue;
    out.push({ role: roleRaw, content: text.slice(0, MAX_IMPORT_MSG_CHARS), time: '' });
  }
  return out;
}

function extractTextTranscriptMessages(raw) {
  const lines = String(raw || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let activeRole = null;
  let buf = [];
  const flush = () => {
    const body = buf.join('\n').trim();
    if (activeRole && body) {
      out.push({ role: activeRole, content: body.slice(0, MAX_IMPORT_MSG_CHARS), time: '' });
    }
    buf = [];
  };
  for (const line of lines) {
    const roleMatch = line.match(/^(?:#{1,3}\s*)?(?:\*\*)?(user|human|you|assistant|chatgpt|claude|gemini|grok|ai|tungston)(?:\*\*)?(?:\s*:|\s*$)/i);
    if (roleMatch && roleMatch[0].length < 40) {
      flush();
      const kw = roleMatch[1].toLowerCase();
      activeRole = kw === 'user' || kw === 'human' || kw === 'you' ? 'user' : 'assistant';
      const remainder = line.slice(roleMatch[0].length).replace(/^[:\-\s]+/, '').trim();
      if (remainder) buf.push(remainder);
    } else {
      buf.push(line);
    }
  }
  flush();
  return out;
}

function normalizeImportedConversation(titleRaw, msgsRaw, sourceTag) {
  const msgs = (Array.isArray(msgsRaw) ? msgsRaw : [])
    .filter((m) => m && typeof m.content === 'string' && m.content.trim())
    .slice(-MAX_IMPORT_MSGS)
    .map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content.trim().slice(0, MAX_IMPORT_MSG_CHARS),
      time: typeof m.time === 'string' ? m.time.slice(0, 16) : '',
      ...(m.role === 'assistant' && sourceTag ? { model: `IMPORTED · ${sourceTag}` } : {}),
    }));
  if (!msgs.length) return null;
  const session = createEmptySession(String(titleRaw || 'Imported Chat').trim().slice(0, 80) || 'Imported Chat');
  session.messages = msgs;
  while (JSON.stringify(session).length > MAX_IMPORT_THREAD_JSON && session.messages.length > 2) {
    session.messages.shift();
  }
  return JSON.stringify(session).length <= MAX_IMPORT_THREAD_JSON ? session : null;
}

function parseExternalChatPayload(rawText, fallbackName = 'Imported Chat') {
  const text = String(rawText || '').trim();
  if (!text) return [];
  const sessions = [];

  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.conversations)
          ? parsed.conversations
          : parsed?.mapping || parsed?.chat_messages || parsed?.messages
            ? [parsed]
            : [];

      // Case 1: Array of raw {role, content} messages
      if (list.length && list[0]?.role && typeof list[0]?.content === 'string' && !list[0]?.messages && !list[0]?.mapping) {
        const s = normalizeImportedConversation(fallbackName, list, 'JSON');
        return s ? [s] : [];
      }

      for (const item of list.slice(0, MAX_IMPORT_SESSIONS)) {
        if (!item || typeof item !== 'object') continue;
        if (item.mapping) {
          const msgs = extractChatGptMappingMessages(item.mapping, item.current_node);
          const s = normalizeImportedConversation(item.title || 'ChatGPT Chat', msgs, 'CHATGPT');
          if (s) sessions.push(s);
        } else if (Array.isArray(item.chat_messages)) {
          const msgs = item.chat_messages.map((m) => ({
            role: m?.sender === 'human' || m?.role === 'user' ? 'user' : 'assistant',
            content: typeof m?.text === 'string'
              ? m.text
              : Array.isArray(m?.content)
                ? m.content.map((p) => p?.text || '').join('\n')
                : String(m?.content || ''),
          }));
          const s = normalizeImportedConversation(item.name || item.title || 'Claude Chat', msgs, 'CLAUDE');
          if (s) sessions.push(s);
        } else if (Array.isArray(item.messages)) {
          const s = normalizeImportedConversation(item.title || fallbackName, item.messages, String(parsed?.source || 'JSON').toUpperCase());
          if (s) sessions.push(s);
        }
      }
      if (sessions.length) return sessions;
    } catch (_) {}
  }

  // Fallback: Markdown or plain text transcript
  const mdSections = text.split(/\n---\n/);
  for (const sec of mdSections.slice(0, MAX_IMPORT_SESSIONS)) {
    const titleMatch = sec.match(/^#{1,2}\s+(.+)$/m);
    const msgs = extractTextTranscriptMessages(sec);
    const s = normalizeImportedConversation(titleMatch?.[1] || fallbackName, msgs, 'TEXT');
    if (s) sessions.push(s);
  }
  return sessions;
}

function applyImportedChats(rawText, label) {
  const statusEl = document.getElementById('import-chats-status');
  const setStatus = (msg) => {
    if (!statusEl) return;
    statusEl.textContent = msg;
    statusEl.classList.remove('hidden');
  };
  if (rawText.length > MAX_IMPORT_FILE_BYTES) {
    setStatus('File or paste exceeds the 2 MB browser safety limit.');
    return showToast('Import capped at 2 MB to keep things fast.');
  }
  const imported = parseExternalChatPayload(rawText, label);
  if (!imported.length) {
    setStatus('No valid conversations found. Supports ChatGPT JSON, Claude JSON, Tungston JSON, or User:/Assistant: text.');
    return showToast('Could not detect chats in that input.');
  }
  conversations = [...imported, ...conversations].slice(0, 30);
  activeConversationId = imported[0].id;
  saveConversations();
  renderChatUI();
  updateContextGauge();
  const totalMsgs = imported.reduce((sum, s) => sum + s.messages.length, 0);
  setStatus(`Imported ${imported.length} chat(s) (${totalMsgs} msgs) locally — no server bombardment.`);
  if (isMemberSignedIn() && imported[0]) scheduleThreadSync(imported[0]);
  showToast(`Imported ${imported.length} chat(s) into Tungston AI!`);
}

async function handleImportChatsFile(inputEl) {
  const file = inputEl?.files?.[0];
  if (!file) return;
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    showToast('File too large (max 2 MB)');
    inputEl.value = '';
    return;
  }
  try {
    const txt = await file.text();
    applyImportedChats(txt, file.name.replace(/\.\w+$/, ''));
  } catch (_) {
    showToast('Could not read selected file');
  }
  inputEl.value = '';
}

function handleImportChatsPaste() {
  const ta = document.getElementById('import-chats-paste');
  const val = (ta?.value || '').trim();
  if (!val) return showToast('Paste a chat export or transcript first');
  applyImportedChats(val, 'Pasted Chat');
  if (ta) ta.value = '';
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function openUserAttachmentLightbox(msgIdx, attIdx) {
  const att = getActiveConversation().messages?.[msgIdx]?.attachments?.[attIdx];
  if (att?.dataUrl && isSafeImageDataUrl(att.dataUrl)) openImageLightbox(att.dataUrl);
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
  if (dl) {
    dl.href = url;
    const ext = url.startsWith('data:image/png') ? 'png'
      : url.startsWith('data:image/jpeg') ? 'jpg'
        : url.startsWith('data:image/webp') ? 'webp'
          : url.startsWith('data:image/gif') ? 'gif' : 'svg';
    dl.download = `tungston-render.${ext}`;
    dl.textContent = `DOWNLOAD .${ext.toUpperCase()}`;
  }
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
  { icon: '01', title: 'Focus Timer & Tasks', desc: 'Pomodoro countdown with saved to-do list', prompt: 'Create a brutalist Pomodoro Timer with sound alert and localStorage task tracker.' },
  { icon: '02', title: 'Invoice Generator', desc: 'Line items, tax total & print-ready view', prompt: 'Build an interactive client invoice generator with tax calculations and Print-to-PDF layout.' },
  { icon: '03', title: 'Project Task Board', desc: 'Drag-and-drop To Do / Doing / Done board', prompt: 'Create a 3-column Kanban board (To Do, Doing, Done) with drag and drop and localStorage saving.' },
  { icon: '04', title: 'Color Contrast Checker', desc: 'Check if text is easy to read on any color', prompt: 'Build a WCAG AA/AAA foreground-background color contrast calculator with live UI preview.' },
  { icon: '05', title: 'Note & Markdown Pad', desc: 'Write notes with live formatted preview', prompt: 'Create a clean split-screen Markdown editor with live HTML preview and export.' },
  { icon: '06', title: 'Mini Arcade Game', desc: 'Playable keyboard game with high score', prompt: 'Build an interactive HTML5 canvas arcade game with Web Audio sound effects and high score tracker.' }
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
    btn.innerHTML = `<div class="font-bold text-xs"><span class="px-1 mr-1" style="background:var(--ink);color:var(--filament-on-dark);">${escapeHtml(b.icon)}</span> ${escapeHtml(b.title)}</div><div class="text-[11px] opacity-70 mt-1">${escapeHtml(b.desc)}</div>`;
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
  let out = String(raw || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/\[stream error:[^\]]*\]/gi, '').trim();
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
let lastPreviewErrorMsg = '';
let lastPreviewNavToastAt = 0;

const TUNGSTON_PREVIEW_SHIM = `<script>window.tailwind=window.tailwind||{};(function(){var p=new Map(),s=0;var SELF_RE=/^https?:\\/\\/(?:tungston\\.pages\\.dev|[a-z0-9-]+\\.tungston\\.pages\\.dev|tungston\\.saisaran-llt723\\.workers\\.dev|tungston-hazel\\.vercel\\.app|localhost(?::\\d+)?|127\\.0\\.0\\.1(?::\\d+)?)(?:\\/|$|\\?|#)/i;function notifyNav(h){try{window.parent.postMessage({__tungston_preview_nav:String(h||'/').slice(0,120)},'*');}catch(_){}}document.addEventListener('click',function(e){if(e.defaultPrevented)return;var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a)return;var raw=(a.getAttribute('href')||'').trim();if(!raw)return;if(raw.charAt(0)==='#'){e.preventDefault();if(raw==='#'||raw==='#top'){window.scrollTo({top:0,behavior:'smooth'});return;}var id=raw.slice(1);var tgt=document.getElementById(id)||document.getElementsByName(id)[0];if(tgt)tgt.scrollIntoView({behavior:'smooth'});return;}if(/^(?:mailto:|tel:|sms:|blob:|data:)/i.test(raw)||a.hasAttribute('download'))return;if(/^https?:\\/\\//i.test(raw)&&!SELF_RE.test(raw)){a.target='_blank';a.rel='noopener noreferrer';return;}e.preventDefault();if(raw==='/'||raw==='./'||raw==='index.html'||raw==='/index.html')window.scrollTo({top:0,behavior:'smooth'});notifyNav(raw);});document.addEventListener('submit',function(e){if(e.defaultPrevented)return;var f=e.target;if(!f||f.tagName!=='FORM')return;var act=(f.getAttribute('action')||'').trim();if(!act||act.charAt(0)==='/'||!/^https?:\\/\\//i.test(act)||SELF_RE.test(act)){e.preventDefault();notifyNav('form submit');}});window.addEventListener('error',function(e){try{window.parent.postMessage({__tungston_preview_err:true,message:(e.message||'Script error')+(e.lineno?' (line '+e.lineno+')':'')},'*');}catch(_){}});window.addEventListener('unhandledrejection',function(e){try{window.parent.postMessage({__tungston_preview_err:true,message:'Promise rejected: '+(e.reason?.message||String(e.reason||'error'))},'*');}catch(_){}});window.addEventListener('message',function(e){var m=e&&e.data;if(!m||m.__tungston_db_res!==true)return;var entry=p.get(m.reqId);if(!entry)return;p.delete(m.reqId);clearTimeout(entry.t);if(m.ok)entry.res(m.result);else entry.rej(new Error(m.error||'Tungston DB error'));});function callHost(action,col,data,opts){return new Promise(function(resolve,reject){if(typeof col!=='string'||!col.trim()){reject(new Error('Collection name must be a non-empty string.'));return;}var cleanCol=col.trim();var payloadData=undefined;if(action==='save'){if(data===undefined){reject(new Error('Tungston.save requires data to save.'));return;}try{payloadData=data===null?null:JSON.parse(JSON.stringify(data));}catch(err){reject(new Error('Data must be JSON-serializable.'));return;}}if(!window.parent||window.parent===window){reject(new Error('Tungston host unavailable.'));return;}var reqId='tdb_'+(++s)+'_'+Math.random().toString(36).slice(2,7);var t=setTimeout(function(){if(p.has(reqId)){p.delete(reqId);reject(new Error('Tungston DB request timed out.'));}},15000);p.set(reqId,{res:resolve,rej:reject,t:t});window.parent.postMessage({__tungston_db:true,reqId:reqId,action:action,collection:cleanCol,data:payloadData,options:opts||null},'*');});}window.Tungston={save:function(collection,data){return callHost('save',collection,data);},load:function(collection,options){return callHost('load',collection,undefined,options);}};})();<\/script>`;

function injectPreviewTungstonShim(htmlCode) {
  const html = String(htmlCode || '')
    .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, '')
    .replace(/<base\b[^>]*>/gi, '');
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
  const fgFrame = document.getElementById('forgery-canvas');
  const arenaA = document.getElementById('arena-frame-a');
  const arenaB = document.getElementById('arena-frame-b');
  const msg = ev.data;
  const isKnownPreview =
    (previewFrame && ev.source === previewFrame.contentWindow) ||
    (fgFrame && ev.source === fgFrame.contentWindow) ||
    (arenaA && ev.source === arenaA.contentWindow) ||
    (arenaB && ev.source === arenaB.contentWindow);
  if (msg && msg.__tungston_preview_nav && isKnownPreview) {
    const now = Date.now();
    if (now - lastPreviewNavToastAt > 1500) {
      lastPreviewNavToastAt = now;
      showToast('Kept navigation inside app preview');
    }
    return;
  }
  if (!previewFrame || ev.source !== previewFrame.contentWindow) return;
  if (msg && msg.__tungston_preview_err === true) {
    showPlaygroundError(String(msg.message || 'Runtime script error'));
    return;
  }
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

const PG_DRAFT_STORAGE_KEY = 'tungston:pg_draft_v1';
let lastRenderedIframeHtml = null;

function savePlaygroundDraft() {
  try {
    if (!currentHtml || !currentHtml.trim()) {
      localStorage.removeItem(PG_DRAFT_STORAGE_KEY);
      return;
    }
    if (currentHtml.length > 350000) return;
    localStorage.setItem(
      PG_DRAFT_STORAGE_KEY,
      JSON.stringify({
        html: currentHtml,
        version: playgroundVersion,
        prompt: document.getElementById('prompt-input')?.value || '',
      })
    );
  } catch (_) {}
}

function restorePlaygroundDraft() {
  if (currentHtml && currentHtml.trim()) return;
  try {
    const raw = localStorage.getItem(PG_DRAFT_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed?.html && typeof parsed.html === 'string' && parsed.html.trim().length > 20) {
      currentHtml = parsed.html;
      playgroundVersion = Number(parsed.version) || 1;
      const inp = document.getElementById('prompt-input');
      if (inp && !inp.value && parsed.prompt) {
        inp.value = parsed.prompt;
        updatePromptUIState();
      }
    }
  } catch (_) {}
}

function updatePlaygroundCanvasStateUI(hasAppOverride) {
  const hasAppHtml = typeof hasAppOverride === 'boolean'
    ? hasAppOverride
    : Boolean(currentHtml && currentHtml.trim());
  const chip = document.getElementById('pg-canvas-state');
  if (chip) chip.classList.toggle('hidden', !hasAppHtml);
  const inp = document.getElementById('prompt-input');
  if (inp) {
    inp.placeholder = hasAppHtml
      ? 'Describe an update to this app (or click Start Fresh Canvas above)...'
      : "Describe what you want to build (e.g. 'A clean tip calculator' or 'A study timer')...";
  }
}

function clearPlaygroundCanvasOnly() {
  currentHtml = '';
  renderIframe('');
  savePlaygroundDraft();
  showToast('Blank canvas ready — your prompt was kept');
}

function renderIframe(html) {
  dismissPlaygroundError();
  const hasAppHtml = Boolean(html && html.trim());
  const effectiveHtml = hasAppHtml ? html : BLANK_CANVAS_HTML;
  const iframe = document.getElementById('preview-iframe');
  if (iframe && effectiveHtml !== lastRenderedIframeHtml) {
    lastRenderedIframeHtml = effectiveHtml;
    const fresh = iframe.cloneNode(false);
    fresh.srcdoc = hasAppHtml ? injectPreviewTungstonShim(effectiveHtml) : effectiveHtml;
    iframe.replaceWith(fresh);
  }
  updatePlaygroundCanvasStateUI(hasAppHtml);
  updateCodeDisplayOnly(hasAppHtml ? html : '<!-- Blank canvas: describe an app to generate standalone HTML5 -->');
}

function loadBlueprint(idx) {
  const b = Array.isArray(BLUEPRINTS) ? BLUEPRINTS[Number(idx) || 0] : null;
  if (!b) return;
  const inp = document.getElementById('prompt-input');
  if (inp) inp.value = b.prompt;
  currentHtml = '';
  updatePromptUIState();
  handlePlaygroundGenerate(b.prompt);
}

function resetPlaygroundFresh() {
  currentHtml = '';
  const inpEl = document.getElementById('prompt-input');
  if (inpEl) inpEl.value = '';
  renderIframe('');
  updatePromptUIState();
  savePlaygroundDraft();
  showToast('Ready for a brand new app');
}

async function streamPlaygroundAttempt(headers, payload, onChunk) {
  const controller = new AbortController();
  let idleTimer = setTimeout(() => controller.abort(new Error('Builder took too long to respond')), 38000);
  const resetIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => controller.abort(new Error('Builder stream stalled mid-output')), 28000);
  };
  let accumulated = '';
  let routedBy = '';
  try {
    const res = await fetch(PLAYGROUND_API, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    routedBy = res.headers.get('x-jev-model') || '';
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const e = new Error(err.error || `Build failed (${res.status})`);
      e.status = res.status;
      e.routedBy = routedBy;
      throw e;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
      resetIdle();
      const { done, value } = await reader.read();
      if (done) {
        const tail = decoder.decode();
        if (tail) {
          accumulated += tail;
          onChunk(accumulated);
        }
        break;
      }
      accumulated += decoder.decode(value, { stream: true });
      onChunk(accumulated);
    }
    const hadStreamError = /\[stream error:/i.test(accumulated);
    const cleanedHtml = stripHtmlFences(accumulated);
    const isClosedDocument = /<\/html>\s*$/i.test(cleanedHtml);
    const looksLikeHtml = cleanedHtml.toLowerCase().includes('<html') || cleanedHtml.toLowerCase().includes('<!doctype');
    return { accumulated, routedBy, cleanedHtml, ok: Boolean(cleanedHtml && looksLikeHtml && isClosedDocument && !hadStreamError) };
  } finally {
    clearTimeout(idleTimer);
  }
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
  const statusEl = document.getElementById('pg-build-status-text');
  if (btn) { btn.disabled = true; btn.textContent = 'BUILDING APP...'; }
  if (statusEl) statusEl.textContent = 'BUILDING STANDALONE HTML5...';
  overlay?.classList.remove('hidden');

  if (window.innerWidth < 1024) setMobilePlaygroundTab('preview');

  const isRefine = Boolean(currentHtml && currentHtml.trim());

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (currentAuthSession?.access_token) headers['Authorization'] = `Bearer ${currentAuthSession.access_token}`;
    const byokKey = localStorage.getItem(BYOK_KEY);
    const byokProvider = (localStorage.getItem(BYOK_PROVIDER_KEY) || 'groq').toLowerCase();
    if (byokKey) {
      headers['x-byok-key'] = byokKey;
      headers['x-byok-provider'] = byokProvider;
    }

    const excludeModels = [];
    let finalBuild = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) {
        if (statusEl) statusEl.textContent = `SWITCHING TO BACKUP BUILDER (${attempt + 1}/3)...`;
        if (btn) btn.textContent = 'RETRYING BACKUP...';
      }
      try {
        const res = await streamPlaygroundAttempt(
          headers,
          { prompt, existingHtml: isRefine ? currentHtml : null, ...(excludeModels.length ? { excludeModels } : {}) },
          (acc) => updateCodeDisplayOnly(acc)
        );
        if (res.ok) {
          finalBuild = res;
          break;
        }
        const badModel = res.routedBy || (!excludeModels.length ? 'gemini-3-flash-preview' : '');
        if (badModel && !excludeModels.includes(badModel)) excludeModels.push(badModel);
      } catch (attemptErr) {
        if (attemptErr?.status && [400, 401, 403, 413, 429].includes(attemptErr.status)) throw attemptErr;
        const badModel = attemptErr?.routedBy || (!excludeModels.length ? 'gemini-3-flash-preview' : '');
        if (badModel && !excludeModels.includes(badModel)) excludeModels.push(badModel);
        if (attempt === 2) throw attemptErr;
      }
    }

    if (finalBuild?.ok) {
      currentHtml = finalBuild.cleanedHtml;
      renderIframe(currentHtml);
      playgroundVersion++;
      playgroundHistory.unshift({ version: playgroundVersion, prompt, html: currentHtml, mode: playgroundGenerationMode });
      playgroundHistory = playgroundHistory.slice(0, 30);
      renderRevisionsList();
      savePlaygroundDraft();
      scheduleWorkSync();
      showToast(finalBuild.routedBy ? `App v${playgroundVersion} built (${finalBuild.routedBy})` : `App v${playgroundVersion} built cleanly`);
    } else {
      showToast('Builder engines are busy right now — please retry in a moment');
    }
  } catch (err) {
    showToast(err?.message || 'App build failed');
  } finally {
    isPlaygroundGenerating = false;
    if (statusEl) statusEl.textContent = 'Building your app...';
    overlay?.classList.add('hidden');
    if (btn) { btn.disabled = false; btn.innerHTML = `${UI_SVG.bolt}<span>Build App</span>`; }
  }
}

function renderRevisionsList() {
  const c = document.getElementById('revisions-container');
  const b = document.getElementById('revision-count-badge');
  if (b) b.textContent = `(${playgroundHistory.length})`;
  if (!c) return;
  if (!playgroundHistory.length) {
    c.innerHTML = '<div class="empty-box">No saved versions yet — describe an app above and click Build App.</div>';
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
  savePlaygroundDraft();
  showToast(`Restored v${r.version}`);
}

function copyPlaygroundHtml() {
  if (!currentHtml) {
    showToast('Build an app first to copy its HTML');
    return;
  }
  copyTextSafely(currentHtml).then((ok) => showToast(ok ? 'HTML copied to clipboard' : 'Copy blocked here'));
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
  ['auth-modal', 'projects-modal', 'settings-modal', 'image-lightbox-modal', 'publish-modal', 'drop-modal', 'url-extract-modal', 'connector-pull-modal', 'arena-modal', 'cmd-palette-modal', 'admin-modal', 'forgery-code-modal'].forEach((id) => {
    const el = document.getElementById(id);
    if (el && e.target === el) el.classList.remove('open');
  });
  if (!document.getElementById('drop-modal')?.classList.contains('open')) stopDropCountdown();
});

let lastResizeIsDesktop = typeof window !== 'undefined' ? window.innerWidth >= 1024 : true;
window.addEventListener('resize', () => {
  const isDesk = window.innerWidth >= 1024;
  if (window.innerWidth > 767) {
    document.getElementById('chat-sidebar')?.classList.remove('open');
    document.getElementById('sidebar-backdrop')?.classList.remove('active');
  }
  if (isDesk !== lastResizeIsDesktop) {
    lastResizeIsDesktop = isDesk;
    if (isDesk) setDeskTab(playgroundDeskTab);
    else setMobilePlaygroundTab(playgroundMobileTab);
  }
  if (document.querySelector('.brutalist-popover.open')) {
    document.querySelectorAll('.brutalist-popover.open').forEach(clampPopoverToViewport);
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
  chatInputEl.addEventListener('paste', async (e) => {
    const imgs = extractPastedImages(e.clipboardData);
    if (!imgs.length) return;
    e.preventDefault();
    await stageComposerFiles(imgs);
  });
}

const homeInputEl = document.getElementById('home-chat-input');
if (homeInputEl) {
  homeInputEl.addEventListener('paste', async (e) => {
    const imgs = extractPastedImages(e.clipboardData);
    if (!imgs.length) return;
    e.preventDefault();
    switchView('ai', true);
    await stageComposerFiles(imgs);
    document.getElementById('chat-input')?.focus();
  });
}

window.addEventListener('DOMContentLoaded', () => {
  updateThemeIcon();
  updateChristmasUI();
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
  restorePlaygroundDraft();
  renderIframe(currentHtml);
  initInitialRoute();
  handleConnectorCallbackHash();
  refreshHomeDropPill();
  loadShowcaseApps(false);
  loadFeedback();
  initMalityNudge();
});
function openPublishModal(data) {
  const modal = document.getElementById('publish-modal');
  const pubInp = document.getElementById('publish-public-url');
  const pubOpen = document.getElementById('publish-public-open');
  const admInp = document.getElementById('publish-admin-url');
  const admOpen = document.getElementById('publish-admin-open');
  const qrWrap = document.getElementById('publish-qr-wrap');
  const qrBox = document.getElementById('publish-qr-svg');
  const showcaseBtn = document.getElementById('publish-showcase-btn');

  const publicUrl = data?.url || '';
  const adminUrl = data?.adminUrl || (publicUrl ? `${publicUrl}/admin` : '');
  const id = data?.id || '';
  const adminKey = data?.adminKey || (id ? localStorage.getItem(`tungston:app_admin:${id}`) : '') || '';
  lastPublishedApp = id ? { id, adminKey, showcase: Boolean(data?.showcase) } : null;

  if (showcaseBtn) {
    const isListed = Boolean(lastPublishedApp?.showcase);
    showcaseBtn.disabled = !lastPublishedApp?.id || !lastPublishedApp?.adminKey;
    showcaseBtn.textContent = isListed ? 'Listed in Gallery ✓' : 'Show in Home Gallery';
    showcaseBtn.classList.toggle('subbar-btn--accent', isListed);
  }

  if (pubInp) pubInp.value = publicUrl;
  if (pubOpen && publicUrl) pubOpen.href = publicUrl;
  if (admInp) admInp.value = adminUrl;
  if (admOpen && adminUrl) admOpen.href = adminUrl;
  if (qrWrap && qrBox) {
    const svg = publicUrl ? generateQrSvg(publicUrl) : '';
    qrBox.innerHTML = svg;
    qrWrap.classList.toggle('hidden', !svg);
  }
  modal?.classList.add('open');
}

async function togglePublishedShowcase() {
  const btn = document.getElementById('publish-showcase-btn');
  if (!lastPublishedApp?.id || !lastPublishedApp?.adminKey) {
    return showToast('Publish or open your app first.');
  }
  const nextState = !lastPublishedApp.showcase;
  if (btn) {
    btn.disabled = true;
    btn.textContent = nextState ? 'ADDING...' : 'REMOVING...';
  }
  try {
    const res = await fetch('/api/showcase', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: lastPublishedApp.id,
        adminKey: lastPublishedApp.adminKey,
        showcase: nextState,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || 'Could not update Home Gallery.');
    lastPublishedApp.showcase = Boolean(data.showcase);
    if (btn) {
      btn.textContent = lastPublishedApp.showcase ? 'Listed in Gallery ✓' : 'Show in Home Gallery';
      btn.classList.toggle('subbar-btn--accent', lastPublishedApp.showcase);
    }
    if (typeof loadShowcaseApps === 'function') loadShowcaseApps(false);
    showToast(lastPublishedApp.showcase ? 'Added to Home Gallery!' : 'Removed from Home Gallery.');
  } catch (err) {
    if (btn) {
      btn.textContent = lastPublishedApp.showcase ? 'Listed in Gallery ✓' : 'Show in Home Gallery';
    }
    showToast(err?.message || 'Could not update gallery');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function closePublishModal() {
  document.getElementById('publish-modal')?.classList.remove('open');
}

function copyPublishField(inputId, toastMsg) {
  const inp = document.getElementById(inputId);
  if (!inp?.value) return;
  copyTextSafely(inp.value).then((ok) => { if (ok) showToast(toastMsg || 'Copied to clipboard'); });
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

  if (btn && !btn.dataset.origHtml) btn.dataset.origHtml = btn.innerHTML;
  const prevHtml = btn?.dataset.origHtml || '<span>Save &amp; Share</span>';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Sharing...';
  }

  try {
    const promptInput = document.getElementById('prompt-input');
    const promptVal = promptInput && promptInput.value ? promptInput.value.trim() : '';
    const titleFromHtml = (html.match(/<title>([^<]{1,60})<\/title>/i)?.[1] || '').trim();
    const title = promptVal.slice(0, 60) || titleFromHtml || 'Tungston App';
    const headers = { 'Content-Type': 'application/json' };
    if (currentAuthSession?.access_token) headers['Authorization'] = `Bearer ${currentAuthSession.access_token}`;

    const res = await fetch('/api/publish', {
      method: 'POST',
      headers,
      body: JSON.stringify({ html, title, showcase: false, promptHint: promptVal.slice(0, 180) }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) {
      throw new Error(data.error || 'Could not publish link.');
    }

    if (data.id && data.adminKey) {
      try { localStorage.setItem(`tungston:app_admin:${data.id}`, data.adminKey); } catch (_) {}
    }

    await copyTextSafely(data.url);

    openPublishModal(data);

    if (typeof showToast === 'function') {
      showToast(`Link copied: ${data.url}`);
    }
    if (btn) btn.textContent = 'COPIED!';
    setTimeout(() => {
      if (btn) btn.innerHTML = prevHtml;
    }, 2500);
  } catch (err) {
    if (typeof showToast === 'function') {
      showToast(err?.message || 'Failed to create share link.');
    }
    if (btn) btn.innerHTML = prevHtml;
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
      const nowMs = Date.now();
      dropPoolCache.forEach((s) => {
        if (s.status !== 'active' || !s.expires_at) return;
        const badge = document.querySelector(`[data-drop-countdown="${CSS.escape(String(s.slot_id))}"]`);
        if (badge) badge.textContent = `LIVE · ${formatRemainingHms(Math.max(0, s.expires_at - nowMs))} LEFT`;
      });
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
  updateHomePoolPill(freeCount, dropPoolCache.length);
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
      const canManage = slot.owned_by_me || dropSimulatorMode;

      return `<div class="bp-card flex flex-col gap-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="px-1.5 py-0.5 text-[10px] font-black ${badgeCls}"${isActive ? ` data-drop-countdown="${escapeHtml(slot.slot_id)}"` : ''}>${statusText}</span>
            <span class="text-xs font-bold truncate">${escapeHtml(slot.label)}</span>
          </div>
          <div class="flex items-center gap-1.5">
            ${isActive ? `<button type="button" class="subbar-btn text-[10px]" data-drop-action="qr" data-slot-id="${escapeHtml(slot.slot_id)}" data-slot-url="${escapeHtml(safeUrl)}">QR</button>` : ''}
            <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="subbar-btn subbar-btn--accent text-[10px]">OPEN SITE ↗</a>
          </div>
        </div>
        <div class="text-[11px] opacity-80 truncate">${escapeHtml(titleText)} — <span class="opacity-70">${escapeHtml(safeUrl)}</span></div>
        <div id="drop-qr-${escapeHtml(slot.slot_id)}" class="qr-card hidden"></div>
        ${
          isActive && canManage
            ? `<div class="flex flex-wrap gap-1.5 pt-0.5">
                ${!slot.extended ? `<button type="button" class="subbar-btn subbar-btn--accent text-[10px]" data-drop-action="extend" data-slot-id="${escapeHtml(slot.slot_id)}">+3H EXTEND</button>` : ''}
                <button type="button" class="subbar-btn text-[10px]" data-drop-action="promote" data-slot-id="${escapeHtml(slot.slot_id)}">SAVE PERMANENT (/APP)</button>
                <button type="button" class="subbar-btn text-[10px]" data-drop-action="release" data-slot-id="${escapeHtml(slot.slot_id)}">WIPE BACK TO BLANK</button>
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
  box.querySelectorAll('[data-drop-action="extend"]').forEach((el) => {
    el.addEventListener('click', () => extendDropSlot(el.dataset.slotId));
  });
  box.querySelectorAll('[data-drop-action="promote"]').forEach((el) => {
    el.addEventListener('click', () => promoteDropSlot(el.dataset.slotId));
  });
  box.querySelectorAll('[data-drop-action="qr"]').forEach((el) => {
    el.addEventListener('click', () => toggleSlotQr(el.dataset.slotId, el.dataset.slotUrl));
  });
  box.querySelectorAll('[data-drop-action="expire"]').forEach((el) => {
    el.addEventListener('click', () => simulateDropExpiry(el.dataset.slotId));
  });
}

function updateHomePoolPill(free, total) {
  const txt = document.getElementById('home-pool-pill-text');
  if (txt && total > 0) txt.textContent = `${free} / ${total} LIVE SITES FREE`;
}

async function refreshHomeDropPill() {
  try {
    const res = await fetch('/api/drop/slots', { headers: buildDropAuthHeaders(false), cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (res.ok && Array.isArray(data.slots)) {
      dropPoolCache = data.slots;
      const free = data.slots.filter((s) => s.status !== 'active').length;
      updateHomePoolPill(free, data.slots.length);
    }
  } catch (_) {}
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
  const dropTs = document.getElementById('drop-turnstile-wrap');
  if (dropTs) {
    dropTs.classList.toggle('hidden', !turnstileSiteKey);
    if (turnstileSiteKey) mountTurnstile('drop-turnstile-wrap', 'drop');
  }
  fetchDropSlots().then(startDropCountdown);
}

function closeDropModal() {
  document.getElementById('drop-modal')?.classList.remove('open');
  stopDropCountdown();
}

async function deployHtmlToBlankSlot(html, title) {
  const payload = { html, title };
  if (turnstileSiteKey) {
    payload.turnstileToken = getTurnstileToken('drop');
  }
  const res = await fetch('/api/drop/deploy', {
    method: 'POST',
    headers: buildDropAuthHeaders(true),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && data.requiresAuth) {
    dropRequiresAuth = true;
    dropAuthenticated = false;
    renderDropSlots();
    openAuthModal();
    throw new Error(data.error || 'Sign in required to launch a temporary 3-hour site.');
  }
  if (!res.ok || !data.slot) {
    if (res.status === 403 && data.turnstileRequired) resetTurnstile('drop');
    throw new Error(data.error || 'Failed to deploy onto blank slot.');
  }
  resetTurnstile('drop');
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
  const prev = btn?.textContent || 'BUILD & DROP';
  if (btn) { btn.disabled = true; btn.textContent = 'GENERATING...'; }
  try {
    const pgInp = document.getElementById('prompt-input');
    if (pgInp) { pgInp.value = prompt; updatePromptUIState(); }
    currentHtml = '';
    setPlaygroundMode('fresh', true);
    await handlePlaygroundGenerate(prompt);
    if (!currentHtml || currentHtml.length < 20) {
      throw new Error('Could not build a complete frontend — please try again');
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

function toggleSlotQr(slotId, slotUrl) {
  const box = document.getElementById(`drop-qr-${slotId}`);
  if (!box) return;
  if (!box.classList.contains('hidden')) {
    box.classList.add('hidden');
    return;
  }
  const svg = generateQrSvg(slotUrl);
  if (!svg) return showToast('Could not generate QR code');
  box.innerHTML = `<div class="qr-svg-box">${svg}</div><div class="text-[11px] leading-relaxed"><div class="font-black">MOBILE SCAN</div><div class="opacity-75 break-all">${escapeHtml(slotUrl)}</div></div>`;
  box.classList.remove('hidden');
}

async function extendDropSlot(slotId) {
  try {
    const res = await fetch('/api/drop/extend', {
      method: 'POST',
      headers: buildDropAuthHeaders(true),
      body: JSON.stringify({ slotId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not extend slot.');
    dropPoolCache = Array.isArray(data.slots) ? data.slots : dropPoolCache;
    renderDropSlots();
    showToast(`${slotId} extended by +3 hours!`);
  } catch (err) {
    showToast(err?.message || 'Extend failed');
  }
}

async function promoteDropSlot(slotId) {
  try {
    const res = await fetch('/api/drop/promote', {
      method: 'POST',
      headers: buildDropAuthHeaders(true),
      body: JSON.stringify({ slotId, showcase: false }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) throw new Error(data.error || 'Could not save permanently.');
    if (data.id && data.adminKey) {
      try { localStorage.setItem(`tungston:app_admin:${data.id}`, data.adminKey); } catch (_) {}
    }
    openPublishModal(data);
    showToast(`Saved permanently at ${data.url}`);
  } catch (err) {
    showToast(err?.message || 'Promote failed');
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
    if (label) label.textContent = 'Voice';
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
      signal: AbortSignal.timeout(25000),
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
    showToast(err?.name === 'TimeoutError' ? 'Voice upload timed out — check connection and retry' : (err?.message || 'Speech-to-text error'));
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
  'NAV:forgery': { label: 'Open Forgery Editor ->' },
  'OPEN:drop': { label: 'Open 3h Live Drop ->' },
  'OPEN:settings': { label: 'Open API Keys ->' },
  'OPEN:auth': { label: 'Open Sign In ->' },
  'OPEN:projects': { label: 'Open Projects ->' },
  'OPEN:urlreader': { label: 'Open URL Reader ->' },
  'OPEN:cmdpalette': { label: 'Open Ctrl+K Palette ->' },
  'ACTION:newchat': { label: 'Start New Chat ->' },
  'SPOT:voice': { label: 'Highlight Voice Mic ->' },
  'SPOT:search': { label: 'Highlight Web Search ->' },
  'SPOT:drop': { label: 'Highlight 3h Drop ->' },
  'SPOT:playground': { label: 'Highlight Playground Input ->' },
  'SPOT:settings': { label: 'Highlight API Settings ->' },
  'SPOT:showcase': { label: 'Show Community Gallery ->' },
};

let malityMessages = [];
let malityIsOpen = false;
let malityBusy = false;

function syncMalityLocation() {
  document.body.dataset.view = currentView;
  const root = document.getElementById('mality-root');
  if (root) root.dataset.view = currentView;
  if (!malityMessages.length && malityIsOpen) renderMalityMessages();
}

function spotlightElement(view, selector, msg) {
  if (view && currentView !== view) switchView(view, true);
  setTimeout(() => {
    const el = document.querySelector(selector);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('mality-spotlight');
    if (msg) showToast(msg);
    setTimeout(() => el.classList.remove('mality-spotlight'), 4200);
  }, 140);
}

function executeMalityAction(token) {
  if (!MALITY_ACTION_META[token]) return;
  if (token === 'NAV:dashboard') return switchView('dashboard');
  if (token === 'NAV:ai') return switchView('ai');
  if (token === 'NAV:playground') return switchView('playground');
  if (token === 'NAV:forgery') return switchView('forgery');
  if (token === 'OPEN:settings') return openSettingsModal('keys');
  if (token === 'OPEN:auth') return openAuthModal();
  if (token === 'OPEN:urlreader') {
    if (currentView !== 'ai') switchView('ai', true);
    return openUrlExtractModal();
  }
  if (token === 'OPEN:cmdpalette') return openCmdPalette();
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
  if (token === 'SPOT:voice') {
    if (currentView === 'playground') return spotlightElement('playground', '#pg-mic-btn', 'Click VOICE to speak your UI prompt');
    if (currentView === 'dashboard') return spotlightElement('dashboard', '#home-mic-btn', 'Click mic to speak right from Home');
    return spotlightElement('ai', '#ai-mic-btn', 'Click VOICE to speak into Tungston AI');
  }
  if (token === 'SPOT:search') return spotlightElement('ai', '#btn-web-search', 'Toggle Live Web Search here');
  if (token === 'SPOT:drop') return spotlightElement('playground', '#drop-site-btn', 'Deploy your app to 1 of 20 instant 3h Cloudflare slots here');
  if (token === 'SPOT:playground') return spotlightElement('playground', '#prompt-input', 'Describe or speak your frontend app here');
  if (token === 'SPOT:settings') {
    if (currentView !== 'ai') switchView('ai', true);
    setTimeout(() => {
      const menu = document.getElementById('ai-more-menu');
      if (menu && !menu.classList.contains('open')) menu.classList.add('open');
    }, 80);
    return spotlightElement('ai', '#btn-open-settings', 'Configure personal BYOK keys & exports here');
  }
  if (token === 'SPOT:showcase') return spotlightElement('dashboard', '#home-showcase-section', 'Explore & Remix community builds here');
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
    const viewName = currentView === 'ai'
      ? 'Tungston AI'
      : currentView === 'playground'
        ? 'App Builder'
        : currentView === 'forgery'
          ? 'Forgery Visual Editor'
          : 'Home';
    p.textContent = `Hi! I'm Mality (on ${viewName}). Ask me anything about how to use Tungston — no tech terms needed.`;
    welcome.appendChild(p);

    const chips = document.createElement('div');
    chips.className = 'mality-quick-list';
    [
      'How do I build and share an app?',
      'How do I connect Gmail or Notion?',
      'How do I upload a PDF or image?',
      'Which AI model should I pick?',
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
      const tokenRegex = /\[\[(NAV:[a-z]+|OPEN:[a-z]+|ACTION:[a-z]+|SPOT:[a-z]+)\]\]/g;
      const cleanText = String(msg.content || '')
        .replace(tokenRegex, (_, tag) => {
          if (MALITY_ACTION_META[tag] && !tokens.includes(tag)) tokens.push(tag);
          return '';
        })
        .trim();

      const textWrap = document.createElement('div');
      appendSafeMalityText(textWrap, cleanText || (malityBusy ? '...' : ''));
      bubble.appendChild(textWrap);

      if (cleanText || tokens.length) {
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
        if (cleanText && !malityBusy && 'speechSynthesis' in window) {
          const ttsBtn = document.createElement('button');
          ttsBtn.type = 'button';
          ttsBtn.className = 'mality-action-chip';
          ttsBtn.textContent = 'LISTEN';
          ttsBtn.onclick = () => speakRawText(cleanText);
          chipRow.appendChild(ttsBtn);
        }
        if (chipRow.children.length) bubble.appendChild(chipRow);
      }
    }

    box.appendChild(bubble);
  }
  box.scrollTop = box.scrollHeight;
}

function initMalityNudge() {
  const nudge = document.getElementById('mality-nudge');
  if (!nudge) return;
  try {
    if (localStorage.getItem('tungston:mality_seen') === '1') return;
  } catch (_) {}
  setTimeout(() => {
    if (!malityIsOpen) nudge.classList.remove('hidden');
  }, 1800);
}

function dismissMalityNudge(e) {
  if (e) e.stopPropagation();
  document.getElementById('mality-nudge')?.classList.add('hidden');
  try { localStorage.setItem('tungston:mality_seen', '1'); } catch (_) {}
}

function toggleMalityPanel(forceState) {
  const next = typeof forceState === 'boolean' ? forceState : !malityIsOpen;
  malityIsOpen = next;
  if (next) dismissMalityNudge();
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

  // Secret Mality easter eggs (explicit commands/phrases only — never hijack real questions)
  const lowMality = text.toLowerCase();
  if (/^\/?(?:party|disco|matrix|barrel roll|confetti|3422)\b|\b(tell me a secret|who made you|tungsten secret)\b/i.test(lowMality)) {
    malityMessages.push({ role: 'user', content: text });
    let secretReply = 'Try typing `/matrix`, `/party`, `/retro`, `/roll`, `/flip`, `/confetti`, or `/coffee` in AI Chat — or click the top-left W-74 badge 5 times!';
    if (/party|disco/i.test(lowMality)) {
      triggerDiscoEgg();
      secretReply = 'Disco lightshow launched! You can also type `/party` in AI Chat anytime.';
    } else if (/matrix/i.test(lowMality)) {
      triggerMatrixRainEgg();
      secretReply = 'Entering the Element 74 Matrix! Click anywhere on the rain to close.';
    } else if (/barrel roll/i.test(lowMality)) {
      triggerBarrelRoll();
      secretReply = 'W-74 Barrel Roll!';
    } else if (/confetti/i.test(lowMality)) {
      triggerConfettiEgg(50);
      secretReply = 'Boom — Brutalist confetti!';
    } else if (/who made you/i.test(lowMality)) {
      secretReply = 'I was forged in the Element 74 Foundry to keep Tungston friendly. Try `/party`, `/matrix`, or `/retro` in Chat!';
    }
    malityMessages.push({ role: 'assistant', content: secretReply });
    renderMalityMessages();
    if (typeof playMechanicalClick === 'function') playMechanicalClick(840);
    return;
  }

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
    const freeSlots = dropPoolCache.length ? dropPoolCache.filter((s) => s.status !== 'active').length : 0;
    const slotSummary = dropPoolCache.length ? `${freeSlots} / ${dropPoolCache.length} free` : '';

    const res = await fetch('/api/mality', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        currentView,
        userSignedIn: Boolean(currentAuthSession?.user || currentAuthUser),
        slotSummary,
        messages: malityMessages.slice(0, -1).slice(-10),
      }),
      signal: AbortSignal.timeout(25000),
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

// ============================================================
// 10. SMART LOW-USAGE D1 CLOUD SYNC (SIGNED-IN MEMBERS ONLY)
// ============================================================
const SYNC_TS_KEY = 'tungston:last_cloud_sync';
let threadSyncTimers = new Map();
let workSyncTimer = null;

function updateSyncStatusBadge(synced, label = null) {
  const pill = document.getElementById('ai-sync-badge');
  if (!pill) return;
  pill.classList.toggle('synced', Boolean(synced));
  pill.textContent = label || (synced ? 'SYNCED' : 'LOCAL');
}

async function syncFromCloud() {
  if (!isMemberSignedIn()) return updateSyncStatusBadge(false);
  try {
    const since = Number(localStorage.getItem(SYNC_TS_KEY) || 0);
    const res = await fetch(`/api/sync?since=${since}`, {
      headers: getAuthHeaders(),
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) return;
    const data = await res.json();
    let changed = false;

    if (Array.isArray(data.threads) && data.threads.length) {
      const byId = new Map(conversations.map((c) => [c.id, c]));
      for (const remote of data.threads) {
        const local = byId.get(remote.id);
        if (!local || Number(remote.updatedAt || 0) > Number(local.updatedAt || 0)) {
          byId.set(remote.id, remote);
          changed = true;
        }
      }
      if (changed) {
        conversations = Array.from(byId.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 35);
        if (!conversations.some((c) => c.id === activeConversationId)) activeConversationId = conversations[0]?.id;
        saveConversations();
        renderChatUI();
      }
    }

    if (Array.isArray(data.projects) && data.projects.length && !projects.length) {
      projects = data.projects;
      try { localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects)); } catch (_) {}
      updateActiveProjectBadge();
    }

    if (data.playground?.currentHtml && !currentHtml) {
      currentHtml = data.playground.currentHtml;
      if (Array.isArray(data.playground.history) && data.playground.history.length && !playgroundHistory.length) {
        playgroundHistory = data.playground.history;
        renderRevisionsList();
      }
      renderIframe(currentHtml);
    }

    if (data.serverTime) localStorage.setItem(SYNC_TS_KEY, String(data.serverTime));
    updateSyncStatusBadge(true);
  } catch (_) {}
}

function scheduleThreadSync(convo) {
  if (!isMemberSignedIn() || !convo?.id || !convo.messages?.length) return;
  clearTimeout(threadSyncTimers.get(convo.id));
  threadSyncTimers.set(convo.id, setTimeout(async () => {
    try {
      const compact = {
        id: convo.id,
        title: convo.title,
        createdAt: convo.createdAt,
        updatedAt: convo.updatedAt || Date.now(),
        messages: convo.messages.slice(-45).map((m) => ({
          role: m.role,
          content: String(m.content || '').slice(0, 24_000),
          time: m.time || '',
          model: m.model || '',
          sources: m.sources,
          attachments: (m.attachments || []).map((a) => ({ name: a.name, kind: a.dataUrl ? 'image-local' : 'text' })),
        })),
      };
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        credentials: 'same-origin',
        body: JSON.stringify({ action: 'upsert_thread', thread: compact }),
      });
      if (res.ok) updateSyncStatusBadge(true);
    } catch (_) {}
  }, 1800));
}

function syncDeleteThreadCloud(threadId) {
  if (!isMemberSignedIn() || !threadId) return;
  fetch('/api/sync', {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    credentials: 'same-origin',
    body: JSON.stringify({ action: 'delete_thread', threadId }),
  }).catch(() => {});
}

function syncPurgeThreadsCloud() {
  if (!isMemberSignedIn()) return;
  fetch('/api/sync', {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    credentials: 'same-origin',
    body: JSON.stringify({ action: 'purge_threads' }),
  }).catch(() => {});
}

function scheduleWorkSync() {
  if (!isMemberSignedIn()) return;
  clearTimeout(workSyncTimer);
  workSyncTimer = setTimeout(async () => {
    try {
      await fetch('/api/sync', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        credentials: 'same-origin',
        body: JSON.stringify({
          action: 'upsert_work',
          projects: projects.slice(0, 12),
          playground: { currentHtml: (currentHtml || '').slice(0, 90_000), history: playgroundHistory.slice(0, 3) },
        }),
      });
      updateSyncStatusBadge(true);
    } catch (_) {}
  }, 2400);
}

// ============================================================
// 11. SHARE SNAPSHOT, URL READER, LOCAL PDF PARSER, WEB TTS
// ============================================================
async function shareActiveConversation() {
  const convo = getActiveConversation();
  if (!convo?.messages?.length) {
    return showToast('Start a conversation before sharing');
  }
  const btn = document.getElementById('ai-share-btn');
  const prevHtml = btn ? btn.innerHTML : '<span>Share Chat Snapshot</span><span>/SHARE</span>';
  if (btn) { btn.disabled = true; btn.innerHTML = '<span>SHARING...</span><span>...</span>'; }
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (currentAuthSession?.access_token) headers.Authorization = `Bearer ${currentAuthSession.access_token}`;
    const res = await fetch('/api/share', {
      method: 'POST',
      headers,
      body: JSON.stringify({ title: convo.title, messages: convo.messages.slice(-40) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) throw new Error(data.error || 'Could not create share link');
    await copyTextSafely(data.url);
    showToast(`Copied chat link: ${data.url}`);
  } catch (err) {
    showToast(err?.message || 'Share failed');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = prevHtml; }
  }
}

function openUrlExtractModal() {
  const modal = document.getElementById('url-extract-modal');
  const errEl = document.getElementById('url-extract-error');
  if (errEl) { errEl.textContent = ''; errEl.classList.add('hidden'); }
  modal?.classList.add('open');
  setTimeout(() => document.getElementById('url-extract-input')?.focus(), 40);
}

function closeUrlExtractModal() {
  document.getElementById('url-extract-modal')?.classList.remove('open');
}

async function submitUrlExtract(e) {
  e.preventDefault();
  const inp = document.getElementById('url-extract-input');
  const btn = document.getElementById('url-extract-submit');
  const errEl = document.getElementById('url-extract-error');
  const urlVal = (inp?.value || '').trim();
  if (!urlVal) return;

  if (errEl) errEl.classList.add('hidden');
  if (btn) { btn.disabled = true; btn.textContent = 'READING PAGE...'; }

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (currentAuthSession?.access_token) headers.Authorization = `Bearer ${currentAuthSession.access_token}`;
    const byokTav = localStorage.getItem(BYOK_TAVILY_KEY);
    if (byokTav) headers['x-tavily-key'] = byokTav;

    const res = await fetch('/api/extract', { method: 'POST', headers, body: JSON.stringify({ url: urlVal }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.content) throw new Error(data.error || 'Failed to read webpage');

    if (stagedAttachments.length >= MAX_COMPOSER_FILES) throw new Error(`Max ${MAX_COMPOSER_FILES} attachments staged`);
    stagedAttachments.push({
      id: 'att-' + Date.now(),
      name: `${data.domain || 'webpage'}.md`,
      mimeType: 'text/plain',
      textContent: `Source URL: ${data.url}\n\n${data.content}`,
      sizeBytes: data.content.length,
    });
    renderStagedAttachments();
    if (inp) inp.value = '';
    closeUrlExtractModal();
    showToast(`Attached webpage: ${data.domain || data.url}`);
  } catch (err) {
    if (errEl) {
      errEl.textContent = err?.message || 'Extraction error';
      errEl.classList.remove('hidden');
    }
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Add Page to Chat'; }
  }
}

let cachedConnectors = [];

function getConnectorAuthHeaders() {
  const h = { 'Content-Type': 'application/json' };
  if (currentAuthSession?.access_token) h.Authorization = `Bearer ${currentAuthSession.access_token}`;
  return h;
}

function handleConnectorCallbackHash() {
  const h = window.location.hash || '';
  if (!h.startsWith('#connector')) return;
  try { history.replaceState({ view: 'ai' }, '', '#ai'); } catch (_) {}
  if (h.startsWith('#connector-ok=')) {
    const prov = h.split('=')[1] || 'app';
    showToast(`Connected ${prov.toUpperCase()} (read-only)!`);
    openSettingsModal('connectors');
  } else if (h === '#connector-cancelled') {
    showToast('App connection cancelled.');
  } else if (h === '#connector-auth-required') {
    showToast('Please sign in first to connect apps.');
    openAuthModal();
  } else if (h === '#connector-setup-needed') {
    showToast('Google OAuth keys not configured on Cloudflare yet.');
  } else {
    showToast('Could not finish connecting app. Please retry.');
  }
}

async function loadConnectors() {
  const box = document.getElementById('connectors-list');
  const cbEl = document.getElementById('connector-google-cb');
  if (cbEl) cbEl.textContent = `${window.location.origin}/api/connectors/oauth/google/callback`;
  if (!box) return;

  if (!currentAuthUser) {
    box.innerHTML = `<div class="member-card text-xs space-y-2">
      <p>Sign in with a free Member account so Tungston can store encrypted app tokens securely in Cloudflare D1.</p>
      <button type="button" onclick="closeSettingsModal(); openAuthModal()" class="subbar-btn subbar-btn--accent">SIGN IN / GOOGLE LOGIN</button>
    </div>`;
    return;
  }

  box.innerHTML = '<div class="empty-box text-xs">Loading connected apps...</div>';
  try {
    const res = await fetch(`${API_BASE}/api/connectors`, {
      headers: getConnectorAuthHeaders(),
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not load connectors');
    cachedConnectors = Array.isArray(data.connectors) ? data.connectors : [];
    renderConnectorsList();
  } catch (err) {
    box.innerHTML = `<div class="form-error text-xs">${escapeHtml(err?.message || 'Connectors unavailable')}</div>`;
  }
}

function renderConnectorsList() {
  const box = document.getElementById('connectors-list');
  if (!box) return;
  if (!cachedConnectors.length) {
    box.innerHTML = '<div class="empty-box text-xs">No connectors available.</div>';
    return;
  }

  box.innerHTML = cachedConnectors.map((c) => {
    const status = c.connected
      ? `<span class="sync-pill" style="background:var(--filament);color:var(--filament-ink)">CONNECTED${c.accountLabel ? ` · ${escapeHtml(c.accountLabel)}` : ''}</span>`
      : '<span class="sync-pill">NOT CONNECTED</span>';
    let controls = '';
    if (c.connected) {
      controls = `<div class="flex gap-2 mt-2">
        <button type="button" onclick="closeSettingsModal(); switchView('ai', true); openConnectorPullModal('${escapeHtml(c.id)}')" class="subbar-btn subbar-btn--accent">PULL TO CHAT</button>
        <button type="button" onclick="disconnectApp('${escapeHtml(c.id)}')" class="subbar-btn">DISCONNECT</button>
      </div>`;
    } else if (c.authType === 'google_oauth') {
      controls = c.ready
        ? `<div class="mt-2"><button type="button" onclick="connectGoogleApp('${escapeHtml(c.id)}')" class="subbar-btn subbar-btn--accent">CONNECT WITH GOOGLE</button></div>`
        : `<div class="text-[11px] opacity-70 mt-1">Needs GOOGLE_CLIENT_ID &amp; SECRET in Cloudflare.</div>`;
    } else {
      const placeholder = c.id === 'github' ? 'ghp_... or github_pat_...' : 'secret_... (Notion integration token)';
      controls = `<div class="flex gap-2 mt-2">
        <input id="conn-tok-${escapeHtml(c.id)}" type="password" placeholder="${placeholder}" class="field-input text-xs flex-1" />
        <button type="button" onclick="saveTokenConnector('${escapeHtml(c.id)}')" class="subbar-btn subbar-btn--accent">SAVE</button>
      </div>`;
    }

    return `<div class="member-card">
      <div class="flex items-center justify-between gap-2">
        <strong class="text-xs">${escapeHtml(c.name)} <span class="opacity-60 font-normal">(READ-ONLY)</span></strong>
        ${status}
      </div>
      <p class="text-[11px] opacity-75 mt-1">${escapeHtml(c.hint)}</p>
      ${controls}
    </div>`;
  }).join('');
}

function connectGoogleApp(provider) {
  window.location.href = `${API_BASE}/api/connectors/oauth/google?provider=${encodeURIComponent(provider)}`;
}

async function saveTokenConnector(provider) {
  const inp = document.getElementById(`conn-tok-${provider}`);
  const token = (inp?.value || '').trim();
  if (!token) return showToast('Paste your access token first');
  try {
    const res = await fetch(`${API_BASE}/api/connectors/token`, {
      method: 'POST',
      headers: getConnectorAuthHeaders(),
      credentials: 'same-origin',
      body: JSON.stringify({ provider, token }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not validate token');
    if (inp) inp.value = '';
    showToast(`Connected ${provider.toUpperCase()}!`);
    await loadConnectors();
  } catch (err) {
    showToast(err?.message || 'Connection failed');
  }
}

async function disconnectApp(provider) {
  try {
    const res = await fetch(`${API_BASE}/api/connectors/disconnect`, {
      method: 'POST',
      headers: getConnectorAuthHeaders(),
      credentials: 'same-origin',
      body: JSON.stringify({ provider }),
    });
    if (!res.ok) throw new Error('Disconnect failed');
    showToast(`Disconnected ${provider.toUpperCase()}`);
    await loadConnectors();
  } catch (err) {
    showToast(err?.message || 'Disconnect failed');
  }
}

async function openConnectorPullModal(preferredId = '') {
  if (!currentAuthUser) {
    showToast('Sign in first to pull data from connected apps.');
    openAuthModal();
    return;
  }
  const modal = document.getElementById('connector-pull-modal');
  const sel = document.getElementById('connector-pull-select');
  const errEl = document.getElementById('connector-pull-error');
  const btn = document.getElementById('connector-pull-submit');
  if (errEl) { errEl.textContent = ''; errEl.classList.add('hidden'); }
  if (sel) sel.innerHTML = '<option value="">Loading...</option>';
  modal?.classList.add('open');

  try {
    const res = await fetch(`${API_BASE}/api/connectors`, {
      headers: getConnectorAuthHeaders(),
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not load connectors');
    cachedConnectors = Array.isArray(data.connectors) ? data.connectors : [];
    const connected = cachedConnectors.filter((c) => c.connected);
    if (!connected.length) {
      if (sel) sel.innerHTML = '<option value="">No apps connected yet</option>';
      if (btn) btn.disabled = true;
      if (errEl) {
        errEl.textContent = 'No connected apps yet. Click MANAGE APPS below to connect Gmail, GitHub, Notion, Calendar, or Drive.';
        errEl.classList.remove('hidden');
      }
      return;
    }
    if (btn) btn.disabled = false;
    if (sel) {
      sel.innerHTML = connected.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}${c.accountLabel ? ` (${escapeHtml(c.accountLabel)})` : ''}</option>`).join('');
      if (preferredId && connected.some((c) => c.id === preferredId)) sel.value = preferredId;
    }
  } catch (err) {
    if (errEl) {
      errEl.textContent = err?.message || 'Could not load connected apps';
      errEl.classList.remove('hidden');
    }
  }
}

function closeConnectorPullModal() {
  document.getElementById('connector-pull-modal')?.classList.remove('open');
}

async function submitConnectorPull(e) {
  e.preventDefault();
  const sel = document.getElementById('connector-pull-select');
  const qEl = document.getElementById('connector-pull-query');
  const btn = document.getElementById('connector-pull-submit');
  const errEl = document.getElementById('connector-pull-error');
  const provider = sel?.value || '';
  if (!provider) return;

  if (errEl) errEl.classList.add('hidden');
  if (btn) { btn.disabled = true; btn.textContent = 'READING...'; }

  try {
    const res = await fetch(`${API_BASE}/api/connectors/fetch`, {
      method: 'POST',
      headers: getConnectorAuthHeaders(),
      credentials: 'same-origin',
      body: JSON.stringify({ provider, query: (qEl?.value || '').trim() }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.content) throw new Error(data.error || 'Could not pull app data');
    if (stagedAttachments.length >= MAX_COMPOSER_FILES) throw new Error(`Max ${MAX_COMPOSER_FILES} attachments staged`);

    stagedAttachments.push({
      id: 'att-' + Date.now(),
      name: data.fileName || `${provider}.md`,
      mimeType: 'text/plain',
      textContent: `${data.title || provider.toUpperCase()}\n\n${data.content}`,
      sizeBytes: data.content.length,
    });
    renderStagedAttachments();
    if (qEl) qEl.value = '';
    closeConnectorPullModal();
    showToast(`Attached ${data.title || provider}`);
  } catch (err) {
    if (errEl) {
      errEl.textContent = err?.message || 'Pull failed';
      errEl.classList.remove('hidden');
    }
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Add to Chat'; }
  }
}

async function extractPdfText(file) {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);

  // Primary: lazy-load pdf.js from jsDelivr (allowed by CSP) for real compressed/font-encoded PDFs
  try {
    if (!window.__tungstonPdfJs) {
      const pdfjs = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs');
      if (pdfjs?.GlobalWorkerOptions) {
        pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
      }
      window.__tungstonPdfJs = pdfjs;
    }
    const doc = await window.__tungstonPdfJs.getDocument({ data: bytes.slice() }).promise;
    const maxPages = Math.min(doc.numPages || 0, 40);
    const pages = [];
    let totalChars = 0;
    for (let p = 1; p <= maxPages && totalChars < 40000; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const line = (tc?.items || []).map((it) => it?.str || '').join(' ').replace(/\s+/g, ' ').trim();
      if (line) {
        pages.push(`[Page ${p}]\n${line}`);
        totalChars += line.length;
      }
    }
    if (pages.length) return pages.join('\n\n').slice(0, 40000);
  } catch (_) {
    // Offline or CDN unavailable: fall through to built-in raw PDF stream extractor
  }

  const latin = new TextDecoder('latin1').decode(bytes);
  const chunks = [];

  const extractOperators = (txt) => {
    const found = [];
    const blocks = txt.match(/BT[\s\S]*?ET/g) || [];
    for (const blk of blocks) {
      const strs = blk.match(/\((?:\\.|[^\\()])*\)/g) || [];
      for (const s of strs) {
        const clean = s.slice(1, -1)
          .replace(/\\n/g, '\n')
          .replace(/\\r/g, '')
          .replace(/\\t/g, ' ')
          .replace(/\\\(/g, '(')
          .replace(/\\\)/g, ')')
          .replace(/\\\\/g, '\\');
        if (/[a-zA-Z0-9]/.test(clean)) found.push(clean);
      }
    }
    return found.join(' ').replace(/\s+/g, ' ').trim();
  };

  const direct = extractOperators(latin);
  if (direct) chunks.push(direct);

  if (typeof DecompressionStream !== 'undefined') {
    const streamRegex = /stream\r?\n([\s\S]*?)\r?\n?endstream/g;
    let m;
    let count = 0;
    while ((m = streamRegex.exec(latin)) !== null && count < 40) {
      count++;
      const sStart = m.index + m[0].indexOf(m[1]);
      const rawSlice = bytes.slice(sStart, sStart + m[1].length);
      if (rawSlice.length < 4 || rawSlice[0] !== 0x78) continue;
      try {
        const ds = new DecompressionStream('deflate');
        const writer = ds.writable.getWriter();
        writer.write(rawSlice);
        writer.close();
        const outBuf = await new Response(ds.readable).arrayBuffer();
        const decoded = new TextDecoder('latin1').decode(outBuf);
        const parsed = extractOperators(decoded);
        if (parsed) chunks.push(parsed);
      } catch (_) {}
    }
  }

  return chunks.join('\n').trim();
}

let continuousVoiceReplies = false;

function toggleContinuousVoiceReplies() {
  continuousVoiceReplies = !continuousVoiceReplies;
  const btn = document.getElementById('btn-auto-speak');
  const word = document.getElementById('auto-speak-word');
  if (btn) btn.classList.toggle('active', continuousVoiceReplies);
  if (word) word.textContent = continuousVoiceReplies ? 'ON' : 'OFF';
  if (!continuousVoiceReplies && 'speechSynthesis' in window) window.speechSynthesis.cancel();
}

function pickNaturalVoice() {
  if (!('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  if (!voices.length) return null;
  const preferred = [
    /Microsoft .*Natural/i,
    /Google US English/i,
    /Google UK English Female/i,
    /Samantha|Ava|Allison|Daniel|Karen/i,
    /Neural|Natural/i,
  ];
  for (const rx of preferred) {
    const found = voices.find((v) => rx.test(v.name) && /^en/i.test(v.lang || 'en'));
    if (found) return found;
  }
  return voices.find((v) => /^en/i.test(v.lang || '')) || voices[0];
}

function speakRawText(text) {
  if (!('speechSynthesis' in window)) {
    return showToast('Speech output not supported in this browser');
  }
  window.speechSynthesis.cancel();
  const clean = String(text || '')
    .replace(/```[\s\S]*?```/g, ' I put that code block on your screen. ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#*_`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);
  if (!clean) return;
  const utter = new SpeechSynthesisUtterance(clean);
  const voice = pickNaturalVoice();
  if (voice) utter.voice = voice;
  utter.rate = 1.0;
  utter.pitch = 1.0;
  window.speechSynthesis.speak(utter);
}

function speakAssistantMessage(idx) {
  const msg = getActiveConversation().messages[idx];
  if (!msg?.content) return;
  if ('speechSynthesis' in window && window.speechSynthesis.speaking) {
    window.speechSynthesis.cancel();
    return;
  }
  speakRawText(msg.content);
}

// ============================================================
// 12. OFFLINE QR SVG ENCODER, ZIP EXPORTER, PLAYGROUND ARENA & FIX
// ============================================================
const QR_GF_EXP = new Uint8Array(512);
const QR_GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    QR_GF_EXP[i] = x;
    QR_GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11D;
  }
  for (let i = 255; i < 512; i++) QR_GF_EXP[i] = QR_GF_EXP[i - 255];
})();

function qrGfMul(a, b) {
  return a === 0 || b === 0 ? 0 : QR_GF_EXP[QR_GF_LOG[a] + QR_GF_LOG[b]];
}

function generateQrSvg(text) {
  const bytes = new TextEncoder().encode(String(text || '').trim());
  if (!bytes.length || bytes.length > 106) return '';
  const SPECS = [
    null,
    { n: 21, cap: 17, data: 19, ec: 7, align: [] },
    { n: 25, cap: 32, data: 34, ec: 10, align: [6, 18] },
    { n: 29, cap: 53, data: 55, ec: 15, align: [6, 22] },
    { n: 33, cap: 78, data: 80, ec: 20, align: [6, 26] },
    { n: 37, cap: 106, data: 108, ec: 26, align: [6, 30] },
  ];
  const ver = SPECS.findIndex((s, i) => i > 0 && bytes.length <= s.cap);
  if (ver < 1) return '';
  const spec = SPECS[ver];

  const bits = [];
  const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);
  pushBits(0, Math.min(4, spec.data * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const cw = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
    cw.push(v);
  }
  for (let i = 0; cw.length < spec.data; i++) cw.push(i % 2 === 0 ? 0xEC : 0x11);

  let gen = [1];
  for (let i = 0; i < spec.ec; i++) {
    const next = new Array(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j++) {
      next[j] ^= gen[j];
      next[j + 1] ^= qrGfMul(gen[j], QR_GF_EXP[i]);
    }
    gen = next;
  }
  const rem = new Uint8Array(spec.ec);
  for (const b of cw) {
    const factor = b ^ rem[0];
    rem.copyWithin(0, 1);
    rem[spec.ec - 1] = 0;
    for (let j = 0; j < spec.ec; j++) rem[j] ^= qrGfMul(gen[j + 1], factor);
  }

  const allBits = [];
  for (const b of [...cw, ...rem]) for (let i = 7; i >= 0; i--) allBits.push((b >>> i) & 1);

  const N = spec.n;
  const mat = Array.from({ length: N }, () => new Int8Array(N).fill(-1));
  const isFn = Array.from({ length: N }, () => new Uint8Array(N));
  const setFn = (r, c, v) => {
    if (r >= 0 && r < N && c >= 0 && c < N) {
      mat[r][c] = v ? 1 : 0;
      isFn[r][c] = 1;
    }
  };
  const drawFinder = (tr, tc) => {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      const dark = r >= 0 && r <= 6 && c >= 0 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
      setFn(tr + r, tc + c, dark);
    }
  };
  drawFinder(0, 0); drawFinder(0, N - 7); drawFinder(N - 7, 0);
  for (let i = 8; i < N - 8; i++) { setFn(6, i, i % 2 === 0); setFn(i, 6, i % 2 === 0); }
  setFn(4 * ver + 9, 8, 1);
  if (spec.align.length) {
    const ar = spec.align[1], ac = spec.align[1];
    for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) {
      setFn(ar + r, ac + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
    }
  }
  for (let i = 0; i <= 8; i++) {
    if (!isFn[8][i]) setFn(8, i, 0);
    if (!isFn[i][8]) setFn(i, 8, 0);
  }
  for (let i = 0; i < 8; i++) {
    if (!isFn[8][N - 1 - i]) setFn(8, N - 1 - i, 0);
    if (i < 7 && !isFn[N - 1 - i][8]) setFn(N - 1 - i, 8, 0);
  }

  let bIdx = 0;
  for (let right = N - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const up = ((right + 1) & 2) === 0;
    for (let step = 0; step < N; step++) {
      const r = up ? N - 1 - step : step;
      for (const c of [right, right - 1]) {
        if (!isFn[r][c]) mat[r][c] = bIdx < allBits.length ? allBits[bIdx++] : 0;
      }
    }
  }

  const maskFns = [
    (r, c) => (r + c) % 2 === 0,
    (r, c) => r % 2 === 0,
    (r, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2 + (r * c) % 3) === 0,
    (r, c) => (((r * c) % 2 + (r * c) % 3) % 2) === 0,
    (r, c) => (((r + c) % 2 + (r * c) % 3) % 2) === 0,
  ];
  let bestGrid = null;
  let bestPen = 1e9;
  for (let m = 0; m < 8; m++) {
    const g = mat.map((row, r) => row.map((v, c) => (isFn[r][c] ? v : v ^ (maskFns[m](r, c) ? 1 : 0))));
    const d = (0b01 << 3) | m;
    let fRem = d << 10;
    for (let i = 4; i >= 0; i--) if ((fRem >>> (i + 10)) & 1) fRem ^= 0b10100110111 << i;
    const fb = ((d << 10) | fRem) ^ 0b101010000010010;
    for (let i = 0; i < 6; i++) g[8][i] = (fb >>> (14 - i)) & 1;
    g[8][7] = (fb >>> 8) & 1; g[8][8] = (fb >>> 7) & 1; g[7][8] = (fb >>> 6) & 1;
    for (let i = 9; i < 15; i++) g[14 - i][8] = (fb >>> (14 - i)) & 1;
    for (let i = 0; i < 8; i++) g[8][N - 1 - i] = (fb >>> i) & 1;
    for (let i = 0; i < 7; i++) g[N - 1 - i][8] = (fb >>> (14 - i)) & 1;

    let pen = 0;
    for (let r = 0; r < N; r++) {
      let run = 1;
      for (let c = 1; c < N; c++) {
        if (g[r][c] === g[r][c - 1]) run++;
        else { if (run >= 5) pen += run - 2; run = 1; }
      }
      if (run >= 5) pen += run - 2;
    }
    if (pen < bestPen) { bestPen = pen; bestGrid = g; }
  }

  let rects = '';
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (bestGrid[r][c]) rects += `<rect x="${c + 4}" y="${r + 4}" width="1" height="1"/>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${N + 8} ${N + 8}" shape-rendering="crispEdges"><rect width="${N + 8}" height="${N + 8}" fill="#ffffff"/><g fill="#0b0c0d">${rects}</g></svg>`;
}

const ZIP_CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  ZIP_CRC_TABLE[i] = c >>> 0;
}

function buildZipBlob(files) {
  const enc = new TextEncoder();
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const f of files) {
    const nameB = enc.encode(f.name);
    const dataB = enc.encode(f.content);
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < dataB.length; i++) crc = ZIP_CRC_TABLE[(crc ^ dataB[i]) & 0xFF] ^ (crc >>> 8);
    crc = (crc ^ 0xFFFFFFFF) >>> 0;

    const l = new Uint8Array(30 + nameB.length + dataB.length);
    const lv = new DataView(l.buffer);
    lv.setUint32(0, 0x04034B50, true);
    lv.setUint16(4, 20, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataB.length, true);
    lv.setUint32(22, dataB.length, true);
    lv.setUint16(26, nameB.length, true);
    l.set(nameB, 30);
    l.set(dataB, 30 + nameB.length);
    locals.push(l);

    const c = new Uint8Array(46 + nameB.length);
    const cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014B50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataB.length, true);
    cv.setUint32(24, dataB.length, true);
    cv.setUint16(28, nameB.length, true);
    cv.setUint32(42, offset, true);
    c.set(nameB, 46);
    centrals.push(c);
    offset += l.length;
  }
  const cdSize = centrals.reduce((s, a) => s + a.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054B50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + cdSize + 22);
  let p = 0;
  for (const l of locals) { out.set(l, p); p += l.length; }
  for (const c of centrals) { out.set(c, p); p += c.length; }
  out.set(end, p);
  return new Blob([out], { type: 'application/zip' });
}

function downloadPlaygroundZip() {
  if (!currentHtml || currentHtml.length < 20) {
    return showToast('Build an app first to download .ZIP bundle');
  }
  const title = (document.getElementById('prompt-input')?.value || 'Tungston App').trim().slice(0, 80);
  const blob = buildZipBlob([
    { name: 'index.html', content: currentHtml },
    { name: 'vercel.json', content: JSON.stringify({ cleanUrls: true }, null, 2) + '\n' },
    { name: 'README.md', content: `# ${title}\n\nGenerated with Tungston Playground (https://tungston.pages.dev).\nDeploy \`index.html\` on any static host or Vercel.\n` },
  ]);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tungston-bundle-${Date.now()}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  showToast('Downloaded .ZIP bundle (index.html, vercel.json, README.md)');
}

function sendHtmlToPlayground(rawCode) {
  let html = String(rawCode || '').trim();
  if (!html) return;
  if (!/<(?:!doctype\s+html|html)\b/i.test(html)) {
    html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><script src="https://cdn.tailwindcss.com"><\/script></head><body class="p-6 bg-[#EEEEE6] text-[#0B0C0D]">${html}</body></html>`;
  }
  currentHtml = html;
  lastRenderedIframeHtml = null;
  switchView('playground', true);
  renderIframe(currentHtml);
  savePlaygroundDraft();
  if (window.innerWidth < 1024) setMobilePlaygroundTab('preview');
  playgroundVersion++;
  playgroundHistory.unshift({ version: playgroundVersion, prompt: 'Imported from AI Chat', html: currentHtml, mode: 'fresh' });
  playgroundHistory = playgroundHistory.slice(0, 30);
  renderRevisionsList();
  showToast('Loaded HTML into Playground studio');
}

function showPlaygroundError(message) {
  lastPreviewErrorMsg = String(message || '').slice(0, 400);
  const banner = document.getElementById('pg-error-banner');
  const txt = document.getElementById('pg-error-text');
  if (txt) txt.textContent = `[!] Preview error: ${lastPreviewErrorMsg}`;
  banner?.classList.remove('hidden');
}

function dismissPlaygroundError() {
  lastPreviewErrorMsg = '';
  document.getElementById('pg-error-banner')?.classList.add('hidden');
}

async function autoFixPlaygroundError() {
  if (!currentHtml || !lastPreviewErrorMsg || isPlaygroundGenerating) return;
  isPlaygroundGenerating = true;
  const btn = document.getElementById('pg-autofix-btn');
  const overlay = document.getElementById('pg-build-overlay');
  if (btn) { btn.disabled = true; btn.textContent = 'FIXING...'; }
  overlay?.classList.remove('hidden');
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (currentAuthSession?.access_token) headers.Authorization = `Bearer ${currentAuthSession.access_token}`;
    const byokKey = localStorage.getItem(BYOK_KEY);
    const byokProvider = (localStorage.getItem(BYOK_PROVIDER_KEY) || 'groq').toLowerCase();
    if (byokKey) {
      headers['x-byok-key'] = byokKey;
      headers['x-byok-provider'] = byokProvider;
    }
    const res = await fetch(PLAYGROUND_API, {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({ prompt: 'Fix runtime error', existingHtml: currentHtml, fixError: lastPreviewErrorMsg }),
    });
    if (!res.ok) throw new Error('Auto-fix failed');
    const rawFix = await res.text();
    const hadErr = /\[stream error:/i.test(rawFix);
    const html = stripHtmlFences(rawFix);
    if (!hadErr && html && /<html|<!doctype/i.test(html) && /<\/html>\s*$/i.test(html)) {
      currentHtml = html;
      renderIframe(currentHtml);
      savePlaygroundDraft();
      playgroundVersion++;
      playgroundHistory.unshift({ version: playgroundVersion, prompt: `Auto-fix: ${lastPreviewErrorMsg.slice(0, 60)}`, html: currentHtml, mode: 'refine' });
      renderRevisionsList();
      scheduleWorkSync();
      showToast('Error patched automatically');
    } else {
      throw new Error('Auto-fix stream ended incomplete; previous preview kept');
    }
  } catch (err) {
    showToast(err?.message || 'Could not auto-fix error');
  } finally {
    isPlaygroundGenerating = false;
    overlay?.classList.add('hidden');
    if (btn) { btn.disabled = false; btn.textContent = 'Fix It For Me'; }
  }
}

let arenaResults = { a: '', b: '' };

function openArenaCompare() {
  const modal = document.getElementById('arena-modal');
  const inp = document.getElementById('arena-prompt-input');
  const pgPrompt = (document.getElementById('prompt-input')?.value || '').trim();
  if (inp && !inp.value.trim() && pgPrompt) inp.value = pgPrompt;
  modal?.classList.add('open');
}

function closeArenaModal() {
  document.getElementById('arena-modal')?.classList.remove('open');
}

async function runArenaComparison() {
  const prompt = (document.getElementById('arena-prompt-input')?.value || '').trim();
  if (!prompt) return showToast('Enter a UI prompt for Arena comparison');
  const runBtn = document.getElementById('arena-run-btn');
  const pickA = document.getElementById('arena-pick-a');
  const pickB = document.getElementById('arena-pick-b');
  arenaResults = { a: '', b: '' };
  if (runBtn) { runBtn.disabled = true; runBtn.textContent = 'Comparing...'; }
  if (pickA) pickA.disabled = true;
  if (pickB) pickB.disabled = true;

  const headers = { 'Content-Type': 'application/json' };
  if (currentAuthSession?.access_token) headers.Authorization = `Bearer ${currentAuthSession.access_token}`;
  const byokKey = localStorage.getItem(BYOK_KEY);
  const byokProvider = (localStorage.getItem(BYOK_PROVIDER_KEY) || 'groq').toLowerCase();
  if (byokKey) {
    headers['x-byok-key'] = byokKey;
    headers['x-byok-provider'] = byokProvider;
  }

  const runModel = async (model, frameId, key) => {
    const res = await fetch(PLAYGROUND_API, {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({ prompt, model }),
    });
    if (!res.ok) return null;
    const rawArena = await res.text();
    if (/\[stream error:/i.test(rawArena)) return null;
    const html = stripHtmlFences(rawArena);
    if (html && /<html|<!doctype/i.test(html) && /<\/html>\s*$/i.test(html)) {
      arenaResults[key] = html;
      const frame = document.getElementById(frameId);
      if (frame) frame.srcdoc = injectPreviewTungstonShim(html);
      return html;
    }
    return null;
  };

  try {
    const pA = runModel('gemini-3-flash-preview', 'arena-frame-a', 'a');
    await new Promise((r) => setTimeout(r, 1450));
    const pB = runModel('openai/gpt-oss-120b', 'arena-frame-b', 'b');
    const [resA, resB] = await Promise.allSettled([pA, pB]);
    const a = resA.status === 'fulfilled' ? resA.value : null;
    const b = resB.status === 'fulfilled' ? resB.value : null;
    if (pickA) pickA.disabled = !a;
    if (pickB) pickB.disabled = !b;
    showToast(a || b ? 'Comparison ready — pick your favorite!' : 'Models busy; please retry briefly');
  } finally {
    if (runBtn) { runBtn.disabled = false; runBtn.textContent = 'Compare'; }
  }
}

function pickArenaWinner(slot) {
  const html = arenaResults[slot];
  if (!html) return;
  currentHtml = html;
  renderIframe(currentHtml);
  savePlaygroundDraft();
  playgroundVersion++;
  const p = (document.getElementById('arena-prompt-input')?.value || 'Arena winner').trim();
  playgroundHistory.unshift({ version: playgroundVersion, prompt: `${p} (${slot === 'a' ? 'Gemini' : 'GPT-120B'})`, html: currentHtml, mode: 'fresh' });
  renderRevisionsList();
  scheduleWorkSync();
  closeArenaModal();
  showToast('Selected Arena build in Playground');
}

// ============================================================
// 13. HOME SHOWCASE GALLERY, CMD PALETTE (CTRL+K), ADMIN, TURNSTILE
// ============================================================

// ---- Community feedback & public review wall ----
let feedbackRating = 0;

function updateFeedbackStarTabIndex() {
  const selected = feedbackRating || 1;
  document.querySelectorAll('#feedback-stars .feedback-star').forEach((btn) => {
    btn.tabIndex = Number(btn.dataset.rating) === selected ? 0 : -1;
  });
}

function handleFeedbackStarKeys(event) {
  const key = event.key;
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return;
  event.preventDefault();
  const current = feedbackRating || 1;
  let next = current;
  if (key === 'ArrowLeft' || key === 'ArrowUp') next = current === 1 ? 5 : current - 1;
  else if (key === 'ArrowRight' || key === 'ArrowDown') next = current === 5 ? 1 : current + 1;
  else if (key === 'Home') next = 1;
  else if (key === 'End') next = 5;
  setFeedbackRating(next);
  document.querySelector(`#feedback-stars .feedback-star[data-rating="${next}"]`)?.focus();
}

function setFeedbackRating(value) {
  feedbackRating = Math.min(5, Math.max(0, Number(value) || 0));
  document.querySelectorAll('#feedback-stars .feedback-star').forEach((btn) => {
    const rating = Number(btn.dataset.rating) || 0;
    btn.classList.toggle('is-on', rating <= feedbackRating);
    btn.setAttribute('aria-checked', String(rating === feedbackRating));
  });
  updateFeedbackStarTabIndex();
  if (typeof playMechanicalClick === 'function') playMechanicalClick(620);
}

function setFeedbackStatus(msg, kind = '') {
  const el = document.getElementById('feedback-status');
  if (!el) return;
  el.textContent = msg || '';
  el.className = 'feedback-status' + (kind ? ` ${kind}` : '');
}

function ensureFeedbackTurnstile() {
  const wrap = document.getElementById('feedback-turnstile-wrap');
  if (!wrap || !turnstileSiteKey) return;
  wrap.classList.remove('hidden');
  mountTurnstile('feedback-turnstile-wrap', 'feedback');
}

function scrollToFeedback() {
  if (currentView !== 'dashboard') switchView('dashboard', true);
  const section = document.getElementById('home-feedback-section');
  if (!section) return;
  section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  setTimeout(() => {
    const msg = document.getElementById('feedback-message');
    if (msg) msg.focus({ preventScroll: true });
  }, 420);
}

function renderFeedbackWall(data) {
  const wall = document.getElementById('feedback-wall');
  const avgEl = document.getElementById('feedback-avg');
  const countEl = document.getElementById('feedback-count');
  if (!wall) return;

  const reviews = Array.isArray(data?.reviews) ? data.reviews : [];
  const count = Number(data?.count) || 0;
  const average = Number(data?.average) || 0;
  if (avgEl) avgEl.textContent = count ? average.toFixed(1) : '—';
  if (countEl) countEl.textContent = String(count);

  if (!reviews.length) {
    wall.innerHTML = '<div class="empty-box text-xs">No reviews yet. Yours would be the first — tell us what to fix or build next.</div>';
    return;
  }

  wall.innerHTML = reviews
    .map((r) => {
      const rating = Math.min(5, Math.max(0, Number(r.rating) || 0));
      const stars = '★'.repeat(rating) + '☆'.repeat(5 - rating);
      const when = r.createdAt ? new Date(Number(r.createdAt)).toISOString().slice(0, 10) : '';
      const name = String(r.name || '').trim() || 'Anonymous builder';
      return `<article class="feedback-card">
        <div class="feedback-card__top">
          <span class="feedback-card__stars" aria-label="${rating} out of 5">${stars}</span>
          <span>${escapeHtml(when)}</span>
        </div>
        <p class="feedback-card__body">${escapeHtml(r.message || '')}</p>
        <span class="feedback-card__name">${escapeHtml(name)}</span>
      </article>`;
    })
    .join('');
}

async function loadFeedback() {
  const wall = document.getElementById('feedback-wall');
  if (!wall) return;
  try {
    const res = await fetch(`${API_BASE}/api/feedback`, { cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || 'Feedback unavailable');
    renderFeedbackWall(data);
  } catch (_) {
    wall.innerHTML = '<div class="empty-box text-xs">Could not load community feedback right now.</div>';
  }
}

async function submitFeedback(event) {
  event.preventDefault();
  const messageEl = document.getElementById('feedback-message');
  const nameEl = document.getElementById('feedback-name');
  const emailEl = document.getElementById('feedback-email');
  const btn = document.getElementById('feedback-submit');
  if (!messageEl) return;

  const message = messageEl.value.trim();
  if (feedbackRating < 1) {
    setFeedbackStatus('Pick a star rating first (1-5).', 'error');
    return;
  }
  if (message.length < 4) {
    setFeedbackStatus('Add a few more words so we know what to fix.', 'error');
    return;
  }
  if (turnstileSiteKey && !getTurnstileToken('feedback')) {
    ensureFeedbackTurnstile();
    setFeedbackStatus('Complete the quick human check, then send again.', 'error');
    return;
  }

  if (btn) btn.disabled = true;
  setFeedbackStatus('Sending...');

  try {
    const res = await fetch(`${API_BASE}/api/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rating: feedbackRating,
        message,
        name: nameEl?.value || '',
        email: emailEl?.value || '',
        page: currentView,
        turnstileToken: turnstileSiteKey ? getTurnstileToken('feedback') : '',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || 'Could not send feedback.');

    renderFeedbackWall(data);
    messageEl.value = '';
    if (emailEl) emailEl.value = '';
    if (nameEl) nameEl.value = '';
    setFeedbackRating(0);
    if (turnstileSiteKey) resetTurnstile('feedback');
    setFeedbackStatus('Thanks - your feedback is live on the wall.', 'ok');
    showToast('Feedback received - thank you!');
  } catch (err) {
    setFeedbackStatus(err?.message || 'Could not send feedback. Please retry.', 'error');
    if (/human verification/i.test(String(err?.message || ''))) resetTurnstile('feedback');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function loadShowcaseApps(toastOnDone = false) {
  const grid = document.getElementById('home-showcase-grid');
  if (!grid) return;
  try {
    const res = await fetch('/api/showcase', { cache: toastOnDone ? 'no-store' : 'default' });
    const data = await res.json().catch(() => ({}));
    const apps = Array.isArray(data.apps) ? data.apps : [];
    if (!apps.length) {
      grid.innerHTML = '<div class="empty-box text-xs">No showcase apps yet. Build one in Playground, publish a link, and tap FEATURE ON HOME GALLERY!</div>';
      return;
    }
    grid.innerHTML = apps.map((app) => {
      const safeUrl = /^https?:\/\//i.test(String(app.url || '')) ? app.url : '#';
      return `<article class="showcase-card">
        <div>
          <div class="showcase-card__title truncate">${escapeHtml(app.title)}</div>
          <div class="showcase-card__hint mt-1">${escapeHtml(app.promptHint || 'Interactive Tungston Creation')}</div>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="subbar-btn text-[10px]">PREVIEW ↗</a>
          <button type="button" class="subbar-btn subbar-btn--accent text-[10px]" data-remix-id="${escapeHtml(app.id)}">REMIX →</button>
        </div>
      </article>`;
    }).join('');
    grid.querySelectorAll('[data-remix-id]').forEach((btn) => {
      btn.addEventListener('click', () => remixShowcaseApp(btn.dataset.remixId));
    });
    if (toastOnDone) showToast('Showcase refreshed');
  } catch (_) {
    grid.innerHTML = '<div class="empty-box text-xs">Could not load community gallery right now.</div>';
  }
}

async function remixShowcaseApp(slug) {
  try {
    const res = await fetch(`/api/showcase?id=${encodeURIComponent(slug)}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.html) throw new Error('Could not load remix');
    const inp = document.getElementById('prompt-input');
    if (inp && data.promptHint) { inp.value = data.promptHint; updatePromptUIState(); }
    sendHtmlToPlayground(data.html);
    showToast(`Remixing "${data.title}" in Playground`);
  } catch (err) {
    showToast(err?.message || 'Remix unavailable');
  }
}

const cmdPaletteState = { matches: [], active: -1 };

function openCmdPalette() {
  const modal = document.getElementById('cmd-palette-modal');
  modal?.classList.add('open');
  const inp = document.getElementById('cmd-palette-input');
  if (inp) { inp.value = ''; renderCmdPaletteResults(''); setTimeout(() => inp.focus(), 30); }
}

function closeCmdPalette() {
  document.getElementById('cmd-palette-modal')?.classList.remove('open');
  cmdPaletteState.active = -1;
}

function highlightCmdPaletteItem(index) {
  const box = document.getElementById('cmd-palette-list');
  if (!box) return;
  const items = Array.from(box.querySelectorAll('.cmd-item'));
  if (!items.length) { cmdPaletteState.active = -1; return; }
  const clamped = Math.max(0, Math.min(items.length - 1, Number(index) || 0));
  cmdPaletteState.active = clamped;
  items.forEach((el, i) => el.classList.toggle('is-active', i === clamped));
  items[clamped].scrollIntoView({ block: 'nearest' });
}

function handleCmdPaletteKeydown(event) {
  const key = event.key;
  if (key !== 'ArrowDown' && key !== 'ArrowUp' && key !== 'Enter') return;
  const total = cmdPaletteState.matches.length;
  if (key === 'Enter') {
    const item = cmdPaletteState.matches[cmdPaletteState.active];
    if (!item) return;
    event.preventDefault();
    closeCmdPalette();
    item.run();
    return;
  }
  event.preventDefault();
  if (!total) return;
  const delta = key === 'ArrowDown' ? 1 : -1;
  const next = cmdPaletteState.active < 0
    ? (delta > 0 ? 0 : total - 1)
    : (cmdPaletteState.active + delta + total) % total;
  highlightCmdPaletteItem(next);
}

function renderCmdPaletteResults(query) {
  const box = document.getElementById('cmd-palette-list');
  if (!box) return;
  const q = String(query || '').trim().toLowerCase();
  const baseCmds = [
    { label: 'Go to Home Dashboard', tag: 'VIEW', run: () => switchView('dashboard') },
    { label: 'Open Tungston AI Chat', tag: 'VIEW', run: () => switchView('ai') },
    { label: 'Open Playground Studio', tag: 'VIEW', run: () => switchView('playground') },
    { label: 'Open Forgery Visual HTML Editor', tag: 'FORGE', run: () => switchView('forgery') },
    { label: 'Import Chats from ChatGPT / Claude', tag: 'MIGRATE', run: () => openSettingsModal('session') },
    { label: 'Toggle Festive Christmas UI Mode', tag: 'XMAS', run: () => toggleChristmasTheme() },
    { label: 'Open 3-Hour Live Drop (20 Blank Sites)', tag: 'DEPLOY', run: () => { switchView('playground', true); openDropModal(); } },
    { label: 'Start New AI Conversation', tag: 'CHAT', run: () => { switchView('ai', true); newChat(); } },
    { label: 'Open 2-Model Playground Arena', tag: 'COMPARE', run: () => { switchView('playground', true); openArenaCompare(); } },
    { label: 'Read Public URL into Chat', tag: 'EXTRACT', run: () => { switchView('ai', true); openUrlExtractModal(); } },
    { label: 'App Connectors (Gmail / GitHub / Notion)', tag: 'APPS', run: () => openSettingsModal('connectors') },
    { label: 'Pull Data from Connected Apps', tag: 'PULL', run: () => { switchView('ai', true); openConnectorPullModal(); } },
    { label: 'Toggle Light / Dark Theme', tag: 'THEME', run: () => toggleTheme() },
    { label: 'Switch Brutalist Color Tone (Gold/Cobalt/Vermilion/...)', tag: 'TONE', run: () => toggleToneMenu() },
    { label: 'Open Settings & BYOK Keys', tag: 'CONFIG', run: () => openSettingsModal('keys') },
    { label: 'Open Sign In / Account Sync', tag: 'AUTH', run: () => openAuthModal() },
    { label: 'Rate Tungston / Send Feedback', tag: 'SIGNAL', run: () => scrollToFeedback() },
    { label: 'Owner Telemetry Dashboard (Protected)', tag: 'ADMIN', run: () => openAdminModal() },
  ];
  const threadCmds = conversations.slice(0, 12).map((c) => ({
    label: `Session: ${c.title}`,
    tag: `${(c.messages || []).length} MSGS`,
    run: () => { switchView('ai', true); switchConversation(c.id); },
  }));
  const secretCmds = [];
  if (q.includes('42')) {
    secretCmds.push({ label: 'Answer to the Ultimate Question (42)', tag: '42', run: () => { triggerConfettiEgg(42); showToast('42. Always bring a towel.'); } });
  }
  if (q.includes('barrel') || q.includes('roll')) {
    secretCmds.push({ label: 'Do a Barrel Roll!', tag: 'SPIN', run: () => triggerBarrelRoll() });
  }
  if (q.includes('matrix')) {
    secretCmds.push({ label: 'Enter the W-74 Matrix Rain', tag: '74', run: () => triggerMatrixRainEgg() });
  }
  if (q.includes('party') || q.includes('disco')) {
    secretCmds.push({ label: 'Start Brutalist Disco Mode', tag: 'FUN', run: () => triggerDiscoEgg() });
  }
  if (q.includes('retro') || q.includes('crt')) {
    secretCmds.push({ label: 'Toggle Retro CRT Scanlines', tag: 'CRT', run: () => { const on = document.documentElement.classList.toggle('tungston-crt'); showToast(on ? 'CRT Scanlines ON' : 'CRT Scanlines OFF'); } });
  }
  const matches = [...baseCmds, ...threadCmds, ...secretCmds].filter((item) => !q || item.label.toLowerCase().includes(q) || item.tag.toLowerCase().includes(q) || secretCmds.includes(item));
  cmdPaletteState.matches = matches.slice(0, 12);
  cmdPaletteState.active = -1;
  box.textContent = '';

  if (!cmdPaletteState.matches.length) {
    const empty = document.createElement('div');
    empty.className = 'cmd-empty';
    empty.textContent = q
      ? `No commands match "${String(query).trim()}". Try "theme", "chat" or "feedback".`
      : 'No commands available right now.';
    box.appendChild(empty);
    return;
  }

  cmdPaletteState.matches.forEach((item, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cmd-item';
    const s1 = document.createElement('span');
    s1.textContent = item.label;
    const s2 = document.createElement('span');
    s2.className = 'cmd-item__tag';
    s2.textContent = item.tag;
    btn.appendChild(s1);
    btn.appendChild(s2);
    btn.onmouseenter = () => highlightCmdPaletteItem(index);
    btn.onclick = () => { closeCmdPalette(); item.run(); };
    box.appendChild(btn);
  });
  highlightCmdPaletteItem(0);
}

function openAdminModal() {
  document.getElementById('admin-modal')?.classList.add('open');
  const savedKey = sessionStorage.getItem('tungston:owner_key');
  const inp = document.getElementById('admin-key-secret');
  if (inp && savedKey) inp.value = savedKey;
}

function closeAdminModal() {
  document.getElementById('admin-modal')?.classList.remove('open');
}

async function loadAdminTelemetry(e) {
  e.preventDefault();
  const key = (document.getElementById('admin-key-secret')?.value || '').trim();
  const body = document.getElementById('admin-telemetry-body');
  if (!key || !body) return;
  body.textContent = 'Loading telemetry...';
  try {
    const res = await fetch('/api/admin', { headers: { 'x-admin-key': key }, cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Access denied');
    sessionStorage.setItem('tungston:owner_key', key);
    body.className = 'space-y-2 text-xs text-left';
    body.innerHTML = `
      <div class="bp-card"><strong>AUTH PROVIDER:</strong> ${escapeHtml(data.auth?.activeProvider)} · GOOGLE: ${data.auth?.googleAuthReady ? 'ON' : 'OFF'} · TURNSTILE: ${data.auth?.turnstileActive ? 'ON' : 'OFF'} · SUPABASE: ${data.auth?.supabaseReady ? 'READY' : 'OFF'}</div>
      <div class="bp-card"><strong>POOL KEYS:</strong> Groq (${data.pools?.groqKeyCount}) · Gemini (${data.pools?.geminiKeyCount}) · Kilo (${data.pools?.kiloKeyCount}) · OpenRouter (${data.pools?.openRouterKeyCount}) · Tavily (${data.pools?.tavilyKeyCount}) · CF AI (${data.pools?.cloudflareAiReady ? 'ON' : 'OFF'}) · 3h Drop [${escapeHtml(data.pools?.dropEngine || 'cloudflare')}] (${data.dropSummary?.free}/${data.dropSummary?.total} free)</div>
      <div class="bp-card"><strong>D1 TABLES:</strong> Users=${data.tables?.users} · SyncedThreads=${data.tables?.userThreads} · WorkStates=${data.tables?.userWorkState} · SharedChats=${data.tables?.chatShares} · PublishedApps=${data.tables?.publishedApps} · AppRecords=${data.tables?.appRecords} · Feedback=${data.tables?.siteFeedback}</div>
    `;
  } catch (err) {
    body.className = 'form-error text-xs';
    body.textContent = err?.message || 'Unauthorized';
  }
}

const turnstileWidgets = { auth: null, drop: null, feedback: null };
const turnstileTokens = { auth: '', drop: '', feedback: '' };

function mountTurnstile(containerId, slotName, retries = 0) {
  if (!turnstileSiteKey) return;
  const el = document.getElementById(containerId);
  if (!el) return;
  if (!window.turnstile?.render) {
    if (retries < 16) setTimeout(() => mountTurnstile(containerId, slotName, retries + 1), 250);
    return;
  }
  el.classList.remove('hidden');
  if (turnstileWidgets[slotName] !== null) return;
  turnstileWidgets[slotName] = window.turnstile.render(el, {
    sitekey: turnstileSiteKey,
    theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
    callback: (tok) => { turnstileTokens[slotName] = tok || ''; },
    'expired-callback': () => { turnstileTokens[slotName] = ''; },
    'error-callback': () => { turnstileTokens[slotName] = ''; },
  });
}

function getTurnstileToken(slotName) {
  return turnstileTokens[slotName] || '';
}

function resetTurnstile(slotName) {
  turnstileTokens[slotName] = '';
  const wid = turnstileWidgets[slotName];
  if (wid !== null && window.turnstile?.reset) {
    try { window.turnstile.reset(wid); } catch (_) {}
  }
}

syncMalityLocation();
document.getElementById('cmd-palette-input')?.addEventListener('keydown', handleCmdPaletteKeydown);
document.getElementById('feedback-stars')?.addEventListener('keydown', handleFeedbackStarKeys);
updateFeedbackStarTabIndex();
document.addEventListener('click', (e) => {
  if (!e.target.closest('.popover-wrap')) closeMenuPopovers();
});

// ---- Fun Hidden Easter Eggs (Zero UI Clutter) ----
function triggerBarrelRoll() {
  document.documentElement.classList.remove('tungston-barrel-roll');
  void document.documentElement.offsetWidth;
  document.documentElement.classList.add('tungston-barrel-roll');
  showToast('W-74 BARREL ROLL!');
  setTimeout(() => document.documentElement.classList.remove('tungston-barrel-roll'), 950);
}

function triggerConfettiEgg(count = 45) {
  const colors = ['#FFB800', '#2563EB', '#E11D48', '#10B981', '#7C3AED', '#EEEEE6'];
  for (let i = 0; i < count; i++) {
    const piece = document.createElement('span');
    piece.className = 'egg-confetti-piece';
    const size = 7 + Math.floor(Math.random() * 8);
    piece.style.width = `${size}px`;
    piece.style.height = `${size}px`;
    piece.style.left = `${Math.random() * 98}vw`;
    piece.style.background = colors[i % colors.length];
    piece.style.animationDelay = `${(Math.random() * 0.45).toFixed(2)}s`;
    piece.style.animationDuration = `${(1.8 + Math.random() * 1.1).toFixed(2)}s`;
    document.body.appendChild(piece);
    setTimeout(() => piece.remove(), 3400);
  }
}

let discoTimer = null;
function triggerDiscoEgg() {
  if (discoTimer) return;
  const tones = ['gold', 'cobalt', 'vermilion', 'phosphor', 'violet'];
  const original = document.documentElement.dataset.tone || 'gold';
  let step = 0;
  showToast('W-74 DISCO MODE!');
  discoTimer = setInterval(() => {
    const t = tones[step % tones.length];
    if (t === 'gold') delete document.documentElement.dataset.tone;
    else document.documentElement.dataset.tone = t;
    if (typeof playMechanicalClick === 'function') playMechanicalClick(440 + (step % 5) * 90);
    step++;
    if (step >= 12) {
      clearInterval(discoTimer);
      discoTimer = null;
      if (original === 'gold') delete document.documentElement.dataset.tone;
      else document.documentElement.dataset.tone = original;
    }
  }, 300);
}

function triggerMatrixRainEgg() {
  document.querySelector('.egg-matrix-canvas')?.remove();
  const canvas = document.createElement('canvas');
  canvas.className = 'egg-matrix-canvas';
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const cols = Math.max(10, Math.floor(canvas.width / 16));
  const drops = Array(cols).fill(1);
  const chars = 'W74TUNGSTON01アイウエオカキクケコ⚡';
  let alive = true;
  const cleanup = () => {
    alive = false;
    canvas.remove();
  };
  canvas.onclick = cleanup;
  setTimeout(cleanup, 8000);
  const draw = () => {
    if (!alive || !ctx) return;
    ctx.fillStyle = 'rgba(11, 12, 13, 0.14)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = 'bold 14px monospace';
    for (let i = 0; i < drops.length; i++) {
      const ch = chars[Math.floor(Math.random() * chars.length)];
      ctx.fillStyle = i % 5 === 0 ? '#FFB800' : '#10B981';
      ctx.fillText(ch, i * 16, drops[i] * 16);
      if (drops[i] * 16 > canvas.height && Math.random() > 0.975) drops[i] = 0;
      drops[i]++;
    }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  showToast('W-74 MATRIX RAIN — click anywhere to exit');
}

function triggerOverclockEgg() {
  if (typeof playMechanicalClick === 'function') {
    playMechanicalClick(523);
    setTimeout(() => playMechanicalClick(659), 90);
    setTimeout(() => playMechanicalClick(784), 180);
  }
  triggerConfettiEgg(50);
  showToast('W-74 OVERCLOCK UNLOCKED — Melting point: 3,422°C!');
}

(() => {
  // 1. Konami Code: ↑ ↑ ↓ ↓ ← → ← → B A
  const seq = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
  let pos = 0;
  window.addEventListener('keydown', (e) => {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k === seq[pos]) {
      pos++;
      if (pos === seq.length) {
        pos = 0;
        triggerOverclockEgg();
      }
    } else {
      pos = k === seq[0] ? 1 : 0;
    }
  });

  // 2. 5x fast clicks on topbar W-74 logo
  const logoBtn = document.querySelector('.topbar .elemtag');
  const numEl = document.querySelector('.topbar .elemtag__num');
  let clicks = 0;
  let timer = null;
  logoBtn?.addEventListener('click', () => {
    clicks++;
    clearTimeout(timer);
    timer = setTimeout(() => { clicks = 0; }, 1400);
    if (clicks >= 5) {
      clicks = 0;
      if (numEl) {
        numEl.textContent = '3422°';
        setTimeout(() => { numEl.textContent = '74'; }, 3000);
      }
      triggerOverclockEgg();
    }
  });
})();
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openCmdPalette();
    return;
  }
  if (currentView === 'forgery' && (e.ctrlKey || e.metaKey) && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName || '')) {
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey && typeof undoForgery === 'function') {
      e.preventDefault();
      return undoForgery();
    }
    if ((k === 'y' || (k === 'z' && e.shiftKey)) && typeof redoForgery === 'function') {
      e.preventDefault();
      return redoForgery();
    }
  }
  if (e.key === 'Escape') {
    const openPops = document.querySelectorAll('.brutalist-popover.open');
    if (openPops.length) {
      closeMenuPopovers();
      return;
    }
    const openModals = document.querySelectorAll('.brutalist-modal-overlay.open');
    if (openModals.length) {
      openModals.forEach((m) => m.classList.remove('open'));
      stopDropCountdown();
      return;
    }
    if (malityIsOpen) {
      toggleMalityPanel(false);
      return;
    }
    if (document.body.classList.contains('canvas-focus-mode')) toggleFocusMode();
  }
});

// ---- 3D Tactile Brutalist Micro-Tilt Physics (Respects Reduced Motion & Touch) ----
(() => {
  if (typeof window === 'undefined') return;
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) return;

  let activeCard = null;
  const TILT_SELECTOR = '.station, .showcase-card, .feedback-card, .prompt-chip, .bp-card';

  document.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const card = e.target?.closest?.(TILT_SELECTOR);
    if (activeCard && activeCard !== card) {
      activeCard.style.transform = '';
      activeCard = null;
    }
    if (!card) return;
    activeCard = card;
    const rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    const rx = (-ny * 3.6).toFixed(2);
    const ry = (nx * 3.6).toFixed(2);
    const liftZ = card.classList.contains('station') ? 'translate3d(0, -2px, 10px)' : 'translate3d(-2px, -3px, 10px)';
    card.style.transform = `perspective(950px) rotateX(${rx}deg) rotateY(${ry}deg) ${liftZ}`;
  }, { passive: true });

  document.addEventListener('pointerdown', () => {
    if (activeCard) activeCard.style.transform = '';
  }, { passive: true });

  document.addEventListener('pointerout', (e) => {
    if (activeCard && !activeCard.contains(e.relatedTarget)) {
      activeCard.style.transform = '';
      activeCard = null;
    }
  });
})();
