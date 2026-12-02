import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { parseHashRoute, useUi, type Tab } from './state/ui'
import { useBattle } from './state/battle'
import { TodayPage } from './features/TodayPage'
import { Mascot, PixelBar, PixelButton } from './ui/Pixel'
import { Icon, type IconName } from './ui/icons'
import { ErrorBoundary } from './ui/ErrorBoundary'
import { UpdatePrompt } from './ui/UpdatePrompt'
import { patchProfile } from './core/profile'
import { maintainBooksInBackground, prepareLocalApp, refreshLocalProgress } from './core/bootstrap'
import { ownedThemeList } from './core/shop'
import { requestPersistentStorage } from './core/storage'
import { levelProgress, rankFromPower } from './core/game'
import { daysUntil } from './core/exam'
import { THEMES, applyTheme, readAppearance, restoreAppearance } from './ui/theme'

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'today', label: '今日', icon: 'sword' },
  { id: 'words', label: '单词', icon: 'book' },
  { id: 'listening', label: '听力', icon: 'headphones' },
  { id: 'stats', label: '统计', icon: 'chart' },
  { id: 'me', label: '我的', icon: 'medal' },
]

function lazyPages() {
  return {
    WordsPage: lazy(() => import('./features/WordsPage').then((m) => ({ default: m.WordsPage }))),
    ListeningPage: lazy(() => import('./features/ListeningPage').then((m) => ({ default: m.ListeningPage }))),
    StatsPage: lazy(() => import('./features/StatsPage').then((m) => ({ default: m.StatsPage }))),
    MePage: lazy(() => import('./features/MePage').then((m) => ({ default: m.MePage }))),
    SettingsPage: lazy(() => import('./features/SettingsPage').then((m) => ({ default: m.SettingsPage }))),
    Battle: lazy(() => import('./features/Battle').then((m) => ({ default: m.Battle }))),
  }
}

const safeArea = {
  paddingTop: 'env(safe-area-inset-top)',
  paddingLeft: 'env(safe-area-inset-left)',
  paddingRight: 'env(safe-area-inset-right)',
}

