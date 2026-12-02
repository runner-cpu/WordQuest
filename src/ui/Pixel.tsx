import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Icon, type IconName } from './icons'
import { useUi } from '../state/ui'

export function Panel({
  children,
  className = '',
  onClick,
  as = 'div',
}: {
  children: ReactNode
  className?: string
  onClick?: () => void
  as?: 'div' | 'section' | 'li'
}) {
  const Tag = as
  return (
    <Tag
      onClick={onClick}
      className={`pixel-frame bg-panel p-4 ${onClick ? 'cursor-pointer' : ''} ${className}`}
    >
      {children}
    </Tag>
  )
}

export function PixelButton({
  children,
  onClick,
  variant = 'default',
  disabled,
  className = '',
  type = 'button',
  size = 'md',
  icon,
  ariaLabel,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'default' | 'primary' | 'pass' | 'fail' | 'ghost'
  size?: 'md' | 'sm'
  icon?: IconName
  ariaLabel?: string
}) {
  const v =
    variant === 'primary'
      ? 'pixel-btn-primary'
      : variant === 'pass'
        ? 'pixel-btn-pass'
        : variant === 'fail'
          ? 'pixel-btn-fail'
          : variant === 'ghost'
            ? 'pixel-btn-ghost'
            : ''
  const sizing = size === 'sm' ? 'pixel-btn-sm' : 'px-4 py-2.5'
  return (
    <button
      {...props}
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel ?? props['aria-label']}
      className={`pixel-btn ${v} ${sizing} inline-flex items-center justify-center gap-2 whitespace-nowrap ${className}`}
    >
      {icon && <Icon name={icon} size={size === 'sm' ? 16 : 18} />}
      {children}
    </button>
  )
}

export function PixelBar({
  value,
  max,
  color,
  className = '',
  label,
}: {
  value: number
  max: number
  color?: string
  className?: string
  label?: string
}) {
  const safeMax = Number.isFinite(max) ? Math.max(1, max) : 1
  const safeValue = Number.isFinite(value) ? Math.min(safeMax, Math.max(0, value)) : 0
  const pct = (safeValue / safeMax) * 100
  return (
    <div
      className={`pixel-bar ${className}`}
      role="progressbar"
      aria-valuenow={Math.round(safeValue)}
      aria-valuemin={0}
      aria-valuemax={Math.round(safeMax)}
      aria-label={label ?? '学习进度'}
    >
      <i style={{ width: `${pct}%`, background: color }} />
    </div>
  )
}

export function SectionHead({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="section-head">
      <h2 className="text-px12 font-bold text-bright">{children}</h2>
      {right && <div className="text-px12 font-medium text-dim">{right}</div>}
    </div>
  )
}

