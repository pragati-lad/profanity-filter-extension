/**
 * Profanity Filter - Claude API Wrapper
 * Used by popup to send requests through background service worker.
 */

const PF_ClaudeAPI = {
  /**
   * Send a request to Claude via the background service worker
   * @param {string} apiKey - Claude API key
   * @param {Object} options - Request options
   * @param {string} options.system - System prompt
   * @param {Array} options.messages - Message array [{role, content}]
   * @param {number} [options.max_tokens=1024] - Max response tokens
   * @param {string} [options.model] - Model to use
   * @returns {Promise<Object>} Claude API response
   */
  async send(apiKey, { system, messages, max_tokens = 1024, model }) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({
        type: 'CLAUDE_API',
        apiKey,
        payload: { system, messages, max_tokens, model }
      }, (resp) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!resp || !resp.ok) {
          reject(new Error(resp?.error || 'Unknown API error'));
          return;
        }
        resolve(resp.data);
      });
    });
  },

  /**
   * Extract text content from a Claude API response
   */
  extractText(response) {
    if (!response?.content?.length) return '';
    return response.content
      .filter(block => block.type === 'text')
      .map(block => block.text)
      .join('\n');
  },

  /**
   * Parse JSON from Claude's response text, handling common wrapping
   */
  parseJSON(text) {
    // Try direct parse
    try {
      return JSON.parse(text);
    } catch { /* continue */ }

    // Try extracting from markdown code block
    const codeBlockMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (codeBlockMatch) {
      try {
        return JSON.parse(codeBlockMatch[1].trim());
      } catch { /* continue */ }
    }

    // Try finding JSON array or object in the text
    const jsonMatch = text.match(/(\[[\s\S]*\]|\{[\s\S]*\})/);
    if (jsonMatch) {
      try {
        return JSON.parse(jsonMatch[1]);
      } catch { /* continue */ }
    }

    throw new Error('Could not parse JSON from response');
  },

  // ─── Pre-built prompts for AI features ───

  prompts: {
    generateWordList: {
      system: `You are a profanity filter assistant. Generate a JSON array of profanity/offensive words related to the given topic or context. Each item must have these fields:
- word (string): the profanity word in lowercase
- severity (number 1-3): 1=mild, 2=moderate, 3=severe
- variants (string array): leet speak, misspellings, and evasion variants
- substitute (string): a clean, family-friendly replacement word

Return ONLY valid JSON array, no other text, no markdown formatting.`,
      userTemplate: (topic) => `Generate 10-15 profanity/offensive words commonly used in the context of: "${topic}"`
    },

    suggestVariants: {
      system: `You are a profanity filter assistant helping to catch filter evasion. Given a profanity word, generate common evasion variants including:
- Leet speak (letters replaced with numbers/symbols)
- Spacing evasion (dots, dashes, spaces between letters)
- Common misspellings and phonetic variants
- Character substitution patterns

Return ONLY a JSON array of variant strings, no other text.`,
      userTemplate: (word) => `Generate filter-evasion variants for the profanity word: "${word}"`
    },

    suggestSubstitutes: {
      system: `You are a profanity filter assistant. Given a profanity word, suggest 8-10 creative, funny, family-friendly replacement words that could be used in its place. Be creative and humorous while keeping suggestions appropriate for all ages.

Return ONLY a JSON array of substitute strings, no other text.`,
      userTemplate: (word) => `Suggest creative clean substitute words for: "${word}"`
    },

    contextCheck: {
      system: `You are a profanity filter assistant. Analyze the given text and identify any words that could be considered profane or offensive. For each word, determine whether it is used offensively or innocuously based on context.

Return JSON with this exact structure:
{
  "offensive": [{"word": "...", "reason": "..."}],
  "safe": [{"word": "...", "reason": "..."}]
}

Only include words that have potential to be profane. If no such words are found, return empty arrays.`,
      userTemplate: (text) => `Analyze this text for profanity context:\n\n${text}`
    }
  }
};

if (typeof globalThis !== 'undefined') {
  globalThis.PF_ClaudeAPI = PF_ClaudeAPI;
}
