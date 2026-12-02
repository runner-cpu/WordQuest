import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, dateKeyOffset, todayKey } from '../db/database'
import { ensureProfile, getDaily } from '../core/profile'
import { planSession, todayProgress } from '../core/session'
import { claimChest, ensureTodayQuests, getTodayQuests } from '../core/progress'
import { levelProgress, rankFromPower } from '../core/game'
import { daysUntil, examDateInfo } from '../core/exam'
import { BOOKS, bookName, importedBookCounts, wordsForBook } from '../core/wordbook'
import { Mascot, Panel, PixelBar, PixelButton, SectionHead } from '../ui/Pixel'
import { Icon } from '../ui/icons'
import { useUi } from '../state/ui'
import { useBattle, type BattleMode } from '../state/battle'
import { useStudyClock } from '../state/useStudyClock'
import { buildWeeklyReport, markWeeklySeen, weeklySeen, type WeeklyReport } from '../core/weekly'
import { DEFAULT_DAILY_NEW_TARGET, isFamiliar } from '../core/vocabProgress'
import { buildCetStudyPlan } from '../core/cetStudyPlan'
import { CET_PAPER_SOURCES } from '../data/cetPaperSources'
import type { BookId } from '../types/model'

const MASCOT_LINES = [
  '先来 3 分钟热身，连击火苗就不会熄灭。',
  '把新词打进真题语境，记忆会牢一倍。',
  '每天拿下几只词怪，考前一点不慌。',
  '复习旧词收益最高，先把到期怪清掉吧。',
  '状态不错，挑一个顺手的模式出发。',
]

const AdventureHub = lazy(() => import('./AdventureHub').then((module) => ({ default: module.AdventureHub })))
const CetPrepHub = lazy(() => import('./CetPrepHub').then((module) => ({ default: module.CetPrepHub })))
const AchievementTracker = lazy(() => import('./AchievementGallery').then((module) => ({ default: module.AchievementTracker })))

