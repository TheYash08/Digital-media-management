/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          dark: '#4C1D95',      // Primary Purple (#4C1D95)
          darker: '#3B0764',    // Primary Hover / Active
          light: '#A78BFA',     // Light Purple Accent (#A78BFA)
          soft: '#F3E8FF',      // Subtle Active Background (#F3E8FF)
          tint: '#FAF5FF',      // Very Light Lavender
        },
        app: {
          bg: '#F7F7F8',        // Main application workspace background
          surface: '#FFFFFF',   // Cards, tables, modals
          border: '#E5E7EB',    // Clean subtle borders
          borderLight: '#F3F4F6',
          text: '#111111',      // Primary text
          textSecondary: '#6B7280', // Secondary metadata
          textMuted: '#9CA3AF',
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      borderRadius: {
        'xs': '3px',
        'sm': '4px',
        'DEFAULT': '6px',
        'md': '6px',
        'lg': '8px',
        'xl': '10px',
      },
      boxShadow: {
        'subtle': '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
        'modal': '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
        'dropdown': '0 4px 12px rgba(0, 0, 0, 0.08)',
      }
    },
  },
  plugins: [],
}