export default function App() {
  const tab = useUi((s) => s.tab)
  const view = useUi((s) => s.view)
  const setTab = useUi((s) => s.setTab)
  const setView = useUi((s) => s.setView)
  const openCetPrep = useUi((s) => s.openCetPrep)
  const profile = useUi((s) => s.profile)
  const setProfile = useUi((s) => s.setProfile)
  const pushToast = useUi((s) => s.pushToast)
  const battle = useBattle()
  const reduceMotion = useReducedMotion()

  const theme = profile?.theme ?? readAppearance('wq:theme') ?? 'night'
  const [booting, setBooting] = useState(true)
  const [bootError, setBootError] = useState<Error | null>(null)
  const [bootAttempt, setBootAttempt] = useState(0)
  const [pageAttempt, setPageAttempt] = useState(0)
  const [themeSaving, setThemeSaving] = useState(false)
  const mainRef = useRef<HTMLElement>(null)
  const { WordsPage, ListeningPage, StatsPage, MePage, SettingsPage, Battle } = useMemo(lazyPages, [pageAttempt])
  const retryPage = () => setPageAttempt((attempt) => attempt + 1)

  const pageTitle = view === 'settings' ? '设置' : (TABS.find((t) => t.id === tab)?.label ?? '')

  useEffect(() => {
    document.title = pageTitle ? `${pageTitle} · 单词勇者 WordQuest` : '单词勇者 WordQuest'
  }, [pageTitle])

  // 同步浏览器 Hash 路由，支持前进/后退与深链接分享（如 #/today/cet-prep、#/listening、#/settings）
  useEffect(() => {
    const syncFromHash = () => {
      const parsed = parseHashRoute(window.location.hash)
      if (!parsed) return
      if (parsed.view === 'settings') {
        setView('settings', false)
      } else if (parsed.todaySection === 'cet-prep') {
        useUi.setState({ view: 'main', tab: 'today', todaySection: 'cet-prep' })
      } else {
        setTab(parsed.tab, false)
      }
    }
    window.addEventListener('hashchange', syncFromHash)
    window.addEventListener('popstate', syncFromHash)
    return () => {
      window.removeEventListener('hashchange', syncFromHash)
      window.removeEventListener('popstate', syncFromHash)
    }
  }, [setTab, setView])

  useEffect(() => {
    let active = true
    restoreAppearance()
    void prepareLocalApp().then((fresh) => {
      if (!active) return
      restoreAppearance(fresh)
      setProfile(fresh)
      setBootError(null)
      setBooting(false)
    }).catch((error: unknown) => {
      if (!active) return
      setBootError(error instanceof Error ? error : new Error('本地学习记录读取失败'))
      setBooting(false)
    })
    return () => { active = false }
  }, [bootAttempt, setProfile])

  useEffect(() => {
    if (booting || bootError) return
    let active = true
    const refresh = () => {
      void refreshLocalProgress().then(({ profile: fresh, achievements }) => {
        if (!active) return
        setProfile(fresh)
        for (const name of achievements) pushToast(`成就解锁：${name}`, 'levelup')
      }).catch(() => {
        if (active) pushToast('学习进度读取失败，请稍后重试')
      })
    }
    const maintain = () => {
      const current = useUi.getState().profile
      if (!current) return
      void maintainBooksInBackground(current).then((messages) => {
        if (active && messages.length > 0) pushToast(messages.join('；'))
      }).catch(() => {
        if (active) pushToast('完整词书暂未下载，可在「单词」页重试')
      })
    }
    const timer = window.setTimeout(() => { refresh(); maintain() }, 100)
    window.addEventListener('online', maintain)
    return () => {
      active = false
      window.clearTimeout(timer)
      window.removeEventListener('online', maintain)
    }
  }, [booting, bootError, setProfile, pushToast])

  useEffect(() => {
    if (booting || bootError) return
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      void refreshLocalProgress().then(({ profile: fresh, achievements }) => {
        setProfile(fresh)
        for (const name of achievements) pushToast(`成就解锁：${name}`, 'levelup')
      }).catch(() => pushToast('学习进度读取失败，请稍后重试'))
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [booting, bootError, setProfile, pushToast])

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [tab, view, battle.isOpen, profile?.onboarded])

  useEffect(() => {
    void requestPersistentStorage()
  }, [])

  const ownedThemes = useMemo(() => {
    const owned = ownedThemeList(profile)
    return THEMES.filter((t) => owned.includes(t.id))
  }, [profile])

  const cycleTheme = () => {
    if (ownedThemes.length <= 1) {
      pushToast('更多主题可在商店用金币解锁')
      setView('settings')
      return
    }
    const idx = ownedThemes.findIndex((t) => t.id === theme)
    const next = ownedThemes[(idx + 1) % ownedThemes.length]
    if (themeSaving) return
    setThemeSaving(true)
    applyTheme(next.id, profile?.customHue)
    void patchProfile({ theme: next.id }).then(setProfile).catch(() => {
      applyTheme(theme, profile?.customHue)
      pushToast('主题未保存，请重试')
    }).finally(() => setThemeSaving(false))
  }

  const exitBattle = () => {
    battle.close()
    void refreshLocalProgress().then(({ profile: fresh, achievements }) => {
      setProfile(fresh)
      for (const name of achievements) pushToast(`成就解锁：${name}`, 'levelup')
    }).catch(() => pushToast('学习进度读取失败，请稍后重试'))
  }

  if (bootError) {
    return (
      <div className="app-canvas flex min-h-[100dvh] flex-col items-center justify-center gap-4 overflow-y-auto p-6 text-center" style={safeArea}>
        <Icon name="warning" size={36} className="text-fail" />
        <div className="text-px24 text-gold">学习记录暂时打不开</div>
        <p className="readable max-w-sm text-sm text-dim">请检查浏览器是否允许本站保存数据，再重试读取。已有学习记录会保留。</p>
        <PixelButton variant="primary" onClick={() => {
          setBootError(null)
          setBooting(true)
          setBootAttempt((attempt) => attempt + 1)
        }}>重试读取</PixelButton>
        <details className="readable max-w-sm text-left text-xs text-dim">
          <summary className="cursor-pointer">查看错误详情</summary>
          <p className="mt-2 break-words">{bootError.message}</p>
        </details>
        <ToastOverlay />
      </div>
    )
  }

  if (booting) {
    return (
      <div className="app-canvas flex min-h-[100dvh] flex-col items-center justify-center gap-3 p-6" style={safeArea} role="status" aria-live="polite">
        <div className="text-px24 text-gold">单词勇者</div>
        <div className="text-sm text-dim">正在读取本地学习记录</div>
        <div className="wq-pill h-2 w-48 overflow-hidden bg-panel-2" aria-hidden="true">
          <div className="h-full w-1/3 animate-pulse bg-gold" />
        </div>
        <ToastOverlay />
      </div>
    )
  }

  if (profile && !profile.onboarded) {
    return (
      <>
        <div className="app-canvas crt mx-auto min-h-[100dvh] w-full max-w-lg overflow-y-auto" style={{ ...safeArea, paddingBottom: 'env(safe-area-inset-bottom)' }}>
          <ErrorBoundary resetKey="onboarding" onReset={retryPage}>
            <Suspense fallback={<PageSkeleton page="me" />}>
              <MePage onOpenSettings={() => {}} __forceOnboarding __onOnboarded={setProfile} />
            </Suspense>
          </ErrorBoundary>
        </div>
        <ToastOverlay />
      </>
    )
  }

  if (battle.isOpen) {
    return (
      <>
        <div className="app-canvas crt mx-auto h-[100dvh] w-full max-w-2xl overflow-y-auto" style={{ ...safeArea, paddingBottom: 'env(safe-area-inset-bottom)' }}>
          <ErrorBoundary label="战斗中出了点问题，本局已作答的题目都已保存" onReset={retryPage} onExit={exitBattle} exitLabel="回到今日">
            <Suspense fallback={<PageSkeleton page="battle" />}>
              <Battle
                reviews={battle.reviews}
                news={battle.news}
                pool={battle.pool}
                knownWords={battle.knownWords}
                mode={battle.mode}
                title={battle.title}
                onExit={exitBattle}
              />
            </Suspense>
          </ErrorBoundary>
        </div>
        <ToastOverlay />
      </>
    )
  }

  const currentTheme = THEMES.find((t) => t.id === theme)
  const lp = levelProgress(profile?.xp ?? 0)
  const rank = rankFromPower(profile?.powerPeak ?? 0)
  const daysLeft = daysUntil(profile?.examDate)

  return (
    <div className="app-canvas crt flex h-[100dvh] min-h-0 overflow-hidden" style={safeArea}>
      <a href="#main-content" className="skip-link">跳到主要内容</a>

      {/* 桌面侧栏：精炼结构、零重复设置入口、展示统一角色成长名片 */}
      <aside className="wq-panel-glass hidden min-h-0 w-64 shrink-0 flex-col border-r border-edge md:flex">
        <div className="shrink-0 px-5 pt-5 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="wq-control flex h-9 w-9 items-center justify-center bg-gold text-on-accent shadow-sm">
              <Icon name="sword" size={20} />
            </span>
            <div className="min-w-0">
              <div className="text-lg font-extrabold tracking-tight text-bright">单词勇者</div>
              <div className="text-xs font-medium text-dim">WordQuest · 四六级冒险</div>
            </div>
          </div>
        </div>

        {/* 勇者状态胶囊卡（全站桌面唯一展示点，避免首页重复堆砌） */}
        <div className="mx-3 mb-3 wq-surface p-3">
          <div className="flex items-center gap-2.5">
            <Mascot stage={rank.rank.mascotStage} size={42} mood="happy" skin={profile?.mascot.skin} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold text-bright">
                LV.{lp.level} · {rank.rank.name}
              </div>
              <div className="mt-1 flex items-center gap-3 text-xs font-semibold tnum">
                <span className="inline-flex items-center gap-1 text-gold" aria-label={`${profile?.coins ?? 0} 金币`}>
                  <Icon name="coin" size={14} />{profile?.coins ?? 0}
                </span>
                <span className="inline-flex items-center gap-1 text-pass" aria-label={`连续 ${profile?.streak ?? 0} 天`}>
                  <Icon name="flame" size={14} />{profile?.streak ?? 0} 天
                </span>
              </div>
            </div>
          </div>
          <div className="mt-2.5">
            <PixelBar value={lp.into} max={lp.span} color="var(--wq-gold)" label="等级经验" />
          </div>
        </div>

        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-3 py-1" aria-label="主导航">
          {TABS.map((t) => {
            const active = view === 'main' && tab === t.id
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                aria-current={active ? 'page' : undefined}
                className={`wq-control relative flex min-h-[44px] w-full items-center gap-3 px-3 py-2 text-left text-sm font-semibold transition-colors ${
                  active ? 'text-gold' : 'text-dim hover:bg-panel-2 hover:text-bright'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={reduceMotion ? undefined : 'desktop-nav-active'}
                    transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                    className="wq-control wq-active-tint absolute inset-0 border"
                    aria-hidden
                  />
                )}
                <span className="relative z-10 flex items-center gap-3">
                  <Icon name={t.icon} size={18} />
                  {t.label}
                </span>
              </button>
            )
          })}
        </nav>

        {/* 快捷真题入口 + 底部工具栏 */}
        <div
          className="wq-border-soft shrink-0 space-y-2 border-t px-3 pt-3"
          style={{ paddingBottom: 'max(14px, env(safe-area-inset-bottom))' }}
        >
          <button
            type="button"
            onClick={openCetPrep}
            className="wq-control flex min-h-[40px] w-full items-center justify-between gap-2 border border-edge bg-panel-2 px-3 py-2 text-xs font-semibold text-bright transition-colors hover:border-gold hover:text-gold"
          >
            <span className="flex items-center gap-2"><Icon name="scroll" size={16} className="text-gold" />直达 23 套真题</span>
            <Icon name="arrow-right" size={14} className="text-dim" />
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={cycleTheme}
              disabled={themeSaving}
              aria-label={`切换主题，当前 ${currentTheme?.name ?? theme}`}
              className="wq-control flex min-h-[40px] items-center justify-center gap-1.5 border border-edge bg-panel-2 px-2 text-xs font-semibold text-dim transition-colors hover:border-gold hover:text-bright"
            >
              <Icon name="palette" size={16} />
              <span className="truncate">{currentTheme?.name ?? '主题'}</span>
            </button>
            <button
              onClick={() => setView(view === 'settings' ? 'main' : 'settings')}
              aria-current={view === 'settings' ? 'page' : undefined}
              className={`wq-control flex min-h-[40px] items-center justify-center gap-1.5 border px-2 text-xs font-semibold transition-colors ${
                view === 'settings'
                  ? 'wq-active-tint text-gold'
                  : 'border-edge bg-panel-2 text-dim hover:border-gold hover:text-bright'
              }`}
            >
              <Icon name="settings" size={16} />
              设置
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <IOSInstallBanner />

        {/* 顶栏：单行克制高度（<=56px），桌面端不重复「设置」按钮，展示目标与倒计时状态 */}
        <header className="wq-panel-glass wq-border-soft flex h-14 shrink-0 items-center justify-between gap-3 border-b px-4 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-3">
            <h1 className="truncate text-lg font-extrabold tracking-tight text-bright">{pageTitle}</h1>
            <span className="wq-pill hidden items-center gap-1.5 border border-edge bg-panel-2 px-2.5 py-0.5 text-xs font-semibold text-dim sm:inline-flex tnum">
              <span>{profile?.examType === 'cet6' ? 'CET-6' : 'CET-4'}</span>
              {daysLeft != null && daysLeft >= 0 && (
                <>
                  <span aria-hidden>·</span>
                  <span className="text-gold">{daysLeft === 0 ? '今日开考' : `距考 ${daysLeft} 天`}</span>
                </>
              )}
            </span>
          </div>

          {/* 移动端快速状态与主题/设置按钮 */}
          <div className="flex items-center gap-2 md:hidden">
            <span className="wq-pill inline-flex items-center gap-1 bg-panel-2 px-2.5 py-1 text-xs font-bold text-gold tnum">
              <Icon name="coin" size={14} />{profile?.coins ?? 0}
            </span>
            <button
              onClick={cycleTheme}
              disabled={themeSaving}
              aria-label={`切换主题，当前 ${currentTheme?.name ?? theme}`}
              className="wq-control flex h-10 w-10 items-center justify-center border border-edge bg-panel-2 text-dim hover:border-gold hover:text-bright"
            >
              <Icon name="palette" size={18} />
            </button>
            <button
              onClick={() => setView(view === 'settings' ? 'main' : 'settings')}
              aria-label="设置"
              aria-pressed={view === 'settings'}
              className={`wq-control flex h-10 w-10 items-center justify-center border ${
                view === 'settings' ? 'wq-active-tint text-gold' : 'border-edge bg-panel-2 text-dim'
              }`}
            >
              <Icon name="settings" size={18} />
            </button>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} ref={mainRef} className="min-h-0 flex-1 overflow-y-auto" aria-label={pageTitle}>
          <div className="mx-auto w-full max-w-5xl">
            <ErrorBoundary resetKey={`${view}:${tab}:${pageAttempt}`} onReset={retryPage} onExit={() => { setView('main'); setTab('today'); retryPage() }} exitLabel="回到今日">
              <Suspense fallback={<PageSkeleton page={view === 'settings' ? 'settings' : tab} />}>
                <motion.div
                  key={view === 'settings' ? 'settings' : tab}
                  initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                >
                  {view === 'settings' ? (
                    <SettingsPage onBack={() => setView('main')} />
                  ) : (
                    <>
                      {tab === 'today' && <TodayPage />}
                      {tab === 'words' && <WordsPage />}
                      {tab === 'listening' && <ListeningPage />}
                      {tab === 'stats' && <StatsPage />}
                      {tab === 'me' && <MePage onOpenSettings={() => setView('settings')} />}
                    </>
                  )}
                </motion.div>
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>

        {/* 移动端底部导航 */}
        <nav
          className="wq-panel-glass grid shrink-0 grid-cols-5 border-t border-edge backdrop-blur-md md:hidden"
          aria-label="主导航"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          {TABS.map((t) => {
            const active = view === 'main' && tab === t.id
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors ${
                  active ? 'text-gold' : 'text-dim'
                }`}
              >
                {active && (
                  <span className="absolute top-0 left-3 right-3 h-[2.5px] wq-pill bg-gold" aria-hidden />
                )}
                <Icon name={t.icon} size={20} />
                {t.label}
              </button>
            )
          })}
        </nav>
      </div>

      <UpdatePrompt />
      <ToastOverlay />
    </div>
  )
}

