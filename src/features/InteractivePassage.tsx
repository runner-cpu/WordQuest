import { useState } from 'react'
import { db } from '../db/database'
import { emptySnapshot } from '../core/fsrs'
import { speak } from '../core/audio'
import type { Word } from '../types/model'
import { Icon } from '../ui/icons'
import { PixelButton } from '../ui/Pixel'
import { useUi } from '../state/ui'

/** 轻量词形还原候选（覆盖常见四六级复数、过去式、进行时、比较级） */
function lemmaCandidates(raw: string): string[] {
  const w = raw.toLowerCase().replace(/^'+|'+$/g, '')
  const out = new Set<string>([w])
  if (w.endsWith('ies') && w.length > 4) out.add(`${w.slice(0, -3)}y`)
  if (w.endsWith('es') && w.length > 3) {
    out.add(w.slice(0, -2))
    out.add(w.slice(0, -1))
  }
  if (w.endsWith('s') && w.length > 3) out.add(w.slice(0, -1))
  if (w.endsWith('ied') && w.length > 4) out.add(`${w.slice(0, -3)}y`)
  if (w.endsWith('ed') && w.length > 4) {
    out.add(w.slice(0, -2))
    out.add(w.slice(0, -1))
    if (w[w.length - 3] === w[w.length - 4]) out.add(w.slice(0, -3))
  }
  if (w.endsWith('ing') && w.length > 5) {
    out.add(w.slice(0, -3))
    out.add(`${w.slice(0, -3)}e`)
    if (w[w.length - 4] === w[w.length - 5]) out.add(w.slice(0, -4))
  }
  if (w.endsWith('ly') && w.length > 4) out.add(w.slice(0, -2))
  return [...out]
}

interface LookupState {
  surface: string
  word: Word | null
  loading: boolean
  added: boolean
}

/**
 * 交互式英文篇章组件：支持「点击任意英文词 → 离线秒查 ECDICT 词义与音标 → 一键加入 FSRS 生词战斗」。
 * 不依赖外网 API，直接打通「真题阅读 ↔ 词汇间隔复习」闭环。
 */
export function InteractivePassage({
  text,
  enabled = true,
  className = '',
  prefix,
}: {
  text: string
  enabled?: boolean
  className?: string
  prefix?: React.ReactNode
}) {
  const pushToast = useUi((s) => s.pushToast)
  const [lookup, setLookup] = useState<LookupState | null>(null)

  async function inspectWord(surface: string) {
    setLookup({ surface, word: null, loading: true, added: false })
    try {
      const candidates = lemmaCandidates(surface)
      const rows = await db.words.bulkGet(candidates)
      const found = rows.find((item): item is Word => Boolean(item)) ?? null
      setLookup({ surface, word: found, loading: false, added: false })
    } catch {
      setLookup({ surface, word: null, loading: false, added: false })
    }
  }

  async function addToBattle(word: Word) {
    try {
      const now = Date.now()
      const existing = await db.stats.get(word.id)
      if (existing) {
        await db.stats.put({
          ...existing,
          fsrs: { ...existing.fsrs, due: now, reps: Math.max(1, existing.fsrs.reps) },
          mistakeCount: Math.max(existing.mistakeCount, 2),
          state: 'learning',
        })
      } else {
        const snap = emptySnapshot(now)
        await db.stats.put({
          wordId: word.id,
          fsrs: { ...snap, reps: 1, due: now },
          state: 'learning',
          firstSeenAt: now,
          lastReviewedAt: now,
          mistakeCount: 2,
          correctCount: 0,
        })
      }
      setLookup((prev) => (prev ? { ...prev, added: true } : prev))
      pushToast(`「${word.word}」已加入生词攻坚队列`, 'xp')
    } catch {
      pushToast('暂时无法加入生词队列，请重试')
    }
  }

  if (!enabled) {
    return (
      <div lang="en" className={className}>
        {prefix}
        {text}
      </div>
    )
  }

  const tokens = text.split(/([A-Za-z][A-Za-z'-]{1,})/g)

  return (
    <div>
      {lookup && (
        <div
          className="wq-surface wq-border-gold-soft mb-3 flex flex-wrap items-start justify-between gap-3 bg-panel p-3.5 text-sm shadow-elevated"
          role="region"
          aria-label="离线查词卡片"
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-extrabold text-bright" lang="en">
                {lookup.word?.word ?? lookup.surface}
              </span>
              {lookup.word?.phonetic && <span className="ipa-phonetic text-dim">/{lookup.word.phonetic}/</span>}
              <button
                type="button"
                aria-label={`朗读 ${lookup.word?.word ?? lookup.surface}`}
                className="wq-pill inline-flex h-7 w-7 items-center justify-center border border-edge bg-panel-2 text-gold hover:border-gold"
                onClick={() => void speak(lookup.word?.word ?? lookup.surface)}
              >
                <Icon name="speaker" size={14} />
              </button>
            </div>
            {lookup.loading ? (
              <p className="mt-1 text-xs text-dim">正在离线词库中查找…</p>
            ) : lookup.word ? (
              <p className="readable mt-1 whitespace-pre-line text-xs text-bright">{lookup.word.definition}</p>
            ) : (
              <p className="mt-1 text-xs text-dim">当前已下载本地词书中暂未收录该词，可前往「单词」页下载全本词书扩展离线词典。</p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {lookup.word && (
              <PixelButton
                size="sm"
                variant={lookup.added ? 'pass' : 'primary'}
                icon={lookup.added ? 'check' : 'plus'}
                disabled={lookup.added}
                onClick={() => void addToBattle(lookup.word!)}
              >
                {lookup.added ? '已加入复习' : '加入生词战'}
              </PixelButton>
            )}
            <PixelButton size="sm" variant="ghost" ariaLabel="关闭查词卡片" onClick={() => setLookup(null)}>
              <Icon name="cross" size={14} />
            </PixelButton>
          </div>
        </div>
      )}
      <div lang="en" className={className}>
        {prefix}
        {tokens.map((tok, i) =>
          /^[A-Za-z][A-Za-z'-]{1,}$/.test(tok) ? (
            <span
              key={i}
              role="button"
              tabIndex={0}
              data-active={lookup?.surface === tok ? 'true' : undefined}
              className="lookup-word"
              onClick={() => void inspectWord(tok)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  void inspectWord(tok)
                }
              }}
            >
              {tok}
            </span>
          ) : (
            tok
          ),
        )}
      </div>
    </div>
  )
}