/** 吉祥物阿词：像素模式用 16×16 经典像素精灵，现代模式用分层矢量伙伴 */
export function Mascot({
  stage,
  size = 72,
  mood = 'idle',
  skin = 'default',
}: {
  stage: string
  size?: number
  mood?: 'idle' | 'happy' | 'sad'
  skin?: string
}) {
  const styleId = useUi((s) => s.styleId)
  const palettes: Record<string, { body: string; shade: string; eye: string; cheek: string }> = {
    蛋: { body: '#e2e8f0', shade: '#94a3b8', eye: '#0f172a', cheek: '#fb7185' },
    幼年体: { body: '#34d399', shade: '#059669', eye: '#052e16', cheek: '#f472b6' },
    少年体: { body: '#38bdf8', shade: '#0284c7', eye: '#082f49', cheek: '#fb7185' },
    成年体: { body: '#f5b82e', shade: '#d97706', eye: '#1e1504', cheek: '#fb7185' },
    披风形态: { body: '#f97316', shade: '#c2410c', eye: '#1c0f06', cheek: '#fde047' },
    光环形态: { body: '#2dd4bf', shade: '#0d9488', eye: '#042f2e', cheek: '#f5b82e' },
    传说形态: { body: '#facc15', shade: '#ca8a04', eye: '#1f1603', cheek: '#fb7185' },
  }
  const p = palettes[stage] ?? palettes['蛋']

  if (styleId === 'pixel') {
    const eyeY = mood === 'happy' ? 8 : 7
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 16 16"
        shapeRendering="crispEdges"
        className={mood === 'sad' ? 'animate-shake' : 'anim-bob'}
        role="img"
        aria-label={`吉祥物 ${stage}`}
      >
        <rect x="4" y="3" width="8" height="9" fill={p.body} />
        <rect x="3" y="5" width="10" height="6" fill={p.body} />
        <rect x="5" y="12" width="2" height="2" fill={p.shade} />
        <rect x="9" y="12" width="2" height="2" fill={p.shade} />
        <rect x="6" y={eyeY} width="1" height="2" fill={p.eye} />
        <rect x="9" y={eyeY} width="1" height="2" fill={p.eye} />
        {mood === 'happy' ? (
          <>
            <rect x="7" y="10" width="2" height="1" fill={p.eye} />
            <rect x="6" y="9" width="1" height="1" fill={p.eye} />
            <rect x="9" y="9" width="1" height="1" fill={p.eye} />
          </>
        ) : (
          <rect x="7" y="10" width="2" height="1" fill={p.eye} opacity="0.55" />
        )}
        {skin === 'leaf' && (
          <>
            <rect x="8" y="0" width="2" height="1" fill="#34d399" />
            <rect x="9" y="1" width="2" height="1" fill="#34d399" />
            <rect x="7" y="1" width="1" height="2" fill="#059669" />
          </>
        )}
        {skin === 'crown' && (
          <>
            <rect x="5" y="1" width="6" height="1" fill="#facc15" />
            <rect x="5" y="2" width="1" height="1" fill="#facc15" />
            <rect x="7" y="2" width="2" height="1" fill="#facc15" />
            <rect x="10" y="2" width="1" height="1" fill="#facc15" />
          </>
        )}
        {stage === '光环形态' && <rect x="4" y="1" width="8" height="1" fill="#facc15" />}
      </svg>
    )
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={`shrink-0 ${mood === 'sad' ? 'animate-shake' : 'anim-bob'}`}
      role="img"
      aria-label={`吉祥物 ${stage}`}
    >
      {/* 地面柔影 */}
      <ellipse cx="32" cy="58" rx="18" ry="4" fill="currentColor" opacity="0.14" />
      {/* 披风形态背饰 */}
      {(stage === '披风形态' || stage === '传说形态') && (
        <path d="M16 32 L10 52 L32 48 L54 52 L48 32 Z" fill={p.shade} opacity="0.85" />
      )}
      {/* 身体轮廓与立体层次 */}
      <rect x="15" y="15" width="34" height="34" rx="14" fill={p.shade} />
      <rect x="15" y="14" width="34" height="31" rx="14" fill={p.body} />
      {/* 顶部高光 */}
      <ellipse cx="26" cy="21" rx="7" ry="3.2" fill="#ffffff" opacity="0.4" transform="rotate(-14 26 21)" />
      {/* 小脚 */}
      <rect x="21" y="46" width="7" height="7" rx="3.5" fill={p.shade} />
      <rect x="36" y="46" width="7" height="7" rx="3.5" fill={p.shade} />
      {/* 腮红 */}
      <circle cx="21" cy="34" r="3" fill={p.cheek} opacity="0.45" />
      <circle cx="43" cy="34" r="3" fill={p.cheek} opacity="0.45" />
      {/* 眼睛与表情 */}
      {mood === 'happy' ? (
        <>
          <path d="M22 30 Q25 26 28 30" fill="none" stroke={p.eye} strokeWidth="2.8" strokeLinecap="round" />
          <path d="M36 30 Q39 26 42 30" fill="none" stroke={p.eye} strokeWidth="2.8" strokeLinecap="round" />
          <path d="M27 35 Q32 40 37 35" fill="none" stroke={p.eye} strokeWidth="2.6" strokeLinecap="round" />
        </>
      ) : mood === 'sad' ? (
        <>
          <path d="M22 28 L27 31 M27 28 L22 31" stroke={p.eye} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M37 28 L42 31 M42 28 L37 31" stroke={p.eye} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M28 38 Q32 35 36 38" fill="none" stroke={p.eye} strokeWidth="2.4" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="25" cy="30" r="3.2" fill={p.eye} />
          <circle cx="39" cy="30" r="3.2" fill={p.eye} />
          <circle cx="26.2" cy="28.8" r="1.1" fill="#ffffff" />
          <circle cx="40.2" cy="28.8" r="1.1" fill="#ffffff" />
          <path d="M29 36 Q32 38.5 35 36" fill="none" stroke={p.eye} strokeWidth="2.4" strokeLinecap="round" />
        </>
      )}
      {/* 皮肤装饰与高阶形态 */}
      {skin === 'leaf' && (
        <g>
          <path d="M32 14 Q32 6 39 5 Q38 12 32 14 Z" fill="#34d399" />
          <path d="M32 14 Q29 9 25 10 Q27 14 32 14 Z" fill="#10b981" />
        </g>
      )}
      {(skin === 'crown' || stage === '传说形态') && (
        <path d="M22 15 L24 6 L30 11 L32 4 L34 11 L40 6 L42 15 Z" fill="#facc15" stroke="#ca8a04" strokeWidth="1.2" strokeLinejoin="round" />
      )}
      {stage === '光环形态' && (
        <ellipse cx="32" cy="8" rx="12" ry="3" fill="none" stroke="#facc15" strokeWidth="2.4" />
      )}
    </svg>
  )
}

