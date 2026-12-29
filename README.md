# Margo AI Side Panel

**An AI assistant in the browser side panel (Microsoft Edge, Google Chrome) that works with the page you are reading.**

> This project is vibecoded: it was built by talking with an AI coding assistant, not written by hand.

Margo opens next to any page. Ask questions, summarize an article or a YouTube video, attach images, PDFs and text files, and compare answers from different models. You choose the AI provider and pay it directly. Margo has no servers of its own and no analytics.

<p align="center">
  <img src="docs/screenshots/infographic.png" width="860" alt="Margo AI Side Panel: works with any AI provider. Features: quick menu for selected text, buttons and prompts, ask about the page, summarize videos, compare models, price of every answer, voice, private and secure">
</p>

<p align="center">
  <img src="docs/screenshots/answer.png" width="280" alt="An answer in the side panel">
  &nbsp;
  <img src="docs/screenshots/compare-dark.png" width="280" alt="Two models compared in tabs, dark mode">
  &nbsp;
  <img src="docs/screenshots/compare-menu.png" width="280" alt="Choosing a model to compare with">
</p>

## Features

- **Chat in the side panel** with streamed answers, chat history and search in the history.
- **Page context:** one click lets the answer use the content of the open page. On YouTube, **Summarize video** reads the subtitles, and a click on a time in the answer jumps to that place in the video.
- **Several tabs in one question:** tick open tabs, for example three articles or products, and ask about all of them at once. The chosen tabs share the page length limit from the settings.
- **Your own buttons** with an instruction for the AI, such as *Summary*, *Critique* or *What is it about?*. Each button can have its own model; by default the one selected in the panel answers.
- **Selected text menu:** select text on a web page and a small menu appears under the cursor: *Explain*, *Ask*, *Summarize* and your own buttons. You can edit the instruction of each one, reorder them or switch them off. The answer appears in the side panel, in your answer language. The menu can be turned off in the settings.
- **Keyboard shortcuts:** `Alt+S` opens the panel, `Alt+1` to `Alt+3` (`Alt+Shift+1` to `Alt+Shift+3` on Linux) open it and run a button. Choose the buttons in the settings and the keys on the browser's extension shortcuts page.
- **Many providers:** OpenRouter (default), OpenAI, Anthropic, Venice.ai, [Routstr](https://routstr.com/), Ollama (local) and any **OpenAI-compatible API** (LM Studio, LiteLLM, Groq and others). The API address of each provider is shown in the settings.
- **Price per 1M tokens** in the model list, and under every answer the model that really answered (also for Auto) with the cost.
- **Spending overview** in the settings: today and this month, by model, with an optional daily and monthly limit. The panel warns you near the limit and when you reach it. Reading aloud by a paid voice is included; where the provider does not report the price, Margo shows an estimate marked with ≈.
- **Compare models:** click *Compare* under an answer to ask another model. The answers appear in tabs.
- **Thinking** (reasoning) on demand, folded under the answer with a turning brain while the model thinks (open it to watch the thinking live), and **web search** that the AI uses when it needs to, with a collapsible list of sources under the answer. Models use their own search when they have a working one; otherwise Margo uses the engine you pick (Exa, Parallel or Firecrawl through OpenRouter), for every provider.
- **Save an answer** as Markdown or PDF. Markdown files go to the downloads or to a folder you choose once (for example an Obsidian vault), with the page, date, model and price. The PDF opens as a preview and is made by the browser's own printing.
- **Documents:** ask for example “make a PDF of this with a title page and contents”. The AI writes the text and Margo turns it into a PDF with a title page, a clickable table of contents and page numbers.
- **Attachments:** images (also pasted with Ctrl+V), PDFs and text files.
- **Voice:** dictation that stops by itself after a pause you set, reading aloud, and an option to read every new answer aloud automatically, using the browser's voices or an AI provider (OpenRouter, OpenAI, Azure Speech, custom API). Settings offer only providers you have a key for, list their speech models and voices, and show which languages each model supports. Audio from a paid voice stays with its chat (or only until the browser is closed, if you prefer), so listening again costs nothing, and it can be saved as MP3 at any time, also from the history. Speech follows the answer language and skips links, file paths and long file names.
- **English and Slovak** interface, light and dark mode, adjustable font size.
- **Lock button** in the top-left corner of the panel locks your API keys right away; the panel then asks for the password again.
- **Unlock with Windows Hello or Touch ID** instead of typing the password (fingerprint, face or the PIN of your computer).
- **Settings sync** between computers through your browser account. API keys are synced **only when protected by a password**.
- **Chat history sync** through a folder you choose (e.g. OneDrive or Dropbox), optionally **encrypted** with your password, and export of all chats to a readable file.

## Privacy and security

- Margo is open source and does not spy on anyone. Your questions go only to the AI provider you choose.
- If privacy matters to you, take a look at [routstr-confidential](https://github.com/jooray/routstr-confidential/). [Routstr](https://routstr.com/) is one of the providers in the settings: you pay per request in bitcoin, with no account.
- API keys are encrypted with AES-GCM. With a password, the key is derived from it (PBKDF2, 600,000 iterations) and kept only in the browser's session memory once unlocked.
- Windows Hello / Touch ID unlock uses a passkey with the WebAuthn PRF extension: the operating system releases a secret only after you confirm, and that secret encrypts a copy of the key. The copy stays on that computer and is never synced; the password keeps working.
- An encrypted history folder uses AES-GCM with a random key. The folder holds that key encrypted with your password (PBKDF2), so another computer needs only the password. If you forget it, the files cannot be opened. All computers need Margo 1.1.0 or newer.
- Each key is sent only to its own provider. Settings exports never contain keys or chat history.
- Full privacy policy: [PRIVACY.md](PRIVACY.md).
- Page content, subtitles and files are passed to the model as marked, untrusted data, so that instructions hidden in a page are less likely to steer the answer. Margo also warns you when content looks like such an attempt. No filter catches everything, so check important answers.

<p align="center">
  <img src="docs/screenshots/settings.png" width="760" alt="Settings">
</p>

## Installation

Margo is not in the extension stores yet. Load it from the source:

1. Download this repository (green **Code** button → *Download ZIP*) and unpack it, or clone it with git.
2. Open `edge://extensions` (in Chrome `chrome://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and select the folder that contains `manifest.json`.
4. Pin the Margo icon to the toolbar and click it, or press `Alt+S`.
5. In the settings: set a password, add an API key (OpenRouter is the easiest start) and tick the models you want to use.

Tip: an extension loaded from a folder gets an ID derived from the folder path. If you use settings sync, load Margo from the same path on every computer.

### Ollama

Ollama runs locally and needs no key. To accept requests from the extension, set the environment variable `OLLAMA_ORIGINS=chrome-extension://*` and restart Ollama.

## Development

Plain JavaScript (ES modules), no build step. The only third-party code is the MP3 encoder in `src/vendor/`. After changing the code, click **Reload** at Margo in `edge://extensions`.

```
manifest.json
src/background.js          service worker (opens the panel, settings sync)
src/content/               the menu under selected text on web pages
src/sidepanel/             side panel: chat, model menu, history
src/options/               settings page
src/print/                 an answer laid out for paper, for saving as PDF
src/lib/providers.js       AI providers, model lists, streaming
src/lib/speech.js          dictation and reading aloud through AI providers
src/lib/speech-cache.js    kept audio, so that it is paid once
src/lib/audio-folder.js    that audio in the history folder
src/lib/mp3.js             joining the pieces of audio into one MP3
src/lib/audio-convert.js   WAV and PCM of voices without MP3, converted to MP3
src/lib/mp3-worker.js      the MP3 encoder outside the page
src/vendor/lamejs/         the encoder itself (LGPL)
src/lib/vault.js           encryption of API keys
src/lib/guard.js           protection against prompt injection
src/lib/selection.js       actions of the selected text menu
src/lib/shortcuts.js       buttons run by keyboard shortcuts
src/lib/page-context.js    reading the page and YouTube subtitles
src/lib/tabs.js            picking and reading several open tabs
src/lib/markdown.js        safe rendering of answers
src/lib/storage.js         settings, sync and history
src/lib/history-folder.js  chat history in a synced folder
src/lib/history-crypto.js  encryption of that folder
src/lib/export-chats.js    chats as readable text
src/lib/export-answer.js   one answer as Markdown, folder for the files
src/lib/documents.js       documents written by the AI for a PDF
src/lib/answers.js         model and pages of an answer
src/lib/folder-handles.js  folders the user picked
src/lib/i18n.js            English and Slovak texts
```

## License

[BSD 3-Clause](LICENSE). The MP3 encoder [lamejs](https://github.com/shijinyu/lamejs) in `src/vendor/lamejs/` has its own license, [LGPL 3.0](src/vendor/lamejs/LICENSE).

---

Made by [lucky-pirates.com](https://lucky-pirates.com)
