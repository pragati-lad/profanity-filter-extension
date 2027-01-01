/**
 * Profanity Filter - Content Script Entry Point
 * Loads settings, compiles word lists, wires up matcher + DOM walker.
 * Uses chrome.storage directly to avoid cross-script scoping issues.
 */

(async () => {
  let currentSettings = null;

  const DEFAULTS = {
    enabled: true, filterMode: 'censor', strength: 2,
    languages: ['en'], pinHash: null, pinEnabled: false,
    claudeApiKey: '', aiContextCheck: false, showBadgeCount: true,
    activePackIds: [], siteRules: {}
  };

  /** Read from chrome.storage.sync */
  async function getSync(key, fallback) {
    const r = await chrome.storage.sync.get(key);
    return r[key] !== undefined ? r[key] : fallback;
  }

  /** Read from chrome.storage.local */
  async function getLocal(key, fallback) {
    const r = await chrome.storage.local.get(key);
    return r[key] !== undefined ? r[key] : fallback;
  }

  /** Get merged settings */
  async function getSettings() {
    const s = await getSync('pf_settings', {});
    return { ...DEFAULTS, ...s };
  }

  /** Get custom words */
  async function getCustomWords() {
    return getLocal('pf_customWords', []);
  }

  /** Get custom allowlist */
  async function getAllowlistCustom() {
    return getLocal('pf_allowlistCustom', []);
  }

  /** Save custom words */
  async function saveCustomWords(words) {
    await chrome.storage.local.set({ pf_customWords: words });
  }

  /**
   * Fetch a JSON data file from the extension
   */
  async function loadJSON(path) {
    try {
      const url = chrome.runtime.getURL(path);
      const resp = await fetch(url);
      return await resp.json();
    } catch {
      return [];
    }
  }

  /**
   * Load all word lists based on enabled languages and packs
   */
  async function loadWordLists(settings) {
    const lists = [];

    const langMap = {
      en: 'data/words-en.json',
      hi: 'data/words-hi.json'
    };

    const languages = settings.languages || ['en'];
    const langPromises = languages.map(lang => {
      if (langMap[lang]) return loadJSON(langMap[lang]);
      return Promise.resolve([]);
    });

    const langResults = await Promise.all(langPromises);
    lists.push(...langResults);

    const customWords = await getCustomWords();
    if (customWords.length > 0) {
      lists.push(customWords);
    }

    const packIds = settings.activePackIds || [];
    const packMap = {
      family: 'data/packs/pack-family.json',
      office: 'data/packs/pack-office.json',
      classroom: 'data/packs/pack-classroom.json'
    };

    for (const packId of packIds) {
      if (packMap[packId]) {
        const pack = await loadJSON(packMap[packId]);
        if (pack && pack.additionalWords) {
          lists.push(pack.additionalWords);
        }
      }
    }

    return lists;
  }

  /**
   * Load allowlist
   */
  async function loadAllowlist() {
    const [builtIn, custom] = await Promise.all([
      loadJSON('data/allowlist.json'),
      getAllowlistCustom()
    ]);
    return [...(builtIn || []), ...(custom || [])];
  }

  /**
   * Check if filtering is enabled for the current site
   */
  function isSiteEnabled(settings) {
    const hostname = window.location.hostname;
    const siteRules = settings.siteRules || {};
    if (siteRules[hostname] !== undefined) {
      return siteRules[hostname];
    }
    return true;
  }

  /**
   * Initialize filtering
   */
  async function initialize() {
    try {
      currentSettings = await getSettings();

      if (!currentSettings.enabled) return;
      if (!isSiteEnabled(currentSettings)) return;

      const [wordLists, allowlist] = await Promise.all([
        loadWordLists(currentSettings),
        loadAllowlist()
      ]);

      PF_Matcher.compile(wordLists, allowlist, currentSettings.strength);
      PF_DOMWalker.init(currentSettings.filterMode);
    } catch (err) {
      console.error('[Profanity Filter] Initialization error:', err);
    }
  }

  /**
   * Handle messages from background/popup
   */
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    switch (message.type) {
      case 'SETTINGS_UPDATED': {
        initialize().then(() => sendResponse({ ok: true }));
        return true;
      }
      case 'TOGGLE_FILTER': {
        if (message.enabled) {
          initialize().then(() => sendResponse({ ok: true }));
        } else {
          PF_DOMWalker.setEnabled(false);
          sendResponse({ ok: true });
        }
        return true;
      }
      case 'GET_COUNT': {
        sendResponse({ count: PF_DOMWalker.getCount() });
        return false;
      }
      case 'REFILTER': {
        (async () => {
          currentSettings = await getSettings();
          const [wordLists, allowlist] = await Promise.all([
            loadWordLists(currentSettings),
            loadAllowlist()
          ]);
          PF_Matcher.compile(wordLists, allowlist, currentSettings.strength);
          PF_DOMWalker.refilter(currentSettings.filterMode);
          sendResponse({ ok: true, count: PF_DOMWalker.getCount() });
        })();
        return true;
      }
      case 'ADD_WORD': {
        (async () => {
          const words = await getCustomWords();
          words.push({
            word: message.word,
            severity: message.severity || 3,
            variants: [],
            substitute: message.substitute || null
          });
          await saveCustomWords(words);
          await initialize();
          sendResponse({ ok: true });
        })();
        return true;
      }
    }
  });

  // Run initialization
  initialize();
})();
