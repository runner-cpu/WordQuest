import { CET_PAPER_SOURCES } from '../data/cetPaperSources'
import type { CetPaperScope, CetPaperStudy } from '../types/cetPaper'
import { cetPaperResult, cetPaperSubmissions } from './cetPapers'

export interface OpenSourceCetRepo {
  id: string
  name: string
  repo: string
  url: string
  scope: string
  format: string
  highlight: string
}

/** 经实测核验的 GitHub 开源四六级真题与词库资源（按用户需求本地扩展）。 */
export const OPEN_SOURCE_CET_REPOS: readonly OpenSourceCetRepo[] = [
  {
    id: 'cet-practice',
    name: '英语研习室 CET Practice',
    repo: 'o-Sakurajimamai-o/cet-practice',
    url: 'https://github.com/o-Sakurajimamai-o/cet-practice',
    scope: '四级 46 套 · 六级 76 套 · 考研 46 套（至 2026-06）',
    format: '本地应用 + JSON/PDF/听力包',
    highlight: '支持划词查词、错题本、阅读中英对照与离线听力音频包',
  },
  {
    id: 'cet4-pwa',
    name: 'CET4 每日打卡 PWA',
    repo: 'gongyining0601/cet4',
    url: 'https://github.com/gongyining0601/cet4',
    scope: '四级 76 套 / 3,325 题（2015-06 至 2026-06）',
    format: '纯静态 JSON 题库（bank/）',
    highlight: '底线保连击、考场单题倒计时、遗忘曲线错题本与 710 参考估分',
  },
  {
    id: 'cet4-quiz',
    name: 'CET-4 科目一式刷题',
    repo: '123xzw999/cet4-exam-quiz',
    url: 'https://github.com/123xzw999/cet4-exam-quiz',
    scope: '四级 46 套 / 2,530 题（2020–2026）',
    format: '结构化题库 + 逐题解析 + 分段听力',
    highlight: '附带逐题中文解析与 46 套完整阅读原文',
  },
  {
    id: 'english-exem-md',
    name: '英语四六级真题 Markdown 版',
    repo: 'wamich/english-exem-md',
    url: 'https://github.com/wamich/english-exem-md',
    scope: '四级与六级历年真题纯文本（GPL-2.0）',
    format: 'Markdown (.md)',
    highlight: '纯文本排版便于版本管理与一键导入答案键 / 个人词库',
  },
]

export interface ParsedOpenSourcePack {
  title: string
  level: 'cet4' | 'cet6'
  answerKey: string[]
  extractedCount: number
  notesPreview: string
}

/**
 * 解析开源真题 Markdown（如 wamich/english-exem-md）或 JSON 答案包，
 * 提取 1-55 题答案键与文本摘要，用于快速创建本地练习档案。
 */
export function parseOpenSourcePaperFile(filename: string, content: string): ParsedOpenSourcePack {
  const cleanName = filename.replace(/\.(json|md|markdown|txt)$/i, '').trim() || '自定义真题包'
  const level: 'cet4' | 'cet6' = /cet\s*6|六级/i.test(`${filename}\n${content.slice(0, 400)}`) ? 'cet6' : 'cet4'
  const answerKey = Array<string>(55).fill('')

  // 1. 尝试结构化 JSON（支持 WordQuest / 常见开源题库 answerKey 或 questions 数组）
  if (filename.toLowerCase().endsWith('.json') || content.trim().startsWith('{') || content.trim().startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(content)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const obj = parsed as Record<string, unknown>
        if (Array.isArray(obj.answerKey)) {
          obj.answerKey.slice(0, 55).forEach((v, i) => {
            if (typeof v === 'string' && /^[A-Z]$/i.test(v.trim())) answerKey[i] = v.trim().toUpperCase()
          })
        }
        const collectQuestions = (arr: unknown) => {
          if (!Array.isArray(arr)) return
          for (const item of arr) {
            if (!item || typeof item !== 'object') continue
            const q = item as Record<string, unknown>
            const n = Number(q.number ?? q.no ?? q.id)
            const a = String(q.answer ?? q.ans ?? q.key ?? '').trim().toUpperCase()
            if (Number.isInteger(n) && n >= 1 && n <= 55 && /^[A-Z]$/.test(a)) answerKey[n - 1] = a
          }
        }
        collectQuestions(obj.questions)
        if (Array.isArray(obj.listening)) {
          for (const g of obj.listening) if (g && typeof g === 'object') collectQuestions((g as Record<string, unknown>).questions)
        }
        if (obj.banked && typeof obj.banked === 'object') collectQuestions((obj.banked as Record<string, unknown>).questions)
        if (obj.matching && typeof obj.matching === 'object') collectQuestions((obj.matching as Record<string, unknown>).questions)
        if (Array.isArray(obj.careful)) {
          for (const p of obj.careful) if (p && typeof p === 'object') collectQuestions((p as Record<string, unknown>).questions)
        }
        const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : cleanName
        const extractedCount = answerKey.filter(Boolean).length
        return {
          title,
          level: obj.level === 'cet6' ? 'cet6' : obj.level === 'cet4' ? 'cet4' : level,
          answerKey,
          extractedCount,
          notesPreview: `导入自 JSON 文件：${filename}（识别 ${extractedCount} 题参考答案）`,
        }
      }
    } catch {
      // Fall through to text / Markdown extraction.
    }
  }

  // 2. Markdown / 纯文本提取 `1. A` / `26. N` / `46) C` / `答案：1-5 ABCDA`
  const pairRegex = /(?:^|[\s,;|])([1-9]|[1-4]\d|5[0-5])\s*[.)、:：]\s*([A-O])\b/gm
  for (const match of content.matchAll(pairRegex)) {
    const n = Number(match[1])
    const ans = match[2].toUpperCase()
    if (n >= 1 && n <= 55 && !answerKey[n - 1]) answerKey[n - 1] = ans
  }
  const rangeRegex = /([1-9]|[1-4]\d|5[0-5])\s*[-–—~]\s*([1-9]|[1-4]\d|5[0-5])\s*[:：]?\s*([A-O]{2,15})/gi
  for (const match of content.matchAll(rangeRegex)) {
    const start = Number(match[1])
    const end = Number(match[2])
    const seq = match[3].toUpperCase()
    if (end >= start && end - start + 1 === seq.length && end <= 55) {
      for (let i = 0; i < seq.length; i++) answerKey[start - 1 + i] = seq[i]
    }
  }

  const extractedCount = answerKey.filter(Boolean).length
  const heading = content.match(/^#\s+(.+)$/m)?.[1]?.trim()
  return {
    title: heading || cleanName,
    level,
    answerKey,
    extractedCount,
    notesPreview: `导入自 ${filename}（识别 ${extractedCount} 题参考答案）\n\n${content.slice(0, 600).trim()}`,
  }
}

