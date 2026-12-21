/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: 'var(--color-ink)',
        'text-muted': 'var(--color-text-muted)',
        primary: 'var(--color-primary)',
        'primary-hover': 'var(--color-primary-hover)',
        'primary-soft': 'var(--color-primary-soft)',
        bg: 'var(--color-bg)',
        surface: 'var(--color-surface)',
        border: 'var(--color-border)',
        'border-strong': 'var(--color-border-strong)',
        accent: 'var(--color-accent)',
        'accent-soft': 'var(--color-accent-soft)',
        paid: 'var(--color-paid)',
        'paid-bg': 'var(--color-paid-bg)',
        failed: 'var(--color-failed)',
        'failed-bg': 'var(--color-failed-bg)',
        pending: 'var(--color-pending)',
        'pending-bg': 'var(--color-pending-bg)',
        backdrop: 'var(--color-backdrop)'
      },
      fontFamily: {
        sans: ['var(--font-sans)'],
        mono: ['var(--font-mono)']
      },
      borderRadius: {
        base: 'var(--radius-base)',
        modal: 'var(--radius-modal)'
      },
      boxShadow: {
        modal: 'var(--shadow-modal)'
      }
    }
  },
  plugins: []
};
