import { useEffect, useState } from 'react';

type Listener = () => void;
const listeners = new Set<Listener>();

function read(key: string, fallback: boolean): boolean {
  const v = localStorage.getItem(key);
  return v === null ? fallback : v === '1';
}

export const prefs = {
  get muted() {
    return read('mk-muted', false);
  },
  set muted(v: boolean) {
    localStorage.setItem('mk-muted', v ? '1' : '0');
    listeners.forEach((l) => l());
  },
  get dark() {
    return document.documentElement.classList.contains('dark');
  },
  set dark(v: boolean) {
    document.documentElement.classList.toggle('dark', v);
    localStorage.setItem('mk-theme', v ? 'dark' : 'light');
    listeners.forEach((l) => l());
  },
};

export function usePrefs() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return prefs;
}
