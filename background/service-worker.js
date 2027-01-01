/**
 * Profanity Filter - Background Service Worker
 * Central coordinator: message routing, badge management, context menu,
 * keyboard shortcuts, and Claude API proxying.
 */

// Track per-tab filter counts
const tabCounts = new Map();

// ─── Installation & Setup ───

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    // Set defaults on first install
    await chrome.storage.sync.set({
      pf_settings: {
        enabled: true,
        filterMode: 'censor',
        strength: 2,
        languages: ['en'],
        pinHash: null,
        pinEnabled: false,
        claudeApiKey: '',
        aiContextCheck: false,
        showBadgeCount: true,
        activePackIds: []
      }
    });
    await chrome.storage.local.set({
      pf_customWords: [],
      pf_allowlistCustom: []
    });
  }

  // Create context menu
  setupContextMenu();
});

chrome.runtime.onStartup.addListener(() => {
  setupContextMenu();
});

function setupContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'pf-add-word',
      title: 'Add "%s" to profanity filter',
      contexts: ['selection']
    });
    chrome.contextMenus.create({
      id: 'pf-allow-word',
      title: 'Allow "%s" (never filter)',
      contexts: ['selection']
    });
  });
}

// ─── Context Menu Handler ───

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const selectedText = info.selectionText?.trim();
  if (!selectedText) return;

  if (info.menuItemId === 'pf-add-word') {
    // Add to custom profanity list
    const result = await chrome.storage.local.get('pf_customWords');
    const words = result.pf_customWords || [];

    // Check if already exists
    if (words.some(w => w.word.toLowerCase() === selectedText.toLowerCase())) {
      return;
    }

    words.push({
      word: selectedText.toLowerCase(),
      severity: 3,
      variants: [],
      substitute: null
    });
    await chrome.storage.local.set({ pf_customWords: words });

    // Notify content script to refilter
    if (tab?.id) {
      try {
        await chrome.tabs.sendMessage(tab.id, { type: 'REFILTER' });
      } catch { /* tab may not have content script */ }
    }
  } else if (info.menuItemId === 'pf-allow-word') {
    // Add to custom allowlist
    const result = await chrome.storage.local.get('pf_allowlistCustom');
    const allowlist = result.pf_allowlistCustom || [];

    if (!allowlist.includes(selectedText.toLowerCase())) {
      allowlist.push(selectedText.toLowerCase());
      await chrome.storage.local.set({ pf_allowlistCustom: allowlist });

      // Notify content script to refilter
      if (tab?.id) {
        try {
          await chrome.tabs.sendMessage(tab.id, { type: 'REFILTER' });
        } catch { /* tab may not have content script */ }
      }
    }
  }
});

// ─── Keyboard Shortcut Handler ───

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'toggle-filter') {
    const result = await chrome.storage.sync.get('pf_settings');
    const settings = result.pf_settings || {};
    settings.enabled = !settings.enabled;
    await chrome.storage.sync.set({ pf_settings: settings });

    // Notify all tabs
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      try {
        await chrome.tabs.sendMessage(tab.id, {
          type: 'TOGGLE_FILTER',
          enabled: settings.enabled
        });
      } catch { /* tab may not have content script */ }
    }

    // Update badge
    updateAllBadges(settings.enabled);
  }
});

