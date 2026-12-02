/**
 * 统一图标组件：
 * - 现代模式（soft / calm / focus）采用 @phosphor-icons/react（duotone 风格，笔画统一）；
 * - 像素模式（pixel）自动切换为 16×16 crispEdges 像素图标，保持复古 RPG 纯正味。
 * 全站禁用 Emoji 充当 UI 图标。
 */
import type { CSSProperties } from 'react'
import {
  ArrowRight,
  BookOpenText,
  ChartLineUp,
  CheckCircle,
  ClockCountdown,
  Coins,
  Compass,
  Crown,
  Fire,
  GearSix,
  Gift,
  Headphones,
  Heart,
  Lightning,
  ListBullets,
  LockSimple,
  MagnifyingGlass,
  Medal,
  Palette,
  Pause,
  Play,
  Plus,
  Repeat,
  Scroll,
  ShieldCheck,
  Sparkle,
  SpeakerHigh,
  Sword,
  Target,
  Trophy,
  WarningCircle,
  X,
} from '@phosphor-icons/react'
import { useUi } from '../state/ui'

export type IconName =
  | 'sword'
  | 'book'
  | 'headphones'
  | 'chart'
  | 'medal'
  | 'coin'
  | 'flame'
  | 'speaker'
  | 'trophy'
  | 'lock'
  | 'gift'
  | 'spark'
  | 'check'
  | 'cross'
  | 'warning'
  | 'clock'
  | 'target'
  | 'arrow-right'
  | 'plus'
  | 'list'
  | 'palette'
  | 'settings'
  | 'lightning'
  | 'shield'
  | 'compass'
  | 'repeat'
  | 'play'
  | 'pause'
  | 'search'
  | 'heart'
  | 'crown'
  | 'scroll'

interface IconProps {
  name: IconName
  size?: number
  className?: string
  style?: CSSProperties
  /** 装饰性图标默认 aria-hidden */
  label?: string
}

const PHOSPHOR_MAP = {
  sword: Sword,
  book: BookOpenText,
  headphones: Headphones,
  chart: ChartLineUp,
  medal: Medal,
  coin: Coins,
  flame: Fire,
  speaker: SpeakerHigh,
  trophy: Trophy,
  lock: LockSimple,
  gift: Gift,
  spark: Sparkle,
  check: CheckCircle,
  cross: X,
  warning: WarningCircle,
  clock: ClockCountdown,
  target: Target,
  'arrow-right': ArrowRight,
  plus: Plus,
  list: ListBullets,
  palette: Palette,
  settings: GearSix,
  lightning: Lightning,
  shield: ShieldCheck,
  compass: Compass,
  repeat: Repeat,
  play: Play,
  pause: Pause,
  search: MagnifyingGlass,
  heart: Heart,
  crown: Crown,
  scroll: Scroll,
} as const

