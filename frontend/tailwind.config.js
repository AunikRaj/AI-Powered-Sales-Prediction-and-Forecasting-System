/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
      },
      colors: {
        navy: {
          950: '#0B1020',
          900: '#111827',
          850: '#141C2E',
          800: '#172033',
          700: '#1F2A44',
        },
        accent: {
          purple: '#8B5CF6',
          cyan: '#22D3EE',
          emerald: '#10B981',
          amber: '#F59E0B',
          rose: '#F43F5E',
        },
      },
      boxShadow: {
        glass: '0 8px 32px rgba(3, 7, 18, 0.45)',
        glowPurple: '0 0 24px rgba(139, 92, 246, 0.18)',
        glowCyan: '0 0 24px rgba(34, 211, 238, 0.16)',
      },
    },
  },
  plugins: [],
};
