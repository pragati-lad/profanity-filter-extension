/**
 * Profanity Filter - Content Script Entry Point
 * Loads settings, compiles word lists, wires up matcher + DOM walker.
 */

(async () => {
  let currentSettings = null;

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

    // Language files
    const langMap = {
      en: 'data/words-en.json',
      hi: 'data/words-hi.json',
      ta: 'data/words-ta.json',
      te: 'data/words-te.json'
    };

    const languages = settings.languages || ['en'];
    const langPromises = languages.map(lang => {
      if (langMap[lang]) return loadJSON(langMap[lang]);
      return Promise.resolve([]);
    });

    const langResults = await Promise.all(langPromises);
    lists.push(...langResults);

    // Custom words
    const customWords = await PF_Storage.getCustomWords();
    if (customWords.length > 0) {
      lists.push(customWords);
    }

    // Active packs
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
      PF_Storage.getAllowlistCustom()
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
    return true; // Default: enabled
  }

  /**
   * Initialize filtering
   */
  async function initialize() {
    try {
      currentSettings = await PF_Storage.getSettings();

      // Check global toggle
      if (!currentSettings.enabled) return;

      // Check site-specific rule
      if (!isSiteEnabled(currentSettings)) return;

      // Load word lists and allowlist
      const [wordLists, allowlist] = await Promise.all([
        loadWordLists(currentSettings),
        loadAllowlist()
      ]);

      // Compile patterns
      PF_Matcher.compile(wordLists, allowlist, currentSettings.strength);

      // Start DOM filtering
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
        // Re-initialize with new settings
        initialize().then(() => sendResponse({ ok: true }));
        return true; // async response
      }
      case 'TOGGLE_FILTER': {
        const on = message.enabled;
        if (on) {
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
          currentSettings = await PF_Storage.getSettings();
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
          const words = await PF_Storage.getCustomWords();
          const newWord = {
            word: message.word,
            severity: message.severity || 3,
            variants: [],
            substitute: message.substitute || null
          };
          words.push(newWord);
          await PF_Storage.saveCustomWords(words);
          // Re-initialize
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
