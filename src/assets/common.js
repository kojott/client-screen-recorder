const $ = id => document.getElementById(id);
const DATA = JSON.parse($('page-data').textContent);
const t = (key, vars = {}) => Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, v), DATA.texts[key] || key);

for (const el of document.querySelectorAll('time[datetime]')) {
  const date = new Date(el.dateTime);
  if (!isNaN(date)) el.textContent = date.toLocaleString(DATA.lang, { dateStyle: 'long', timeStyle: 'short' });
}

/** Copies text; true when it worked. The clipboard needs https, the older way does not. */
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* try the older way */ }
  const area = document.createElement('textarea');
  area.value = text; area.readOnly = true; area.style.position = 'fixed'; area.style.opacity = '0';
  document.body.append(area); area.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* stays false */ }
  area.remove();
  return ok;
}
