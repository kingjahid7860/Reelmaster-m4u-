/** @type {import('tailwindcss').Config} */

// The zinc palette is driven by CSS variables so the whole app can switch
// between dark and light themes (see app/globals.css).
const zincShades = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const zinc = Object.fromEntries(
  zincShades.map((shade) => [shade, `rgb(var(--zinc-${shade}) / <alpha-value>)`])
);

module.exports = {
  content: [
    './app/**/*.{js,jsx,ts,tsx,mdx}',
    './components/**/*.{js,jsx,ts,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: { zinc },
      keyframes: {
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 0.3s ease-out both',
      },
    },
  },
  plugins: [],
};
