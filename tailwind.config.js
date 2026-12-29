// Colours come from CSS variables, which Tailwind cannot fade by itself: `border-dark-border/60`
// used to produce no colour at all. Mix with transparent only when a /NN modifier is used, so
// plain colours keep working in browsers without color-mix().
const cssVar = (name, fallback) => ({ opacityValue }) =>
  opacityValue === undefined || String(opacityValue).startsWith('var(')
    ? `var(${name}, ${fallback})`
    : `color-mix(in srgb, var(${name}, ${fallback}) calc(${opacityValue} * 100%), transparent)`;

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './client/index.html',
    './client/src/**/*.{js,jsx,ts,tsx}',
    './index.html',
    './src/**/*.{js,jsx,ts,tsx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Bricolage Grotesque"', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        primary: {
          DEFAULT: cssVar('--color-primary', '#50638F'),
          hover: cssVar('--color-primary-hover', '#42537A'),
          light: cssVar('--color-secondary', '#DCD5F7'),
        },
        secondary: {
          DEFAULT: cssVar('--color-secondary', '#DCD5F7'),
          soft: cssVar('--color-secondary-soft', '#EBE7FA'),
        },
        // Light Palette (Default: Cloud #F1F0F6 and White #FFFFFF)
        'light-bg': cssVar('--color-bg-light', '#F1F0F6'),
        'light-surface': cssVar('--color-surface-light', '#FFFFFF'),
        'light-received': cssVar('--color-received-light', '#EEEEF3'),
        'light-main': cssVar('--color-main-light', '#292B35'),
        'light-muted': cssVar('--color-muted-light', '#858795'),
        'light-border': cssVar('--color-border-light', '#E5E3ED'),
        // Dark Palette
        'dark-bg': cssVar('--color-bg-dark', '#1C2033'),
        'dark-sidebar': cssVar('--color-sidebar-dark', '#232840'),
        'dark-surface': cssVar('--color-surface-dark', '#2A3047'),
        'dark-received': cssVar('--color-received-dark', '#343D56'),
        'dark-sent': cssVar('--color-primary', '#50638F'),
        'dark-main': cssVar('--color-main-dark', '#EEF0F8'),
        'dark-muted': cssVar('--color-muted-dark', '#9EA5BF'),
        'dark-border': cssVar('--color-border-dark', '#3A4260'),
      },
      boxShadow: {
        'soft-sm': '0 1px 3px rgba(0, 0, 0, 0.05)',
        'soft': '0 2px 10px rgba(80, 99, 143, 0.08)',
        'soft-md': '0 4px 18px rgba(80, 99, 143, 0.08)',
        'soft-lg': '0 10px 30px rgba(80, 99, 143, 0.12)',
        'primary-glow': '0 0 25px rgba(80, 99, 143, 0.25)',
      },
      borderRadius: {
        'bubble': '1.15rem',
      }
    },
  },
  plugins: [],
};