/* 像素模式下保留 16×16 网格精灵 */
const PIXEL_SHAPES: Partial<Record<IconName, [number, number, number, number][]>> = {
  sword: [
    [7, 1, 2, 8],
    [6, 3, 1, 5],
    [9, 3, 1, 5],
    [4, 9, 8, 2],
    [7, 11, 2, 4],
  ],
  book: [
    [3, 2, 10, 12],
    [2, 3, 1, 10],
    [5, 5, 6, 1],
    [5, 8, 6, 1],
  ],
  headphones: [
    [4, 3, 8, 2],
    [3, 5, 2, 4],
    [11, 5, 2, 4],
    [2, 9, 3, 4],
    [11, 9, 3, 4],
  ],
  chart: [
    [2, 13, 12, 1],
    [3, 9, 2, 4],
    [7, 6, 2, 7],
    [11, 3, 2, 10],
  ],
  medal: [
    [5, 2, 2, 4],
    [9, 2, 2, 4],
    [5, 6, 6, 2],
    [4, 8, 8, 4],
    [6, 12, 4, 2],
  ],
  coin: [
    [5, 2, 6, 2],
    [3, 4, 10, 8],
    [5, 12, 6, 2],
  ],
  flame: [
    [7, 1, 2, 2],
    [6, 3, 4, 3],
    [4, 6, 8, 5],
    [5, 11, 6, 3],
    [7, 14, 2, 1],
  ],
  speaker: [
    [2, 6, 3, 4],
    [5, 5, 2, 6],
    [7, 3, 2, 10],
    [11, 5, 1, 6],
    [13, 4, 1, 8],
  ],
  trophy: [
    [4, 2, 8, 6],
    [2, 3, 2, 3],
    [12, 3, 2, 3],
    [6, 8, 4, 2],
    [7, 10, 2, 2],
    [5, 12, 6, 2],
  ],
  lock: [
    [5, 2, 6, 2],
    [5, 4, 2, 3],
    [9, 4, 2, 3],
    [3, 7, 10, 7],
  ],
  gift: [
    [2, 5, 12, 3],
    [3, 8, 10, 6],
    [7, 3, 2, 11],
    [5, 2, 2, 3],
    [9, 2, 2, 3],
  ],
  spark: [
    [7, 1, 2, 14],
    [1, 7, 14, 2],
    [5, 5, 6, 6],
  ],
  check: [
    [2, 8, 2, 2],
    [4, 10, 2, 2],
    [6, 8, 2, 2],
    [8, 6, 2, 2],
    [10, 4, 2, 2],
    [12, 2, 2, 2],
  ],
  cross: [
    [3, 3, 2, 2],
    [5, 5, 2, 2],
    [7, 7, 2, 2],
    [9, 9, 2, 2],
    [11, 11, 2, 2],
    [11, 3, 2, 2],
    [9, 5, 2, 2],
    [5, 9, 2, 2],
    [3, 11, 2, 2],
  ],
  warning: [
    [7, 2, 2, 7],
    [7, 11, 2, 2],
    [2, 13, 12, 1],
    [5, 5, 1, 8],
    [10, 5, 1, 8],
  ],
  clock: [
    [5, 2, 6, 1],
    [5, 13, 6, 1],
    [2, 5, 1, 6],
    [13, 5, 1, 6],
    [7, 4, 2, 5],
    [9, 7, 3, 2],
  ],
  target: [
    [4, 2, 8, 1],
    [4, 13, 8, 1],
    [2, 4, 1, 8],
    [13, 4, 1, 8],
    [7, 7, 2, 2],
  ],
  'arrow-right': [
    [2, 7, 9, 2],
    [9, 5, 2, 6],
    [11, 7, 2, 2],
  ],
  plus: [
    [7, 3, 2, 10],
    [3, 7, 10, 2],
  ],
  list: [
    [2, 3, 2, 2],
    [6, 3, 8, 2],
    [2, 7, 2, 2],
    [6, 7, 8, 2],
    [2, 11, 2, 2],
    [6, 11, 8, 2],
  ],
  palette: [
    [5, 2, 6, 2],
    [3, 4, 10, 8],
    [5, 12, 5, 2],
  ],
  settings: [
    [6, 1, 4, 2],
    [6, 13, 4, 2],
    [1, 6, 2, 4],
    [13, 6, 2, 4],
    [4, 4, 8, 8],
  ],
}

export function Icon({ name, size = 18, className = '', style, label }: IconProps) {
  const styleId = useUi((s) => s.styleId)
  const pixelRects = styleId === 'pixel' ? PIXEL_SHAPES[name] : undefined

  if (pixelRects) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 16 16"
        shapeRendering="crispEdges"
        className={`inline-block shrink-0 ${className}`}
        style={style}
        aria-hidden={label ? undefined : true}
        aria-label={label}
        role={label ? 'img' : undefined}
      >
        {pixelRects.map(([x, y, w, h], i) => (
          <rect key={i} x={x} y={y} width={w} height={h} fill="currentColor" />
        ))}
      </svg>
    )
  }

  const Component = PHOSPHOR_MAP[name]
  return (
    <Component
      size={size}
      weight="duotone"
      className={`inline-block shrink-0 ${className}`}
      style={style}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
    />
  )
}
