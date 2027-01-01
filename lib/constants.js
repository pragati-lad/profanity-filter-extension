/**
 * Profanity Filter - Constants & Defaults
 */

const PF_CONSTANTS = {
  // Leet speak character mappings: letter → array of leet variants
  LEET_MAP: {
    a: ['@', '4', '^', 'à', 'á', 'â', 'ä'],
    b: ['8', '6', '|3'],
    c: ['(', '{', '<', '©'],
    d: ['|)', '|]'],
    e: ['3', '€', 'è', 'é', 'ê', 'ë'],
    f: ['ph'],
    g: ['9', '6'],
    h: ['#', '|-|'],
    i: ['1', '!', '|', 'l', 'ì', 'í', 'î', 'ï'],
    j: ['_|'],
    k: ['|<', '|{'],
    l: ['1', '|', '!', 'ł'],
    m: ['|\\/|', '/\\/\\'],
    n: ['|\\|', '/\\/'],
    o: ['0', '()', 'ò', 'ó', 'ô', 'ö', 'ø'],
    p: ['|*', '|>'],
    q: ['9', '0,'],
    r: ['|2', '®'],
    s: ['$', '5', 'z', '§'],
    t: ['7', '+', '†'],
    u: ['|_|', 'µ', 'ù', 'ú', 'û', 'ü'],
    v: ['\\/', '>'],
    w: ['\\/\\/', 'vv'],
    x: ['%', '><', '×'],
    y: ['¥'],
    z: ['2', '7_']
  },

  // Characters that can appear between letters as evasion
  SEPARATOR_PATTERN: '[\\s._\\-*~`\'\"!@#$%^&(){}\\[\\]|\\\\:;<>,?/]*',

  // Severity levels
  SEVERITY: {
    MILD: 1,
    MODERATE: 2,
    SEVERE: 3
  },

  // Filter modes
  FILTER_MODES: {
    BLUR: 'blur',
    CENSOR: 'censor',
    REPLACE: 'replace',
    REMOVE: 'remove',
    EMOJI: 'emoji'
  },

  // Emoji replacements
  EMOJI_SET: ['🤐', '🙊', '🤬', '😳', '🚫', '⛔', '🔇', '🙈', '✨', '🌸'],

  // Strength levels map to severity thresholds
  STRENGTH: {
    LIGHT: 3,      // Only severe
    MODERATE: 2,   // Moderate + severe
    STRICT: 1      // All
  },

  // Default settings
  DEFAULTS: {
    enabled: true,
    filterMode: 'censor',
    strength: 2, // MODERATE
    languages: ['en'],
    pinHash: null,
    pinEnabled: false,
    claudeApiKey: '',
    aiContextCheck: false,
    showBadgeCount: true,
    customWords: [],
    allowlistCustom: [],
    siteRules: {},
    activePackIds: []
  },

  // Tags for DOM elements
  FILTERED_ATTR: 'data-pf-filtered',
  BLUR_CLASS: 'pf-blur',
  HIDDEN_CLASS: 'pf-hidden',

  // Elements to skip during DOM walking
  SKIP_TAGS: new Set([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'EMBED',
    'INPUT', 'TEXTAREA', 'SELECT', 'CODE', 'PRE', 'SVG', 'MATH'
  ]),

  // Storage keys
  STORAGE_KEYS: {
    SETTINGS: 'pf_settings',
    SITE_RULES: 'pf_siteRules',
    CUSTOM_WORDS: 'pf_customWords',
    ALLOWLIST_CUSTOM: 'pf_allowlistCustom',
    STATS: 'pf_stats',
    PIN: 'pf_pin',
    ACTIVE_PACKS: 'pf_activePacks'
  }
};

// Make available in both content script and module contexts
if (typeof globalThis !== 'undefined') {
  globalThis.PF_CONSTANTS = PF_CONSTANTS;
}
