import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Hct, MaterialDynamicColors, SchemeTonalSpot, argbFromHex, hexFromArgb } from '@material/material-color-utilities';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const DEFAULT_SEED = '#3D5AFE';

export const SEED_PRESETS: Array<{ name: string; hex: string }> = [
  { name: '靛蓝', hex: '#3D5AFE' },
  { name: '紫罗兰', hex: '#7C4DFF' },
  { name: '青绿', hex: '#00897B' },
  { name: '湖蓝', hex: '#0288D1' },
  { name: '玫红', hex: '#E91E63' },
  { name: '琥珀', hex: '#F57C00' },
  { name: '森绿', hex: '#2E7D32' },
  { name: '珊瑚', hex: '#FF7043' },
];

const ROLES = [
  'primary',
  'onPrimary',
  'primaryContainer',
  'onPrimaryContainer',
  'inversePrimary',
  'secondary',
  'onSecondary',
  'secondaryContainer',
  'onSecondaryContainer',
  'tertiary',
  'onTertiary',
  'tertiaryContainer',
  'onTertiaryContainer',
  'error',
  'onError',
  'errorContainer',
  'onErrorContainer',
  'surface',
  'surfaceDim',
  'surfaceBright',
  'surfaceContainerLowest',
  'surfaceContainerLow',
  'surfaceContainer',
  'surfaceContainerHigh',
  'surfaceContainerHighest',
  'onSurface',
  'onSurfaceVariant',
  'outline',
  'outlineVariant',
  'inverseSurface',
  'inverseOnSurface',
  'shadow',
  'scrim',
  'surfaceTint',
  'background',
  'onBackground',
] as const;

const kebab = (value: string) => value.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`);

const STORAGE_KEY = 'archipelago.theme';

interface ThemeState {
  mode: ThemeMode;
  seed: string;
}

interface ThemeContextValue extends ThemeState {
  resolved: ResolvedTheme;
  setMode: (mode: ThemeMode) => void;
  setSeed: (seed: string) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readState(): ThemeState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ThemeState>;
      return {
        mode: parsed.mode === 'light' || parsed.mode === 'dark' || parsed.mode === 'system' ? parsed.mode : 'system',
        seed: typeof parsed.seed === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.seed) ? parsed.seed : DEFAULT_SEED,
      };
    }
  } catch {
    /* ignore */
  }
  return { mode: 'system', seed: DEFAULT_SEED };
}

function applyTheme(seed: string, resolved: ResolvedTheme): void {
  const root = document.documentElement;
  // 说明：SchemeExpressive 按规范会把 primary 偏转到源色 +240°，会让种子色与界面主色不一致；
  // 因此采用同属 M3 动态配色的 SchemeTonalSpot，让用户选择的种子色直接体现在主色上，
  // Expressive 风格由圆角、形状与运动曲线承载。
  const scheme = new SchemeTonalSpot(Hct.fromInt(argbFromHex(seed)), resolved === 'dark', 0);
  const colors = new MaterialDynamicColors() as unknown as Record<string, (() => { getArgb: (s: unknown) => number } | undefined) | undefined>;
  for (const role of ROLES) {
    const factory = colors[role];
    if (typeof factory !== 'function') continue;
    const color = factory.call(colors);
    if (!color) continue;
    root.style.setProperty(`--md-sys-color-${kebab(role)}`, hexFromArgb(color.getArgb(scheme)));
  }
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ThemeState>(() => readState());
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches,
  );

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, []);

  const resolved: ResolvedTheme = state.mode === 'system' ? (systemDark ? 'dark' : 'light') : state.mode;

  useEffect(() => {
    applyTheme(state.seed, resolved);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* ignore */
    }
  }, [state, resolved]);

  const setMode = useCallback((mode: ThemeMode) => setState((prev) => ({ ...prev, mode })), []);
  const setSeed = useCallback((seed: string) => setState((prev) => ({ ...prev, seed })), []);

  const value = useMemo<ThemeContextValue>(() => ({ ...state, resolved, setMode, setSeed }), [state, resolved, setMode, setSeed]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme 必须在 ThemeProvider 内使用');
  return context;
}
