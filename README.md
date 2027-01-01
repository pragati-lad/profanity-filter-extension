<img src="preview.png" alt="shuuu! - Profanity Filter Extension" width="100%">

## Usage

- Click the extension icon to open the popup with 5 tabs:
  - **Shield** — Pick filter mode (blur, censor, replace, remove, emoji) and strength level.
  - **Words** — Add custom words to block or allowlist words that shouldn't be filtered.
  - **Sites** — Enable or disable filtering per website.
  - **AI** — Generate word lists, get variant suggestions and creative substitutes using Claude.
  - **Settings** — Set languages, PIN lock, API key, import/export data.
- **Right-click** any selected text to add it to the filter or allowlist.
- **Ctrl+Shift+F** to toggle filtering on/off from any page.

## Project Structure

```
├── manifest.json              # Extension config (Manifest V3)
├── background/
│   └── service-worker.js      # Message routing, badge, context menu, API proxy
├── content/
│   ├── matcher.js             # Smart regex engine (leetspeak, spacing evasion)
│   ├── dom-walker.js          # DOM traversal + MutationObserver
│   ├── content.js             # Entry point, loads settings and wires everything
│   └── content.css            # Blur/hidden styles
├── popup/
│   ├── popup.html             # 5-tab settings UI
│   ├── popup.css              # Dark theme styling
│   └── popup.js               # All popup logic
├── lib/
│   ├── constants.js           # Leet map, defaults, severity definitions
│   ├── storage.js             # Chrome storage abstraction
│   └── claude-api.js          # Claude API wrapper
├── data/
│   ├── words-en.json          # English profanity (~100 words)
│   ├── words-hi.json          # Hindi / Hinglish
│   ├── words-ta.json          # Tamil
│   ├── words-te.json          # Telugu
│   ├── allowlist.json         # False-positive prevention (class, assassin, etc.)
│   └── packs/                 # Pre-made filter packs
│       ├── pack-family.json
│       ├── pack-office.json
│       └── pack-classroom.json
└── icons/                     # Extension icons (16, 32, 48, 128)
```

## AI Features (Optional)

Requires your own Claude API key. All non-AI features work fully offline.

| Feature | What it does |
|---|---|
| Generate Word List | AI creates profanity words for a topic or language |
| Variant Suggestions | AI suggests leetspeak and evasion spellings to catch |
| Creative Substitutes | AI suggests fun replacement words |
| Context Check | AI analyzes if a word is used offensively or innocently |

---

**shuuu!** — Less cuss, more hush.
