/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#fdf6f3',
          100: '#f9eae5',
          200: '#f2d0c5',
          400: '#d97b62',
          500: '#c2593f',
          600: '#a84730',
          700: '#8f3a26',
          800: '#742f1f',
          900: '#5c2519',
        },
        canvas: {
          50: '#faf7f2',
          100: '#f3ece2',
          200: '#e7ddd0',
          800: '#3c332d',
          900: '#1f1916',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};
