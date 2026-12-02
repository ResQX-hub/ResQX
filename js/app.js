// ResQx Client-Side JavaScript
let reports = [], userLoc = null;
let liveWatchId = null, liveMap = null, liveMarker = null, liveAccuracyCircle = null;

// Gemini direct client configuration (runs directly in browser, no PHP or Node server required)
const GEMINI_DIRECT_KEY = 'AQ.Ab8RN6KS35mjRnRtOF5yKm8eCdRGzBCO-pCzmzrfugq-mWQ5Wg';
const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];
const SYSTEM_INSTRUCTION = "You are the ResQx Emergency & Personal Safety Assistant. Your job is to provide clear, calm, practical, and life-saving safety guidance. When the user faces an urgent emergency (such as medical crisis, fire, severe bleeding, natural disaster, violence, or immediate danger), provide immediate action steps first. Remind them to contact local emergency services immediately (e.g. 112 in India, 911 in the US). Keep safety advice concise, actionable, and formatted cleanly.";

// Helper to resolve API path if backend PHP exists
function getApiPath(endpoint) {
  const path = window.location.pathname;
  if (path.includes('/resqx-production/')) {
    return '/resqx-production/api/' + endpoint;
  }
  return 'api/' + endpoint;
}

// Navigation helper with mobile drawer auto-close
function go(page) {
  closeSidebar();
  const targetSec = document.getElementById(page);
  if (targetSec) {
    document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
    targetSec.classList.add('active');
    document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('active', b.dataset.page === page));
    if (page === 'map') { ensureLiveMap(); }
    if (page === 'reports') { fetchReportsFromDb(); }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    try { history.pushState({ page }, '', page === 'home' ? './' : './' + page + '.html'); } catch(e) {}
  } else {
    window.location.href = (page === 'home' ? './index.html' : './' + page + '.html');
  }
}