export function TodayPage() {
  const profile = useUi((s) => s.profile)
  const setProfile = useUi((s) => s.setProfile)
  const pushToast = useUi((s) => s.pushToast)
  const setTab = useUi((s) => s.setTab)
  const openCetPrep = useUi((s) => s.openCetPrep)
  const openBattle = useBattle((s) => s.open)
  const now = useStudyClock()
  const day = todayKey(new Date(now))
  const studyBook: BookId = BOOKS.find((b) => b.id === profile?.studyBook)?.id ?? (profile?.examType === 'cet6' ? 'cet6-core' : 'cet4-core')
  const startLock = useRef(false)
  const chestLock = useRef(false)
  const [starting, setStarting] = useState<BattleMode | null>(null)
  const [claiming, setClaiming] = useState(false)
  const [startError, setStartError] = useState('')
  const [weekly, setWeekly] = useState<WeeklyReport | null>(null)
  const [extraTab, setExtraTab] = useState<'adventure' | 'insights'>('adventure')

  const bookCounts = useLiveQuery(() => importedBookCounts(), [])
  const effectiveBook = (bookCounts?.get(studyBook) ?? 0) > 0
    ? studyBook
    : BOOKS.find((b) => (bookCounts?.get(b.id) ?? 0) > 0)?.id ?? studyBook
  const usingFallback = bookCounts !== undefined && effectiveBook !== studyBook
  const daily = useLiveQuery(() => getDaily(day), [day])
  const prog = useLiveQuery(() => todayProgress(), [now])
  const bookDue = useLiveQuery(async () => {
    const ids = new Set((await wordsForBook(effectiveBook)).map((w) => w.id))
    return db.stats.where('fsrs.due').belowOrEqual(now).filter((s) => s.fsrs.reps > 0 && ids.has(s.wordId) && !isFamiliar(profile ?? undefined, s.wordId)).count()
  }, [effectiveBook, now, profile?.familiarWords])
  const quests = useLiveQuery(() => getTodayQuests(), [day, now])
  const targetLevel = profile?.examType ?? 'cet4'
  const paperStudies = useLiveQuery(async () => {
    const sourceIds = new Set(CET_PAPER_SOURCES.filter((source) => source.level === targetLevel).map((source) => source.id))
    return (await db.cetPapers.toArray()).filter((study) => sourceIds.has(study.sourceId))
  }, [targetLevel])
  const recentDays = useLiveQuery(async () => {
    const keys = Array.from({ length: 7 }, (_, i) => dateKeyOffset(i - 6, new Date(now)))
    const rows = await db.dailyLogs.bulkGet(keys)
    return keys.map((date, i) => ({ date, log: rows[i] }))
  }, [day])

  useEffect(() => {
    void ensureTodayQuests().catch(() => pushToast('今日任务暂时无法读取，请刷新后重试'))
    if (!weeklySeen()) void buildWeeklyReport().then((r) => { if (r && r.answered > 0) setWeekly(r) }).catch(() => {})
  }, [day, pushToast])

  const rank = rankFromPower(profile?.powerPeak ?? 0)
  const lp = levelProgress(profile?.xp ?? 0)
  const daysLeft = daysUntil(profile?.examDate, new Date(now))
  const dateInfo = examDateInfo(profile?.examDate)
  const questsDone = quests?.progress.filter((p, i) => p >= quests.defs[i].target).length ?? 0
  const due = bookDue ?? 0
  const target = profile?.dailyNewTarget ?? DEFAULT_DAILY_NEW_TARGET
  const learned = daily?.newLearned ?? 0
  const loading = bookCounts === undefined || daily === undefined || prog === undefined || bookDue === undefined
  const complete = !loading && learned >= target && due === 0
  const line = MASCOT_LINES[Number(day.split('-').join('')) % MASCOT_LINES.length]
  const recentTotal = recentDays?.reduce((sum, d) => sum + (d.log ? d.log.newLearned + d.log.reviewsDone : 0), 0) ?? 0
  const recentMax = Math.max(1, ...(recentDays?.map((d) => (d.log?.newLearned ?? 0) + (d.log?.reviewsDone ?? 0)) ?? []))
  const studyPlan = paperStudies === undefined ? undefined : buildCetStudyPlan({ examDate: profile?.examDate, cetFoundation: profile?.cetFoundation }, paperStudies, new Date(now))

  async function start(mode: BattleMode = 'standard') {
    if (startLock.current) return
    startLock.current = true
    setStarting(mode)
    setStartError('')
    try {
      if ((bookCounts?.get(effectiveBook) ?? 0) === 0) {
        pushToast('还没有词书，先下载一本')
        setTab('words')
        return
      }
      const plan = await planSession([effectiveBook], mode === 'spark' ? Math.max(5, target) : target)
      const pool = await wordsForBook(effectiveBook, 400)
      const knownIds = new Set((await db.stats.filter((s) => s.fsrs.reps > 0).toArray()).map((s) => s.wordId))

      if (mode === 'blitz') {
        // 60 秒闪电连击：优先抽到期词与已学词，不足时从当前词书补齐 16 词高能冲刺
        const picked = [...plan.reviews, ...plan.news].slice(0, 16)
        const pickedIds = new Set(picked.map((w) => w.id))
        const extras = pool.filter((w) => !pickedIds.has(w.id)).slice(0, Math.max(0, 16 - picked.length))
        const reviews = picked.filter((w) => knownIds.has(w.id))
        const news = [...picked.filter((w) => !knownIds.has(w.id)), ...extras]
        if (reviews.length + news.length === 0) {
          pushToast('这本词书暂时没有可练习的单词')
          return
        }
        openBattle({
          reviews,
          news,
          pool,
          knownWords: pool.filter((w) => knownIds.has(w.id)),
          mode: 'blitz',
          title: '60 秒闪电连击',
        })
        return
      }

      if (plan.reviews.length === 0 && plan.news.length === 0) {
        if (mode === 'spark' && pool.length > 0) {
          const quick = pool.slice(0, 5)
          openBattle({ reviews: quick, news: [], pool, knownWords: pool.filter((w) => knownIds.has(w.id)), mode: 'spark', title: '3 分钟保火苗' })
          return
        }
        pushToast(learned >= target ? '今日新词目标已完成，可以刷真题或练听力啦' : '这本词书暂时没有待学内容，可到「单词」页查看')
        return
      }

      const cap = mode === 'spark' ? 5 : 24
      const reviews = plan.reviews.slice(0, cap)
      const news = plan.news.slice(0, Math.max(0, cap - reviews.length))
      const remaining = plan.reviews.length + plan.news.length - reviews.length - news.length
      if (mode === 'standard' && remaining > 0) {
        pushToast(`本轮 ${reviews.length + news.length} 题，还有 ${remaining} 题可再来一轮`)
      }
      const reviewIds = new Set(reviews.map((w) => w.id))
      openBattle({
        reviews,
        news,
        pool,
        knownWords: pool.filter((w) => knownIds.has(w.id) && !reviewIds.has(w.id)),
        mode,
        title: mode === 'spark' ? '3 分钟保火苗' : undefined,
      })
    } catch {
      setStartError('学习队列暂时无法准备，请重试。已保存的学习记录会保留。')
    } finally {
      startLock.current = false
      setStarting(null)
    }
  }

  async function openChest() {
    if (chestLock.current) return
    chestLock.current = true
    setClaiming(true)
    try {
      const res = await claimChest()
      if (res) {
        setProfile(await ensureProfile())
        pushToast(`宝箱开启：+${res.coins} 金币${res.fragment ? '，另得主题碎片' : ''}`, 'levelup')
      }
    } catch {
      pushToast('宝箱暂时无法开启，请稍后重试')
    } finally {
      chestLock.current = false
      setClaiming(false)
    }
  }

  return (
    <div className="space-y-5 p-4 pb-8 md:p-6 md:pb-10">
      {/* 移动端紧凑状态条（桌面端已集成到侧边栏勇者名片，不再重复） */}
      <div className="flex flex-wrap items-center justify-between gap-2 wq-surface px-3.5 py-2.5 md:hidden">
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-bold text-bright">LV.{lp.level} · {rank.rank.name}</span>
          <div className="w-16"><PixelBar value={lp.into} max={lp.span} color="var(--wq-gold)" label="等级经验" /></div>
        </div>
        <div className="flex items-center gap-3 text-xs font-semibold tnum">
          <span className="inline-flex items-center gap-1 text-pass"><Icon name="flame" size={14} />{profile?.streak ?? 0} 天</span>
          <span className="inline-flex items-center gap-1 text-gold"><Icon name="coin" size={14} />{profile?.coins ?? 0}</span>
        </div>
      </div>

      {/* 本周建议主攻（可跳过的轻量阶段建议） */}
      <section aria-labelledby="weekly-study-focus-title" aria-busy={studyPlan === undefined}>
        <Panel className="!p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 basis-64">
              <h2 id="weekly-study-focus-title" className="text-xs font-bold tracking-wide text-gold">本周建议主攻</h2>
              {studyPlan ? (
                <>
                  <p className="readable mt-1.5 text-base font-bold leading-snug text-bright">
                    {studyPlan.stageLabel} · {studyPlan.title}
                  </p>
                  <p className="readable mt-1 text-sm leading-relaxed text-dim">
                    {studyPlan.stageReason} {studyPlan.reason}
                  </p>
                  {studyPlan.coverageNote && (
                    <p className="readable mt-1 text-xs leading-relaxed text-dim">{studyPlan.coverageNote}</p>
                  )}
                </>
              ) : (
                <p className="readable mt-1.5 text-sm text-dim">正在读取本机练习记录…</p>
              )}
            </div>
            {studyPlan && (
              <PixelButton
                size="sm"
                icon="target"
                onClick={() => {
                  if (studyPlan.target === 'vocabulary') setTab('words')
                  else if (studyPlan.target === 'listening') setTab('listening')
                  else openCetPrep()
                }}
              >
                {studyPlan.target === 'vocabulary' ? '去巩固词汇' : studyPlan.target === 'listening' ? '去练听力' : studyPlan.section?.pending ? '去备考台订正' : '去练真题'}
              </PixelButton>
            )}
          </div>
          <p className="readable wq-border-soft mt-3 border-t pt-2 text-xs text-dim">
            依据你的选项与本机练习记录安排，不是能力诊断；所有功能都可直接使用。
          </p>
        </Panel>
      </section>

      {/* 顶部 Bento 双核心：左侧主战场行动卡 + 右侧每日任务与火苗 */}
      <div className="today-layout">
        <Panel className="wq-border-gold-soft relative flex flex-col overflow-hidden !p-5 md:!p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-px24 text-bright">今天的学习</h2>
              <p className="mt-0.5 text-xs font-medium text-dim">
                目标 {profile?.examType === 'cet6' ? 'CET-6' : 'CET-4'} · {bookName(effectiveBook)}
              </p>
            </div>
            <button
              type="button"
              className="wq-pill inline-flex min-h-[36px] items-center gap-1.5 border border-edge bg-panel-2 px-3 py-1 text-xs font-semibold text-dim transition-colors hover:border-gold hover:text-gold"
              onClick={() => setTab('words')}
            >
              <Icon name="book" size={15} />换词书<Icon name="arrow-right" size={14} />
            </button>
          </div>
          {usingFallback && <p className="readable mt-1.5 text-xs text-dim">{bookName(studyBook)}尚未下载，当前使用已下载词书。</p>}

          {/* 吉祥物互动区 */}
          <div className="my-4 flex items-center gap-4 wq-surface p-3.5">
            <Mascot stage={rank.rank.mascotStage} size={64} mood={complete ? 'happy' : 'idle'} skin={profile?.mascot.skin} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-gold">{profile?.mascot.name ?? '阿词'}</span>
                <span className="wq-pill bg-panel px-2 py-0.5 text-[11px] font-semibold text-dim">{rank.rank.name}</span>
              </div>
              <p className="readable mt-1 text-sm text-bright">
                {complete ? '今日词汇目标已清空，去刷一套真题检验手感吧。' : due > 0 ? `有 ${due} 只复习词怪正在集结，先击败它们收益最高。` : line}
              </p>
            </div>
          </div>

          {/* 核心 3 指标（干净留白分层，不用繁琐嵌套边框） */}
          <div className="grid grid-cols-3 gap-3 py-2" aria-busy={loading}>
            <StudyStat label="待复习" value={loading ? '…' : due} tone={due > 0 ? 'text-gold' : 'text-bright'} />
            <StudyStat label="今日新词" value={loading ? '…' : learned} tone="text-pass" />
            <StudyStat label="累计掌握" value={loading ? '…' : prog?.masteredCount ?? 0} />
          </div>

          <div className="mb-4 mt-2 space-y-1.5">
            <div className="flex justify-between gap-2 text-xs font-medium text-dim">
              <span>每日新词目标</span>
              <span className="font-mono font-semibold text-bright tnum">{learned} / {target}</span>
            </div>
            <PixelBar value={learned} max={target} color="var(--wq-gold)" label="每日新词目标" />
          </div>

          {/* 主行动按钮 + 防弃坑双快启模式 */}
          <div className="mt-auto space-y-2.5">
            <PixelButton
              variant="primary"
              className="w-full !py-3 text-base"
              icon={complete ? 'target' : 'sword'}
              onClick={() => { if (complete) openCetPrep(); else void start('standard') }}
              disabled={Boolean(starting) || loading}
              aria-busy={starting === 'standard'}
            >
              {starting === 'standard' ? '正在准备学习…' : loading ? '正在读取进度…' : complete ? '选择一项备考训练' : due > 0 ? '继续学习' : '开始今日学习'}
            </PixelButton>

            <div className="grid grid-cols-2 gap-2.5">
              <PixelButton
                size="sm"
                variant="default"
                icon="flame"
                className="w-full"
                onClick={() => void start('spark')}
                disabled={Boolean(starting) || loading}
                aria-busy={starting === 'spark'}
              >
                {starting === 'spark' ? '准备中…' : '3分钟保火苗'}
              </PixelButton>
              <PixelButton
                size="sm"
                variant="default"
                icon="lightning"
                className="w-full"
                onClick={() => void start('blitz')}
                disabled={Boolean(starting) || loading}
                aria-busy={starting === 'blitz'}
              >
                {starting === 'blitz' ? '准备中…' : '60秒闪电连击'}
              </PixelButton>
            </div>
          </div>

          <p className="mt-2.5 text-center text-xs text-dim">
            {complete ? '今日新词与到期复习均已完成 · 随时可加练冲榜' : '标准轮最多 24 题 · 没空时点「3分钟保火苗」5 词即可续连击'}
          </p>
          {startError && <p className="readable mt-2 text-xs font-medium text-fail" role="alert">{startError}</p>}
        </Panel>

        {/* 右栏：今日任务 + 紧凑考期/连击状态卡（合二为一，彻底消除空白废卡片） */}
        <Panel className="flex flex-col !p-5 md:!p-6">
          <SectionHead right={`${questsDone}/3`}>今日任务</SectionHead>
          <ul className="mb-4 space-y-3.5" aria-busy={!quests}>
            {quests ? quests.defs.map((d, i) => {
              const p = quests.progress[i]
              const done = p >= d.target
              return (
                <li key={d.id}>
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                    <span className={`flex items-center gap-2 font-medium ${done ? 'text-pass' : 'text-bright'}`}>
                      <Icon name={done ? 'check' : 'target'} size={16} />{d.name}
                    </span>
                    <span className="shrink-0 font-mono text-xs text-dim tnum">
                      {done && d.target === 0 ? '已完成' : `${Math.round(p)}/${d.target}`}
                    </span>
                  </div>
                  <PixelBar
                    value={done && d.target === 0 ? 1 : p}
                    max={Math.max(1, d.target)}
                    color={done ? 'var(--wq-pass)' : 'var(--wq-gold)'}
                    label={d.name}
                  />
                </li>
              )
            }) : [0, 1, 2].map((i) => <li key={i} className="wq-control h-11 animate-pulse bg-panel-2" aria-hidden />)}
          </ul>

          <PixelButton
            className="w-full"
            variant={questsDone === 3 && !quests?.row.chestOpened ? 'primary' : 'default'}
            icon="gift"
            onClick={() => void openChest()}
            disabled={questsDone < 3 || Boolean(quests?.row.chestOpened) || claiming}
            aria-busy={claiming}
          >
            {claiming ? '正在开启…' : quests?.row.chestOpened ? '今日宝箱已开启' : questsDone === 3 ? '开启每日宝箱 (+30 金币)' : '完成全部任务开宝箱'}
          </PixelButton>
          <p className="mt-1.5 text-center text-xs text-dim">累计开箱 5 次必得稀有主题碎片</p>

          {/* 紧凑备考脉冲条：替代原来两大块占满全宽的空卡片 */}
          <div className="mt-auto pt-4">
            <div className="wq-border-soft grid grid-cols-2 gap-2.5 border-t pt-4">
              <div className="wq-surface p-3">
                <div className="flex items-center gap-1.5 text-xs text-dim">
                  <Icon name="clock" size={14} className="text-gold" />考试倒计时
                </div>
                <div className="mt-1 text-lg font-extrabold text-gold tnum">
                  {daysLeft == null ? '未设置' : daysLeft < 0 ? '已结束' : daysLeft === 0 ? '今天' : `${daysLeft} 天`}
                </div>
                <div className="mt-0.5 truncate text-[11px] text-dim">
                  {profile?.examDate ? `${profile.examDate} · ${dateInfo.label}` : '在设置中选择考期'}
                </div>
              </div>
              <div className="wq-surface p-3">
                <div className="flex items-center gap-1.5 text-xs text-dim">
                  <Icon name="flame" size={14} className="text-pass" />连续打卡
                </div>
                <div className="mt-1 text-lg font-extrabold text-pass tnum">{profile?.streak ?? 0} 天</div>
                <div className="mt-0.5 truncate text-[11px] text-dim">
                  {profile?.freezes ? `保底冻结券 ${profile.freezes} 张` : `今日已复习 ${daily?.reviewsDone ?? 0} 词`}
                </div>
              </div>
            </div>
          </div>
        </Panel>
      </div>

      {/* 四六级备考台（23 套真题 + 错题攻坚 + 原创专项） */}
      <div id="cet-prep">
        <Suspense fallback={<Panel className="!p-5"><p className="text-sm text-dim" role="status">正在打开备考台…</p></Panel>}>
          <CetPrepHub />
        </Suspense>
      </div>

      {/* 拓展冒险与趋势区：用干净双栏切换取代冗长堆叠 */}
      <section aria-label="情景冒险与学习动态" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex gap-1.5 wq-surface p-1" role="tablist" aria-label="切换拓展视图">
            <button
              type="button"
              role="tab"
              aria-selected={extraTab === 'adventure'}
              onClick={() => setExtraTab('adventure')}
              className={`wq-control inline-flex min-h-[38px] items-center gap-1.5 px-3.5 text-sm font-semibold transition-colors ${
                extraTab === 'adventure' ? 'bg-gold text-on-accent' : 'text-dim hover:text-bright'
              }`}
            >
              <Icon name="compass" size={16} />情景冒险与表达
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={extraTab === 'insights'}
              onClick={() => setExtraTab('insights')}
              className={`wq-control inline-flex min-h-[38px] items-center gap-1.5 px-3.5 text-sm font-semibold transition-colors ${
                extraTab === 'insights' ? 'bg-gold text-on-accent' : 'text-dim hover:text-bright'
              }`}
            >
              <Icon name="chart" size={16} />近 7 天动态与成就
            </button>
          </div>
          <span className="text-xs text-dim tnum">
            近 7 天累计 {recentTotal} 词次 · 正确率 {prog?.accuracy == null ? '暂无' : `${Math.round(prog.accuracy * 100)}%`}
          </span>
        </div>

        {extraTab === 'adventure' ? (
          <Suspense fallback={<Panel className="!p-5"><p className="text-sm text-dim" role="status">正在展开冒险地图…</p></Panel>}>
            <AdventureHub />
          </Suspense>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            <Panel className="!p-5">
              <SectionHead right={`共 ${recentTotal} 词次`}>最近 7 天学习节奏</SectionHead>
              <div className="today-history min-h-32 pt-2">
                {recentDays?.map(({ date, log }) => {
                  const v = (log?.newLearned ?? 0) + (log?.reviewsDone ?? 0)
                  const isToday = date === day
                  return (
                    <div key={date} className="flex min-w-0 flex-col items-center gap-1.5" role="img" aria-label={`${date}，学习 ${v} 词次`}>
                      <span className="font-mono text-xs text-dim tnum" aria-hidden>{v}</span>
                      <div
                        className="wq-control w-full transition-all"
                        style={{
                          height: Math.max(6, (v / recentMax) * 64),
                          background: v > 0 ? (isToday ? 'var(--wq-gold)' : 'var(--wq-pass)') : 'var(--wq-panel-2)',
                          opacity: v > 0 ? 1 : 0.65,
                        }}
                      />
                      <span className={`text-xs font-semibold ${isToday ? 'text-gold' : 'text-dim'}`} aria-hidden>
                        {isToday ? '今' : date.slice(8)}
                      </span>
                    </div>
                  )
                })}
              </div>
              {recentTotal === 0 && <p className="readable mt-3 text-sm text-dim">完成第一轮 3 分钟保火苗后，这里就会点亮你的节奏柱状图。</p>}
            </Panel>

            <Suspense fallback={<Panel className="!p-5"><p className="text-sm text-dim">正在加载成就追踪…</p></Panel>}>
              <AchievementTracker />
            </Suspense>
          </div>
        )}
      </section>

      {weekly && (
        <Panel className="!p-5">
          <SectionHead right={<PixelButton size="sm" variant="ghost" ariaLabel="关闭周报" onClick={() => { markWeeklySeen(); setWeekly(null) }}><Icon name="cross" size={16} /></PixelButton>}>
            本周战报
          </SectionHead>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StudyStat label="新词" value={weekly.newWords} />
            <StudyStat label="复习" value={weekly.reviews} />
            <StudyStat label="精听分钟" value={weekly.listeningMinutes} />
            <StudyStat label="正确率" value={`${Math.round(weekly.avgAccuracy * 100)}%`} tone="text-pass" />
          </div>
          <p className="readable mt-3 text-sm text-bright">{weekly.comment}</p>
          <p className="mt-1 text-xs text-dim">有效学习 {weekly.activeDays}/7 天</p>
        </Panel>
      )}
    </div>
  )
}

function StudyStat({ label, value, tone = 'text-bright' }: { label: string; value: number | string; tone?: string }) {
  return (
    <div className="wq-surface min-w-0 px-2.5 py-2.5 text-center">
      <div className={`text-2xl font-extrabold leading-tight tnum ${tone}`}>{value}</div>
      <div className="mt-1 text-xs font-medium text-dim">{label}</div>
    </div>
  )
}
