/**
 * Profanity Filter - Smart Matching Engine
 * Builds regex patterns that detect leet speak, spacing evasion, and mixed case.
 */

const PF_Matcher = (() => {
  // Map<string, {regex: RegExp, severity: number, substitute: string|null, word: string}>
  let compiledPatterns = new Map();
  let allowlist = new Set();
  let allowlistRegexes = [];
  let strengthThreshold = 2;

  /**
   * Escape a string for use in regex
   */
  function escRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * Build a character class matching a letter and its leet variants
   */
  function charClass(ch) {
    const lower = ch.toLowerCase();
    const leet = PF_CONSTANTS.LEET_MAP[lower];
    if (!leet || leet.length === 0) {
      // No leet variants, just match the literal character (case-insensitive via flag)
      return escRegex(ch);
    }
    // Build alternation: (a|@|4|^) — use alternation for multi-char variants
    const singleChars = [escRegex(lower)];
    const multiChars = [];

    for (const v of leet) {
      if (v.length === 1) {
        singleChars.push(escRegex(v));
      } else {
        multiChars.push(escRegex(v));
      }
    }

    // Build character class for single chars + alternation for multi-char
    let pattern = '';
    if (singleChars.length > 0 && multiChars.length > 0) {
      pattern = `(?:[${singleChars.join('')}]|${multiChars.join('|')})`;
    } else if (multiChars.length > 0) {
      pattern = `(?:${multiChars.join('|')})`;
    } else {
      pattern = `[${singleChars.join('')}]`;
    }
    return pattern;
  }

  /**
   * Build a regex pattern for a profanity word that handles:
   * - Leet speak substitutions
   * - Spacing/separator evasion (s.h.i.t, s h i t)
   * - Repeated characters (shiiit, fuuuck)
   */
  function buildWordRegex(word) {
    const sep = PF_CONSTANTS.SEPARATOR_PATTERN;
    const chars = word.toLowerCase().split('');

    const parts = chars.map((ch, i) => {
      if (ch === ' ') {
        // For multi-word profanity, match flexible whitespace
        return '\\s+';
      }
      const cc = charClass(ch);
      // Allow character repetition (e.g., shiiiit)
      const repeated = `${cc}+`;
      // Add separator pattern between chars (but not after last)
      if (i < chars.length - 1 && chars[i + 1] !== ' ') {
        return `${repeated}${sep}`;
      }
      return repeated;
    });

    const pattern = parts.join('');

    // Use word boundary-like pattern. Real \b doesn't work well with special chars.
    // Use lookbehind/lookahead for non-word chars or start/end of string.
    const boundedPattern = `(?:^|(?<=[^a-zA-Z0-9]))${pattern}(?=$|[^a-zA-Z0-9])`;

    try {
      return new RegExp(boundedPattern, 'gi');
    } catch {
      // Fallback: simpler pattern without lookbehind
      return new RegExp(`\\b${pattern}\\b`, 'gi');
    }
  }

  /**
   * Build allowlist regexes for false-positive prevention
   */
  function buildAllowlistRegexes(words) {
    allowlist = new Set(words.map(w => w.toLowerCase()));
    allowlistRegexes = words.map(w => {
      try {
        return new RegExp(`\\b${escRegex(w)}\\b`, 'gi');
      } catch {
        return null;
      }
    }).filter(Boolean);
  }

  /**
   * Check if a match is actually part of an allowlisted word
   */
  function isAllowlisted(text, matchStart, matchEnd) {
    const textLower = text.toLowerCase();
    // Check if any allowlisted word contains/overlaps with the match
    for (const re of allowlistRegexes) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(textLower)) !== null) {
        const aStart = m.index;
        const aEnd = aStart + m[0].length;
        // If the allowlisted word overlaps with our match, skip it
        if (aStart <= matchStart && aEnd >= matchEnd) {
          return true;
        }
        // Also check partial overlap
        if (aStart < matchEnd && aEnd > matchStart) {
          return true;
        }
      }
    }

    // Additionally, check if the matched text itself is an allowlisted word
    const surrounding = textLower.substring(
      Math.max(0, matchStart - 10),
      Math.min(textLower.length, matchEnd + 10)
    );
    for (const word of allowlist) {
      if (surrounding.includes(word)) {
        // Check if the allowlisted word actually overlaps with our match position
        const idx = surrounding.indexOf(word);
        const offset = Math.max(0, matchStart - 10);
        const wordStart = offset + idx;
        const wordEnd = wordStart + word.length;
        if (wordStart <= matchStart && wordEnd >= matchEnd) {
          return true;
        }
      }
    }

    return false;
  }

  return {
    /**
     * Compile word lists into regex patterns
     * @param {Array} wordLists - Array of word list arrays [{word, severity, variants, substitute}]
     * @param {Array} allowlistWords - Words to never filter
     * @param {number} strength - Minimum severity to filter (1=all, 2=moderate+, 3=severe only)
     */
    compile(wordLists, allowlistWords, strength) {
      compiledPatterns.clear();
      strengthThreshold = strength;
      buildAllowlistRegexes(allowlistWords);

      for (const list of wordLists) {
        for (const entry of list) {
          if (entry.severity < strengthThreshold) continue;

          const key = entry.word.toLowerCase();
          if (compiledPatterns.has(key)) continue;

          const regex = buildWordRegex(entry.word);
          compiledPatterns.set(key, {
            regex,
            severity: entry.severity,
            substitute: entry.substitute || null,
            word: entry.word
          });

          // Also compile explicit variants that may not be caught by leet mapping
          if (entry.variants) {
            for (const variant of entry.variants) {
              if (variant.length <= 2) continue; // skip very short abbreviations to avoid false positives
              const vKey = variant.toLowerCase();
              if (compiledPatterns.has(vKey)) continue;
              const vRegex = buildWordRegex(variant);
              compiledPatterns.set(vKey, {
                regex: vRegex,
                severity: entry.severity,
                substitute: entry.substitute || null,
                word: entry.word
              });
            }
          }
        }
      }
    },

    /**
     * Find all profanity matches in a text string
     * @param {string} text - Text to scan
     * @returns {Array<{start, end, word, severity, substitute, matched}>}
     */
    findMatches(text) {
      if (!text || text.trim().length === 0) return [];

      const matches = [];
      const usedRanges = []; // Prevent overlapping matches

      for (const [, entry] of compiledPatterns) {
        entry.regex.lastIndex = 0;
        let m;
        while ((m = entry.regex.exec(text)) !== null) {
          const start = m.index;
          const end = start + m[0].length;

          // Skip if overlaps with existing match
          const overlaps = usedRanges.some(r => start < r.end && end > r.start);
          if (overlaps) continue;

          // Check allowlist
          if (isAllowlisted(text, start, end)) continue;

          matches.push({
            start,
            end,
            word: entry.word,
            severity: entry.severity,
            substitute: entry.substitute,
            matched: m[0]
          });
          usedRanges.push({ start, end });
        }
      }

      // Sort by position
      matches.sort((a, b) => a.start - b.start);
      return matches;
    },

    /**
     * Quick check: does text contain any profanity?
     */
    containsProfanity(text) {
      if (!text || text.trim().length === 0) return false;
      for (const [, entry] of compiledPatterns) {
        entry.regex.lastIndex = 0;
        const m = entry.regex.exec(text);
        if (m && !isAllowlisted(text, m.index, m.index + m[0].length)) {
          return true;
        }
      }
      return false;
    },

    /**
     * Get compiled pattern count
     */
    getPatternCount() {
      return compiledPatterns.size;
    },

    /**
     * Update strength threshold without full recompile
     */
    setStrength(strength) {
      strengthThreshold = strength;
    }
  };
})();

if (typeof globalThis !== 'undefined') {
  globalThis.PF_Matcher = PF_Matcher;
}
