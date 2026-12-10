'use client';
import { useEffect, useState } from 'react';
import { Segmented } from '@/components/ui/segmented';

type Theme = 'light' | 'dark' | 'system';
const LABELS: [Theme, string][] = [['light', '☀ Clair'], ['dark', '☾ Sombre'], ['system', 'Système']];

/** Light / dark mode switch, remembered on this device for a year (cookie read by the root layout, so no flash). */
export function ThemeSwitch() {
  const [theme, setTheme] = useState<Theme>('system');
  useEffect(() => {
    const v = document.documentElement.dataset.theme;
    setTheme(v === 'light' || v === 'dark' ? v : 'system');
  }, []);
  function choose(v: Theme) {
    setTheme(v);
    if (v === 'system') {
      delete document.documentElement.dataset.theme;
      document.cookie = 'theme=; path=/; max-age=0; samesite=lax';
    } else {
      document.documentElement.dataset.theme = v;
      document.cookie = `theme=${v}; path=/; max-age=31536000; samesite=lax`;
    }
  }
  return <Segmented label="Apparence" items={LABELS.map(([k, l]) => ({ key: k, label: l, active: theme === k, onClick: () => choose(k) }))} />;
}
