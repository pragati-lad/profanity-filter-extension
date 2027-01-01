/**
 * Profanity Filter - Popup Logic
 * Handles all 5 tabs, PIN lock, word management, AI features, settings.
 */

(async () => {
  // ─── State ───
  let settings = {};
  let customWords = [];
  let allowlistCustom = [];
  let siteRules = {};

  // ─── DOM refs ───
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  // ─── Storage helpers (direct chrome.storage since lib isn't loaded in popup) ───
  const Storage = {
    async getSettings() {
      const r = await chrome.storage.sync.get('pf_settings');
      const defaults = {
        enabled: true, filterMode: 'censor', strength: 2,
        languages: ['en'], pinHash: null, pinEnabled: false,
        claudeApiKey: '', aiContextCheck: false, showBadgeCount: true,
        activePackIds: []
      };
      return { ...defaults, ...(r.pf_settings || {}) };
    },
    async saveSettings(s) {
      await chrome.storage.sync.set({ pf_settings: s });
    },
    async getCustomWords() {
      const r = await chrome.storage.local.get('pf_customWords');
      return r.pf_customWords || [];
    },
    async saveCustomWords(w) {
      await chrome.storage.local.set({ pf_customWords: w });
    },
    async getAllowlist() {
      const r = await chrome.storage.local.get('pf_allowlistCustom');
      return r.pf_allowlistCustom || [];
    },
    async saveAllowlist(w) {
      await chrome.storage.local.set({ pf_allowlistCustom: w });
    },
    async getSiteRules() {
      const r = await chrome.storage.sync.get('pf_siteRules');
      return r.pf_siteRules || {};
    },
    async saveSiteRules(rules) {
      await chrome.storage.sync.set({ pf_siteRules: rules });
    },
    async getActivePacks() {
      const r = await chrome.storage.sync.get('pf_activePacks');
      return r.pf_activePacks || [];
    },
    async saveActivePacks(ids) {
      await chrome.storage.sync.set({ pf_activePacks: ids });
    }
  };

  // ─── Initialize ───
  async function init() {
    settings = await Storage.getSettings();
    customWords = await Storage.getCustomWords();
    allowlistCustom = await Storage.getAllowlist();
    siteRules = await Storage.getSiteRules();

    // Check PIN lock
    if (settings.pinEnabled && settings.pinHash) {
      showPinScreen();
    } else {
      showApp();
    }
  }

  // ─── PIN Lock ───
  function showPinScreen() {
    $('#pin-screen').classList.remove('hidden');
    $('#app').classList.add('hidden');
    $('#pin-input').focus();
  }

  function showApp() {
    $('#pin-screen').classList.add('hidden');
    $('#app').classList.remove('hidden');
    renderAll();
  }

  $('#pin-submit').addEventListener('click', () => checkPin());
  $('#pin-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') checkPin();
  });

  async function checkPin() {
    const input = $('#pin-input').value;
    const hash = await hashPin(input);
    if (hash === settings.pinHash) {
      showApp();
    } else {
      $('#pin-error').classList.remove('hidden');
      $('#pin-input').value = '';
      $('#pin-input').focus();
    }
  }

  async function hashPin(pin) {
    const enc = new TextEncoder().encode(pin);
    const buf = await crypto.subtle.digest('SHA-256', enc);
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // ─── Render All ───
  function renderAll() {
    renderShield();
    renderWords();
    renderGlobe();
    renderBot();
    renderGear();
    renderBottomBar();
  }

  // ─── Tab Switching ───
  $$('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      $$('.tab').forEach(t => t.classList.remove('active'));
      $$('.panel').forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      $(`#panel-${tab.dataset.tab}`).classList.add('active');
    });
  });

  // Sub-tabs
  $$('.sub-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const parent = tab.closest('.panel');
      parent.querySelectorAll('.sub-tab').forEach(t => t.classList.remove('active'));
      parent.querySelectorAll('.sub-panel').forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      parent.querySelector(`#subpanel-${tab.dataset.subtab}`).classList.add('active');
    });
  });

  // ─── Shield Tab ───
  function renderShield() {
    // Mode buttons
    $$('.mode-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === settings.filterMode);
    });

    // Strength — slider goes 1(light)→3(strict), internal value is inverted: 4 - slider
    $('#strength-slider').value = 4 - settings.strength;
    updateStrengthLabels(settings.strength);

    // Packs
    const packs = settings.activePackIds || [];
    $$('[data-pack]').forEach(cb => {
      cb.checked = packs.includes(cb.dataset.pack);
    });
  }

  $$('.mode-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      settings.filterMode = btn.dataset.mode;
      await Storage.saveSettings(settings);
      renderShield();
      notifySettingsChanged();
    });
  });

  $('#strength-slider').addEventListener('input', async (e) => {
    const sliderVal = parseInt(e.target.value);
    const val = 4 - sliderVal; // Invert: slider 1→strength 3(light), slider 3→strength 1(strict)
    settings.strength = val;
    updateStrengthLabels(val);
    await Storage.saveSettings(settings);
    notifySettingsChanged();
  });

  function updateStrengthLabels(val) {
    $$('.strength-label').forEach(l => {
      l.classList.toggle('active', parseInt(l.dataset.val) === val);
    });
    const descs = {
      1: 'Filters all profanity (mild, moderate, severe)',
      2: 'Filters moderate and severe profanity',
      3: 'Filters only severe profanity'
    };
    $('#strength-desc').textContent = descs[val] || '';
  }

  $$('[data-pack]').forEach(cb => {
    cb.addEventListener('change', async () => {
      const packs = [];
      $$('[data-pack]').forEach(c => {
        if (c.checked) packs.push(c.dataset.pack);
      });
      settings.activePackIds = packs;
      await Storage.saveSettings(settings);
      notifySettingsChanged();
    });
  });

  // ─── Words Tab ───
  function renderWords() {
    renderCustomWords();
    renderAllowlist();
  }

  function renderCustomWords() {
    const list = $('#custom-word-list');
    if (customWords.length === 0) {
      list.innerHTML = '<div class="empty-state">No custom words added yet</div>';
      return;
    }
    list.innerHTML = customWords.map((w, i) => `
      <div class="word-item">
        <span class="word-text">${escHtml(w.word)}</span>
        <span class="word-severity s${w.severity}">${['', 'Mild', 'Moderate', 'Severe'][w.severity]}</span>
        <button class="word-remove" data-idx="${i}" data-type="custom" title="Remove">✕</button>
      </div>
    `).join('');
  }

  function renderAllowlist() {
    const list = $('#allow-word-list');
    if (allowlistCustom.length === 0) {
      list.innerHTML = '<div class="empty-state">No custom allowlist words</div>';
      return;
    }
    list.innerHTML = allowlistCustom.map((w, i) => `
      <div class="word-item">
        <span class="word-text">${escHtml(w)}</span>
        <button class="word-remove" data-idx="${i}" data-type="allow" title="Remove">✕</button>
      </div>
    `).join('');
  }

  // Add custom word
  $('#add-word-btn').addEventListener('click', async () => {
    const word = $('#new-word').value.trim().toLowerCase();
    if (!word) return;
    const severity = parseInt($('#new-word-severity').value);
    if (customWords.some(w => w.word === word)) return;
    customWords.push({ word, severity, variants: [], substitute: null });
    await Storage.saveCustomWords(customWords);
    $('#new-word').value = '';
    renderCustomWords();
    notifySettingsChanged();
  });

  $('#new-word').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('#add-word-btn').click();
  });

  // Add allowlist word
  $('#add-allow-btn').addEventListener('click', async () => {
    const word = $('#new-allow').value.trim().toLowerCase();
    if (!word || allowlistCustom.includes(word)) return;
    allowlistCustom.push(word);
    await Storage.saveAllowlist(allowlistCustom);
    $('#new-allow').value = '';
    renderAllowlist();
    notifySettingsChanged();
  });

  $('#new-allow').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('#add-allow-btn').click();
  });

  // Remove word (delegated)
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('.word-remove');
    if (!btn) return;
    const idx = parseInt(btn.dataset.idx);
    const type = btn.dataset.type;
    if (type === 'custom') {
      customWords.splice(idx, 1);
      await Storage.saveCustomWords(customWords);
      renderCustomWords();
    } else if (type === 'allow') {
      allowlistCustom.splice(idx, 1);
      await Storage.saveAllowlist(allowlistCustom);
      renderAllowlist();
    }
    notifySettingsChanged();
  });

  // ─── Globe Tab ───
  function renderGlobe() {
    // Current site
    chrome.runtime.sendMessage({ type: 'GET_CURRENT_HOST' }, (resp) => {
      const host = resp?.host || 'unknown';
      $('#current-host').textContent = host;
      const isEnabled = siteRules[host] !== false;
      $('#site-toggle').checked = isEnabled;
    });

    // Rules list
    renderSiteRules();
  }

  function renderSiteRules() {
    const list = $('#site-rules-list');
    const entries = Object.entries(siteRules);
    if (entries.length === 0) {
      list.innerHTML = '<div class="empty-state">No per-site rules configured</div>';
      return;
    }
    list.innerHTML = entries.map(([host, enabled]) => `
      <div class="site-rule-item">
        <span>${escHtml(host)}</span>
        <span class="site-rule-status ${enabled ? 'enabled' : 'disabled'}">${enabled ? 'Enabled' : 'Disabled'}</span>
        <button class="word-remove" data-site="${escHtml(host)}" title="Remove rule">✕</button>
      </div>
    `).join('');
  }

  $('#site-toggle').addEventListener('change', async (e) => {
    const host = $('#current-host').textContent;
    if (!host || host === 'unknown' || host === 'loading...') return;
    if (e.target.checked) {
      delete siteRules[host];
    } else {
      siteRules[host] = false;
    }
    await Storage.saveSiteRules(siteRules);
    renderSiteRules();
    notifySettingsChanged();
  });

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-site]');
    if (!btn || !btn.classList.contains('word-remove')) return;
    const site = btn.dataset.site;
    delete siteRules[site];
    await Storage.saveSiteRules(siteRules);
    renderSiteRules();
    notifySettingsChanged();
  });

  // ─── Bot Tab ───
  function renderBot() {
    if (settings.claudeApiKey) {
      $('#ai-no-key').classList.add('hidden');
      $('#ai-features').classList.remove('hidden');
    } else {
      $('#ai-no-key').classList.remove('hidden');
      $('#ai-features').classList.add('hidden');
    }
  }

  // AI: Generate word list
  $('#ai-gen-btn').addEventListener('click', async () => {
    const topic = $('#ai-gen-topic').value.trim();
    if (!topic) return;
    const resultEl = $('#ai-gen-result');
    resultEl.classList.remove('hidden');
    resultEl.innerHTML = '<div class="ai-loading">Generating...</div>';

    try {
      const resp = await chrome.runtime.sendMessage({
        type: 'CLAUDE_API',
        apiKey: settings.claudeApiKey,
        payload: {
          system: 'You are a profanity filter assistant. Generate a JSON array of profanity/offensive words related to the given topic. Each item should have: word (string), severity (1-3), variants (string array of leet speak/evasion variants), substitute (clean replacement string). Return ONLY valid JSON array, no other text.',
          messages: [{ role: 'user', content: `Generate profanity words for topic: "${topic}"` }],
          max_tokens: 1024
        }
      });

      if (!resp.ok) throw new Error(resp.error);
      const text = resp.data.content[0].text;
      const words = JSON.parse(text);
      renderAIWordResults(resultEl, words, 'gen');
    } catch (err) {
      resultEl.innerHTML = `<div style="color:var(--danger)">Error: ${escHtml(err.message)}</div>`;
    }
  });

  // AI: Variant suggestions
  $('#ai-variant-btn').addEventListener('click', async () => {
    const word = $('#ai-variant-word').value.trim();
    if (!word) return;
    const resultEl = $('#ai-variant-result');
    resultEl.classList.remove('hidden');
    resultEl.innerHTML = '<div class="ai-loading">Suggesting variants...</div>';

    try {
      const resp = await chrome.runtime.sendMessage({
        type: 'CLAUDE_API',
        apiKey: settings.claudeApiKey,
        payload: {
          system: 'You are a profanity filter assistant. Given a profanity word, generate leet speak variants, spacing evasion forms, and common misspellings that people use to bypass filters. Return ONLY a JSON array of variant strings, no other text.',
          messages: [{ role: 'user', content: `Suggest filter-evasion variants for: "${word}"` }],
          max_tokens: 512
        }
      });

      if (!resp.ok) throw new Error(resp.error);
      const text = resp.data.content[0].text;
      const variants = JSON.parse(text);
      resultEl.innerHTML = variants.map(v => `<div class="ai-result-item"><span>${escHtml(v)}</span></div>`).join('');
    } catch (err) {
      resultEl.innerHTML = `<div style="color:var(--danger)">Error: ${escHtml(err.message)}</div>`;
    }
  });

  // AI: Creative substitutes
  $('#ai-sub-btn').addEventListener('click', async () => {
    const word = $('#ai-sub-word').value.trim();
    if (!word) return;
    const resultEl = $('#ai-sub-result');
    resultEl.classList.remove('hidden');
    resultEl.innerHTML = '<div class="ai-loading">Suggesting substitutes...</div>';

    try {
      const resp = await chrome.runtime.sendMessage({
        type: 'CLAUDE_API',
        apiKey: settings.claudeApiKey,
        payload: {
          system: 'You are a profanity filter assistant. Given a profanity word, suggest fun, creative, family-friendly replacement words. Be creative and humorous. Return ONLY a JSON array of substitute strings, no other text.',
          messages: [{ role: 'user', content: `Suggest creative clean substitutes for: "${word}"` }],
          max_tokens: 512
        }
      });

      if (!resp.ok) throw new Error(resp.error);
      const text = resp.data.content[0].text;
      const subs = JSON.parse(text);
      resultEl.innerHTML = subs.map(s => `<div class="ai-result-item"><span>${escHtml(s)}</span></div>`).join('');
    } catch (err) {
      resultEl.innerHTML = `<div style="color:var(--danger)">Error: ${escHtml(err.message)}</div>`;
    }
  });

  // AI: Context check
  $('#ai-context-btn').addEventListener('click', async () => {
    const text = $('#ai-context-text').value.trim();
    if (!text) return;
    const resultEl = $('#ai-context-result');
    resultEl.classList.remove('hidden');
    resultEl.innerHTML = '<div class="ai-loading">Analyzing context...</div>';

    try {
      const resp = await chrome.runtime.sendMessage({
        type: 'CLAUDE_API',
        apiKey: settings.claudeApiKey,
        payload: {
          system: 'You are a profanity filter assistant. Analyze the given text and identify words used in an offensive/profane context vs innocuous context. Return JSON: {"offensive": [{"word": "...", "reason": "..."}], "safe": [{"word": "...", "reason": "..."}]}. Only include words that could be profane.',
          messages: [{ role: 'user', content: `Analyze this text for profanity context:\n\n${text}` }],
          max_tokens: 1024
        }
      });

      if (!resp.ok) throw new Error(resp.error);
      const respText = resp.data.content[0].text;
      const analysis = JSON.parse(respText);
      let html = '';
      if (analysis.offensive?.length) {
        html += '<div style="margin-bottom:6px"><strong style="color:var(--danger)">Offensive:</strong></div>';
        html += analysis.offensive.map(o => `<div class="ai-result-item"><span><strong>${escHtml(o.word)}</strong> — ${escHtml(o.reason)}</span></div>`).join('');
      }
      if (analysis.safe?.length) {
        html += '<div style="margin:6px 0"><strong style="color:var(--success)">Safe in context:</strong></div>';
        html += analysis.safe.map(s => `<div class="ai-result-item"><span><strong>${escHtml(s.word)}</strong> — ${escHtml(s.reason)}</span></div>`).join('');
      }
      if (!html) html = '<div>No profanity-related words found.</div>';
      resultEl.innerHTML = html;
    } catch (err) {
      resultEl.innerHTML = `<div style="color:var(--danger)">Error: ${escHtml(err.message)}</div>`;
    }
  });

  function renderAIWordResults(el, words, prefix) {
    el.innerHTML = words.map((w, i) => `
      <div class="ai-result-item">
        <span>${escHtml(w.word)} (sev:${w.severity})</span>
        <button class="btn btn-sm btn-outline ai-add-word" data-ai-idx="${i}" data-ai-prefix="${prefix}">Add</button>
      </div>
    `).join('');

    // Store for add handling
    el._aiWords = words;
  }

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('.ai-add-word');
    if (!btn) return;
    const idx = parseInt(btn.dataset.aiIdx);
    const prefix = btn.dataset.aiPrefix;
    const resultEl = $(`#ai-${prefix}-result`);
    const words = resultEl._aiWords;
    if (!words || !words[idx]) return;

    const w = words[idx];
    if (customWords.some(cw => cw.word === w.word.toLowerCase())) {
      btn.textContent = 'Exists';
      btn.disabled = true;
      return;
    }

    customWords.push({
      word: w.word.toLowerCase(),
      severity: w.severity || 3,
      variants: w.variants || [],
      substitute: w.substitute || null
    });
    await Storage.saveCustomWords(customWords);
    btn.textContent = 'Added';
    btn.disabled = true;
    renderCustomWords();
    notifySettingsChanged();
  });

  // ─── Gear Tab ───
  function renderGear() {
    // Languages
    const langs = settings.languages || ['en'];
    $$('[data-lang]').forEach(cb => {
      cb.checked = langs.includes(cb.dataset.lang);
    });

    // PIN
    $('#pin-enabled-toggle').checked = settings.pinEnabled || false;
    $('#pin-set-section').classList.toggle('hidden', !settings.pinEnabled);

    // API key
    $('#api-key-input').value = settings.claudeApiKey || '';

    // Badge
    $('#badge-toggle').checked = settings.showBadgeCount !== false;
  }

  // Language checkboxes
  $$('[data-lang]').forEach(cb => {
    cb.addEventListener('change', async () => {
      const langs = [];
      $$('[data-lang]').forEach(c => {
        if (c.checked) langs.push(c.dataset.lang);
      });
      if (langs.length === 0) {
        cb.checked = true; // Must have at least one
        return;
      }
      settings.languages = langs;
      await Storage.saveSettings(settings);
      notifySettingsChanged();
    });
  });

  // PIN toggle
  $('#pin-enabled-toggle').addEventListener('change', async (e) => {
    settings.pinEnabled = e.target.checked;
    $('#pin-set-section').classList.toggle('hidden', !e.target.checked);
    if (!e.target.checked) {
      settings.pinHash = null;
    }
    await Storage.saveSettings(settings);
  });

  // Set PIN
  $('#set-pin-btn').addEventListener('click', async () => {
    const pin = $('#set-pin-input').value;
    if (pin.length < 4 || pin.length > 6 || !/^\d+$/.test(pin)) {
      alert('PIN must be 4-6 digits');
      return;
    }
    settings.pinHash = await hashPin(pin);
    settings.pinEnabled = true;
    await Storage.saveSettings(settings);
    $('#set-pin-input').value = '';
    alert('PIN set successfully');
  });

  // API key
  $('#save-api-key').addEventListener('click', async () => {
    settings.claudeApiKey = $('#api-key-input').value.trim();
    await Storage.saveSettings(settings);
    renderBot();
  });

  // Badge toggle
  $('#badge-toggle').addEventListener('change', async (e) => {
    settings.showBadgeCount = e.target.checked;
    await Storage.saveSettings(settings);
  });

  // Export
  $('#export-btn').addEventListener('click', async () => {
    const data = {
      settings,
      customWords,
      allowlistCustom,
      siteRules,
      activePackIds: settings.activePackIds,
      exportDate: new Date().toISOString()
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `profanity-filter-backup-${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  // Import
  $('#import-btn').addEventListener('click', () => {
    $('#import-file').click();
  });

  $('#import-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (data.settings) {
        settings = { ...settings, ...data.settings };
        await Storage.saveSettings(settings);
      }
      if (data.customWords) {
        customWords = data.customWords;
        await Storage.saveCustomWords(customWords);
      }
      if (data.allowlistCustom) {
        allowlistCustom = data.allowlistCustom;
        await Storage.saveAllowlist(allowlistCustom);
      }
      if (data.siteRules) {
        siteRules = data.siteRules;
        await Storage.saveSiteRules(siteRules);
      }
      renderAll();
      notifySettingsChanged();
      alert('Settings imported successfully');
    } catch (err) {
      alert('Error importing: ' + err.message);
    }
    e.target.value = '';
  });

  // Reset
  $('#reset-btn').addEventListener('click', async () => {
    if (!confirm('This will reset ALL settings and custom words. Continue?')) return;
    await chrome.storage.sync.clear();
    await chrome.storage.local.clear();
    settings = await Storage.getSettings();
    customWords = [];
    allowlistCustom = [];
    siteRules = {};
    renderAll();
    notifySettingsChanged();
  });

  // ─── Bottom Bar ───
  function renderBottomBar() {
    $('#global-toggle').checked = settings.enabled;
    // Get count
    chrome.runtime.sendMessage({ type: 'GET_TAB_COUNT' }, (resp) => {
      $('#filter-count-num').textContent = resp?.count || 0;
    });
  }

  $('#global-toggle').addEventListener('change', async (e) => {
    settings.enabled = e.target.checked;
    await Storage.saveSettings(settings);
    chrome.runtime.sendMessage({ type: 'TOGGLE_FILTER', enabled: settings.enabled });
  });

  // ─── Helpers ───
  function escHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function notifySettingsChanged() {
    chrome.runtime.sendMessage({ type: 'SETTINGS_UPDATED' });
  }

  // ─── Kick off ───
  init();
})();