export interface WrongPaperItem {
  study: CetPaperStudy
  sourceTitle: string
  level: 'cet4' | 'cet6'
  scope: CetPaperScope
  wrongNumbers: number[]
}

/** 汇总所有已提交真题中的待订正错题，支撑跨套卷一键「错题攻坚」。 */
export function collectWrongPaperItems(studies: readonly CetPaperStudy[], level: 'cet4' | 'cet6', scope: CetPaperScope): WrongPaperItem[] {
  const bySource = new Map<string, CetPaperStudy>()
  for (const study of studies) {
    const src = CET_PAPER_SOURCES.find((item) => item.id === study.sourceId)
    if (!src || src.level !== level) continue
    const prev = bySource.get(study.sourceId)
    if (!prev || study.updatedAt > prev.updatedAt) bySource.set(study.sourceId, study)
  }
  const out: WrongPaperItem[] = []
  for (const [sourceId, study] of bySource) {
    const sub = cetPaperSubmissions(study, scope).latest
    if (!sub) continue
    const res = cetPaperResult(sub, scope)
    if (res.wrong.length === 0) continue
    const src = CET_PAPER_SOURCES.find((item) => item.id === sourceId)!
    out.push({
      study,
      sourceTitle: src.title.replace('真题资料', '真题'),
      level: src.level,
      scope,
      wrongNumbers: res.wrong,
    })
  }
  return out.sort((a, b) => b.wrongNumbers.length - a.wrongNumbers.length || b.study.updatedAt - a.study.updatedAt)
}

/**
 * 启发式 710 分客观题折算参考（仅供个人自查，不代表官方正态赋分成绩）。
 * 按教育部考试院笔试权重：听力 35% (248.5 分)、阅读 35% (248.5 分，其中选词 5%、匹配 10%、精读 20%)。
 */
export function estimateObjectiveReferenceScore(answers: readonly string[], answerKey: readonly string[], scope: CetPaperScope): {
  estimated710: number
  sectionScore: number
  sectionMax: number
  compared: number
} | null {
  let weightedCorrect = 0
  let weightedTotal = 0
  let compared = 0
  const weightOf = (n: number) => {
    if (n <= 15) return 7.1
    if (n <= 25) return 14.2
    if (n <= 35) return 3.55
    if (n <= 45) return 7.1
    return 14.2
  }
  const start = scope === 'reading' ? 26 : 1
  const end = scope === 'listening' ? 25 : 55
  for (let n = start; n <= end; n++) {
    const a = answers[n - 1]
    const k = answerKey[n - 1]
    if (!a || !k) continue
    compared++
    const w = weightOf(n)
    weightedTotal += w
    if (a === k) weightedCorrect += w
  }
  if (compared === 0 || weightedTotal === 0) return null
  const ratio = weightedCorrect / weightedTotal
  const sectionMax = scope === 'all' ? 497 : 248.5
  return {
    estimated710: Math.round(ratio * 710),
    sectionScore: Math.round(ratio * sectionMax),
    sectionMax: Math.round(sectionMax),
    compared,
  }
}
