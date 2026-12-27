// Keyboard shortcuts that run a panel button. The keys belong to the browser (commands in manifest.json,
// changed on its extension shortcuts page); settings.shortcutButtons says which button each one runs.

export const SLOTS = 3; // commands run-button-1 … run-button-3
export const YOUTUBE = 'youtube'; // the "Summarize video" button, which is not in settings.buttons

const commandName = (slot) => `run-button-${slot + 1}`;

/** Position of the shortcut that sent the command (0 = the first), or -1 for other commands. */
export function commandSlot(command) {
  return Array.from({ length: SLOTS }, (_, slot) => commandName(slot)).indexOf(command);
}

/** What the shortcut runs when nothing is chosen for it: the button at the same position in the panel. */
export function defaultButton(settings, slot) {
  return settings.buttons.filter((b) => b.visible !== false)[slot] || null;
}

/** Id of the button chosen for the shortcut; null when none is chosen or it no longer exists. */
export function chosenButton(settings, slot) {
  const id = settings.shortcutButtons?.[slot];
  return id === YOUTUBE || settings.buttons.some((b) => b.id === id) ? id : null;
}

/** Id of the button the shortcut runs, or null. */
export function shortcutButton(settings, slot) {
  return chosenButton(settings, slot) ?? defaultButton(settings, slot)?.id ?? null;
}

/** The keys as the browser writes them, e.g. "Alt+1"; empty when not set. */
export async function shortcutKeys() {
  const commands = await chrome.commands.getAll();
  const key = (name) => commands.find((c) => c.name === name)?.shortcut || '';
  return { open: key('_execute_action'), buttons: Array.from({ length: SLOTS }, (_, slot) => key(commandName(slot))) };
}
