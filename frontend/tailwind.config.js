/** @type {import('tailwindcss').Config} */

// Velnox design tokens.
// Warm "paper and ink" neutrals with one signal colour (the red of a camera's REC light).
const warm = {
  50: '#FAF8F3', 100: '#F2EEE5', 200: '#E5DFD2', 300: '#D2CABA', 400: '#A9A090',
  500: '#7C7464', 600: '#5E574A', 700: '#463F35', 800: '#2E2921', 900: '#1C1813', 950: '#120F0B'
};
const signal = {
  50: '#FDF2EC', 100: '#FCE6DB', 200: '#F8C9B4', 300: '#F2A283', 400: '#EC7550',
  500: '#E5461C', 600: '#C93812', 700: '#A8300F', 800: '#842712', 900: '#6B2213', 950: '#3A0E06'
};

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: '#17140F', 2: '#2A251D', 3: '#3D372D' },
        paper: { DEFAULT: '#FFFFFF', 2: '#F4F2EE' },
        card: '#FFFFFF',
        // Marketing site: the dark edit suite and the one 'approved' green.
        suite: { DEFAULT: '#100E0B', 2: '#1C1914', 3: '#2A261F' },
        go: { DEFAULT: '#1F8A5B', soft: '#DDF1E6' },
        line: { DEFAULT: '#E3DCCD', strong: '#D2CABA' },
        mute: '#6F6758',
        faint: '#A29A89',
        signal,
        // Legacy names kept so older screens pick up the new look.
        brand: {
          dark: '#17140F',
          darker: '#000000',
          light: '#E5461C',
          soft: '#F0EADF',
          tint: '#F8F4EC',
        },
        app: {
          bg: '#FFFFFF',
          surface: '#FFFFFF',
          border: '#E3DCCD',
          borderLight: '#EEE9DE',
          text: '#17140F',
          textSecondary: '#6F6758',
          textMuted: '#A29A89',
        },
        gray: warm,
        slate: warm,
        stone: warm,
        purple: signal,
        violet: signal,
        indigo: signal,
      },
      fontFamily: {
        sans: ['Geist', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['"Bricolage Grotesque"', 'Geist', 'system-ui', 'sans-serif'],
        mono: ['"Geist Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      borderRadius: {
        'xs': '3px',
        'sm': '4px',
        'DEFAULT': '6px',
        'md': '6px',
        'lg': '8px',
        'xl': '12px',
        '2xl': '16px',
      },
      boxShadow: {
        'subtle': '0 1px 0 rgba(23, 20, 15, 0.04)',
        'xs': '0 1px 0 rgba(23, 20, 15, 0.05)',
        'card': '0 1px 0 rgba(23, 20, 15, 0.04), 0 0 0 1px rgba(23, 20, 15, 0.02)',
        'modal': '0 24px 48px -12px rgba(23, 20, 15, 0.28), 0 0 0 1px rgba(23, 20, 15, 0.06)',
        'dropdown': '0 10px 24px -8px rgba(23, 20, 15, 0.22), 0 0 0 1px rgba(23, 20, 15, 0.06)',
        'press': 'inset 0 -2px 0 rgba(0, 0, 0, 0.25)',
      },
      letterSpacing: {
        eyebrow: '0.14em',
      },
    },
  },
  plugins: [],
}
