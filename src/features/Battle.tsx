import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { UserWordStat, Word } from '../types/model'
import type { Question, QuestionKind, SessionQueueItem } from '../core/session'
import { appendSessionRetry, buildQuestion, buildSessionQueue, overrideRating, primaryMeaning, selectSessionQuestionKind, submitAnswer } from '../core/session'
import { recordCombo } from '../core/progress'
import { awardRewards } from '../core/profile'
import { MODE_LABEL, autoRating } from '../core/fsrs'
import { levelFromXp, rankFromPower } from '../core/game'
import { playSfx, speak, stopSpeaking } from '../core/audio'
import { Chest, Mascot, Monster, monsterProfile, PixelBar, PixelButton } from '../ui/Pixel'
import { Icon } from '../ui/icons'
import { loadRoots, rootsForWord, type RootEntry } from '../core/roots'
import { useUi } from '../state/ui'
import type { BattleMode } from '../state/battle'
import { readAppearance, rememberAppearance } from '../ui/theme'
import { db } from '../db/database'
import { countProductionCorrect, isFamiliar } from '../core/vocabProgress'

interface BattleProps {
  reviews: Word[]
  news: Word[]
  pool: Word[]
  knownWords?: Word[]
  mode?: BattleMode
  title?: string
  onExit: () => void
}

interface Answered {
  correct: boolean
  answerText: string
  nextDue?: number
  logId?: string
}

interface LearnedWord {
  word: string
  correct: boolean
  phonetic?: string
  meaning: string
}

interface FloatItem {
  id: number
  text: string
  cls: string
  dx: number
}

const KIND_HINT: Record<QuestionKind, string> = {
  'choice-word': '选出最准确的中文释义',
  'choice-meaning': '选出对应的英文单词',
  spell: '根据释义拼写出完整单词',
  'listen-meaning': '听发音，选出正确释义',
  'listen-spell': '听发音，拼写出单词',
}

function challengeMs(kind: QuestionKind | undefined, boss: boolean): number {
  let base: number
  switch (kind) {
    case 'spell':
    case 'listen-spell':
      base = 25000
      break
    case 'listen-meaning':
      base = 18000
      break
    default:
      base = 15000
  }
  return boss ? Math.round(base * 0.8) : base
}

/** 连击狂热倍率：让手热时产生真实爽感与额外经验激励 */
function comboMultiplier(combo: number): { mult: number; label: string } {
  if (combo >= 10) return { mult: 2.0, label: 'FEVER ×2.0' }
  if (combo >= 5) return { mult: 1.5, label: '连击 ×1.5' }
  if (combo >= 3) return { mult: 1.2, label: '手热 ×1.2' }
  return { mult: 1.0, label: '' }
}

const BOSS_BONUS_XP = 10
const BOSS_BONUS_COIN = 2
const BLITZ_DURATION_MS = 60_000