function ToastOverlay() {
  const toast = useUi((s) => s.toast)
  if (!toast) return null
  return (
    <div
      key={toast.id}
      className="pointer-events-none fixed inset-x-4 bottom-20 z-50 flex justify-center md:bottom-6"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div
        className={`pixel-frame wq-panel-glass inline-flex max-w-full animate-pop items-center justify-center gap-2 px-4 py-2 text-sm font-semibold backdrop-blur-md ${
          toast.kind === 'levelup' ? '!border-gold text-gold' : toast.kind === 'xp' ? '!border-pass text-pass' : 'text-bright'
        }`}
        role="status"
        aria-live="polite"
      >
        {toast.kind === 'levelup' && <Icon name="trophy" size={16} className="shrink-0" />}
        {toast.kind === 'xp' && <Icon name="spark" size={16} className="shrink-0" />}
        <span className="leading-snug">{toast.text}</span>
      </div>
    </div>
  )
}

function PageSkeleton({ page }: { page: Tab | 'settings' | 'battle' }) {
  const label = page === 'settings' ? '设置' : page === 'battle' ? '战斗' : TABS.find((t) => t.id === page)?.label
  const block = 'wq-control animate-pulse bg-panel-2'
  return (
    <div className="space-y-4 p-4 md:p-6" role="status" aria-label={`正在载入${label}`}>
      <div className="text-sm text-dim">正在载入{label}</div>
      {page === 'battle' ? (
        <div aria-hidden="true" className="space-y-5">
          <div className={`${block} h-4 w-full`} />
          <div className="flex h-40 items-center justify-center"><div className={`${block} h-24 w-24`} /></div>
          <div className={`${block} mx-auto h-12 w-2/3`} />
          <div className="grid grid-cols-2 gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className={`${block} h-14`} />)}</div>
        </div>
      ) : (
        <div aria-hidden="true" className="space-y-4">
          {(page === 'words' || page === 'listening') && (
            <div className="grid grid-cols-3 gap-2">{[0, 1, 2].map((i) => <div key={i} className={`${block} h-11`} />)}</div>
          )}
          <div className="pixel-frame space-y-3 bg-panel p-4">
            {page === 'me' && <div className="flex items-center gap-3"><div className={`${block} h-[72px] w-[72px] shrink-0`} /><div className={`${block} h-8 w-1/2`} /></div>}
            <div className={`${block} h-4 w-1/3`} />
            {page === 'stats' || page === 'me' ? (
              <div className="grid grid-cols-2 gap-2">{[0, 1, 2, 3].map((i) => <div key={i} className={`${block} h-16`} />)}</div>
            ) : (
              [0, 1, 2].map((i) => <div key={i} className={`${block} ${page === 'settings' ? 'h-11' : 'h-16'}`} />)
            )}
          </div>
          <div className="pixel-frame space-y-3 bg-panel p-4">
            <div className={`${block} h-4 w-1/3`} />
            <div className={`${block} ${page === 'stats' ? 'h-40' : 'h-20'}`} />
          </div>
        </div>
      )}
    </div>
  )
}

