const key = (userId) => `theme:${userId}`;

export function applyTheme(userId, unlocked) {
  let saved = null;
  try { saved = localStorage.getItem(key(userId)); } catch { /* storage diblokir */ }
  document.documentElement.dataset.theme = unlocked && saved === 'light' ? 'light' : 'dark';
}

export function toggleTheme(userId) {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  try { localStorage.setItem(key(userId), next); } catch { /* storage diblokir */ }
  document.documentElement.dataset.theme = next;
}