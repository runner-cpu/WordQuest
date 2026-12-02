import { create } from 'zustand'
import type { Profile } from '../types/model'

export type Tab = 'today' | 'words' | 'listening' | 'stats' | 'me'
export type AppView = 'main' | 'settings'

const VALID_TABS = new Set<Tab>(['today', 'words', 'listening', 'stats', 'me'])

export function parseHashRoute(hash: string): { view: AppView; tab: Tab; todaySection: 'cet-prep' | null } | null {
  const cleaned = hash.replace(/^#\/?/, '').trim().toLowerCase()
  if (!cleaned) return null
  const [segment, sub] = cleaned.split(/[?#]/)[0].split('/')
  if (segment === 'settings') return { view: 'settings', tab: 'today', todaySection: null }
  if (segment === 'cet-prep' || segment === 'papers') return { view: 'main', tab: 'today', todaySection: 'cet-prep' }
  if (VALID_TABS.has(segment as Tab)) {
    return {
      view: 'main',
      tab: segment as Tab,
      todaySection: segment === 'today' && sub === 'cet-prep' ? 'cet-prep' : null,
    }
  }
  return null
}

export function writeHashRoute(view: AppView, tab: Tab, todaySection: 'cet-prep' | null = null) {
  if (typeof window === 'undefined') return
  const target = view === 'settings' ? '#/settings' : todaySection ? `#/${tab}/${todaySection}` : `#/${tab}`
  if (window.location.hash !== target) {
    try {
      window.history.pushState(null, '', target)
    } catch {
      // Ignore in restricted iframe/sandbox contexts.
    }
  }
}

interface UiState {
  tab: Tab
  view: AppView
  styleId: string
  setTab: (t: Tab, syncHash?: boolean) => void
  setView: (v: AppView, syncHash?: boolean) => void
  setStyleId: (styleId: string) => void
  todaySection: 'cet-prep' | null
  openCetPrep: () => void
  clearTodaySection: () => void
  profile: Profile | null
  setProfile: (p: Profile) => void
  toast: { id: number; text: string; kind: 'info' | 'xp' | 'levelup' } | null
  pushToast: (text: string, kind?: 'info' | 'xp' | 'levelup') => void
  clearToast: () => void
}

const initialRoute = typeof window !== 'undefined' ? parseHashRoute(window.location.hash) : null

export const useUi = create<UiState>((set, get) => ({
  tab: initialRoute?.tab ?? 'today',
  view: initialRoute?.view ?? 'main',
  styleId: 'soft',
  setTab: (tab, syncHash = true) => {
    set({ view: 'main', tab, todaySection: null })
    if (syncHash) writeHashRoute('main', tab, null)
  },
  setView: (view, syncHash = true) => {
    set({ view })
    if (syncHash) writeHashRoute(view, get().tab, null)
  },
  setStyleId: (styleId) => set({ styleId }),
  todaySection: initialRoute?.todaySection ?? null,
  openCetPrep: () => {
    set({ view: 'main', tab: 'today', todaySection: 'cet-prep' })
    writeHashRoute('main', 'today', 'cet-prep')
  },
  clearTodaySection: () => set({ todaySection: null }),
  profile: null,
  setProfile: (profile) => set({ profile }),
  toast: null,
  pushToast: (text, kind = 'info') => {
    const id = Date.now()
    set({ toast: { id, text, kind } })
    setTimeout(() => {
      set((s) => (s.toast?.id === id ? { toast: null } : s))
    }, 2600)
  },
  clearToast: () => set({ toast: null }),
}))
