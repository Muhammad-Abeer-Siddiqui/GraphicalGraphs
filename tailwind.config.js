/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Palettes are driven by CSS variables (see src/index.css). The dark
        // values are the defaults; the light theme remaps the variables under
        // `:root[data-theme='light']`, so every `space-*` / `slate-*` / `plasma-*`
        // utility is rethemed automatically without touching components.
        space: {
          950: 'rgb(var(--space-950) / <alpha-value>)',
          900: 'rgb(var(--space-900) / <alpha-value>)',
          850: 'rgb(var(--space-850) / <alpha-value>)',
          800: 'rgb(var(--space-800) / <alpha-value>)',
          700: 'rgb(var(--space-700) / <alpha-value>)',
          600: 'rgb(var(--space-600) / <alpha-value>)',
          500: 'rgb(var(--space-500) / <alpha-value>)',
          400: 'rgb(var(--space-400) / <alpha-value>)',
        },
        slate: {
          50: 'rgb(var(--slate-50) / <alpha-value>)',
          100: 'rgb(var(--slate-100) / <alpha-value>)',
          200: 'rgb(var(--slate-200) / <alpha-value>)',
          300: 'rgb(var(--slate-300) / <alpha-value>)',
          400: 'rgb(var(--slate-400) / <alpha-value>)',
          500: 'rgb(var(--slate-500) / <alpha-value>)',
          600: 'rgb(var(--slate-600) / <alpha-value>)',
          700: 'rgb(var(--slate-700) / <alpha-value>)',
          800: 'rgb(var(--slate-800) / <alpha-value>)',
          900: 'rgb(var(--slate-900) / <alpha-value>)',
        },
        plasma: {
          cyan: 'rgb(var(--plasma-cyan) / <alpha-value>)',
          blue: 'rgb(var(--plasma-blue) / <alpha-value>)',
          violet: 'rgb(var(--plasma-violet) / <alpha-value>)',
          pink: 'rgb(var(--plasma-pink) / <alpha-value>)',
          green: 'rgb(var(--plasma-green) / <alpha-value>)',
          amber: 'rgb(var(--plasma-amber) / <alpha-value>)',
          red: 'rgb(var(--plasma-red) / <alpha-value>)',
          yellow: 'rgb(var(--plasma-yellow) / <alpha-value>)',
        },
      },
      fontFamily: {
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        glow: '0 0 20px -2px rgba(56,232,255,0.5)',
        'glow-violet': '0 0 20px -2px rgba(160,107,255,0.5)',
      },
      backdropBlur: {
        xs: '2px',
      },
      keyframes: {
        'pulse-glow': {
          '0%, 100%': { opacity: '0.6' },
          '50%': { opacity: '1' },
        },
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(4px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'dash': {
          to: { strokeDashoffset: '-20' },
        },
        'flow': {
          to: { strokeDashoffset: '-12' },
        },
      },
      animation: {
        'pulse-glow': 'pulse-glow 2.4s ease-in-out infinite',
        'fade-in': 'fade-in 0.25s ease-out',
        'dash': 'dash 1s linear infinite',
        'flow': 'flow 0.6s linear infinite',
      },
    },
  },
  plugins: [],
};
