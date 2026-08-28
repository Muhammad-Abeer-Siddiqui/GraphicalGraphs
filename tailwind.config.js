/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        space: {
          950: '#05060c',
          900: '#080a14',
          850: '#0b0e1a',
          800: '#0f1322',
          700: '#161b2e',
          600: '#1e2540',
        },
        plasma: {
          cyan: '#38e8ff',
          blue: '#4d7dff',
          violet: '#a06bff',
          pink: '#ff5fd0',
          green: '#46f0a0',
          amber: '#ffc24b',
          red: '#ff5d6c',
          yellow: '#ffe066',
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
