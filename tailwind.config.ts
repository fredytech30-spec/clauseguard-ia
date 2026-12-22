import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        alabaster: '#FAFAF9',
        surface: '#FFFFFF',
        stonebg: '#F4F3EF',
        obsidian: '#0F172A',
        'obsidian-hover': '#1E293B',
        'ink-secondary': '#334155',
        'ink-muted': '#475569',
        'ink-subtle': '#57534E',
        hairline: '#E7E5E4',
        'hairline-strong': '#D6D3D1',
        'border-muted': '#CBD5E1',
        critical: '#B91C1C',
        'critical-text': '#B91C1C',
        'critical-strong': '#991B1B',
        'critical-bg': '#FEF2F2',
        'critical-surface': '#FEF2F2',
        'critical-surface-hover': '#FEE2E2',
        'critical-border': '#FECACA',
        caution: '#B45309',
        'caution-strong': '#92400E',
        'caution-bg': '#FFFBEB',
        'caution-surface': '#FFFBEB',
        'caution-border': '#FDE68A',
        safe: '#15803D',
        'safe-strong': '#14532D',
        'safe-accent': '#166534',
        'safe-bg': '#F0FDF4',
        'safe-surface': '#F0FDF4',
        'safe-border': '#BBF7D0',
        'safe-border-strong': '#86EFAC',
        info: '#1D4ED8',
        'info-surface': '#EFF6FF',
        'info-border': '#BFDBFE',
      },
      fontFamily: {
        serif: ['Georgia', 'Times New Roman', 'serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