export function Battle({ reviews, news, pool, knownWords, mode = 'standard', title, onExit }: BattleProps) {
  const profile = useUi((s) => s.profile)
  const initialQueue = useMemo((): SessionQueueItem[] => {
    const rev = reviews.filter((word) => !isFamiliar(profile ?? undefined, word.id))
    const nw = news.filter((word) => !isFamiliar(profile ?? undefined, word.id))
    if (mode === 'standard') return buildSessionQueue(rev, nw)
    return [
      ...rev.map((word): SessionQueueItem => ({ word, isReview: true, stage: 'review' })),
      ...nw.map((word): SessionQueueItem => ({ word, isReview: false, stage: 'introduce' })),
    ]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviews, news, mode])

  const [queue, setQueue] = useState(initialQueue)
  useEffect(() => setQueue(initialQueue), [initialQueue])

  const [index, setIndex] = useState(0)
  const [question, setQuestion] = useState<Question | null>(null)
  const [typed, setTyped] = useState('')
  const [hintRevealed, setHintRevealed] = useState(0)
  const [answered, setAnswered] = useState<Answered | null>(null)
  const [combo, setCombo] = useState(0)
  const [maxCombo, setMaxCombo] = useState(0)
  const [heroShields, setHeroShields] = useState(3)
  const [stats, setStats] = useState({ correct: 0, total: 0, xp: 0, coins: 0, bonus: 0 })
  const [finished, setFinished] = useState(false)
  const [showRating, setShowRating] = useState(false)
  const [shake, setShake] = useState(false)
  const [dying, setDying] = useState(false)
  const [slash, setSlash] = useState(false)
  const [hurt, setHurt] = useState(false)
  const [floats, setFloats] = useState<FloatItem[]>([])
  const [levelUp, setLevelUp] = useState<number | null>(null)
  const [chestOpen, setChestOpen] = useState(false)
  const [reviewedStat, setReviewedStat] = useState<UserWordStat | null>(null)
  const [questionError, setQuestionError] = useState('')
  const [questionLoadAttempt, setQuestionLoadAttempt] = useState(0)
  const answeredCountRef = useRef(0)
  const [learnedWords, setLearnedWords] = useState<LearnedWord[]>([])

  // 限时挑战模式 + 60 秒闪电连击全局倒计时
  const [challenge, setChallenge] = useState(() => mode === 'standard' && readAppearance('wq:challenge') === '1')
  const [timeLeftPct, setTimeLeftPct] = useState(1)
  const [blitzLeftSec, setBlitzLeftSec] = useState(60)
  const blitzDeadlineRef = useRef(Date.now() + BLITZ_DURATION_MS)
  const deadlineRef = useRef(0)
  const timeoutFiredRef = useRef(false)
  const startRef = useRef(Date.now())
  const inputRef = useRef<HTMLInputElement>(null)
  const floatIdRef = useRef(0)
  const xpBaseRef = useRef<number | null>(null)
  const shownLevelRef = useRef(1)
  const submittingRef = useRef(false)
  const [rootsReady, setRootsReady] = useState(false)

  const current = queue[index]
  const currentWeight = current?.word.difficultyWeight ?? 1
  const enemy = useMemo(() => monsterProfile(current?.word.word ?? '', currentWeight), [current?.word.word, currentWeight])
  const isBoss = enemy.isBoss
  const fever = comboMultiplier(combo)

  useEffect(() => {
    void loadRoots().then(() => setRootsReady(true))
  }, [])

  const wordRoots: RootEntry[] = useMemo(
    () => (rootsReady && question ? rootsForWord(question.word.id) : []),
    [rootsReady, question],
  )

  useEffect(() => {
    if (xpBaseRef.current === null) xpBaseRef.current = profile?.xp ?? 0
    shownLevelRef.current = levelFromXp(xpBaseRef.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 60 秒闪电连击全局计时器
  useEffect(() => {
    if (mode !== 'blitz' || finished) return
    blitzDeadlineRef.current = Date.now() + BLITZ_DURATION_MS
    setBlitzLeftSec(60)
    const timer = window.setInterval(() => {
      const leftMs = blitzDeadlineRef.current - Date.now()
      const leftSec = Math.max(0, Math.ceil(leftMs / 1000))
      setBlitzLeftSec(leftSec)
      if (leftMs <= 0) {
        window.clearInterval(timer)
        setFinished(true)
      }
    }, 200)
    return () => window.clearInterval(timer)
  }, [mode, finished])

  const pushFloat = useCallback((text: string, cls: string) => {
    const id = ++floatIdRef.current
    const rnd = new Uint32Array(1)
    crypto.getRandomValues(rnd)
    const dx = Math.round(((rnd[0] % 1000) / 1000 - 0.5) * 32)
    setFloats((f) => [...f, { id, text, cls, dx }])
    setTimeout(() => setFloats((f) => f.filter((x) => x.id !== id)), 860)
  }, [])

  useEffect(() => {
    if (!current) {
      setFinished(true)
      return
    }
    let disposed = false
    let audioTimer: ReturnType<typeof setTimeout> | undefined
    let focusTimer: ReturnType<typeof setTimeout> | undefined
    setQuestion(null)
    setQuestionError('')
    submittingRef.current = false
    setTyped('')
    setHintRevealed(0)
    setAnswered(null)
    setShowRating(false)
    setDying(false)
    setReviewedStat(null)
    void Promise.all([
      db.stats.get(current.word.id),
      db.reviewLogs.where('wordId').equals(current.word.id).toArray(),
      db.profile.get('me'),
    ]).then(([stat, logs, latestProfile]) => {
      if (disposed) return
      if (isFamiliar(latestProfile, current.word.id)) {
        setQueue((items) => items.filter((item, itemIndex) => itemIndex < index || item.word.id !== current.word.id))
        return
      }
      const rnd = new Uint32Array(1)
      crypto.getRandomValues(rnd)
      let kind: QuestionKind
      if (mode === 'blitz') {
        kind = index % 2 === 0 ? 'choice-word' : 'choice-meaning'
      } else if (mode === 'spark') {
        kind = current.isReview && rnd[0] % 6 === 0 ? 'listen-meaning' : index % 2 === 0 ? 'choice-word' : 'choice-meaning'
      } else {
        kind = selectSessionQuestionKind(current, countProductionCorrect(logs), rnd[0])
      }
      const familiarFiltered = knownWords?.filter((word) => !isFamiliar(latestProfile, word.id))
      setQuestion(buildQuestion(current.word, kind, pool, current.isReview, stat, familiarFiltered))
      startRef.current = Date.now()
      if (isBoss) playSfx('boss')
      if (kind === 'listen-meaning' || kind === 'listen-spell') {
        audioTimer = setTimeout(() => void speak(current.word.word), 220)
      }
      if (kind === 'spell' || kind === 'listen-spell') {
        focusTimer = setTimeout(() => inputRef.current?.focus(), 60)
      }
    }).catch(() => {
      if (!disposed) setQuestionError('学习记录未能读取，请重试本题。')
    })
    return () => {
      disposed = true
      clearTimeout(audioTimer)
      clearTimeout(focusTimer)
      stopSpeaking()
    }
  }, [current, index, pool, knownWords, mode, isBoss, questionLoadAttempt])

  useEffect(() => {
    if (!finished) return
    setChestOpen(false)
    const t = setTimeout(() => {
      setChestOpen(true)
      playSfx('chest')
    }, 820)
    return () => clearTimeout(t)
  }, [finished])

  useEffect(() => {
    if (xpBaseRef.current === null) return
    const total = xpBaseRef.current + stats.xp + stats.bonus
    const lv = levelFromXp(total)
    if (lv > shownLevelRef.current) {
      shownLevelRef.current = lv
      setLevelUp(lv)
      playSfx('levelUp')
      setTimeout(() => setLevelUp(null), 1200)
    }
  }, [stats.xp, stats.bonus])

  useEffect(() => {
    if (!challenge || mode === 'blitz' || !question || answered || finished) return
    const total = challengeMs(question.kind, isBoss)
    deadlineRef.current = Date.now() + total
    timeoutFiredRef.current = false
    setTimeLeftPct(1)
    const timer = setInterval(() => {
      const left = deadlineRef.current - Date.now()
      const pct = Math.max(0, left / total)
      setTimeLeftPct(pct)
      if (left <= 0 && !timeoutFiredRef.current && !submittingRef.current) {
        timeoutFiredRef.current = true
        clearInterval(timer)
        void (async () => {
          const res = await commit(false, false)
          setAnswered({ correct: false, answerText: question.answer, nextDue: res?.nextDue, logId: res?.logId })
        })()
      }
    }, 100)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challenge, mode, question, answered, finished, index, isBoss])

  const finish = useCallback(() => setFinished(true), [])

  const advance = useCallback(() => {
    if (index + 1 >= queue.length) finish()
    else setIndex((i) => i + 1)
  }, [index, queue.length, finish])

  const requeueIfWrong = useCallback(
    (word: Word, correct: boolean) => {
      if (mode === 'blitz' || !current || current.word.id !== word.id) return
      setQueue((items) => appendSessionRetry(items, current, correct, new Set(initialQueue.map((item) => item.word.id)).size))
    },
    [current, initialQueue, mode],
  )

  const commit = useCallback(
    async (
      correct: boolean,
      nearMiss: boolean,
    ): Promise<{ nextDue: number; logId: string } | undefined> => {
      if (!question) return undefined
      if (submittingRef.current) return undefined
      submittingRef.current = true
      const elapsed = Date.now() - startRef.current
      const rating = autoRating({ correct, elapsedMs: elapsed, nearMiss, mode: question.kind })
      const res = await submitAnswer({
        question,
        rating: rating as 1 | 2 | 3 | 4,
        elapsedMs: elapsed,
        correct,
        nearMiss,
      })

      let bonusXp = 0
      let bonusCoin = 0
      const word = question.word
      const boss = word.difficultyWeight >= 1.6

      if (correct) {
        const n = combo + 1
        setCombo(n)
        setMaxCombo((m) => Math.max(m, n))
        recordCombo(n)
        if (n % 3 === 0) setHeroShields((h) => Math.min(3, h + 1))

        setSlash(true)
        setTimeout(() => setSlash(false), 380)
        setDying(true)
        setTimeout(() => setDying(false), 500)

        const { mult } = comboMultiplier(n)
        const comboBonus = mult > 1 ? Math.max(1, Math.round(res.xp * (mult - 1))) : 0
        if (boss) {
          bonusXp += BOSS_BONUS_XP
          bonusCoin += BOSS_BONUS_COIN
          pushFloat(`BOSS 击破 -${enemy.maxHp}`, 'text-gold font-extrabold text-base')
          playSfx('boss')
        } else {
          const dmg = Math.round(enemy.maxHp * mult)
          pushFloat(mult >= 1.5 ? `CRIT -${dmg}` : `-${dmg}`, mult >= 1.5 ? 'text-gold font-extrabold text-base' : 'text-pass font-bold text-sm')
        }
        if (comboBonus > 0) bonusXp += comboBonus
        if (bonusXp > 0 || bonusCoin > 0) {
          void awardRewards({ xp: bonusXp, coins: bonusCoin })
        }

        pushFloat(`+${res.xp + bonusXp} XP`, 'text-pass font-bold text-xs')
        playSfx('correct', 1 + Math.min(n, 12) * 0.06)
        if (n >= 3 && n % 5 === 0) pushFloat(`${n} 连击狂热！`, 'text-gold font-extrabold text-base')
      } else {
        setCombo(0)
        setHeroShields((h) => Math.max(0, h - 1))
        setShake(true)
        setHurt(true)
        setTimeout(() => setShake(false), 240)
        setTimeout(() => setHurt(false), 300)
        pushFloat('格挡失误', 'text-fail font-bold text-sm')
        playSfx('wrong')
      }

      answeredCountRef.current++
      setReviewedStat(res.stat)
      setLearnedWords((list) => [
        ...list.filter((x) => x.word !== question.word.word),
        {
          word: question.word.word,
          correct,
          phonetic: question.word.phonetic,
          meaning: primaryMeaning(question.word),
        },
      ])
      setStats((s) => ({
        correct: s.correct + (correct ? 1 : 0),
        total: s.total + 1,
        xp: s.xp + res.xp,
        coins: s.coins + res.coins + bonusCoin,
        bonus: s.bonus + bonusXp,
      }))
      requeueIfWrong(word, correct)
      return { nextDue: res.nextDue, logId: res.logId }
    },
    [question, requeueIfWrong, combo, pushFloat, enemy.maxHp],
  )

  const onChoice = useCallback(
    async (opt: string) => {
      if (!question || answered || submittingRef.current) return
      const correct = opt === question.answer
      const res = await commit(correct, false)
      if (mode === 'blitz' && correct) {
        // 闪电连击模式答对后 280ms 自动切下一题，节奏丝滑不中断
        setAnswered({ correct, answerText: question.answer, nextDue: res?.nextDue, logId: res?.logId })
        window.setTimeout(() => {
          if (index + 1 >= queue.length) setFinished(true)
          else setIndex((i) => i + 1)
        }, 280)
        return
      }
      setAnswered({ correct, answerText: question.answer, nextDue: res?.nextDue, logId: res?.logId })
    },
    [question, answered, commit, mode, index, queue.length],
  )

  const onSubmitSpell = useCallback(async () => {
    if (!question || answered || submittingRef.current || !typed.trim()) return
    const target = question.answer.toLowerCase()
    const val = typed.trim().toLowerCase()
    const exact = val === target
    const almost = !exact && editDistance(val, target) === 1
    const res = await commit(exact || almost, almost)
    setAnswered({ correct: exact || almost, answerText: question.answer, nextDue: res?.nextDue, logId: res?.logId })
  }, [question, answered, typed, commit])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const inInput = document.activeElement?.tagName === 'INPUT'
      if (e.key === ' ' && question && !inInput) {
        e.preventDefault()
        void speak(question.word.word)
      }
      if (!inInput && question?.options && !answered && !showRating) {
        const byNumber = ['1', '2', '3', '4'].indexOf(e.key)
        const byLetter = ['a', 'b', 'c', 'd'].indexOf(e.key.toLowerCase())
        const pick = byNumber >= 0 ? byNumber : byLetter
        if (pick >= 0 && pick < question.options.length) {
          e.preventDefault()
          void onChoice(question.options[pick])
          return
        }
      }
      if (e.key === 'Enter' && answered && !showRating) {
        e.preventDefault()
        advance()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [question, answered, showRating, advance, onChoice])

  const progressTotal = Math.max(1, initialQueue.length)

  if (queue.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6">
        <Monster weight={1} dead />
        <p className="text-sm text-dim">今天没有待办单词</p>
        <PixelButton variant="primary" onClick={onExit}>回到今日</PixelButton>
      </div>
    )
  }

  if (finished) {
    const acc = stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0
    const totalXp = stats.xp + stats.bonus
    return (
      <div className="relative flex min-h-full flex-col items-center justify-center gap-4 overflow-y-auto p-5">
        {levelUp && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="anim-lvl text-center">
              <div className="text-px36 text-gold">LEVEL UP</div>
              <div className="text-px24 text-bright">LV.{levelUp}</div>
            </div>
          </div>
        )}

        <Chest open={chestOpen} size={92} />
        <div className="text-center">
          <div className="text-px24 text-gold">{title ? `${title} · 结算` : '战斗结算'}</div>
          <p className="mt-1 text-xs text-dim">
            {mode === 'spark' ? '今日连击火苗已稳稳续上！' : mode === 'blitz' ? '60 秒极限冲刺完成！' : '记忆曲线已同步更新'}
          </p>
        </div>

        <div className="pixel-frame w-full max-w-md bg-panel p-5">
          <dl className="space-y-2.5">
            {[
              { label: '作答次数', value: `${stats.total} 次` },
              {
                label: '本轮正确率',
                value: `${acc}%`,
                accent: (acc >= 80 ? 'pass' : acc >= 60 ? 'gold' : 'fail') as 'pass' | 'gold' | 'fail',
              },
              { label: '最高连击', value: `${maxCombo} 连`, accent: maxCombo >= 5 ? ('gold' as const) : undefined },
              { label: '获得经验', value: `+${totalXp} XP`, accent: 'gold' as const },
              { label: '获得金币', value: `+${stats.coins}`, accent: 'gold' as const },
            ].map((row, i) => (
              <Row key={row.label} {...row} style={{ animationDelay: `${450 + i * 90}ms` }} />
            ))}
          </dl>

          {learnedWords.length > 0 && (
            <div className="mt-4 wq-surface p-3">
              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-dim">
                <span>本场词单（{learnedWords.length}）</span>
                <span>标红词已优先排入下次复习</span>
              </div>
              <ul className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                {learnedWords.map((w) => (
                  <li key={w.word} className="flex items-baseline justify-between gap-3 text-sm">
                    <span className={`min-w-0 shrink-0 font-semibold ${w.correct ? 'text-bright' : 'text-fail'}`}>
                      {w.word}
                    </span>
                    <span className="readable min-w-0 flex-1 truncate text-right text-xs text-dim">{w.meaning}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <PixelButton variant="primary" onClick={onExit}>今日达成</PixelButton>
            <PixelButton
              variant="default"
              onClick={() => {
                setFinished(false)
                setChestOpen(false)
                setIndex(0)
                setHeroShields(3)
                setStats({ correct: 0, total: 0, xp: 0, coins: 0, bonus: 0 })
                setCombo(0)
                setMaxCombo(0)
                setLearnedWords([])
                answeredCountRef.current = 0
                xpBaseRef.current = (xpBaseRef.current ?? 0) + totalXp
                setQuestionLoadAttempt((attempt) => attempt + 1)
                setQueue(initialQueue)
              }}
            >
              再来一轮
            </PixelButton>
          </div>
        </div>
      </div>
    )
  }

  const isListening = question?.kind === 'listen-meaning' || question?.kind === 'listen-spell'
  const isSpell = question?.kind === 'spell' || question?.kind === 'listen-spell'
  const showWord = question?.kind === 'choice-word'
  const enemyHpNow = answered?.correct ? 0 : enemy.maxHp

  return (
    <div className={`relative flex h-full flex-col ${shake ? 'animate-shake' : ''}`}>
      {combo >= 5 && <div className="anim-fireglow pointer-events-none absolute inset-0 z-40" aria-hidden />}
      {levelUp && (
        <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center">
          <div className="anim-lvl text-center">
            <div className="text-px36 text-gold">LEVEL UP</div>
            <div className="text-px24 text-bright">LV.{levelUp}</div>
          </div>
        </div>
      )}
      {hurt && (
        <div
          className="pointer-events-none absolute inset-0 z-40"
          style={{ boxShadow: 'inset 0 0 28px 8px color-mix(in srgb, var(--wq-fail) 45%, transparent)' }}
          aria-hidden
        />
      )}

      {/* 战斗顶栏：返回 / 进度 / 模式 / 连击倍率 */}
      <div className="wq-panel-glass flex items-center gap-2.5 border-b border-edge px-3 py-2.5 backdrop-blur-md">
        <button
          onClick={() => {
            if (answeredCountRef.current > 0 && !finished) {
              if (!window.confirm(`已答 ${answeredCountRef.current} 题，已作答记录会保留。确定退出本轮？`)) return
            }
            onExit()
          }}
          aria-label="退出战斗"
          className="wq-control flex h-9 w-9 shrink-0 items-center justify-center border border-edge bg-panel-2 text-dim hover:border-gold hover:text-bright"
        >
          <Icon name="arrow-right" size={16} className="rotate-180" />
        </button>

        {title && (
          <span className="wq-pill wq-gold-badge hidden shrink-0 px-2.5 py-0.5 text-xs font-bold sm:inline-flex">
            {title}
          </span>
        )}

        <div className="min-w-0 flex-1">
          <PixelBar value={Math.min(index, progressTotal)} max={progressTotal} color="var(--wq-gold)" label="本轮进度" />
        </div>

        {mode === 'blitz' ? (
          <span
            className={`wq-pill inline-flex shrink-0 items-center gap-1 px-2.5 py-1 font-mono text-xs font-bold tnum ${
              blitzLeftSec <= 10 ? 'wq-fail-badge' : 'wq-gold-badge'
            }`}
            role="timer"
            aria-label={`剩余 ${blitzLeftSec} 秒`}
          >
            <Icon name="clock" size={14} />{blitzLeftSec}s
          </span>
        ) : (
          <button
            onClick={() => {
              const next = !challenge
              setChallenge(next)
              rememberAppearance('wq:challenge', next ? '1' : '0')
            }}
            aria-pressed={challenge}
            aria-label={challenge ? '关闭限时挑战' : '开启限时挑战'}
            title={challenge ? '限时挑战中：点击关闭' : '限时挑战：每题倒计时'}
            className={`wq-control flex h-9 w-9 shrink-0 items-center justify-center border ${
              challenge ? 'wq-active-tint text-gold' : 'border-edge bg-panel-2 text-dim hover:text-bright'
            }`}
          >
            <Icon name="clock" size={16} />
          </button>
        )}

        {combo >= 2 && (
          <span
            key={combo}
            className={`anim-combo wq-pill inline-flex shrink-0 items-center gap-1 px-2.5 py-0.5 text-xs font-extrabold tnum ${
              combo >= 10 ? 'wq-fail-badge' : combo >= 5 ? 'wq-gold-badge' : 'bg-panel-2 text-bright'
            }`}
          >
            {combo >= 3 && <Icon name="flame" size={13} className="anim-flame text-gold" />}
            {combo} 连{fever.label ? ` · ${fever.label}` : ''}
          </span>
        )}
        <span className="shrink-0 font-mono text-xs font-semibold text-dim tnum">
          {Math.min(index + 1, progressTotal)}/{progressTotal}
        </span>
      </div>

      {/* 限时进度条 */}
      {challenge && mode !== 'blitz' && !answered && !finished && (
        <div className="h-1.5 w-full bg-panel-2" role="timer" aria-label="剩余时间">
          <div
            className="h-full transition-[width] duration-100"
            style={{
              width: `${timeLeftPct * 100}%`,
              background: timeLeftPct > 0.5 ? 'var(--wq-pass)' : timeLeftPct > 0.25 ? 'var(--wq-gold)' : 'var(--wq-fail)',
            }}
          />
        </div>
      )}

      {/* 主内容容器：紧凑平衡，消除旧版 55% 死空屏 */}
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 md:p-5">
        {/* RPG 对战舞台：左勇者护盾 + 右词怪血条与图鉴身份 */}
        <div className="pixel-frame relative overflow-hidden bg-panel p-4">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            {/* 我方勇者 */}
            <div className="flex flex-col items-center gap-2">
              <div className="flex items-center gap-1" aria-label={`护盾 ${heroShields}/3`}>
                {[0, 1, 2].map((i) => (
                  <Icon
                    key={i}
                    name="shield"
                    size={16}
                    className={i < heroShields ? 'text-pass' : 'text-edge opacity-40'}
                  />
                ))}
              </div>
              <div className={slash ? 'anim-hop' : ''}>
                <Mascot
                  stage={rankFromPower(profile?.powerPeak ?? 0).rank.mascotStage}
                  size={56}
                  mood={hurt ? 'sad' : answered?.correct ? 'happy' : 'idle'}
                  skin={profile?.mascot.skin}
                />
              </div>
              <span className="text-xs font-semibold text-dim">{profile?.mascot.name ?? '阿词'}</span>
            </div>

            {/* 中央交锋徽标 */}
            <div className="flex flex-col items-center gap-1">
              <span className="wq-pill border border-edge bg-panel-2 px-2.5 py-0.5 font-mono text-[11px] font-bold text-dim">
                VS
              </span>
              <span className="text-[11px] font-medium text-dim">
                {MODE_LABEL[question?.kind ?? 'choice-word']} · {current?.isReview ? '复习' : '新词'}
              </span>
            </div>

            {/* 敌方词怪 + 实时 HP 血条 */}
            <div className="flex flex-col items-center gap-1.5">
              <div className="w-full max-w-[140px]">
                <div className="mb-1 flex items-center justify-between gap-1 text-[11px]">
                  <span className={`truncate font-bold ${isBoss ? 'text-gold' : 'text-bright'}`}>{enemy.name}</span>
                  <span className="font-mono text-dim tnum">{enemyHpNow}/{enemy.maxHp}</span>
                </div>
                <PixelBar value={enemyHpNow} max={enemy.maxHp} color={isBoss ? 'var(--wq-gold)' : 'var(--wq-fail)'} label="词怪血量" />
              </div>

              <div className={`relative ${hurt ? 'anim-lunge' : ''}`}>
                <Monster weight={currentWeight} word={current?.word.word} dying={dying} size={64} />
                {slash && (
                  <span
                    className="anim-slash pointer-events-none absolute top-1/2 left-1/2 h-2 w-28 -translate-y-1/2 bg-white"
                    style={{ boxShadow: '0 0 14px 4px rgba(255,255,255,.85)' }}
                    aria-hidden
                  />
                )}
                {floats.map((f) => (
                  <span
                    key={f.id}
                    className={`anim-float pointer-events-none absolute -top-2 left-1/2 whitespace-nowrap ${f.cls}`}
                    style={{ marginLeft: f.dx }}
                  >
                    {f.text}
                  </span>
                ))}
              </div>
              {isBoss && (
                <span className="wq-pill wq-gold-badge px-2 py-0.5 text-[11px] font-bold">
                  BOSS · 击破 +{BOSS_BONUS_XP} XP
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 题目卡片 + 交互作答区 */}
        {!answered && !question && (
          <div className="pixel-frame flex flex-col items-center gap-3 bg-panel p-5">
            <p className="readable text-sm text-dim" role="status">{questionError || '正在准备本题…'}</p>
            {questionError && <PixelButton onClick={() => setQuestionLoadAttempt((attempt) => attempt + 1)}>重试本题</PixelButton>}
          </div>
        )}
        {!answered && question && (
          <div className="pixel-frame flex flex-col gap-4 bg-panel p-5">
            <div className="text-center text-xs font-semibold text-dim">{KIND_HINT[question.kind]}</div>

            {showWord && (
              <div className="text-center">
                <div className="text-px36 text-bright" lang="en">{question.word.word}</div>
                {question.word.phonetic && (
                  <div className="ipa-phonetic mt-1.5 text-dim">/{question.word.phonetic}/</div>
                )}
                <div className="mt-2.5 flex justify-center">
                  <PixelButton size="sm" variant="ghost" icon="speaker" ariaLabel="朗读单词" onClick={() => void speak(question.word.word)}>
                    朗读发音<span className="hidden sm:inline"> (Space)</span>
                  </PixelButton>
                </div>
              </div>
            )}

            {question.kind === 'choice-meaning' && (
              <div className="readable px-2 text-center text-xl font-bold leading-snug text-bright">
                {primaryMeaning(question.word)}
              </div>
            )}

            {question.kind === 'spell' && (
              <div className="text-center">
                <div className="readable px-2 text-lg font-bold leading-snug text-bright">{question.word.definition}</div>
                {question.word.phonetic && <div className="ipa-phonetic mt-1.5 text-dim">/{question.word.phonetic}/</div>}
              </div>
            )}

            {isListening && (
              <div className="flex flex-col items-center gap-2 py-1">
                <PixelButton variant="primary" icon="speaker" onClick={() => void speak(question.word.word)}>
                  播放单词发音<span className="hidden sm:inline"> (Space)</span>
                </PixelButton>
                <span className="text-xs text-dim">可反复重听，支持键盘快捷操作</span>
              </div>
            )}

            {/* 四选一选项组 */}
            {question.options && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {question.options.map((opt, i) => (
                  <button
                    key={`${opt}-${i}`}
                    disabled={Boolean(answered)}
                    onClick={() => void onChoice(opt)}
                    className={`pixel-btn grid grid-cols-[24px_1fr] items-center gap-2.5 px-3.5 py-3.5 text-left ${
                      question.kind === 'choice-word' ? 'readable text-[15px] font-medium' : 'font-semibold'
                    }`}
                  >
                    <span className="wq-pill flex h-6 w-6 items-center justify-center bg-panel font-mono text-xs font-bold text-dim">
                      {'ABCD'[i]}
                    </span>
                    <span className="min-w-0 break-words">{opt}</span>
                  </button>
                ))}
              </div>
            )}

            {/* 拼写题：字母槽实时反馈 + 渐进首字母提示（类 Qwerty-Learner 手感） */}
            {isSpell && (
              <form
                className="flex flex-col gap-3"
                onSubmit={(e) => {
                  e.preventDefault()
                  void onSubmitSpell()
                }}
              >
                {/* 字母槽位可视化 */}
                <div className="flex flex-wrap justify-center gap-1.5" aria-hidden="true">
                  {question.answer.split('').map((ch, idx) => {
                    const userChar = typed[idx]
                    const isHinted = idx < hintRevealed
                    const matched = userChar ? userChar.toLowerCase() === ch.toLowerCase() : false
                    return (
                      <span
                        key={idx}
                        className={`wq-control flex h-9 w-7 items-center justify-center border font-mono text-base font-bold ${
                          userChar
                            ? matched
                              ? 'wq-pass-tint'
                              : 'wq-fail-tint'
                            : isHinted
                              ? 'wq-active-tint text-gold'
                              : 'border-edge bg-panel-2 text-dim'
                        }`}
                      >
                        {userChar || (isHinted ? ch : '·')}
                      </span>
                    )
                  })}
                </div>

                <input
                  ref={inputRef}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  disabled={Boolean(answered)}
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-label="拼写答案"
                  placeholder="输入拼写后回车"
                  className="pixel-input w-full px-4 py-3 text-center font-mono text-xl font-bold tracking-widest"
                />
                <div className="grid grid-cols-[auto_1fr] gap-2.5">
                  <PixelButton
                    type="button"
                    variant="ghost"
                    icon="spark"
                    disabled={hintRevealed >= Math.max(1, question.answer.length - 1)}
                    onClick={() => {
                      const next = Math.min(question.answer.length - 1, hintRevealed + 1)
                      setHintRevealed(next)
                      if (!typed) setTyped(question.answer.slice(0, next))
                      inputRef.current?.focus()
                    }}
                  >
                    提示字母
                  </PixelButton>
                  <PixelButton type="submit" variant="primary" onClick={() => void onSubmitSpell()}>
                    确认攻击 (Enter)
                  </PixelButton>
                </div>
              </form>
            )}
          </div>
        )}

        {/* 作答即时反馈卡 */}
        {answered && question && (
          <div className="animate-pop space-y-3">
            <div
              className="pixel-frame bg-panel p-5"
              style={{ borderColor: answered.correct ? 'var(--wq-pass)' : 'var(--wq-fail)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className={`flex items-center gap-1.5 text-sm font-bold ${answered.correct ? 'text-pass' : 'text-fail'}`}>
                  <Icon name={answered.correct ? 'check' : 'cross'} size={18} />
                  {answered.correct ? '击中要害！' : '词怪反击，已加入本轮重练'}
                </div>
                <PixelButton size="sm" variant="ghost" icon="speaker" ariaLabel="朗读单词" onClick={() => void speak(question.word.word)}>
                  朗读
                </PixelButton>
              </div>

              <div className="mt-2 flex flex-wrap items-baseline gap-3">
                <div className="text-2xl font-extrabold text-bright" lang="en">{question.word.word}</div>
                {question.word.phonetic && <div className="ipa-phonetic text-dim">/{question.word.phonetic}/</div>}
              </div>

              <div className="readable mt-2 whitespace-pre-line text-[15px] leading-relaxed text-bright">
                {question.word.definition}
              </div>

              {wordRoots.length > 0 && (
                <div className="wq-border-soft mt-3 border-t pt-3">
                  <div className="mb-1.5 text-xs font-semibold text-dim">词根拆解</div>
                  <ul className="space-y-1">
                    {wordRoots.slice(0, 3).map((r) => (
                      <li key={r.id} className="flex items-baseline gap-2 text-xs">
                        <span className="font-mono font-bold text-gold">{r.form}</span>
                        <span className="text-dim">{r.cls}</span>
                        <span className={`min-w-0 flex-1 truncate ${r.meaningZh ? 'text-bright' : 'text-dim'}`}>{r.meaning}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {(question.kind === 'spell' || question.kind === 'listen-spell') && !answered.correct && typed.trim() && (
                <div className="wq-border-soft mt-3 border-t pt-3 text-xs">
                  <div className="mb-1 text-dim">拼写对比</div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-sm">
                    <span><span className="font-sans text-xs text-dim">你写的 </span><span className="text-fail">{typed.trim()}</span></span>
                    <span><span className="font-sans text-xs text-dim">正确 </span><span className="font-bold text-pass">{question.word.word}</span></span>
                  </div>
                </div>
              )}

              {/* FSRS 记忆强度环 */}
              <div className="wq-border-soft mt-4 flex items-center gap-3.5 border-t pt-3">
                {(() => {
                  const stab = reviewedStat?.fsrs.stability ?? 0
                  const pct = Math.min(1, stab / 45)
                  const C = 2 * Math.PI * 16
                  const color = reviewedStat?.state === 'mastered' ? 'var(--wq-pass)' : reviewedStat?.state === 'review' ? 'var(--wq-gold)' : 'var(--wq-fail)'
                  return (
                    <div className="relative h-11 w-11 shrink-0" role="img" aria-label={`FSRS 估算记忆强度约 ${Math.round(stab)} 天`}>
                      <svg width="44" height="44" viewBox="0 0 44 44">
                        <circle cx="22" cy="22" r="16" fill="none" stroke="var(--wq-panel-2)" strokeWidth="4.5" />
                        <circle
                          cx="22"
                          cy="22"
                          r="16"
                          fill="none"
                          stroke={color}
                          strokeWidth="4.5"
                          strokeLinecap="round"
                          strokeDasharray={`${(pct * C).toFixed(1)} ${C.toFixed(1)}`}
                          transform="rotate(-90 22 22)"
                        />
                      </svg>
                      <span className="absolute inset-0 flex items-center justify-center font-mono text-xs font-bold tnum" style={{ color }}>
                        {Math.round(stab)}
                      </span>
                    </div>
                  )
                })()}
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-bright">
                    记忆强度（FSRS 估算）约 {Math.round(reviewedStat?.fsrs.stability ?? 0)} 天 · {reviewedStat?.state === 'mastered' ? '已掌握' : reviewedStat?.state === 'review' ? '复习中' : '学习中'}
                  </div>
                  <div className="mt-0.5 text-xs text-dim">
                    {(reviewedStat?.productionCorrectCount ?? 0) > 0 ? `已记录 ${reviewedStat?.productionCorrectCount} 次主动拼写` : '待完成一次准确拼写或听写'}
                  </div>
                  <div className="mt-0.5 text-xs text-dim">
                    下次复习：{answered.nextDue ? formatDue(answered.nextDue) : '已加入队列'}
                  </div>
                </div>
              </div>
            </div>

            {!showRating && (
              <PixelButton className="w-full !py-3" variant="primary" onClick={advance}>
                继续
              </PixelButton>
            )}
          </div>
        )}
      </div>

      {/* 手动覆盖 FSRS 评级 */}
      {answered && !showRating && (
        <div className="border-t border-edge bg-panel px-4 py-2">
          <button className="w-full text-xs text-dim underline decoration-dotted hover:text-bright" onClick={() => setShowRating(true)}>
            觉得系统估分不准？手动调整记忆评级
          </button>
        </div>
      )}
      {answered && showRating && question && (
        <div className="grid grid-cols-4 gap-2 border-t border-edge bg-panel p-2.5">
          {[1, 2, 3, 4].map((r) => (
            <button
              key={r}
              className={`pixel-btn pixel-btn-sm ${r === 1 ? 'pixel-btn-fail' : r === 4 ? 'pixel-btn-pass' : ''}`}
              onClick={async () => {
                if (!question || !answered.logId) return
                const res = await overrideRating(question.word.id, answered.logId, r as 1 | 2 | 3 | 4)
                if (res) setAnswered((a) => (a ? { ...a, nextDue: res.nextDue } : a))
                setShowRating(false)
                advance()
              }}
            >
              {['忘记', '困难', '记得', '简单'][r - 1]}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Row({
  label,
  value,
  accent,
  style,
}: {
  label: string
  value: string
  accent?: 'gold' | 'pass' | 'fail'
  style?: React.CSSProperties
}) {
  const color =
    accent === 'gold' ? 'text-gold font-bold' : accent === 'pass' ? 'text-pass font-bold' : accent === 'fail' ? 'text-fail font-bold' : 'text-bright font-semibold'
  return (
    <div className="wq-border-subtle anim-rowin flex items-center justify-between border-b pb-2 text-sm" style={style}>
      <dt className="text-dim">{label}</dt>
      <dd className={`${color} tnum`}>{value}</dd>
    </div>
  )
}

function formatDue(ts: number): string {
  const diff = ts - Date.now()
  if (diff <= 0) return '现在'
  const min = Math.round(diff / 60000)
  if (min < 60) return `${Math.max(1, min)} 分钟后`
  const hours = Math.round(min / 60)
  if (hours < 24) return `${hours} 小时后`
  const days = Math.round(hours / 24)
  if (days < 30) return `${days} 天后`
  return `${Math.round(days / 30)} 个月后`
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0
  if (Math.abs(a.length - b.length) > 2) return 99
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 0; j <= b.length; j++) dp[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    }
  }
  return dp[a.length][b.length]
}
