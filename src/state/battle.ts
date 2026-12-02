import { create } from 'zustand'
import type { Word } from '../types/model'

export type BattleMode = 'standard' | 'spark' | 'blitz'

interface BattleStore {
  reviews: Word[]
  news: Word[]
  pool: Word[]
  knownWords: Word[]
  mode: BattleMode
  title?: string
  isOpen: boolean
  open: (data: {
    reviews: Word[]
    news: Word[]
    pool: Word[]
    knownWords?: Word[]
    mode?: BattleMode
    title?: string
  }) => void
  close: () => void
}

export const useBattle = create<BattleStore>((set) => ({
  reviews: [],
  news: [],
  pool: [],
  knownWords: [],
  mode: 'standard',
  title: undefined,
  isOpen: false,
  open: (d) =>
    set({
      reviews: d.reviews,
      news: d.news,
      pool: d.pool,
      knownWords: d.knownWords ?? [],
      mode: d.mode ?? 'standard',
      title: d.title,
      isOpen: true,
    }),
  close: () =>
    set({
      isOpen: false,
      reviews: [],
      news: [],
      pool: [],
      knownWords: [],
      mode: 'standard',
      title: undefined,
    }),
}))