// ─── Message Router ───

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.type) {
    case 'FILTER_COUNT': {
      // From content script: update badge for this tab
      const tabId = sender.tab?.id;
      if (tabId) {
        tabCounts.set(tabId, message.total || 0);
        updateBadge(tabId, message.total);
      }
      sendResponse({ ok: true });
      return false;
    }

    case 'GET_TAB_COUNT': {
      // From popup: get count for active tab
      (async () => {
        try {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (tab?.id) {
            try {
              const resp = await chrome.tabs.sendMessage(tab.id, { type: 'GET_COUNT' });
              sendResponse({ count: resp?.count || 0 });
            } catch {
              sendResponse({ count: tabCounts.get(tab.id) || 0 });
            }
          } else {
            sendResponse({ count: 0 });
          }
        } catch {
          sendResponse({ count: 0 });
        }
      })();
      return true;
    }

    case 'SETTINGS_UPDATED': {
      // From popup: broadcast to all content scripts
      (async () => {
        const tabs = await chrome.tabs.query({});
        for (const tab of tabs) {
          try {
            await chrome.tabs.sendMessage(tab.id, { type: 'REFILTER' });
          } catch { /* ignore */ }
        }
        sendResponse({ ok: true });
      })();
      return true;
    }

    case 'TOGGLE_FILTER': {
      // From popup: toggle all tabs
      (async () => {
        const tabs = await chrome.tabs.query({});
        for (const tab of tabs) {
          try {
            await chrome.tabs.sendMessage(tab.id, {
              type: 'TOGGLE_FILTER',
              enabled: message.enabled
            });
          } catch { /* ignore */ }
        }
        updateAllBadges(message.enabled);
        sendResponse({ ok: true });
      })();
      return true;
    }

    case 'CLAUDE_API': {
      // Proxy Claude API call to avoid CORS
      (async () => {
        try {
          const resp = await callClaudeAPI(message.apiKey, message.payload);
          sendResponse({ ok: true, data: resp });
        } catch (err) {
          sendResponse({ ok: false, error: err.message });
        }
      })();
      return true;
    }

    case 'ADD_WORD_FROM_CONTEXT': {
      // Add word to custom list from popup
      (async () => {
        const result = await chrome.storage.local.get('pf_customWords');
        const words = result.pf_customWords || [];
        if (!words.some(w => w.word.toLowerCase() === message.word.toLowerCase())) {
          words.push({
            word: message.word.toLowerCase(),
            severity: message.severity || 3,
            variants: message.variants || [],
            substitute: message.substitute || null
          });
          await chrome.storage.local.set({ pf_customWords: words });
        }
        // Refilter active tab
        try {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (tab?.id) {
            await chrome.tabs.sendMessage(tab.id, { type: 'REFILTER' });
          }
        } catch { /* ignore */ }
        sendResponse({ ok: true });
      })();
      return true;
    }

    case 'GET_CURRENT_HOST': {
      (async () => {
        try {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (tab?.url) {
            const url = new URL(tab.url);
            sendResponse({ host: url.hostname });
          } else {
            sendResponse({ host: '' });
          }
        } catch {
          sendResponse({ host: '' });
        }
      })();
      return true;
    }
  }
});

// ─── Badge Management ───

async function updateBadge(tabId, count) {
  try {
    const result = await chrome.storage.sync.get('pf_settings');
    const settings = result.pf_settings || {};

    if (!settings.enabled) {
      await chrome.action.setBadgeText({ text: 'OFF', tabId });
      await chrome.action.setBadgeBackgroundColor({ color: '#888', tabId });
      return;
    }

    if (!settings.showBadgeCount) {
      await chrome.action.setBadgeText({ text: '', tabId });
      return;
    }

    const text = count > 0 ? String(count > 999 ? '999+' : count) : '';
    await chrome.action.setBadgeText({ text, tabId });
    await chrome.action.setBadgeBackgroundColor({
      color: count > 0 ? '#e74c3c' : '#27ae60',
      tabId
    });
  } catch { /* tab may have closed */ }
}

function updateAllBadges(enabled) {
  if (!enabled) {
    chrome.tabs.query({}, (tabs) => {
      for (const tab of tabs) {
        chrome.action.setBadgeText({ text: 'OFF', tabId: tab.id }).catch(() => {});
        chrome.action.setBadgeBackgroundColor({ color: '#888', tabId: tab.id }).catch(() => {});
      }
    });
  } else {
    chrome.tabs.query({}, (tabs) => {
      for (const tab of tabs) {
        const count = tabCounts.get(tab.id) || 0;
        updateBadge(tab.id, count);
      }
    });
  }
}

// Clean up tab counts when tabs close
chrome.tabs.onRemoved.addListener((tabId) => {
  tabCounts.delete(tabId);
});

// Reset count on navigation
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading') {
    tabCounts.set(tabId, 0);
    updateBadge(tabId, 0);
  }
});

// ─── Claude API Proxy ───

async function callClaudeAPI(apiKey, payload) {
  if (!apiKey) throw new Error('No API key configured');

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true'
    },
    body: JSON.stringify({
      model: payload.model || 'claude-sonnet-4-20250514',
      max_tokens: payload.max_tokens || 1024,
      system: payload.system || '',
      messages: payload.messages || []
    })
  });

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`Claude API error ${response.status}: ${errBody}`);
  }

  return await response.json();
}
