// Sets the app colour before the first paint, so "Ink on paper" never flashes dark.
// A file, not an inline script: the desktop app's CSP allows only script-src 'self'.
'use strict';
try {
  const c = JSON.parse(localStorage.getItem('lectio.settings') || '{}').chrome;
  if (c === 'ink' || c === 'black') document.documentElement.dataset.chrome = c;
} catch {}