// Burger menu drawer controls
function openSidebar() {
  const sidebar = document.getElementById('appSidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  const burgerBtn = document.getElementById('burgerBtn');
  if (sidebar) sidebar.classList.add('open');
  if (backdrop) backdrop.classList.add('active');
  if (burgerBtn) {
    burgerBtn.classList.add('active');
    burgerBtn.setAttribute('aria-expanded', 'true');
  }
  document.body.style.overflow = window.innerWidth < 1024 ? 'hidden' : '';
}

function closeSidebar() {
  const sidebar = document.getElementById('appSidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  const burgerBtn = document.getElementById('burgerBtn');
  if (sidebar) sidebar.classList.remove('open');
  if (backdrop) backdrop.classList.remove('active');
  if (burgerBtn) {
    burgerBtn.classList.remove('active');
    burgerBtn.setAttribute('aria-expanded', 'false');
  }
  document.body.style.overflow = '';
}

function toggleSidebar() {
  const sidebar = document.getElementById('appSidebar');
  if (sidebar && sidebar.classList.contains('open')) {
    closeSidebar();
  } else {
    openSidebar();
  }
}

// Global search modal controls
function openSearchModal() {
  closeSidebar();
  const modal = document.getElementById('searchModal');
  const input = document.getElementById('globalSearchInput');
  if (modal) modal.classList.add('open');
  if (input) {
    setTimeout(() => { input.focus(); input.select(); }, 60);
  }
}

function closeSearchModal() {
  const modal = document.getElementById('searchModal');
  if (modal) modal.classList.remove('open');
}

function quickSearch(query) {
  closeSearchModal();
  handleDashboardSearch(query);
}

document.querySelectorAll('.nav button').forEach(b => b.addEventListener('click', () => go(b.dataset.page)));
window.addEventListener('popstate', (e) => {
  const p = e.state?.page || 'home';
  const targetSec = document.getElementById(p);
  if (targetSec) {
    document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
    targetSec.classList.add('active');
    document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('active', b.dataset.page === p));
  }
});

function toast(t) {
  let x = document.getElementById('toast');
  if (!x) return;
  x.textContent = t;
  x.style.display = 'block';
  if (x._timer) clearTimeout(x._timer);
  x._timer = setTimeout(() => { x.style.display = 'none'; x._timer = null; }, 3200);
}

function locationErrorMessage(e) {
  const messages = {
    1: 'Location permission was denied. Allow it in your browser settings and try again.',
    2: 'Your location is currently unavailable. Check device location settings.',
    3: 'Location request timed out. Try again in an area with a clearer GPS signal.'
  };
  return messages[e.code] || ('Location error: ' + e.message);
}

function getLocation() {
  userLoc = null;
  let el = document.getElementById('locationText');
  if (!navigator.geolocation) { if (el) el.textContent = 'Geolocation is not supported by this browser.'; return; }
  if (!window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    if (el) el.textContent = 'Location requires HTTPS or localhost. Open this site over a secure connection.';
    return;
  }
  if (el) el.textContent = 'Requesting permission…';
  navigator.geolocation.getCurrentPosition(p => {
    updateLiveLocation(p);
    if (el) el.textContent = `Location attached: ${userLoc.lat.toFixed(5)}, ${userLoc.lng.toFixed(5)}`;
    toast('Location attached to this report');
  }, e => {
    if (el) el.textContent = locationErrorMessage(e);
    toast('Could not get location');
  }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
}

/* ---------- Google Maps: Direct Embed & Maps API ---------- */
let mapMode = null, mapInit = null, gMap = null, gMarker = null, gCircle = null, gLib = null, liveFrame = null;
let lastEmbed = { t: 0, lat: null, lng: null }, homeMapQ = 'hospitals in Mumbai';

function embedUrl(q, z) {
  return 'https://www.google.com/maps?q=' + encodeURIComponent(q) + '&z=' + z + '&hl=en&output=embed';
}

function distMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000, rad = x => x * Math.PI / 180, dLat = rad(lat2 - lat1), dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function showEmbedMap(reason) {
  mapMode = 'embed';
  gMap = gMarker = gCircle = null;
  const box = document.getElementById('liveMap');
  if (!box) return;
  liveFrame = document.createElement('iframe');
  liveFrame.title = 'Google Map showing your location';
  liveFrame.referrerPolicy = 'no-referrer-when-downgrade';
  liveFrame.allowFullscreen = true;
  liveFrame.style.width = '100%';
  liveFrame.style.height = '100%';
  liveFrame.style.minHeight = '420px';
  liveFrame.style.border = '0';
  liveFrame.style.borderRadius = '12px';
  if (userLoc) {
    liveFrame.src = embedUrl(userLoc.lat + ',' + userLoc.lng, 17);
    lastEmbed = { t: Date.now(), lat: userLoc.lat, lng: userLoc.lng };
  } else {
    liveFrame.src = embedUrl('India', 5);
    lastEmbed = { t: 0, lat: null, lng: null };
  }
  box.replaceChildren(liveFrame);
  if (reason) {
    const msgEl = document.getElementById('liveLocationMessage');
    if (msgEl) msgEl.textContent = reason;
  }
}

async function initLiveMap() {
  showEmbedMap();
  renderLivePosition();
}

function ensureLiveMap() {
  if (!mapInit) mapInit = initLiveMap().catch(e => { console.error(e); showEmbedMap(); });
  return mapInit;
}

function renderLivePosition() {
  if (!userLoc) return;
  const ll = { lat: userLoc.lat, lng: userLoc.lng };
  if (mapMode === 'embed' && liveFrame) {
    const now = Date.now();
    const first = lastEmbed.lat === null;
    if (first || (distMeters(lastEmbed.lat, lastEmbed.lng, ll.lat, ll.lng) > 15 && now - lastEmbed.t > 6000)) {
      liveFrame.src = embedUrl(ll.lat + ',' + ll.lng, 17);
      lastEmbed = { t: now, lat: ll.lat, lng: ll.lng };
    }
  }
  refreshHomeMap();
}

function refreshHomeMap() {
  const f = document.getElementById('homeMapFrame');
  if (!f) return;
  const q = userLoc ? 'hospitals near ' + userLoc.lat.toFixed(3) + ',' + userLoc.lng.toFixed(3) : 'hospitals in Mumbai';
  if (q === homeMapQ) return;
  homeMapQ = q;
  f.src = embedUrl(q, userLoc ? 14 : 12);
}

function updateLiveLocation(position) {
  const c = position.coords;
  userLoc = { lat: c.latitude, lng: c.longitude, accuracy: c.accuracy, timestamp: position.timestamp };
  const cEl = document.getElementById('liveCoordinates');
  if (cEl) cEl.textContent = `${userLoc.lat.toFixed(6)}, ${userLoc.lng.toFixed(6)}`;
  const aEl = document.getElementById('locationAccuracy');
  if (aEl) aEl.textContent = `±${Math.round(userLoc.accuracy)} metres`;
  const uEl = document.getElementById('locationUpdated');
  if (uEl) uEl.textContent = new Date(userLoc.timestamp).toLocaleTimeString();
  const shareBtn = document.getElementById('shareLocationBtn');
  if (shareBtn) shareBtn.disabled = false;
  const msg = document.getElementById('liveLocationMessage');
  if (msg) msg.textContent = 'Your position is updating. Share the map link only with people you trust.';
  renderLivePosition();
}

function startLiveTracking() {
  if (!navigator.geolocation) { toast('Geolocation is not supported by this browser'); return; }
  if (!window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    toast('Live location requires HTTPS or localhost');
    const msg = document.getElementById('liveLocationMessage');
    if (msg) msg.textContent = 'Open this website using HTTPS (or localhost) to use location services.';
    return;
  }
  if (liveWatchId !== null) return;
  ensureLiveMap();
  const statusEl = document.getElementById('trackingStatus');
  if (statusEl) { statusEl.textContent = 'Requesting permission…'; statusEl.className = 'amber'; }
  const startBtn = document.getElementById('startTrackingBtn');
  if (startBtn) startBtn.disabled = true;
  const msgEl = document.getElementById('liveLocationMessage');
  if (msgEl) msgEl.textContent = 'Waiting for browser location permission and GPS…';
  
  try {
    liveWatchId = navigator.geolocation.watchPosition(position => {
      updateLiveLocation(position);
      if (statusEl) { statusEl.textContent = '● Live tracking'; statusEl.className = 'green'; }
      if (startBtn) startBtn.disabled = true;
      const stopBtn = document.getElementById('stopTrackingBtn');
      if (stopBtn) stopBtn.disabled = false;
    }, error => {
      if (msgEl) msgEl.textContent = locationErrorMessage(error);
      if (statusEl) { statusEl.textContent = 'Location error'; statusEl.className = 'amber'; }
      if (error.code === 1) stopLiveTracking();
    }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
  } catch (error) {
    liveWatchId = null;
    if (statusEl) { statusEl.textContent = 'Could not start'; statusEl.className = 'amber'; }
    if (startBtn) startBtn.disabled = false;
    const stopBtn = document.getElementById('stopTrackingBtn');
    if (stopBtn) stopBtn.disabled = true;
    if (msgEl) msgEl.textContent = 'Could not start location tracking. Check browser permissions and try again.';
    toast('Could not start location tracking');
    return;
  }
  const stopBtn = document.getElementById('stopTrackingBtn');
  if (stopBtn) stopBtn.disabled = false;
}

function stopLiveTracking() {
  if (liveWatchId !== null) { navigator.geolocation.clearWatch(liveWatchId); liveWatchId = null; }
  const statusEl = document.getElementById('trackingStatus');
  if (statusEl) { statusEl.textContent = 'Stopped'; statusEl.className = 'amber'; }
  const startBtn = document.getElementById('startTrackingBtn');
  if (startBtn) startBtn.disabled = false;
  const stopBtn = document.getElementById('stopTrackingBtn');
  if (stopBtn) stopBtn.disabled = true;
  const msgEl = document.getElementById('liveLocationMessage');
  if (msgEl) msgEl.textContent = 'Live tracking is stopped. Your last coordinates remain visible in this tab until you leave or refresh.';
}

async function shareLiveLocation() {
  if (!userLoc) { toast('Start tracking or attach your location first'); return; }
  const url = `https://www.google.com/maps?q=${userLoc.lat},${userLoc.lng}`;
  const shareData = { title: 'My ResQx live location', text: 'My current location (last browser update):', url };
  try {
    if (navigator.share) await navigator.share(shareData);
    else if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(url); toast('Google Maps location link copied'); }
    else { window.prompt('Copy this location link:', url); }
  } catch (e) { if (e.name !== 'AbortError') toast('Could not open the share menu'); }
}

// SOS Submission & Report Persistence
async function submitSOS() {
  const descEl = document.getElementById('sosdesc');
  const typeEl = document.getElementById('sostype');
  const desc = descEl ? descEl.value.trim() : '';
  const type = typeEl ? typeEl.value : 'General Emergency';
  
  if (!desc) { toast('Please describe the emergency first'); return; }

  const payload = {
    type,
    desc,
    userName: 'Citizen User',
    lat: userLoc ? userLoc.lat : null,
    lng: userLoc ? userLoc.lng : null
  };

  try {
    const res = await fetch(getApiPath('reports.php'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (res.ok && data.success) {
      toast('SOS Report #' + data.id + ' saved to MySQL database!');
      if (descEl) descEl.value = '';
      fetchReportsFromDb();
      go('reports');
      return;
    }
  } catch (err) {
    console.warn('Backend MySQL API not reached, saving to local state:', err);
  }

  // Local state fallback
  let r = {
    id: Date.now(),
    type,
    desc,
    lat: userLoc?.lat,
    lng: userLoc?.lng,
    status: 'pending',
    time: new Date().toLocaleString()
  };
  reports.unshift(r);
  renderReports();
  toast('SOS report recorded');
  go('reports');
}

async function fetchReportsFromDb() {
  try {
    const res = await fetch(getApiPath('reports.php'));
    const data = await res.json();
    if (data.reports && data.reports.length > 0) {
      reports = data.reports;
      renderReports();
      return;
    }
  } catch (err) {}
  renderReports();
}

function renderReports() {
  let el = document.getElementById('reportsList');
  if (!el) return;
  if (!reports.length) { el.textContent = 'No reports yet.'; return; }
  el.innerHTML = reports.map(r => {
    const locText = (r.lat && r.lng) ? `${r.lat.toFixed(4)}, ${r.lng.toFixed(4)}` : 'Not shared';
    const statusClass = r.status === 'resolved' ? 'green' : 'amber';
    return `<div class="tip" style="margin:8px 0">
      <b>${esc(r.type)}</b> · ${esc(r.time || '')}<br>
      ${esc(r.desc)}<br>
      <small>Location: ${esc(locText)}</small><br>
      <span class="${statusClass}">Status: ${esc(r.status || 'pending').toUpperCase()}</span>
    </div>`;
  }).join('');
}

function esc(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function startVoice() {
  if (!('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)) {
    toast('Voice input not supported in this browser');
    return;
  }
  let SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = new SR();
  rec.lang = 'en-IN';
  rec.interimResults = false;
  rec.onstart = () => toast('Listening… speak clearly');
  rec.onresult = e => {
    const descEl = document.getElementById('sosdesc');
    if (descEl) descEl.value = e.results[0][0].transcript;
    go('sos');
    toast('Voice converted to text—review before submitting');
  };
  rec.onerror = () => toast('Voice recognition failed or permission denied');
  rec.start();
}

const $ = id => document.getElementById(id);
const chatHistory = [];
let chatBusy = false, lastAssistantNode = null;
const welcomeText = "Namaste! I'm ResQx AI. Tell me what happened — type or tap the 🎙️ mic. I can give general safety guidance in your language. For immediate danger, call 112.";
const SRec = window.SpeechRecognition || window.webkitSpeechRecognition, synth = window.speechSynthesis;
let rec = null, listening = false, finalText = '', speakQ = 0;
const EMERG = /fire|bleeding|unconscious|not breathing|heart attack|choking|accident|kidnap|attack|drown|trapped|earthquake|rape|stab|gun|overdose|आग|खून|बेहोश|हादसा|बचाओ|दुर्घटना|भूकंप/i;

function md(t) { return esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^\s*[-*]\s+/gm, '• ').replace(/\n/g, '<br>'); }
function plain(t) { return t.replace(/\*\*(.*?)\*\*/g, '$1').replace(/^\s*[-*]\s+/gm, '').replace(/[#_`]/g, ''); }
function setBadge(txt, cls) { const b = $('voiceBadge'); if (b) { b.textContent = txt; b.className = 'vbadge ' + (cls || ''); } }
function stamp() { return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }

function addTools(item, raw) {
  item.querySelector('.chat-actions')?.remove();
  const t = document.createElement('div');
  t.className = 'chat-actions';
  const mk = (l, f) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = l; b.onclick = f; t.appendChild(b); };
  mk('Copy', async () => { try { await navigator.clipboard.writeText(raw); toast('Response copied'); } catch { toast('Copy unavailable in this browser context'); } });
  mk('🔊 Listen', () => speak(raw));
  mk('Regenerate', () => regenerateChat());
  item.appendChild(t);
}

function addChatMessage(text, role = 'assistant', actions = true) {
  const log = $('chatlog');
  if (!log) return { item: null, bubble: null };
  const item = document.createElement('div');
  item.className = 'chat-item ' + (role === 'user' ? 'user' : 'assistant');
  const bubble = document.createElement('div');
  bubble.className = 'msg' + (role === 'user' ? ' user' : '');
  bubble.innerHTML = role === 'user' ? esc(text) : md(text);
  item.appendChild(bubble);
  const ts = document.createElement('div');
  ts.className = 'ts';
  ts.textContent = (role === 'user' ? 'You' : 'ResQx AI') + ' · ' + stamp();
  item.appendChild(ts);
  if (role === 'assistant' && actions) addTools(item, text);
  log.appendChild(item);
  log.scrollTop = log.scrollHeight;
  return { item, bubble };
}

/* ---------- Voice output ---------- */
function pickVoice(lang) { const v = synth ? synth.getVoices() : []; return v.find(x => x.lang === lang) || v.find(x => x.lang.startsWith(lang.slice(0, 2))) || null; }
function stopSpeaking() { speakQ++; if (synth) synth.cancel(); $('wave')?.classList.remove('on'); if (!listening) setBadge('Voice ready'); }
function speak(text) {
  if (!synth) { toast('Speech output is not supported in this browser'); return; }
  stopSpeaking();
  const my = speakQ;
  const lang = $('voiceLang')?.value || 'en-IN';
  const parts = plain(text).split(/(?<=[.!?।])\s+/).filter(Boolean);
  if (!parts.length) return;
  $('wave')?.classList.add('on');
  setBadge('Speaking…', 'talk');
  parts.forEach((p, i) => {
    const u = new SpeechSynthesisUtterance(p);
    u.lang = lang;
    u.rate = +($('rate')?.value || 1);
    const v = pickVoice(lang);
    if (v) u.voice = v;
    if (i === parts.length - 1) {
      u.onend = () => {
        if (my !== speakQ) return;
        $('wave')?.classList.remove('on');
        setBadge('Voice ready');
        if ($('handsFree')?.checked) setTimeout(startListen, 400);
      };
    }
    synth.speak(u);
  });
}

function offlineReply(m) {
  const R = [
    [/fire|smoke|जल|आग/i, "**Fire safety:**\n- Get out immediately; stay low under smoke.\n- Call **101** (Fire) or **112**.\n- Do not use elevators."],
    [/bleed|blood|cut|wound|खून/i, "**Bleeding first aid:**\n- Apply firm direct pressure with a clean cloth.\n- Keep pressed for at least 5-10 minutes.\n- Elevate the injured area."],
    [/heart|chest pain|दिल/i, "**Chest pain:**\n- Sit down and stay calm.\n- Loosen tight clothing.\n- Call **102/108** or **112** immediately."],
    [/accident|crash|हादसा/i, "**Road incident:**\n- Ensure the scene is safe.\n- Do not move seriously injured people unless in danger.\n- Call **112**."]
  ];
  const hit = R.find(r => r[0].test(m));
  return (hit ? hit[1] : "I cannot reach the AI service right now. Tell me whether it is fire, medical, accident, flood, earthquake or personal safety.") + "\n\nOffline guidance. If anyone is in danger, call **112** now.";
}

/* ---------- Direct Gemini API Call Function ---------- */
async function callDirectGemini(contents) {
  for (const model of GEMINI_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(GEMINI_DIRECT_KEY)}`;
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
          contents,
          generationConfig: { temperature: 0.35, maxOutputTokens: 2048, topP: 0.9 }
        })
      });
      const data = await response.json();
      if (response.ok && data.candidates?.[0]?.content?.parts) {
        const text = data.candidates[0].content.parts.map(p => p.text || '').join('\n').trim();
        if (text) return { ok: true, text, model };
      }
    } catch (e) {
      console.warn(`Direct model ${model} failed, trying fallback:`, e);
    }
  }
  return { ok: false };
}

/* ---------- Chat Execution ---------- */
async function sendChat({ regenerate = false } = {}) {
  const input = $('chatinput'), button = $('sendChatBtn'), status = $('chatStatus');
  if (!input || !button) return;
  const message = regenerate ? (chatHistory.at(-2)?.text || '') : input.value.trim();
  if (!message || chatBusy) return;
  if (listening && rec) rec.abort();
  stopSpeaking();
  if (EMERG.test(message) && $('emergBanner')) $('emergBanner').hidden = false;
  if (!regenerate) { addChatMessage(message, 'user', false); input.value = ''; }
  chatBusy = true;
  button.disabled = true;
  button.textContent = 'Sending…';
  if ($('newChatBtn')) $('newChatBtn').disabled = true;
  if ($('clearChatBtn')) $('clearChatBtn').disabled = true;
  if (status) { status.textContent = regenerate ? 'Regenerating the last answer…' : 'ResQx AI is thinking…'; }
  setBadge('Thinking…', 'talk');
  const pending = addChatMessage('', 'assistant', false);
  if (pending.bubble) pending.bubble.innerHTML = 'ResQx AI is typing <span class="typing-dots"><i></i><i></i><i></i></span>';
  
  let reply = '', offline = false, usedModel = 'gemini-3.5-flash-lite';
  
  // Prepare contents array
  const hist = regenerate ? chatHistory.slice(0, -2) : chatHistory.slice(-10);
  const contents = hist.map(h => ({
    role: h.role === 'assistant' ? 'model' : h.role,
    parts: [{ text: h.text }]
  }));
  contents.push({ role: 'user', parts: [{ text: message }] });

  // 1. Try Direct Browser-to-Gemini API Call (fastest, direct, requires no server)
  const directResult = await callDirectGemini(contents);
  if (directResult.ok) {
    reply = directResult.text;
    usedModel = directResult.model;
    if (status) status.textContent = `Connected · Gemini AI (${usedModel}) · Direct API active`;
  } else {
    // 2. Fallback to PHP backend endpoint if available
    try {
      const r = await fetch(getApiPath('chat.php'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, history: hist })
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.reply) {
        reply = data.reply;
        if (status) status.textContent = 'Connected · Gemini AI (PHP Backend)';
      } else {
        throw new Error(data.error || 'AI service error');
      }
    } catch (err) {
      // 3. Fallback to built-in offline rules
      offline = true;
      reply = offlineReply(message);
      if (status) status.textContent = 'AI offline · Showing instant safety guidance';
    }
  }

  if (pending.bubble) pending.bubble.innerHTML = md(reply);
  if (pending.item) addTools(pending.item, reply);
  const ts = document.createElement('div');
  ts.className = 'ts';
  ts.textContent = 'ResQx AI · ' + stamp() + (offline ? ' · offline' : '');
  if (pending.item) pending.item.insertBefore(ts, pending.item.querySelector('.chat-actions'));
  if (!offline) {
    if (regenerate) { chatHistory.splice(-2, 2); lastAssistantNode?.remove(); }
    chatHistory.push({ role: 'user', text: message }, { role: 'model', text: reply });
    if (chatHistory.length > 12) chatHistory.splice(0, chatHistory.length - 12);
    lastAssistantNode = pending.item;
  }
  chatBusy = false;
  button.disabled = false;
  button.textContent = 'Send';
  setBadge('Voice ready');
  if ($('newChatBtn')) $('newChatBtn').disabled = false;
  if ($('clearChatBtn')) $('clearChatBtn').disabled = false;
  if ($('chatlog')) $('chatlog').scrollTop = $('chatlog').scrollHeight;
  if ($('autoSpeak')?.checked) speak(reply);
  else if ($('handsFree')?.checked) startListen();
  if (!$('handsFree')?.checked) input.focus();
}

function regenerateChat() {
  if (chatBusy || chatHistory.length < 2) return;
  sendChat({ regenerate: true });
}

function resetChat() {
  if (chatBusy) return;
  stopSpeaking();
  if (listening && rec) rec.abort();
  chatHistory.length = 0;
  lastAssistantNode = null;
  if ($('emergBanner')) $('emergBanner').hidden = true;
  $('chatlog')?.replaceChildren();
  addChatMessage(welcomeText, 'assistant', false);
  if ($('chatStatus')) $('chatStatus').textContent = 'New conversation started. Previous chat context cleared.';
}

$('sendChatBtn')?.addEventListener('click', () => sendChat());
$('chatinput')?.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); }
});
$('newChatBtn')?.addEventListener('click', resetChat);
$('clearChatBtn')?.addEventListener('click', resetChat);

if (!SRec) {
  const mBtn = $('micBtn');
  if (mBtn) { mBtn.title = 'Voice input not supported in this browser'; mBtn.style.opacity = '.5'; }
  setBadge('Text only');
}

// Initial chat welcome
addChatMessage(welcomeText, 'assistant', false);

const statusEl = $('chatStatus');
if (statusEl) {
  statusEl.textContent = 'ResQx Safety Assistant · Direct Gemini AI API Active';
}

/* Settings navigation, theme and sign-in modal */
function openLogin() { $('loginModal')?.classList.add('open'); }
function closeLogin() { $('loginModal')?.classList.remove('open'); }
let currentUser = null;
try {
  const savedUser = localStorage.getItem('resqx-user');
  if (savedUser) currentUser = JSON.parse(savedUser);
} catch(e) {}

function updateAuthUI() {
  const loginBtn = $('loginOpen');
  const loginBtnMobile = $('loginOpenMobile');
  const sidebarAuthLabel = $('sidebarAuthLabel');
  const accountState = $('accountState');

  if (currentUser) {
    if (loginBtn) {
      loginBtn.innerHTML = '👤 ' + esc(currentUser.name);
      loginBtn.title = 'Signed in as ' + currentUser.name + ' (' + currentUser.email + ')';
      loginBtn.onclick = () => {
        if (confirm('Signed in as ' + currentUser.name + ' (' + currentUser.email + '). Do you want to sign out?')) {
          currentUser = null;
          try { localStorage.removeItem('resqx-user'); } catch(e) {}
          updateAuthUI();
          toast('Signed out successfully');
        }
      };
    }
    if (loginBtnMobile) {
      loginBtnMobile.innerHTML = '<span class="action-icon">👤</span><span class="action-label" id="sidebarAuthLabel">' + esc(currentUser.name) + '</span><span class="lang-tag">Sign out</span>';
      loginBtnMobile.title = 'Signed in as ' + currentUser.name + ' (' + currentUser.email + ')';
      loginBtnMobile.onclick = () => {
        if (confirm('Signed in as ' + currentUser.name + ' (' + currentUser.email + '). Do you want to sign out?')) {
          currentUser = null;
          try { localStorage.removeItem('resqx-user'); } catch(e) {}
          updateAuthUI();
          toast('Signed out successfully');
        }
      };
    }
    if (sidebarAuthLabel) {
      sidebarAuthLabel.textContent = esc(currentUser.name);
    }
    if (accountState) {
      accountState.textContent = 'Signed in as ' + currentUser.name + ' (' + currentUser.provider + ')';
    }
  } else {
    if (loginBtn) {
      loginBtn.innerHTML = '↗ Sign in';
      loginBtn.title = 'Sign in / Create account';
      loginBtn.onclick = openLogin;
    }
    if (loginBtnMobile) {
      loginBtnMobile.innerHTML = '<span class="action-icon">👤</span><span class="action-label" id="sidebarAuthLabel">Sign in</span><span class="lang-tag">Login ↗</span>';
      loginBtnMobile.title = 'Sign in / Create account';
      loginBtnMobile.onclick = openLogin;
    }
    if (sidebarAuthLabel) {
      sidebarAuthLabel.textContent = 'Sign in';
    }
    if (accountState) {
      accountState.textContent = 'Not signed in · local demo mode';
    }
  }
}

function authNotice(provider) {
  if (provider === 'Phone number') {
    const ph = $('loginPhone')?.value.trim();
    if (!ph) { toast('Please enter your mobile phone number first'); return; }
    currentUser = {
      name: 'User ' + ph.slice(-4),
      email: ph,
      provider: 'Phone (+91)'
    };
  } else if (provider === 'Gmail') {
    const demoEmail = prompt('Enter your Gmail address:', 'citizen@gmail.com');
    if (!demoEmail) return;
    const namePart = demoEmail.split('@')[0];
    currentUser = {
      name: namePart.charAt(0).toUpperCase() + namePart.slice(1),
      email: demoEmail,
      provider: 'Gmail'
    };
  } else {
    currentUser = {
      name: provider + ' User',
      email: 'user@' + provider.toLowerCase().replace(/[^a-z]/g, '') + '.com',
      provider: provider
    };
  }

  try { localStorage.setItem('resqx-user', JSON.stringify(currentUser)); } catch(e) {}
  updateAuthUI();
  closeLogin();
  toast('Signed in successfully with ' + provider + '!');
}

$('loginOpen')?.addEventListener('click', openLogin);
$('loginOpenMobile')?.addEventListener('click', openLogin);
$('loginModal')?.addEventListener('click', e => { if (e.target === $('loginModal')) closeLogin(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLogin(); });

document.querySelectorAll('[data-setting]').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('[data-setting]').forEach(x => x.classList.toggle('active', x === b));
  document.querySelectorAll('.settings-group').forEach(x => x.classList.toggle('active', x.id === 'setting-' + b.dataset.setting));
}));

function setTheme(theme) {
  document.body.classList.toggle('light-mode', theme === 'light');
  const sel = $('themeSelect');
  if (sel) sel.value = theme;
  const tag = $('themeStatusTag');
  if (tag) tag.textContent = theme === 'light' ? 'Light' : 'Dark';
  try { localStorage.setItem('resqx-theme', theme); } catch (e) {}
}

$('themeToggle')?.addEventListener('click', () => setTheme(document.body.classList.contains('light-mode') ? 'dark' : 'light'));
$('themeToggleMobile')?.addEventListener('click', () => setTheme(document.body.classList.contains('light-mode') ? 'dark' : 'light'));
$('themeSelect')?.addEventListener('change', e => setTheme(e.target.value));
try { setTheme(localStorage.getItem('resqx-theme') || 'dark'); } catch (e) { setTheme('dark'); }

document.querySelectorAll('[data-pref]').forEach(el => {
  const key = 'resqx-pref-' + el.dataset.pref;
  try { const v = localStorage.getItem(key); if (v !== null) el.checked = v === 'true'; } catch (e) {}
  el.addEventListener('change', () => { try { localStorage.setItem(key, String(el.checked)); } catch (e) {} });
});

$('appLanguage')?.addEventListener('change', e => toast('Language preference set to ' + e.target.value));
window.addEventListener('pagehide', () => {
  if (liveWatchId !== null) { navigator.geolocation.clearWatch(liveWatchId); liveWatchId = null; }
});

$('search')?.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    const query = e.target.value.trim();
    if (query) {
      handleDashboardSearch(query);
    }
  }
});

$('language')?.addEventListener('click', () => toast('Multilingual safety assistant active in AI chat.'));
$('languageMobile')?.addEventListener('click', () => toast('Multilingual safety assistant active in AI chat.'));

window.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('map')?.classList.contains('active')) {
    ensureLiveMap();
  }
  refreshHomeMap();
  fetchReportsFromDb();
});



function handleDashboardSearch(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) { toast('Please enter what you are looking for'); return; }

  if (/sos|distress|help|save|accident|danger|police|fire|ambulance/.test(q)) {
    toast('Routing to Emergency SOS');
    go('sos');
  } else if (/map|hospital|clinic|near|location|gps|track/.test(q)) {
    toast('Opening Live Emergency Map');
    go('map');
  } else if (/ai|chat|assistant|advice|first aid|symptom|bleed|burn|cpr/.test(q)) {
    toast('Consulting ResQx AI Safety Assistant');
    go('assistant');
    const input = $('chatinput');
    if (input) {
      input.value = query;
      sendChat();
    }
  } else if (/alert|warning|flood|rain|weather|cyclone|quake/.test(q)) {
    toast('Navigating to Disaster Alerts');
    go('alerts');
  } else if (/tip|guide|prevent|safety|protocol/.test(q)) {
    toast('Viewing Safety & Survival Tips');
    go('tips');
  } else if (/report|history|log|incident/.test(q)) {
    toast('Viewing Incident Reports');
    go('reports');
  } else {
    toast('Searching AI Safety Assistant for: ' + query);
    go('assistant');
    const input = $('chatinput');
    if (input) {
      input.value = 'What should I do regarding: ' + query;
      sendChat();
    }
  }
}

// Bind dashboard search & responsive controls
document.addEventListener('DOMContentLoaded', () => {
  // Burger & search buttons
  $('burgerBtn')?.addEventListener('click', toggleSidebar);
  $('sidebarCloseBtn')?.addEventListener('click', closeSidebar);
  $('sidebarBackdrop')?.addEventListener('click', closeSidebar);
  $('searchOpenBtn')?.addEventListener('click', openSearchModal);
  $('searchModalClose')?.addEventListener('click', closeSearchModal);

  $('searchModal')?.addEventListener('click', e => {
    if (e.target === $('searchModal')) closeSearchModal();
  });

  const gInput = $('globalSearchInput');
  if (gInput) {
    gInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        const q = gInput.value.trim();
        if (q) {
          closeSearchModal();
          handleDashboardSearch(q);
        }
      } else if (e.key === 'Escape') {
        closeSearchModal();
      }
    });
  }

  // Dashboard in-page search (if on home page)
  const dInput = $('dashboardSearchInput');
  const dBtn = $('dashboardSearchBtn');
  if (dInput) {
    dInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') handleDashboardSearch(dInput.value);
    });
  }
  if (dBtn) {
    dBtn.addEventListener('click', () => {
      if (dInput) handleDashboardSearch(dInput.value);
    });
  }

  // Close modals or drawer on Escape
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeSearchModal();
      closeSidebar();
    }
  });

  updateAuthUI();
});
