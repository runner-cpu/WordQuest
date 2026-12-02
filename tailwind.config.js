/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontSize: {
        // 像素模式专用 12px 整数倍刻度；保留完整标准 Tailwind 字号体系供现代模式使用
        px12: ['12px', '1.6'],
        px24: ['24px', '1.3'],
        px36: ['36px', '1.15'],
        px48: ['48px', '1.05'],
      },
      colors: {
        ink: 'var(--wq-bg)',
        panel: 'var(--wq-panel)',
        'panel-2': 'var(--wq-panel-2)',
        edge: 'var(--wq-edge)',
        gold: 'var(--wq-gold)',
        pass: 'var(--wq-pass)',
        fail: 'var(--wq-fail)',
        dim: 'var(--wq-dim)',
        bright: 'var(--wq-text)',
        accent: 'var(--wq-accent)',
        'on-accent': 'var(--wq-on-accent)',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"PingFang SC"', '"Hiragino Sans GB"', '"Microsoft YaHei"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
        pixel: ['FusionPixel', 'ui-monospace', 'SFMono-Regular', 'monospace'],
        word: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        hard: '4px 4px 0 #000',
        'hard-sm': '2px 2px 0 #000',
        'hard-up': '0 -4px 0 #000',
        elevated: 'var(--wq-shadow)',
        float: 'var(--wq-shadow-lg)',
      },
      keyframes: {
        shake: {
          '0%,100%': { transform: 'translateX(0)' },
          '20%': { transform: 'translateX(-4px)' },
          '40%': { transform: 'translateX(4px)' },
          '60%': { transform: 'translateX(-3px)' },
          '80%': { transform: 'translateX(2px)' },
        },
        pop: {
          '0%': { transform: 'scale(.92)', opacity: '0' },
          '65%': { transform: 'scale(1.03)', opacity: '1' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        blink: {
          '0%,49%': { opacity: '1' },
          '50%,100%': { opacity: '0' },
        },
        floatUp: {
          '0%': { transform: 'translateY(0)', opacity: '1' },
          '100%': { transform: 'translateY(-40px)', opacity: '0' },
        },
        hit: {
          '0%': { transform: 'scale(1)', opacity: '0.9' },
          '100%': { transform: 'scale(1.9)', opacity: '0' },
        },
      },
      animation: {
        shake: 'shake 240ms cubic-bezier(0.36, 0.07, 0.19, 0.97)',
        pop: 'pop 220ms cubic-bezier(0.16, 1, 0.3, 1)',
        blink: 'blink 1s steps(1, end) infinite',
        floatUp: 'floatUp 700ms cubic-bezier(0.16, 1, 0.3, 1) forwards',
        hit: 'hit 320ms cubic-bezier(0.16, 1, 0.3, 1) forwards',
      },
    },
  },
  plugins: [],
}
