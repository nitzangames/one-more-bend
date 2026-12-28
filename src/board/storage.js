// localStorage, which may be missing or full or forbidden: then the game simply forgets.
export function loadText(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function saveText(key, text) {
  try {
    window.localStorage.setItem(key, text);
  } catch {
    // nothing to do about it
  }
}
