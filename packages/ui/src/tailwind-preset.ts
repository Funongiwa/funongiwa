import type { Config } from 'tailwindcss';

const preset = {
  theme: {
    extend: {
      colors: {
        // Semantic tokens using RGB channels so Tailwind opacity modifiers (/15, /20, /95) work
        bg: 'rgb(var(--bg-rgb) / <alpha-value>)',
        surface: 'rgb(var(--surface-rgb) / <alpha-value>)',
        'surface-2': 'rgb(var(--surface-2-rgb) / <alpha-value>)',
        border: 'rgb(var(--border-rgb) / <alpha-value>)',
        text: 'rgb(var(--text-rgb) / <alpha-value>)',
        muted: 'rgb(var(--text-muted-rgb) / <alpha-value>)',
        primary: 'rgb(var(--primary-rgb) / <alpha-value>)',
        'on-primary': 'rgb(var(--on-primary-rgb) / <alpha-value>)',
        accent: 'rgb(var(--accent-rgb) / <alpha-value>)',
        'on-accent': 'rgb(var(--on-accent-rgb) / <alpha-value>)',
        highlight: 'rgb(var(--highlight-rgb) / <alpha-value>)',
        'on-highlight': 'rgb(var(--on-highlight-rgb) / <alpha-value>)',
        success: 'rgb(var(--success-rgb) / <alpha-value>)',
        'success-text': 'rgb(var(--success-text-rgb) / <alpha-value>)',
        warning: 'rgb(var(--warning-rgb) / <alpha-value>)',
        'warning-text': 'rgb(var(--warning-text-rgb) / <alpha-value>)',
        danger: 'rgb(var(--danger-rgb) / <alpha-value>)',
        'danger-text': 'rgb(var(--danger-text-rgb) / <alpha-value>)',
        focus: 'rgb(var(--focus-rgb) / <alpha-value>)',
        // Brand palette primitives from the FunOnGiwa logo sheet
        ink: '#0E1424',
        celadon: '#7ED6BE',
        coral: '#FF6A55',
        sun: '#FFD54A',
        cloud: '#FFFFFF',
        slate: '#5B6578',
      },
      fontFamily: {
        display: [
          'var(--font-display)',
          'Instrument Sans',
          'Pretendard',
          'system-ui',
          'sans-serif',
        ],
        sans: ['var(--font-sans)', 'Geist', 'Pretendard', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'IBM Plex Mono', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        sm: '8px',
        md: '12px',
        lg: '16px',
        xl: '24px',
        pill: '999px',
      },
      maxWidth: {
        content: '1200px',
      },
      zIndex: {
        base: '0',
        sticky: '10',
        dropdown: '20',
        overlay: '30',
        toast: '40',
        blocker: '50',
      },
    },
  },
} satisfies Partial<Config>;

export default preset;
