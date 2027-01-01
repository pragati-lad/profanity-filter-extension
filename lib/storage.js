/**
 * Profanity Filter - Storage Abstraction
 * Wraps chrome.storage.sync, local, and session with a clean API.
 */

const PF_Storage = {
  /**
   * Get value from sync storage
   */
  async getSync(key, defaultValue = null) {
    const result = await chrome.storage.sync.get(key);
    return result[key] !== undefined ? result[key] : defaultValue;
  },

  /**
   * Set value in sync storage
   */
  async setSync(key, value) {
    await chrome.storage.sync.set({ [key]: value });
  },

  /**
   * Get value from local storage
   */
  async getLocal(key, defaultValue = null) {
    const result = await chrome.storage.local.get(key);
    return result[key] !== undefined ? result[key] : defaultValue;
  },

  /**
   * Set value in local storage
   */
  async setLocal(key, value) {
    await chrome.storage.local.set({ [key]: value });
  },

  /**
   * Get value from session storage
   */
  async getSession(key, defaultValue = null) {
    try {
      const result = await chrome.storage.session.get(key);
      return result[key] !== undefined ? result[key] : defaultValue;
    } catch {
      // session storage may not be available in all contexts
      return defaultValue;
    }
  },

  /**
   * Set value in session storage
   */
  async setSession(key, value) {
    try {
      await chrome.storage.session.set({ [key]: value });
    } catch {
      // silently fail in contexts where session isn't available
    }
  },

  /**
   * Get full settings object with defaults filled in
   */
  async getSettings() {
    const keys = PF_CONSTANTS.STORAGE_KEYS;
    const defaults = PF_CONSTANTS.DEFAULTS;

    const settings = await this.getSync(keys.SETTINGS, {});
    return { ...defaults, ...settings };
  },

  /**
   * Save partial settings (merged with existing)
   */
  async saveSettings(partial) {
    const keys = PF_CONSTANTS.STORAGE_KEYS;
    const current = await this.getSync(keys.SETTINGS, {});
    const merged = { ...current, ...partial };
    await this.setSync(keys.SETTINGS, merged);
    return merged;
  },

  /**
   * Get site rules
   */
  async getSiteRules() {
    return this.getSync(PF_CONSTANTS.STORAGE_KEYS.SITE_RULES, {});
  },

  /**
   * Save site rules
   */
  async saveSiteRules(rules) {
    await this.setSync(PF_CONSTANTS.STORAGE_KEYS.SITE_RULES, rules);
  },

  /**
   * Get custom words list
   */
  async getCustomWords() {
    return this.getLocal(PF_CONSTANTS.STORAGE_KEYS.CUSTOM_WORDS, []);
  },

  /**
   * Save custom words list
   */
  async saveCustomWords(words) {
    await this.setLocal(PF_CONSTANTS.STORAGE_KEYS.CUSTOM_WORDS, words);
  },

  /**
   * Get custom allowlist
   */
  async getAllowlistCustom() {
    return this.getLocal(PF_CONSTANTS.STORAGE_KEYS.ALLOWLIST_CUSTOM, []);
  },

  /**
   * Save custom allowlist
   */
  async saveAllowlistCustom(words) {
    await this.setLocal(PF_CONSTANTS.STORAGE_KEYS.ALLOWLIST_CUSTOM, words);
  },

  /**
   * Get tab stats from session storage
   */
  async getStats() {
    return this.getSession(PF_CONSTANTS.STORAGE_KEYS.STATS, {});
  },

  /**
   * Update stats for a tab
   */
  async updateTabStats(tabId, count) {
    const stats = await this.getStats();
    stats[tabId] = (stats[tabId] || 0) + count;
    await this.setSession(PF_CONSTANTS.STORAGE_KEYS.STATS, stats);
    return stats[tabId];
  },

  /**
   * Clear stats for a tab
   */
  async clearTabStats(tabId) {
    const stats = await this.getStats();
    delete stats[tabId];
    await this.setSession(PF_CONSTANTS.STORAGE_KEYS.STATS, stats);
  },

  /**
   * Get PIN hash
   */
  async getPin() {
    return this.getSync(PF_CONSTANTS.STORAGE_KEYS.PIN, null);
  },

  /**
   * Save PIN hash
   */
  async savePin(hash) {
    await this.setSync(PF_CONSTANTS.STORAGE_KEYS.PIN, hash);
  },

  /**
   * Get active pack IDs
   */
  async getActivePacks() {
    return this.getSync(PF_CONSTANTS.STORAGE_KEYS.ACTIVE_PACKS, []);
  },

  /**
   * Save active pack IDs
   */
  async saveActivePacks(packIds) {
    await this.setSync(PF_CONSTANTS.STORAGE_KEYS.ACTIVE_PACKS, packIds);
  },

  /**
   * Export all data for backup
   */
  async exportAll() {
    const [settings, siteRules, customWords, allowlistCustom, activePacks] = await Promise.all([
      this.getSettings(),
      this.getSiteRules(),
      this.getCustomWords(),
      this.getAllowlistCustom(),
      this.getActivePacks()
    ]);
    return { settings, siteRules, customWords, allowlistCustom, activePacks, exportDate: new Date().toISOString() };
  },

  /**
   * Import data from backup
   */
  async importAll(data) {
    const promises = [];
    if (data.settings) promises.push(this.saveSettings(data.settings));
    if (data.siteRules) promises.push(this.saveSiteRules(data.siteRules));
    if (data.customWords) promises.push(this.saveCustomWords(data.customWords));
    if (data.allowlistCustom) promises.push(this.saveAllowlistCustom(data.allowlistCustom));
    if (data.activePacks) promises.push(this.saveActivePacks(data.activePacks));
    await Promise.all(promises);
  }
};

if (typeof globalThis !== 'undefined') {
  globalThis.PF_Storage = PF_Storage;
}