export interface MonsterMeta {
  name: string
  title: string
  archetype: 'slime' | 'golem' | 'owl' | 'knight' | 'drake' | 'boss'
  maxHp: number
  isBoss: boolean
  color: string
  shade: string
}

/** 按单词指纹与难度权重分配 6 种差异化词怪形象与血量，让每场战斗更有新鲜感。 */
export function monsterProfile(word = '', weight = 1): MonsterMeta {
  let hash = 0
  for (let i = 0; i < word.length; i++) hash = (hash * 31 + word.charCodeAt(i)) | 0
  const idx = Math.abs(hash)
  if (weight >= 1.6) {
    return {
      name: idx % 2 === 0 ? '真题大领主' : '苍穹词龙',
      title: 'BOSS · 高频核心难词',
      archetype: idx % 2 === 0 ? 'boss' : 'drake',
      maxHp: 180,
      isBoss: true,
      color: '#f59e0b',
      shade: '#b45309',
    }
  }
  if (weight >= 1.3) {
    const mid: MonsterMeta[] = [
      { name: '构词魔像', title: '精英 · 进阶高频词', archetype: 'golem', maxHp: 120, isBoss: false, color: '#f43f5e', shade: '#be123c' },
      { name: '词根骑士', title: '精英 · 进阶高频词', archetype: 'knight', maxHp: 120, isBoss: false, color: '#fb7185', shade: '#e11d48' },
    ]
    return mid[idx % mid.length]
  }
  const basic: MonsterMeta[] = [
    { name: '词频史莱姆', title: '常见核心词', archetype: 'slime', maxHp: 80, isBoss: false, color: '#34d399', shade: '#059669' },
    { name: '暗夜魅枭', title: '常见核心词', archetype: 'owl', maxHp: 80, isBoss: false, color: '#38bdf8', shade: '#0284c7' },
  ]
  return basic[idx % basic.length]
}

