import { applyCustomHue, clearCustomHue } from '../core/customTheme'
import type { Profile } from '../types/model'
import { readPreference, rememberPreference } from '../core/preferences'
import { useUi } from '../state/ui'

/** 主题清单与轻量应用方法独立于设置页，避免首页加载整页设置。 */
export const THEMES: {
  id: string
  name: string
  bg: string
  accent: string
  light?: boolean
  custom?: boolean
}[] = [
  { id: 'night', name: '星夜远征', bg: '#0b1120', accent: '#f5b82e' },
  { id: 'paper', name: '清瓷日光', bg: '#f4f7fb', accent: '#1d4ed8', light: true },
  { id: 'forest', name: '翡翠深林', bg: '#081813', accent: '#34d399' },
  { id: 'midnight-neon', name: '极光午夜', bg: '#060c18', accent: '#22d3ee' },
  { id: 'sunset', name: '暮光琥珀', bg: '#18101c', accent: '#fb923c' },
  { id: 'legend-gold', name: '黑曜鎏金', bg: '#13100b', accent: '#facc15' },
  { id: 'gameboy', name: '掌机复古', bg: '#0f380f', accent: '#c8e05a' },
  { id: 'custom', name: '自定义色相', bg: '#0f172a', accent: '#60a5fa', custom: true },
]

export const STYLES: { id: string; name: string; desc: string }[] = [
  { id: 'soft', name: '现代灵动', desc: '圆角层次、弹性动效、高清现代字体' },
  { id: 'calm', name: '清雅阅读', desc: '低干扰细边框，适合长篇真题精读' },
  { id: 'focus', name: '沉浸专注', desc: '柔化边界、放大留白，减少视觉干扰' },
  { id: 'pixel', name: '像素复古', desc: '直角硬阴影与经典 8-bit 像素字体' },
]

export function readAppearance(key: string): string | null {
  return readPreference(key)
}

export function rememberAppearance(key: string, value: string) {
  rememberPreference(key, value)
}

export function applyTheme(themeId: string, customHue = 210) {
  const themeDef = THEMES.find((t) => t.id === themeId) ?? THEMES[0]
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = themeDef.id
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', themeDef.bg)
  }
  if (themeDef.id === 'custom') applyCustomHue(customHue)
  else clearCustomHue()
  rememberAppearance('wq:theme', themeDef.id)
}

export function applyStyle(styleId: string) {
  const style = STYLES.some((s) => s.id === styleId) ? styleId : 'soft'
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.style = style
  }
  useUi.getState().setStyleId(style)
  rememberAppearance('wq:style', style)
}

export function restoreAppearance(profile?: Profile) {
  const theme = profile?.theme ?? readAppearance('wq:theme') ?? 'night'
  const cachedHue = readAppearance('wq:custom-hue')
  const hue = profile?.customHue ?? (cachedHue === null ? 210 : Number(cachedHue))
  applyTheme(theme, Number.isFinite(hue) ? hue : 210)
  const style = profile?.styleId ?? readAppearance('wq:style') ?? 'soft'
  applyStyle(style)
  if (typeof document !== 'undefined') {
    const scanlines = readAppearance('wq:scanlines')
    document.documentElement.dataset.scanlines = scanlines === 'on' && style === 'pixel' ? 'on' : 'off'
  }
}
