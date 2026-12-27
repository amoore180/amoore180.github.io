(() => {
  'use strict';

  // ---------- Constants ----------

  const USERS_KEY = 'nitro_users_v1';
  const SESSION_KEY = 'nitro_session_v1';
  const ACCENTS = ['#0a7afa', '#5957d6', '#ad52de', '#e84273', '#ff7321', '#08a38f', '#33ad52', '#e6384a'];
  const ACCENT_NAMES = ['Blue', 'Indigo', 'Purple', 'Rose', 'Orange', 'Teal', 'Green', 'Red'];
  const AVATARS = ['#0a84ff', '#30d158', '#ff9f0a', '#ff375f', '#bf5af2', '#40c8e0', '#ff453a', '#5e5ce6'];
  const EMOJIS = ['❤️', '👍', '😂', '😮', '😢', '🔥'];

  const svg = (paths) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
  const ICONS = {
    send: svg('<path d="M12 19V5"/><path d="M5 12l7-7 7 7"/>'),
    mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/>'),
    photo: svg('<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="9" cy="9" r="1.6"/><path d="M21 15l-4.5-4.5L6 21"/>'),
    back: svg('<path d="M15 18l-6-6 6-6"/>'),
    close: svg('<path d="M18 6 6 18"/><path d="M6 6l12 12"/>'),
    search: svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'),
    compose: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'),
    pin: svg('<path d="M12 17v5"/><path d="M9 10.8V4h6v6.8l2 3.2H7Z"/>'),
    play: svg('<path d="M8 5v14l11-7Z" fill="currentColor"/>'),
    pause: svg('<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/>'),
    pencil: svg('<path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>')
  };

  const LOGO = `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="boltGrad" x1="12" y1="4" x2="52" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="#22d3ee"/>
        <stop offset="0.5" stop-color="#c026d3"/>
        <stop offset="1" stop-color="#a3e635"/>
      </linearGradient>
    </defs>
    <path d="M38 4 14 36h14l-4 24 26-34H36l2-22Z" fill="url(#boltGrad)" stroke="#ffffff" stroke-opacity="0.4" stroke-width="1.5" stroke-linejoin="round"/>
  </svg>`;

  // ---------- State ----------

  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');

  let users = loadUsers();
  let user = null;

  const state = {
    view: 'list',
    activeChatId: null,
    search: '',
    draft: '',
    authMode: 'login',
    signupAccent: 0,
    openMenuId: null,
    editingId: null
  };

  let recording = null;
  let recordTimer = null;
  let currentAudio = null;
  let playingId = null;
  let replyTimers = {};
  let typing = {};

  // ---------- Storage ----------

  function loadUsers() {
    try {
      return JSON.parse(localStorage.getItem(USERS_KEY)) || {};
    } catch (e) {
      return {};
    }
  }

  function saveUsers() {
    try {
      localStorage.setItem(USERS_KEY, JSON.stringify(users));
      return true;
    } catch (e) {
      toast('Storage is full. Delete some photos or voice messages.');
      return false;
    }
  }

  function uid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return 'x' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  function randomSalt() {
    const arr = new Uint8Array(16);
    crypto.getRandomValues(arr);
    return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function hashPassword(password, salt) {
    const data = new TextEncoder().encode(salt + ':' + password + ':nitro');
    if (crypto.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 5381;
    for (let i = 0; i < data.length; i++) h = ((h << 5) + h + data[i]) >>> 0;
    return h.toString(16);
  }

  // ---------- Helpers ----------

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function initials(name) {
    const parts = String(name || '').trim().split(/\s+/).slice(0, 2);
    const letters = parts.map((p) => p.charAt(0)).join('').toUpperCase();
    return letters || '?';
  }

  function avatarHTML(name, colorIndex, size) {
    const count = AVATARS.length;
    const color = AVATARS[((colorIndex % count) + count) % count];
    return `<span class="avatar" style="width:${size}px;height:${size}px;background:${color};font-size:${Math.round(size * 0.38)}px">${esc(initials(name))}</span>`;
  }

  function applyTheme() {
    const accent = user ? ACCENTS[user.accentIndex] || ACCENTS[0] : ACCENTS[0];
    document.documentElement.style.setProperty('--accent', accent);
  }

  function toast(message) {
    toastEl.textContent = message;
    toastEl.hidden = false;
    requestAnimationFrame(() => toastEl.classList.add('show'));
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => {
      toastEl.classList.remove('show');
      setTimeout(() => { toastEl.hidden = true; }, 250);
    }, 2200);
  }

  function startOfDay(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function fmtClock(ts) {
    return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  function listTime(ts) {
    const d = new Date(ts);
    const now = new Date();
    if (startOfDay(d) === startOfDay(now)) return fmtClock(ts);
    const diffDays = Math.round((startOfDay(now) - startOfDay(d)) / 86400000);
    if (diffDays < 7) return d.toLocaleDateString([], { weekday: 'short' });
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }

  function dayLabel(date) {
    const today = startOfDay(new Date());
    const day = startOfDay(date);
    if (day === today) return 'Today';
    if (day === today - 86400000) return 'Yesterday';
    return new Date(day).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
  }

  function fmtDur(seconds) {
    const total = Math.max(0, Math.round(seconds));
    return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
  }

  function lastActivity(c) {
    const last = c.messages[c.messages.length - 1];
    return Math.max(last ? last.date : 0, c.createdAt || 0);
  }

  function previewText(c) {
    const last = c.messages[c.messages.length - 1];
    if (!last) return 'No messages yet';
    if (last.isDeleted) return 'Message deleted';
    let body = last.text || '';
    if (last.image) body = body ? '📷 ' + body : '📷 Photo';
    else if (last.audio) body = '🎤 Voice message';
    return last.isFromMe ? 'You: ' + body : body;
  }

  // ---------- Session ----------

  function startSession(username) {
    const account = users[username];
    if (!account) return;
    user = account;
    try { localStorage.setItem(SESSION_KEY, username); } catch (e) { /* ignore */ }
    applyTheme();
    state.view = 'list';
    state.activeChatId = null;
    state.search = '';
    state.draft = '';
    render();
  }

  function restoreSession() {
    let username = null;
    try { username = localStorage.getItem(SESSION_KEY); } catch (e) { /* ignore */ }
    if (username && users[username]) {
      user = users[username];
      applyTheme();
    }
  }

  function signOut() {
    try { localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
    stopAudio();
    typing = {};
    user = null;
    state.view = 'list';
    state.activeChatId = null;
    state.editingId = null;
    render();
  }

  function seedConversations() {
    const now = Date.now();
    return [
      {
        id: uid(),
        name: 'Maya Chen',
        colorIndex: 0,
        createdAt: now - 7200000,
        isPinned: false,
        unreadCount: 0,
        messages: [
          { id: uid(), text: "Hey! Welcome to NitroChat — how's your day going? 👋", isFromMe: false, date: now - 3600000 }
        ]
      },
      {
        id: uid(),
        name: 'Alex Rivera',
        colorIndex: 2,
        createdAt: now - 86400000,
        isPinned: false,
        unreadCount: 0,
        messages: [
          { id: uid(), text: 'Are we still on for dinner on Friday?', isFromMe: false, date: now - 86400000 }
        ]
      }
    ];
  }

  // ---------- Auth screen ----------

  function renderAuth() {
    const isLogin = state.authMode === 'login';
    document.documentElement.style.setProperty('--accent', ACCENTS[state.signupAccent] || ACCENTS[0]);
    app.innerHTML = `
      <div class="auth">
        <div class="auth-brand">
          <div class="brand-logo">${LOGO}</div>
          <h1 class="brand-name">NitroChat</h1>
          <p class="brand-tag">Fast, fun messaging that lives right in your browser.</p>
        </div>
        <form class="auth-card" id="authForm" novalidate>
          <div class="auth-tabs">
            <button type="button" class="auth-tab ${isLogin ? 'active' : ''}" data-mode="login">Sign In</button>
            <button type="button" class="auth-tab ${!isLogin ? 'active' : ''}" data-mode="signup">Create Account</button>
          </div>
          ${isLogin ? '' : `
          <label class="field">
            <span>Display name</span>
            <input id="authDisplayName" type="text" maxlength="24" placeholder="What should friends call you?" autocomplete="nickname">
          </label>`}
          <label class="field">
            <span>Username</span>
            <input id="authUsername" type="text" maxlength="20" placeholder="e.g. neonfox" autocomplete="username" autocapitalize="none" spellcheck="false">
          </label>
          <label class="field">
            <span>Password</span>
            <input id="authPassword" type="password" placeholder="At least 4 characters" autocomplete="${isLogin ? 'current-password' : 'new-password'}">
          </label>
          ${isLogin ? '' : `
          <label class="field">
            <span>Confirm password</span>
            <input id="authConfirm" type="password" placeholder="Type it again" autocomplete="new-password">
          </label>
          <div class="field">
            <span>Accent color</span>
            <div class="swatches" id="authSwatches">${swatchesHTML(ACCENTS, ACCENT_NAMES, state.signupAccent)}</div>
          </div>`}
          <p class="auth-error" id="authError" role="alert"></p>
          <button class="btn primary" type="submit">${isLogin ? 'Sign In' : 'Create Account'}</button>
          <p class="auth-note">Accounts live only in this browser — no servers, no keys, no tracking.</p>
        </form>
      </div>`;

    app.querySelectorAll('.auth-tab').forEach((tab) => {
      tab.onclick = () => {
        state.authMode = tab.dataset.mode;
        renderAuth();
      };
    });

    const swatchBox = document.getElementById('authSwatches');
    if (swatchBox) {
      wireSwatches(swatchBox, (index) => {
        state.signupAccent = index;
        document.documentElement.style.setProperty('--accent', ACCENTS[index]);
      });
    }

    document.getElementById('authForm').onsubmit = handleAuthSubmit;
  }

  async function handleAuthSubmit(event) {
    event.preventDefault();
    const errEl = document.getElementById('authError');
    errEl.textContent = '';

    const usernameRaw = document.getElementById('authUsername').value.trim();
    const username = usernameRaw.toLowerCase();
    const password = document.getElementById('authPassword').value;

    if (!/^[a-z0-9_.-]{3,20}$/.test(username)) {
      errEl.textContent = 'Username: 3–20 letters, numbers, dot, dash or underscore.';
      return;
    }
    if (password.length < 4) {
      errEl.textContent = 'Password must be at least 4 characters.';
      return;
    }

    if (state.authMode === 'signup') {
      if (users[username]) {
        errEl.textContent = 'That username is already taken in this browser.';
        return;
      }
      const confirm = document.getElementById('authConfirm').value;
      if (confirm !== password) {
        errEl.textContent = 'Passwords do not match.';
        return;
      }
      const displayName = (document.getElementById('authDisplayName').value.trim() || usernameRaw).slice(0, 24);
      const salt = randomSalt();
      const hash = await hashPassword(password, salt);
      const accentIndex = state.signupAccent;
      users[username] = {
        username,
        displayName,
        salt,
        hash,
        accentIndex,
        avatarIndex: accentIndex % AVATARS.length,
        createdAt: Date.now(),
        conversations: seedConversations()
      };
      saveUsers();
      startSession(username);
    } else {
      const account = users[username];
      if (!account) {
        errEl.textContent = 'No account with that username in this browser.';
        return;
      }
      const hash = await hashPassword(password, account.salt);
      if (hash !== account.hash) {
        errEl.textContent = 'Wrong password.';
        return;
      }
      startSession(username);
    }
  }

  // ---------- Main render ----------

  function render() {
    if (!user) {
      renderAuth();
      return;
    }
    applyTheme();
    if (state.view === 'chat' && activeConv()) {
      renderChat();
    } else {
      state.view = 'list';
      state.activeChatId = null;
      renderList();
    }
  }

  function conv(id) {
    return user ? user.conversations.find((c) => c.id === id) : null;
  }

  function activeConv() {
    return conv(state.activeChatId);
  }

  function msgById(id) {
    const c = activeConv();
    return c ? c.messages.find((m) => m.id === id) : null;
  }

  // ---------- List screen ----------

  function renderList() {
    app.innerHTML = `
      <header class="topbar">
        <button class="avatar-btn" id="settingsBtn" title="Settings">${avatarHTML(user.displayName, user.avatarIndex, 36)}</button>
        <h1 class="topbar-title">NitroChat</h1>
        <button class="icon-btn accent" id="newChatBtn" title="New chat">${ICONS.compose}</button>
      </header>
      <div class="search-wrap">
        <div class="search-box">
          ${ICONS.search}
          <input id="searchInput" type="search" placeholder="Search chats" value="${esc(state.search)}" autocomplete="off">
        </div>
      </div>
      <div class="list" id="convList"></div>`;

    document.getElementById('settingsBtn').onclick = openSettingsSheet;
    document.getElementById('newChatBtn').onclick = openNewChatSheet;
    const searchInput = document.getElementById('searchInput');
    searchInput.oninput = () => {
      state.search = searchInput.value;
      refreshList();
    };
    refreshList();
  }

  function refreshList() {
    const list = document.getElementById('convList');
    if (!list || !user) return;
    const query = state.search.trim().toLowerCase();
    const matches = (c) =>
      !query ||
      c.name.toLowerCase().includes(query) ||
      c.messages.some((m) => !m.isDeleted && m.text && m.text.toLowerCase().includes(query));

    const byActivity = (a, b) => lastActivity(b) - lastActivity(a);
    const pinned = user.conversations.filter((c) => c.isPinned).sort(byActivity).filter(matches);
    const others = user.conversations.filter((c) => !c.isPinned).sort(byActivity).filter(matches);

    let html = '';
    if (!user.conversations.length) {
      html = `<div class="empty">
          <div class="empty-icon">${LOGO}</div>
          <h3>No conversations yet</h3>
          <p>Tap the compose button to start a chat.</p>
          <button class="btn primary small" id="emptyNewBtn">New Chat</button>
        </div>`;
    } else if (!pinned.length && !others.length) {
      html = `<div class="empty"><h3>No results</h3><p>No chats match “${esc(state.search)}”.</p></div>`;
    } else {
      if (pinned.length) {
        html += `<div class="section-label">${ICONS.pin} Pinned</div>` + pinned.map(rowHTML).join('');
      }
      if (others.length) {
        html += (pinned.length ? '<div class="section-label">Messages</div>' : '') + others.map(rowHTML).join('');
      }
    }
    list.innerHTML = html;

    const emptyNew = document.getElementById('emptyNewBtn');
    if (emptyNew) emptyNew.onclick = openNewChatSheet;

    list.querySelectorAll('.conv-row').forEach((row) => {
      const id = row.dataset.id;
      row.onclick = (event) => {
        if (event.target.closest('.row-more')) {
          event.stopPropagation();
          openConversationSheet(id);
          return;
        }
        openChat(id);
      };
    });
  }

  function rowHTML(c) {
    const last = c.messages[c.messages.length - 1];
    const unread = c.unreadCount > 0;
    let preview = previewText(c);
    const query = state.search.trim().toLowerCase();
    if (query && !c.name.toLowerCase().includes(query)) {
      const match = [...c.messages].reverse().find((m) => !m.isDeleted && m.text && m.text.toLowerCase().includes(query));
      if (match) preview = (match.isFromMe ? 'You: ' : '') + match.text;
    }
    return `
      <div class="conv-row ${unread ? 'unread' : ''}" data-id="${c.id}">
        ${avatarHTML(c.name, c.colorIndex, 52)}
        <div class="conv-main">
          <div class="conv-top">
            <span class="conv-name">${esc(c.name)}${c.isPinned ? ` <span class="pin-mark">${ICONS.pin}</span>` : ''}</span>
            <span class="conv-time">${last ? listTime(last.date) : ''}</span>
          </div>
          <div class="conv-bottom">
            <span class="conv-preview">${esc(preview)}</span>
            ${unread ? `<span class="badge">${c.unreadCount}</span>` : ''}
          </div>
        </div>
        <button class="row-more icon-btn subtle" title="More">⋯</button>
      </div>`;
  }

  // ---------- Chat screen ----------

  function openChat(id) {
    const c = conv(id);
    if (!c) return;
    closeSheet();
    stopAudio();
    c.unreadCount = 0;
    saveUsers();
    state.view = 'chat';
    state.activeChatId = id;
    state.openMenuId = null;
    state.editingId = null;
    state.draft = '';
    render();
  }

  function renderChat() {
    const c = activeConv();
    if (!c) {
      state.view = 'list';
      state.activeChatId = null;
      render();
      return;
    }
    app.innerHTML = `
      <header class="chat-topbar">
        <button class="icon-btn" id="backBtn" title="Back">${ICONS.back}</button>
        <button class="chat-peer" id="chatInfoBtn">
          ${avatarHTML(c.name, c.colorIndex, 34)}
          <span class="chat-peer-meta">
            <span class="chat-peer-name">${esc(c.name)}</span>
            <span class="chat-peer-status" id="chatStatus">Online</span>
          </span>
        </button>
        <span style="width:38px"></span>
      </header>
      <div class="messages" id="messages"></div>
      <div class="edit-bar" id="editBar" hidden>
        ${ICONS.pencil}<span>Editing message</span>
        <button class="icon-btn small" id="cancelEditBtn" title="Cancel edit">${ICONS.close}</button>
      </div>
      <div class="composer" id="composer">
        <button class="icon-btn accent" id="photoBtn" title="Send photo">${ICONS.photo}</button>
        <input type="file" id="photoInput" accept="image/*" hidden>
        <textarea id="msgInput" rows="1" placeholder="Message" maxlength="2000"></textarea>
        <button class="composer-btn" id="micBtn" title="Record voice message">${ICONS.mic}</button>
        <button class="composer-btn send" id="sendBtn" title="Send" hidden>${ICONS.send}</button>
      </div>
      <div class="record-bar" id="recordBar" hidden>
        <button class="icon-btn" id="cancelRecordBtn" title="Cancel">${ICONS.close}</button>
        <div class="record-pill"><span class="rec-dot"></span>Recording <span id="recordTimer">0:00</span></div>
        <button class="composer-btn send" id="stopRecordBtn" title="Send voice message">${ICONS.send}</button>
      </div>`;

    document.getElementById('backBtn').onclick = () => {
      stopAudio();
      stopTypingCleanup();
      state.view = 'list';
      state.activeChatId = null;
      state.editingId = null;
      state.draft = '';
      render();
    };
    document.getElementById('chatInfoBtn').onclick = () => openInfoSheet(c.id);
    document.getElementById('cancelEditBtn').onclick = cancelEdit;
    document.getElementById('photoBtn').onclick = () => document.getElementById('photoInput').click();
    document.getElementById('photoInput').onchange = (event) => {
      const file = event.target.files && event.target.files[0];
      event.target.value = '';
      if (file) handlePhotoFile(file);
    };

    const input = document.getElementById('msgInput');
    input.value = state.draft;
    input.oninput = () => {
      state.draft = input.value;
      autosize(input);
      updateComposerButtons();
    };
    input.onkeydown = (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        sendText();
      }
    };
    document.getElementById('sendBtn').onclick = sendText;
    document.getElementById('micBtn').onclick = startRecording;
    document.getElementById('cancelRecordBtn').onclick = cancelRecording;
    document.getElementById('stopRecordBtn').onclick = finishRecording;

    autosize(input);
    updateComposerButtons();
    refreshMessages();
    scrollBottom();
  }

  function autosize(el) {
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 110) + 'px';
  }

  function updateComposerButtons() {
    const input = document.getElementById('msgInput');
    const sendBtn = document.getElementById('sendBtn');
    const micBtn = document.getElementById('micBtn');
    if (!input || !sendBtn || !micBtn) return;
    const hasText = input.value.trim().length > 0 || !!(state.editingId && input.value.trim().length > 0);
    sendBtn.hidden = !hasText;
    micBtn.hidden = hasText;
  }

  function refreshMessages() {
    const box = document.getElementById('messages');
    const c = activeConv();
    if (!box || !c) return;

    const statusEl = document.getElementById('chatStatus');
    if (statusEl) {
      const isTyping = !!typing[c.id];
      statusEl.textContent = isTyping ? 'typing…' : 'Online';
      statusEl.classList.toggle('typing', isTyping);
    }

    const days = new Map();
    c.messages.forEach((m) => {
      const key = startOfDay(m.date);
      if (!days.has(key)) days.set(key, []);
      days.get(key).push(m);
    });

    let html = '';
    [...days.keys()].sort((a, b) => a - b).forEach((day) => {
      html += `<div class="day-chip">${esc(dayLabel(day))}</div>`;
      const msgs = days.get(day).sort((a, b) => a.date - b.date);
      msgs.forEach((m, index) => {
        html += messageHTML(m, msgs, index);
      });
    });

    if (typing[c.id]) {
      html += `<div class="msg in"><div class="bubble in typing"><span></span><span></span><span></span></div></div>`;
    }
    box.innerHTML = html;
  }

  function messageHTML(m, msgs, index) {
    const side = m.isFromMe ? 'out' : 'in';
    const next = msgs[index + 1];
    const showTime = !m.isDeleted && (!next || next.isFromMe !== m.isFromMe || next.date - m.date > 300000);

    let inner;
    if (m.isDeleted) {
      inner = `<div class="bubble deleted">Message deleted</div>`;
    } else if (m.image) {
      inner = `<div class="bubble media ${side}">
          <img src="${m.image}" alt="Shared photo" data-zoom="${m.id}">
          ${m.text ? `<div class="media-caption">${esc(m.text)}</div>` : ''}
        </div>`;
    } else if (m.audio) {
      inner = `<button class="bubble voice ${side}" data-play="${m.id}">
          <span class="voice-icon">${playingId === m.id ? ICONS.pause : ICONS.play}</span>
          <span class="voice-meta"><strong>Voice message</strong><em>${fmtDur(m.audioDuration || 0)}</em></span>
        </button>`;
    } else {
      inner = `<div class="bubble ${side}">${esc(m.text)}${m.editedAt ? '<span class="edited">edited</span>' : ''}</div>`;
    }

    const reaction = m.reaction ? `<button class="reaction" data-unreact="${m.id}" title="Remove reaction">${m.reaction}</button>` : '';
    const menu = state.openMenuId === m.id ? actionMenuHTML(m) : '';
    const time = showTime ? `<div class="msg-time">${fmtClock(m.date)}</div>` : '';

    return `<div class="msg ${side}" data-msg="${m.id}">
        ${inner}
        ${reaction}
        ${menu}
        ${time}
      </div>`;
  }

  function actionMenuHTML(m) {
    const mine = m.isFromMe;
    return `<div class="msg-menu" data-menu="${m.id}">
        <div class="react-row">${EMOJIS.map((e) => `<button data-react="${m.id}" data-emoji="${e}">${e}</button>`).join('')}</div>
        <div class="menu-actions">
          ${m.text ? `<button data-copy="${m.id}">Copy</button>` : ''}
          ${mine && !m.audio ? `<button data-edit="${m.id}">Edit</button>` : ''}
          ${mine ? `<button class="danger" data-del="${m.id}">Delete</button>` : ''}
        </div>
      </div>`;
  }

  // Message clicks (delegated once per render)
  document.addEventListener('click', (event) => {
    if (!event.target.closest || !event.target.closest('#messages')) return;
    const box = event.target.closest('#messages');
    const el = event.target;

    const zoom = el.closest('[data-zoom]');
    if (zoom) {
      const m = msgById(zoom.dataset.zoom);
      if (m && m.image) showLightbox(m.image);
      return;
    }
    const play = el.closest('[data-play]');
    if (play) {
      toggleAudio(play.dataset.play);
      return;
    }
    const unreact = el.closest('[data-unreact]');
    if (unreact) {
      setReaction(unreact.dataset.unreact, null);
      return;
    }
    const react = el.closest('[data-react]');
    if (react) {
      setReaction(react.dataset.react, react.dataset.emoji);
      return;
    }
    const copy = el.closest('[data-copy]');
    if (copy) {
      const m = msgById(copy.dataset.copy);
      if (m && navigator.clipboard) navigator.clipboard.writeText(m.text).catch(() => {});
      toast('Copied');
      state.openMenuId = null;
      refreshMessages();
      return;
    }
    const edit = el.closest('[data-edit]');
    if (edit) {
      startEdit(edit.dataset.edit);
      return;
    }
    const del = el.closest('[data-del]');
    if (del) {
      deleteMessage(del.dataset.del);
      return;
    }
    const msgEl = el.closest('.msg');
    if (msgEl && box.contains(msgEl)) {
      const id = msgEl.dataset.msg;
      const m = msgById(id);
      if (!m || m.isDeleted) return;
      state.openMenuId = state.openMenuId === id ? null : id;
      refreshMessages();
      scrollBottomIfNear();
    }
  });

  function scrollBottom() {
    const box = document.getElementById('messages');
    if (box) box.scrollTop = box.scrollHeight;
  }

  function scrollBottomIfNear() {
    const box = document.getElementById('messages');
    if (box) box.scrollTop = box.scrollHeight;
  }

  // ---------- Sending ----------

  function sendText() {
    const c = activeConv();
    const input = document.getElementById('msgInput');
    if (!c || !input) return;
    const text = input.value.trim();
    if (!text) return;

    if (state.editingId) {
      const m = msgById(state.editingId);
      if (m && m.isFromMe && !m.isDeleted) {
        m.text = text;
        m.editedAt = Date.now();
      }
      state.editingId = null;
      const bar = document.getElementById('editBar');
      if (bar) bar.hidden = true;
    } else {
      c.messages.push({ id: uid(), text, isFromMe: true, date: Date.now() });
      scheduleReply(c.id, text);
    }
    input.value = '';
    state.draft = '';
    state.openMenuId = null;
    autosize(input);
    updateComposerButtons();
    saveUsers();
    refreshMessages();
    scrollBottom();
    if (!state.editingId) input.focus();
  }

  function startEdit(id) {
    const m = msgById(id);
    if (!m || !m.isFromMe || m.isDeleted || m.audio) return;
    state.editingId = id;
    state.openMenuId = null;
    state.draft = m.text;
    const input = document.getElementById('msgInput');
    if (input) {
      input.value = m.text;
      autosize(input);
      updateComposerButtons();
      input.focus();
    }
    const bar = document.getElementById('editBar');
    if (bar) bar.hidden = false;
    refreshMessages();
  }

  function cancelEdit() {
    state.editingId = null;
    state.draft = '';
    const input = document.getElementById('msgInput');
    if (input) {
      input.value = '';
      autosize(input);
      updateComposerButtons();
    }
    const bar = document.getElementById('editBar');
    if (bar) bar.hidden = true;
  }

  function deleteMessage(id) {
    const m = msgById(id);
    if (!m || !m.isFromMe) return;
    m.isDeleted = true;
    m.text = '';
    delete m.image;
    delete m.audio;
    delete m.audioDuration;
    delete m.reaction;
    delete m.editedAt;
    state.openMenuId = null;
    saveUsers();
    refreshMessages();
  }

  function setReaction(id, emoji) {
    const m = msgById(id);
    if (!m || m.isDeleted) return;
    m.reaction = emoji;
    state.openMenuId = null;
    saveUsers();
    refreshMessages();
  }

  function handlePhotoFile(file) {
    if (!file || !file.type.startsWith('image/')) return;
    compressImage(file)
      .then((dataURL) => {
        const c = activeConv();
        if (!c) return;
        c.messages.push({ id: uid(), image: dataURL, isFromMe: true, date: Date.now() });
        saveUsers();
        scheduleReply(c.id, '[Photo]');
        refreshMessages();
        scrollBottom();
      })
      .catch(() => toast('Could not load that photo.'));
  }

  function compressImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('read'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('decode'));
        img.onload = () => {
          const max = 1024;
          const scale = Math.min(1, max / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.72));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // ---------- Voice ----------

  async function startRecording() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      toast('Voice recording is not supported in this browser.');
      return;
    }
    if (recording) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = [];
      const preferred = ['audio/webm', 'audio/mp4', 'audio/ogg'];
      const mime = preferred.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);

      rec.ondataavailable = (event) => {
        if (event.data && event.data.size) chunks.push(event.data);
      };
      rec.onstop = () => {
        const session = recording;
        stream.getTracks().forEach((t) => t.stop());
        clearInterval(recordTimer);
        recordTimer = null;
        setRecordUI(false);
        recording = null;
        if (!session || !session.send) return;
        const duration = (Date.now() - session.startedAt) / 1000;
        if (duration < 0.4) return;
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onerror = () => toast('Could not save that voice message.');
        reader.onload = () => {
          const c = activeConv();
          if (!c || !user) return;
          c.messages.push({ id: uid(), audio: reader.result, audioDuration: duration, isFromMe: true, date: Date.now() });
          saveUsers();
          scheduleReply(c.id, '[Voice message]');
          refreshMessages();
          scrollBottom();
        };
        reader.readAsDataURL(blob);
      };

      rec.start();
      recording = { recorder: rec, stream, startedAt: Date.now(), send: false };
      setRecordUI(true);
      let elapsed = 0;
      const timerEl = document.getElementById('recordTimer');
      recordTimer = setInterval(() => {
        elapsed += 1;
        if (timerEl) timerEl.textContent = fmtDur(elapsed);
      }, 1000);
    } catch (error) {
      toast('Microphone access was blocked.');
    }
  }

  function cancelRecording() {
    if (!recording) return;
    recording.send = false;
    try { recording.recorder.stop(); } catch (e) { /* ignore */ }
  }

  function finishRecording() {
    if (!recording) return;
    recording.send = true;
    try { recording.recorder.stop(); } catch (e) { /* ignore */ }
  }

  function setRecordUI(on) {
    const composer = document.getElementById('composer');
    const bar = document.getElementById('recordBar');
    const timerEl = document.getElementById('recordTimer');
    if (composer) composer.hidden = on;
    if (bar) bar.hidden = !on;
    if (timerEl) timerEl.textContent = '0:00';
  }

  function stopTypingCleanup() {
    const composer = document.getElementById('composer');
    if (recording) {
      recording.send = false;
      try { recording.recorder.stop(); } catch (e) { /* ignore */ }
    }
    if (composer) composer.hidden = false;
  }

  function toggleAudio(id) {
    const m = msgById(id);
    if (!m || !m.audio) return;
    if (playingId === id && currentAudio) {
      stopAudio();
      refreshMessages();
      return;
    }
    stopAudio();
    const audio = new Audio(m.audio);
    currentAudio = audio;
    playingId = id;
    audio.onended = () => {
      if (playingId === id) {
        playingId = null;
        currentAudio = null;
        refreshMessages();
      }
    };
    audio.onerror = () => {
      if (playingId === id) {
        playingId = null;
        currentAudio = null;
        refreshMessages();
      }
    };
    audio.play().catch(() => {
      playingId = null;
      currentAudio = null;
      refreshMessages();
    });
    refreshMessages();
  }

  function stopAudio() {
    if (currentAudio) {
      try { currentAudio.pause(); } catch (e) { /* ignore */ }
    }
    currentAudio = null;
    playingId = null;
  }

  function showLightbox(src) {
    const lb = document.createElement('div');
    lb.className = 'lightbox';
    lb.innerHTML = `<img src="${src}" alt="Photo"><button class="lightbox-close" title="Close">${ICONS.close}</button>`;
    lb.onclick = () => lb.remove();
    document.body.appendChild(lb);
  }

  // ---------- Replies (on-device) ----------

  const REPLIES = {
    greetings: ["Hey! 👋 Good to hear from you.", "Hi! How's your day going?", "Hey there! What's up?"],
    thanks: ['Anytime! 😊', 'Of course!', "You're welcome!"],
    goodNews: ["That's amazing! 🎉", 'Yes! Love that for you.', 'Awesome news!'],
    questions: ["Good question — I'd say yes!", "Hmm, let me think… I'm not sure yet.", 'Honestly? I think so.', 'Let me check and get back to you.'],
    photos: ['Love this photo! 📸', 'Whoa, that looks great 😍', 'Nice shot! Where was this taken?'],
    voice: ['Just listened to your voice note — sounds great! 🎧', 'Haha I could hear you smiling in that one 😄', 'Got your voice message, totally agree!'],
    general: ['Haha, totally 😄', "That's interesting — tell me more.", 'Sounds good to me 👍', 'Got it!', 'Nice, what else is new?', 'I was just thinking the same thing.', "Okay, I'm in!", "For real? That's wild.", 'Love that idea ✨']
  };

  let lastReply = {};

  function pickReply(list, convId) {
    const options = list.filter((r) => r !== lastReply[convId]);
    const choice = options.length ? options[Math.floor(Math.random() * options.length)] : list[0];
    lastReply[convId] = choice;
    return choice;
  }

  function localReply(prompt, convId) {
    if (prompt === '[Photo]') return pickReply(REPLIES.photos, convId);
    if (prompt === '[Voice message]') return pickReply(REPLIES.voice, convId);
    const words = new Set(prompt.toLowerCase().split(/[^a-z]+/).filter(Boolean));
    if (['hi', 'hello', 'hey', 'yo', 'howdy', 'sup'].some((w) => words.has(w))) return pickReply(REPLIES.greetings, convId);
    if (['thanks', 'thank', 'thx', 'ty'].some((w) => words.has(w))) return pickReply(REPLIES.thanks, convId);
    if (['great', 'awesome', 'amazing', 'yay', 'congrats', 'woohoo'].some((w) => words.has(w))) return pickReply(REPLIES.goodNews, convId);
    if (prompt.includes('?')) return pickReply(REPLIES.questions, convId);
    return pickReply(REPLIES.general, convId);
  }

  function scheduleReply(convId, prompt) {
    typing[convId] = true;
    if (state.view === 'chat' && state.activeChatId === convId) refreshMessages();
    clearTimeout(replyTimers[convId]);
    replyTimers[convId] = setTimeout(() => {
      delete typing[convId];
      const c = conv(convId);
      if (!c || !user) return;
      const reply = localReply(prompt, convId);
      c.messages.push({ id: uid(), text: reply, isFromMe: false, date: Date.now() });
      const viewing = state.view === 'chat' && state.activeChatId === convId;
      if (!viewing) c.unreadCount += 1;
      saveUsers();
      if (viewing) {
        refreshMessages();
        scrollBottom();
      } else if (state.view === 'list') {
        refreshList();
      }
    }, 900 + Math.random() * 900);
  }

  // ---------- Sheets ----------

  function closeSheet() {
    const existing = app.querySelector('.sheet-backdrop');
    if (existing) existing.remove();
  }

  function openSheet(html, wire) {
    closeSheet();
    const backdrop = document.createElement('div');
    backdrop.className = 'sheet-backdrop';
    backdrop.innerHTML = `<div class="sheet"><div class="sheet-handle"></div>${html}</div>`;
    backdrop.onclick = (event) => {
      if (event.target === backdrop) closeSheet();
    };
    app.appendChild(backdrop);
    if (wire) wire(backdrop);
  }

  function swatchesHTML(colors, names, selectedIndex) {
    return colors
      .map((color, index) =>
        `<button type="button" class="swatch ${index === selectedIndex ? 'selected' : ''}" data-index="${index}" style="background:${color}" title="${esc(names[index])}" aria-label="${esc(names[index])}"></button>`)
      .join('');
  }

  function wireSwatches(container, onPick) {
    container.querySelectorAll('.swatch').forEach((btn) => {
      btn.onclick = () => {
        container.querySelectorAll('.swatch').forEach((b) => b.classList.toggle('selected', b === btn));
        onPick(Number(btn.dataset.index));
      };
    });
  }

  function openNewChatSheet() {
    openSheet(`
      <h3>New Chat</h3>
      <label class="field"><span>Name</span><input id="newChatName" type="text" maxlength="30" placeholder="Who are you chatting with?"></label>
      <div class="field"><span>Avatar color</span><div class="swatches" id="newChatSwatches">${swatchesHTML(AVATARS, AVATARS.map((_, i) => 'Color ' + (i + 1)), 0)}</div></div>
      <button class="btn primary" id="newChatCreate">Start Chat</button>
    `, (root) => {
      let colorIndex = 0;
      const input = root.querySelector('#newChatName');
      wireSwatches(root.querySelector('#newChatSwatches'), (index) => { colorIndex = index; });
      const create = () => {
        const name = input.value.trim();
        if (!name || !user) return;
        const conversation = {
          id: uid(),
          name,
          colorIndex,
          createdAt: Date.now(),
          isPinned: false,
          unreadCount: 0,
          messages: []
        };
        user.conversations.push(conversation);
        saveUsers();
        closeSheet();
        openChat(conversation.id);
      };
      root.querySelector('#newChatCreate').onclick = create;
      input.onkeydown = (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          create();
        }
      };
      setTimeout(() => input.focus(), 60);
    });
  }

  function openConversationSheet(id) {
    const c = conv(id);
    if (!c) return;
    openSheet(`
      <h3>${esc(c.name)}</h3>
      <div class="sheet-actions">
        <button class="sheet-btn" id="pinBtn">${c.isPinned ? 'Unpin' : 'Pin to Top'}</button>
        <button class="sheet-btn" id="readBtn">${c.unreadCount > 0 ? 'Mark as Read' : 'Mark as Unread'}</button>
        <button class="sheet-btn danger" id="delBtn">Delete Chat</button>
        <button class="sheet-btn cancel" id="cancelBtn">Cancel</button>
      </div>
    `, (root) => {
      root.querySelector('#pinBtn').onclick = () => {
        c.isPinned = !c.isPinned;
        saveUsers();
        closeSheet();
        if (state.view === 'list') refreshList();
      };
      root.querySelector('#readBtn').onclick = () => {
        c.unreadCount = c.unreadCount > 0 ? 0 : 1;
        saveUsers();
        closeSheet();
        if (state.view === 'list') refreshList();
      };
      root.querySelector('#delBtn').onclick = () => {
        clearTimeout(replyTimers[c.id]);
        delete typing[c.id];
        user.conversations = user.conversations.filter((x) => x.id !== c.id);
        saveUsers();
        closeSheet();
        if (state.view === 'chat' && state.activeChatId === c.id) {
          state.view = 'list';
          state.activeChatId = null;
          render();
        } else {
          refreshList();
        }
      };
      root.querySelector('#cancelBtn').onclick = closeSheet;
    });
  }

  function openInfoSheet(id) {
    const c = conv(id);
    if (!c) return;
    openSheet(`
      <h3>Chat Info</h3>
      <div class="sheet-profile" id="infoProfile">
        ${avatarHTML(c.name, c.colorIndex, 84)}
      </div>
      <label class="field"><span>Name</span><input id="infoName" type="text" maxlength="30" value="${esc(c.name)}"></label>
      <div class="field"><span>Avatar color</span><div class="swatches" id="infoSwatches">${swatchesHTML(AVATARS, AVATARS.map((_, i) => 'Color ' + (i + 1)), c.colorIndex % AVATARS.length)}</div></div>
      <button class="btn primary" id="infoSave">Save</button>
      <button class="btn ghost" id="infoClear">Clear Messages</button>
      <button class="btn danger-ghost" id="infoDelete">Delete Conversation</button>
    `, (root) => {
      const nameInput = root.querySelector('#infoName');
      const profile = root.querySelector('#infoProfile');
      wireSwatches(root.querySelector('#infoSwatches'), (index) => {
        c.colorIndex = index;
        profile.innerHTML = avatarHTML(nameInput.value.trim() || c.name, index, 84);
        saveUsers();
      });
      nameInput.oninput = () => {
        profile.innerHTML = avatarHTML(nameInput.value.trim() || c.name, c.colorIndex, 84);
      };
      root.querySelector('#infoSave').onclick = () => {
        const name = nameInput.value.trim();
        if (name) c.name = name;
        saveUsers();
        closeSheet();
        render();
      };
      root.querySelector('#infoClear').onclick = () => {
        if (!confirm('Clear all messages in this chat?')) return;
        clearTimeout(replyTimers[c.id]);
        delete typing[c.id];
        c.messages = [];
        c.unreadCount = 0;
        saveUsers();
        closeSheet();
        render();
      };
      root.querySelector('#infoDelete').onclick = () => {
        if (!confirm('Delete this conversation?')) return;
        clearTimeout(replyTimers[c.id]);
        delete typing[c.id];
        user.conversations = user.conversations.filter((x) => x.id !== c.id);
        saveUsers();
        closeSheet();
        state.view = 'list';
        state.activeChatId = null;
        render();
      };
    });
  }

  function openSettingsSheet() {
    openSheet(`
      <h3>Settings</h3>
      <div class="sheet-profile">${avatarHTML(user.displayName, user.avatarIndex, 72)}</div>
      <label class="field"><span>Display name</span><input id="setName" type="text" maxlength="24" value="${esc(user.displayName)}"></label>
      <div class="field"><span>Accent color</span><div class="swatches" id="setSwatches">${swatchesHTML(ACCENTS, ACCENT_NAMES, user.accentIndex)}</div></div>
      <button class="btn primary" id="setSave">Save</button>
      <button class="btn ghost" id="signOutBtn">Sign Out</button>
      <button class="btn danger-ghost" id="deleteAccountBtn">Delete Account</button>
    `, (root) => {
      const nameInput = root.querySelector('#setName');
      wireSwatches(root.querySelector('#setSwatches'), (index) => {
        user.accentIndex = index;
        user.avatarIndex = index % AVATARS.length;
        applyTheme();
        saveUsers();
      });
      root.querySelector('#setSave').onclick = () => {
        const name = nameInput.value.trim();
        if (name) user.displayName = name;
        saveUsers();
        closeSheet();
        render();
      };
      root.querySelector('#signOutBtn').onclick = () => {
        closeSheet();
        signOut();
      };
      root.querySelector('#deleteAccountBtn').onclick = () => {
        if (!confirm('Delete your account and all its chats from this browser?')) return;
        delete users[user.username];
        saveUsers();
        closeSheet();
        signOut();
      };
    });
  }

  // ---------- Boot ----------

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeSheet();
  });

  restoreSession();
  render();
})();
