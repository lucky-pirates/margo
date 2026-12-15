// Small DOM helpers shared by the side panel and the settings page.

export const $ = (id) => document.getElementById(id);

/** Today's date as YYYY-MM-DD (for file names). */
export const today = () => new Date().toISOString().slice(0, 10);

/** Saves text as a file through the browser's downloads. */
export function downloadText(text, name, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
