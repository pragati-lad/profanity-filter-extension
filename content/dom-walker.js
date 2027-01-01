/**
 * Profanity Filter - DOM Walker & MutationObserver
 * Traverses text nodes and filters profanity, watching for dynamic content.
 */

const PF_DOMWalker = (() => {
  let observer = null;
  let isFiltering = false;
  let filterMode = 'censor';
  let totalFiltered = 0;
  let enabled = true;

  const EMOJI_SET = PF_CONSTANTS.EMOJI_SET;
  const SKIP_TAGS = PF_CONSTANTS.SKIP_TAGS;
  const FILTERED_ATTR = PF_CONSTANTS.FILTERED_ATTR;
  const BLUR_CLASS = PF_CONSTANTS.BLUR_CLASS;
  const HIDDEN_CLASS = PF_CONSTANTS.HIDDEN_CLASS;

  /**
   * Check if a node should be skipped
   */
  function shouldSkip(node) {
    if (!node || !node.parentElement) return true;
    const parent = node.parentElement;

    // Skip if already filtered
    if (parent.hasAttribute(FILTERED_ATTR)) return true;

    // Skip certain tag types
    let el = parent;
    while (el) {
      if (SKIP_TAGS.has(el.tagName)) return true;
      // Skip contenteditable elements
      if (el.isContentEditable) return true;
      // Skip our own filter wrappers
      if (el.hasAttribute(FILTERED_ATTR)) return true;
      el = el.parentElement;
    }

    return false;
  }

  /**
   * Generate censored text (asterisks)
   */
  function censorText(matched) {
    if (matched.length <= 1) return '*';
    return matched[0] + '*'.repeat(matched.length - 2) + matched[matched.length - 1];
  }

  /**
   * Get a random emoji replacement
   */
  function randomEmoji() {
    return EMOJI_SET[Math.floor(Math.random() * EMOJI_SET.length)];
  }

  /**
   * Apply filter to a text node based on matches
   */
  function filterTextNode(textNode, matches) {
    if (matches.length === 0 || !textNode.parentNode) return 0;

    const text = textNode.textContent;
    const fragment = document.createDocumentFragment();
    let lastIndex = 0;
    let count = 0;

    for (const match of matches) {
      // Add text before the match
      if (match.start > lastIndex) {
        fragment.appendChild(document.createTextNode(text.substring(lastIndex, match.start)));
      }

      const matched = text.substring(match.start, match.end);
      let replacement;

      switch (filterMode) {
        case 'blur': {
          const span = document.createElement('span');
          span.className = BLUR_CLASS;
          span.setAttribute(FILTERED_ATTR, 'true');
          span.textContent = matched;
          span.title = 'Filtered content (click to reveal)';
          span.addEventListener('click', function handler() {
            this.classList.remove(BLUR_CLASS);
            this.removeEventListener('click', handler);
          }, { once: true });
          replacement = span;
          break;
        }
        case 'censor': {
          const span = document.createElement('span');
          span.setAttribute(FILTERED_ATTR, 'true');
          span.textContent = censorText(matched);
          replacement = span;
          break;
        }
        case 'replace': {
          const span = document.createElement('span');
          span.setAttribute(FILTERED_ATTR, 'true');
          span.textContent = match.substitute || '***';
          replacement = span;
          break;
        }
        case 'remove': {
          const span = document.createElement('span');
          span.className = HIDDEN_CLASS;
          span.setAttribute(FILTERED_ATTR, 'true');
          replacement = span;
          break;
        }
        case 'emoji': {
          const span = document.createElement('span');
          span.setAttribute(FILTERED_ATTR, 'true');
          span.textContent = randomEmoji();
          replacement = span;
          break;
        }
        default: {
          const span = document.createElement('span');
          span.setAttribute(FILTERED_ATTR, 'true');
          span.textContent = censorText(matched);
          replacement = span;
        }
      }

      fragment.appendChild(replacement);
      lastIndex = match.end;
      count++;
    }

    // Add remaining text after last match
    if (lastIndex < text.length) {
      fragment.appendChild(document.createTextNode(text.substring(lastIndex)));
    }

    // Replace the text node with the fragment
    textNode.parentNode.replaceChild(fragment, textNode);
    return count;
  }

  /**
   * Walk the DOM tree and filter text nodes
   */
  function walkAndFilter(root) {
    if (!enabled) return 0;

    const walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          if (shouldSkip(node)) return NodeFilter.FILTER_REJECT;
          if (!node.textContent || node.textContent.trim().length === 0) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    // Collect all text nodes first (modifying DOM during walking is unsafe)
    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) {
      textNodes.push(node);
    }

    let count = 0;
    for (const tn of textNodes) {
      // Re-check that node is still in DOM
      if (!tn.parentNode) continue;
      const matches = PF_Matcher.findMatches(tn.textContent);
      if (matches.length > 0) {
        count += filterTextNode(tn, matches);
      }
    }

    return count;
  }

  /**
   * Set up MutationObserver to handle dynamic content
   */
  function setupObserver() {
    if (observer) observer.disconnect();

    observer = new MutationObserver((mutations) => {
      if (isFiltering || !enabled) return;
      isFiltering = true;

      let count = 0;
      for (const mutation of mutations) {
        if (mutation.type === 'childList') {
          for (const added of mutation.addedNodes) {
            if (added.nodeType === Node.TEXT_NODE) {
              if (!shouldSkip(added)) {
                const matches = PF_Matcher.findMatches(added.textContent);
                if (matches.length > 0) {
                  count += filterTextNode(added, matches);
                }
              }
            } else if (added.nodeType === Node.ELEMENT_NODE) {
              if (!SKIP_TAGS.has(added.tagName) && !added.hasAttribute(FILTERED_ATTR)) {
                count += walkAndFilter(added);
              }
            }
          }
        } else if (mutation.type === 'characterData') {
          const tn = mutation.target;
          if (tn.nodeType === Node.TEXT_NODE && !shouldSkip(tn)) {
            const matches = PF_Matcher.findMatches(tn.textContent);
            if (matches.length > 0) {
              count += filterTextNode(tn, matches);
            }
          }
        }
      }

      if (count > 0) {
        totalFiltered += count;
        reportCount(count);
      }

      isFiltering = false;
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  /**
   * Report filtered count to background
   */
  function reportCount(count) {
    try {
      chrome.runtime.sendMessage({
        type: 'FILTER_COUNT',
        count: count,
        total: totalFiltered
      });
    } catch {
      // Extension context invalidated
    }
  }

  return {
    /**
     * Initialize and run the first pass
     */
    init(mode) {
      filterMode = mode || 'censor';
      enabled = true;
      totalFiltered = 0;

      if (!document.body) return;

      // Disconnect observer during initial scan
      if (observer) observer.disconnect();
      isFiltering = true;

      const count = walkAndFilter(document.body);
      totalFiltered = count;

      isFiltering = false;

      // Set up observer for dynamic content
      setupObserver();

      if (count > 0) {
        reportCount(count);
      }

      return count;
    },

    /**
     * Re-filter the entire page (e.g., after settings change)
     */
    refilter(mode) {
      // Remove all existing filter wrappers
      this.removeAllFilters();

      filterMode = mode || filterMode;
      totalFiltered = 0;

      if (!enabled || !document.body) return 0;

      if (observer) observer.disconnect();
      isFiltering = true;

      const count = walkAndFilter(document.body);
      totalFiltered = count;

      isFiltering = false;
      setupObserver();

      if (count > 0) {
        reportCount(count);
      }

      return count;
    },

    /**
     * Remove all filter wrappers, restoring original text
     */
    removeAllFilters() {
      const filtered = document.querySelectorAll(`[${FILTERED_ATTR}]`);
      for (const el of filtered) {
        const parent = el.parentNode;
        if (!parent) continue;

        // Replace the span with its text content
        const text = document.createTextNode(el.textContent);
        parent.replaceChild(text, el);
        // Normalize to merge adjacent text nodes
        parent.normalize();
      }
      totalFiltered = 0;
    },

    /**
     * Enable/disable filtering
     */
    setEnabled(on) {
      enabled = on;
      if (!on) {
        this.removeAllFilters();
        if (observer) observer.disconnect();
      } else {
        this.refilter();
      }
    },

    /**
     * Update filter mode
     */
    setMode(mode) {
      filterMode = mode;
    },

    /**
     * Get total filtered count
     */
    getCount() {
      return totalFiltered;
    },

    /**
     * Clean up
     */
    destroy() {
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      this.removeAllFilters();
      enabled = false;
    }
  };
})();

if (typeof globalThis !== 'undefined') {
  globalThis.PF_DOMWalker = PF_DOMWalker;
}