export function Monster({
  weight,
  word = '',
  dead,
  dying,
  size,
}: {
  weight: number
  word?: string
  dead?: boolean
  dying?: boolean
  size?: number
}) {
  const styleId = useUi((s) => s.styleId)
  const meta = monsterProfile(word, weight)
  const body = dead ? '#64748b' : meta.color
  const shade = dead ? '#475569' : meta.shade
  const px = meta.isBoss ? Math.round((size ?? 78) * 1.24) : (size ?? 78)

  if (styleId === 'pixel') {
    return (
      <svg
        width={px}
        height={px}
        viewBox="0 0 18 18"
        shapeRendering="crispEdges"
        className={`anim-bob ${dying ? 'anim-die' : ''}`}
        role="img"
        aria-label={meta.isBoss ? `BOSS ${meta.name}` : meta.name}
      >
        {meta.isBoss && (
          <>
            <rect x="4" y="0" width="2" height="2" fill="#facc15" />
            <rect x="8" y="0" width="2" height="2" fill="#facc15" />
            <rect x="12" y="0" width="2" height="2" fill="#facc15" />
            <rect x="4" y="2" width="10" height="1" fill="#facc15" />
          </>
        )}
        <rect x="4" y="4" width="10" height="9" fill={body} />
        <rect x="3" y="6" width="12" height="5" fill={body} />
        {!dead && !dying ? (
          <>
            <rect x="6" y="7" width="2" height="2" fill="#0f172a" />
            <rect x="10" y="7" width="2" height="2" fill="#0f172a" />
            <rect x="7" y="11" width="4" height="1" fill="#0f172a" />
          </>
        ) : (
          <>
            <rect x="6" y="7" width="2" height="1" fill="#0f172a" />
            <rect x="10" y="7" width="2" height="1" fill="#0f172a" />
          </>
        )}
        <rect x="5" y="13" width="2" height="2" fill={shade} />
        <rect x="11" y="13" width="2" height="2" fill={shade} />
      </svg>
    )
  }

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 72 72"
      className={`shrink-0 anim-bob ${dying ? 'anim-die' : ''}`}
      role="img"
      aria-label={meta.isBoss ? `BOSS ${meta.name}` : meta.name}
    >
      <ellipse cx="36" cy="64" rx="22" ry="4.5" fill="currentColor" opacity="0.18" />
      {/* 翼 / 角 / 冠装饰 */}
      {(meta.archetype === 'drake' || meta.archetype === 'owl') && (
        <>
          <path d="M16 32 L4 22 L10 42 Z" fill={shade} />
          <path d="M56 32 L68 22 L62 42 Z" fill={shade} />
        </>
      )}
      {meta.archetype === 'boss' && (
        <path d="M22 18 L24 7 L31 13 L36 4 L41 13 L48 7 L50 18 Z" fill="#facc15" stroke="#a16207" strokeWidth="1.5" strokeLinejoin="round" />
      )}
      {(meta.archetype === 'golem' || meta.archetype === 'knight') && (
        <>
          <path d="M20 22 L14 10 L26 17 Z" fill={shade} />
          <path d="M52 22 L58 10 L46 17 Z" fill={shade} />
        </>
      )}
      {/* 躯干 */}
      <rect x="15" y="18" width="42" height="36" rx={meta.archetype === 'golem' ? '8' : '16'} fill={shade} />
      <rect x="15" y="16" width="42" height="33" rx={meta.archetype === 'golem' ? '8' : '16'} fill={body} />
      <ellipse cx="29" cy="24" rx="9" ry="3.5" fill="#ffffff" opacity="0.28" transform="rotate(-12 29 24)" />
      {/* 脚 */}
      <rect x="22" y="51" width="9" height="8" rx="4" fill={shade} />
      <rect x="41" y="51" width="9" height="8" rx="4" fill={shade} />
      {/* 眼神 */}
      {!dead && !dying ? (
        <>
          <rect x="23" y="29" width="8" height="7" rx="3" fill="#0f172a" />
          <rect x="41" y="29" width="8" height="7" rx="3" fill="#0f172a" />
          <circle cx="28" cy="31.5" r="1.8" fill={meta.isBoss ? '#facc15' : '#ffffff'} />
          <circle cx="46" cy="31.5" r="1.8" fill={meta.isBoss ? '#facc15' : '#ffffff'} />
          {meta.isBoss ? (
            <path d="M27 42 L31 39 L36 43 L41 39 L45 42" fill="none" stroke="#0f172a" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          ) : (
            <path d="M30 41 Q36 44 42 41" fill="none" stroke="#0f172a" strokeWidth="2.6" strokeLinecap="round" />
          )}
        </>
      ) : (
        <>
          <path d="M24 30 L30 35 M30 30 L24 35" stroke="#0f172a" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M42 30 L48 35 M48 30 L42 35" stroke="#0f172a" strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}
    </svg>
  )
}

export function Chest({ open, size = 76 }: { open: boolean; size?: number }) {
  return (
    <div
      className={`relative ${!open ? 'anim-chestshake' : ''}`}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        role="img"
        aria-label={open ? '已打开的宝箱' : '宝箱'}
      >
        <ellipse cx="32" cy="57" rx="22" ry="4" fill="currentColor" opacity="0.16" />
        {/* 发光底晕 */}
        {open && <circle cx="32" cy="30" r="22" fill="#facc15" opacity="0.22" />}
        {/* 箱体 */}
        <rect x="10" y="28" width="44" height="25" rx="6" fill="#92400e" />
        <rect x="12" y="30" width="40" height="21" rx="4" fill="#b45309" />
        <rect x="10" y="35" width="44" height="4" fill="#f59e0b" />
        {/* 锁扣 */}
        <rect x="27" y="31" width="10" height="12" rx="3" fill="#facc15" stroke="#78350f" strokeWidth="1.5" />
        {/* 箱盖 */}
        <g className={open ? 'anim-lidopen' : ''} style={{ transformOrigin: '10px 28px' }}>
          <path d="M10 28 C10 15 16 12 32 12 C48 12 54 15 54 28 Z" fill="#d97706" stroke="#78350f" strokeWidth="1.5" />
          <rect x="28" y="13" width="8" height="15" fill="#f59e0b" />
        </g>
      </svg>
      {open &&
        [0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className="anim-coin absolute left-1/2 top-1/3 block h-3 w-3 rounded-full border border-amber-700"
            style={{
              background: 'var(--wq-gold)',
              ['--dx' as string]: `${(i - 1.5) * 18}px`,
              animationDelay: `${i * 80}ms`,
            }}
            aria-hidden
          />
        ))}
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon: IconName
  title: string
  hint?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-2.5 px-4 py-8 text-center">
      <span className="wq-pill flex h-12 w-12 items-center justify-center bg-panel-2 text-dim">
        <Icon name={icon} size={26} />
      </span>
      <div className="text-base font-bold text-bright">{title}</div>
      {hint && <p className="readable max-w-[36ch] text-sm text-dim">{hint}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  )
}