function IOSInstallBanner() {
  const [show, setShow] = useState(false)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true
    if (isIOS && !standalone && readAppearance('wq:ios-banner-dismissed') !== '1') setShow(true)
  }, [])

  if (!show) return null

  return (
    <div className="wq-border-gold-soft shrink-0 border-b bg-panel px-4 py-2.5">
      <button
        className="flex min-h-[40px] w-full items-start gap-2 text-left"
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
      >
        <span className="mt-[2px] text-gold">
          <Icon name="warning" size={16} />
        </span>
        <span className="flex-1 text-xs font-medium leading-snug text-gold">
          添加到主屏幕，方便离线学习。建议定期在「我的」导出学习备份。
        </span>
      </button>
      {expanded && (
        <div className="readable mt-2 space-y-1 text-xs text-dim">
          <p>1. 点击 Safari 底部的「分享」按钮</p>
          <p>2. 选择「添加到主屏幕」</p>
          <p>3. 从主屏图标打开本应用</p>
          <p className="text-gold">学习记录保存在当前设备，请定期在「我的」导出 JSON 备份。</p>
        </div>
      )}
      <div className="mt-2 flex gap-2">
        <PixelButton size="sm" className="flex-1" onClick={() => setExpanded(true)}>
          查看步骤
        </PixelButton>
        <PixelButton
          size="sm"
          variant="ghost"
          onClick={() => {
            try { localStorage.setItem('wq:ios-banner-dismissed', '1') } catch { /* ignore */ }
            setShow(false)
          }}
        >
          我已知晓
        </PixelButton>
      </div>
    </div>
  )
}
