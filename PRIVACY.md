# Margo – Privacy policy

Last updated: 28 December 2026

Margo is an open-source browser extension made by [lucky-pirates](https://lucky-pirates.com). Its source code is public at https://github.com/lucky-pirates/margo.

## Short version

Margo has no servers of its own, no accounts and no analytics. The author receives no data from you. What you ask goes only to the AI provider that you choose and configure yourself.

## What Margo handles and where it goes

| Data | When | Where it goes |
| --- | --- | --- |
| Your questions, attached images, PDFs and text files | When you send a message | The AI provider you selected (e.g. OpenRouter, OpenAI, Anthropic, Venice.ai, Routstr, a local Ollama server or an API address you entered) |
| Text of the open web page or YouTube subtitles | Only when the page context ("This page" / "This video") is on, or when you click a panel button that uses it | The same AI provider, together with your question |
| Text of other open tabs | Only of the tabs you tick in the list of open tabs, when you send the question. The list itself (titles and addresses) stays in the panel | The same AI provider, together with your question |
| Text you select on a web page and a short part of the page around it | Only when you click an action in the menu under the selected text (a button can also add the whole page, if you turn that on) | The same AI provider |
| Recorded voice | Only while you dictate and only if you chose an AI provider for dictation (by default the browser's own speech recognition is used) | That provider (OpenAI or the custom API you entered) |
| Text to be read aloud | Only if you chose OpenRouter, Azure Speech, OpenAI or a custom API for reading aloud (by default the browser's own voices are used) | That provider |
| API keys | When you save them | Stored encrypted in your browser. Each key is sent only to its own provider. |

The AI providers process this data under their own privacy policies. Margo sends nothing to any other party.

## What is stored, and where

- **Settings, chat history and API keys** are stored in your browser's extension storage on your computer. API keys are encrypted (AES-GCM); with a password the encryption key is derived from it (PBKDF2) and never stored in readable form.
- **Audio of texts read aloud:** if you chose a paid voice, the audio is kept so that listening again or saving it is not paid twice. By default it stays with its chat, in your browser's storage on your computer (not encrypted) and in the history folder if you set one (encrypted if the folder is), and is deleted together with the chat. You can choose to keep it only until the browser is closed; then it never goes to the folder. An answer you save as MP3 is a normal file in your downloads.
- **Spending overview:** the price and number of answers and of texts read aloud per day and model are stored in the same place, for about 13 months, and are not synced. They contain no chat text. Clearing the chat history does not clear them; removing the extension does.
- **Settings sync (optional, on by default):** settings are copied through your browser account's extension sync (chrome.storage.sync), handled by your browser vendor. API keys, and the key of an encrypted history folder, are synced only when they are protected by a password, and only in encrypted form. The password is never synced.
- **History folder (optional):** if you choose a folder, every chat is saved there as a file so that you can sync it yourself (e.g. with OneDrive or Dropbox). You can have these files encrypted (AES-GCM) with the password of your API keys; this is off by default. The folder then also holds the key of the history, itself encrypted with your password. File names, sizes and times stay visible, and the copy of the history in your browser is not encrypted.
- **Saved answers (optional):** an answer you save as Markdown or PDF is a normal, unencrypted file on your computer, in the downloads or in a folder you choose. It can contain the title and address of the page, your question, the model and the price. Margo sends it nowhere.
- **Windows Hello / Touch ID (optional):** a passkey on your computer unlocks a locally stored, encrypted copy of the key. It never leaves your computer.

You can delete the history and the keys at any time in the settings, or by removing the extension.

## What Margo does not do

- No analytics, tracking, advertising or telemetry.
- No selling or sharing of data, and no use of data for purposes unrelated to the features you use.
- No reading of pages in the background: a page is read only when you ask with the page context turned on, pick its tab for a question, or click an action in the menu under selected text. To show that menu, a small script runs in web pages and notices when you select text; it sends nothing anywhere until you click. The menu can be turned off in the settings.

## Contact

Questions or problems: open an issue at https://github.com/lucky-pirates/margo/issues.
