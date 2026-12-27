// How the app looks. The colours of each one are in index.css.
export const LOOKS = [['white', 'White', '#ffffff'], ['sunset', 'Sunset', 'linear-gradient(180deg, #4a1c52, #d9512c, #ffc07a)'], ['dark', 'Dark', '#0f1715']];
const DEFAULT = 'dark';

// Private browsing can refuse storage. The look then lasts until the page is closed.
export function savedLook() {
  try {
    const saved = localStorage.getItem('look');
    return LOOKS.some(([look]) => look === saved) ? saved : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

export function showLook(look, save = false) {
  document.documentElement.dataset.look = look;
  if (!save) return;
  try {
    localStorage.setItem('look', look);
  } catch {
    // nothing to do: the choice still applies to this page
  }
}
