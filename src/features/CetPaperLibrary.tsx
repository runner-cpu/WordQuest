import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { CET_PAPER_SOURCES, type CetPaperSource } from '../data/cetPaperSources'
import { cetPaperQuestionNumbers, cetPaperSubmissions, createCetPaperStudy, saveCetPaperStudy } from '../core/cetPapers'
import { CET_READY_PAPERS, cetPaperSetNo, loadReadyCetPaper } from '../core/cetReadyPapers'
import { collectWrongPaperItems, OPEN_SOURCE_CET_REPOS, parseOpenSourcePaperFile } from '../core/cetPackImport'
import { db } from '../db/database'
import type { CetPaperScope, CetPaperStudy } from '../types/cetPaper'
import type { CetReadyPaper } from '../types/cetReadyPaper'
import { PixelButton } from '../ui/Pixel'
import { Icon } from '../ui/icons'
import { useUi } from '../state/ui'
import { CetPaperWorkspace } from './CetPaperWorkspace'
import { CetReadyWorkspace } from './CetReadyWorkspace'

export function CetPaperLibrary({ level, scope = 'reading' }: { level: 'cet4' | 'cet6'; scope?: CetPaperScope }) {
  const pushToast = useUi((s) => s.pushToast)
  const [year, setYear] = useState('all')
  const [setFilter, setSetFilter] = useState<'all' | '1' | '2' | '3'>('all')
  const [active, setActive] = useState<{ source: CetPaperSource; study: CetPaperStudy; paper?: CetReadyPaper; startQuestion?: number } | null>(null)
  const [creating, setCreating] = useState('')
  const [error, setError] = useState('')
  const [retry, setRetry] = useState<{ source: CetPaperSource; study?: CetPaperStudy }>()
  const [importing, setImporting] = useState(false)
  const createLock = useRef(false)
  const request = useRef<AbortController>()
  const packInputRef = useRef<HTMLInputElement>(null)

  const rows = useLiveQuery(() => db.cetPapers.toArray(), [])
  const sources = useMemo(
    () =>
      CET_PAPER_SOURCES.filter((source) => source.level === level && CET_READY_PAPERS.some((entry) => entry.sourceId === source.id)).sort(
        (a, b) => b.year - a.year || b.month - a.month || cetPaperSetNo(a) - cetPaperSetNo(b),
      ),
    [level],
  )
  const years = [...new Set(sources.map((source) => source.year))]
  const visible = sources.filter(
    (source) =>
      (year === 'all' || source.year === Number(year)) &&
      (setFilter === 'all' || cetPaperSetNo(source) === Number(setFilter)),
  )

  const saved = (rows ?? [])
    .flatMap((study) => {
      const source = CET_PAPER_SOURCES.find(
        (entry) => entry.id === study.sourceId && entry.level === level && (year === 'all' || entry.year === Number(year)),
      )
      return source ? [{ source, study }] : []
    })
    .sort((a, b) => b.study.updatedAt - a.study.updatedAt)

  const wrongItems = useMemo(() => collectWrongPaperItems(rows ?? [], level, scope), [rows, level, scope])
  const totalWrongCount = wrongItems.reduce((sum, item) => sum + item.wrongNumbers.length, 0)

  const numbers = cetPaperQuestionNumbers(scope)
  const count = (study: CetPaperStudy) => numbers.filter((number) => study.answers[number - 1]).length
  const latestFor = (source: CetPaperSource) =>
    saved.find(({ study }) => study.sourceId === source.id && study.paperRevision === CET_READY_PAPERS.find((entry) => entry.sourceId === source.id)?.revision)?.study
  const archives = saved.filter(({ source, study }) => study.id !== latestFor(source)?.id)
  const title = (source: CetPaperSource) => `${source.year} 年 ${source.month} 月 · 第 ${cetPaperSetNo(source)} 套`

  useEffect(() => {
    setYear('all')
    setSetFilter('all')
  }, [level])
  useEffect(() => () => request.current?.abort(), [])

  async function open(source: CetPaperSource, existing?: CetPaperStudy, startQuestion?: number) {
    if (createLock.current) return
    if (existing && (!existing.paperRevision || existing.paperRevision !== CET_READY_PAPERS.find((entry) => entry.sourceId === source.id)?.revision)) {
      setActive({ source, study: existing })
      return
    }
    createLock.current = true
    const controller = new AbortController()
    request.current = controller
    setCreating(existing?.id ?? source.id)
    setError('')
    setRetry(undefined)
    try {
      const paper = await loadReadyCetPaper(source.id, controller.signal)
      if (controller.signal.aborted) return
      const entry = CET_READY_PAPERS.find((item) => item.sourceId === source.id)!
      const setNo = cetPaperSetNo(source)
      const study = existing ?? (await createCetPaperStudy(source.id, `站内真题 · 高校整理第 ${setNo} 套`, paper.answerKey, entry.revision))
      if (!controller.signal.aborted) setActive({ source, study, paper, startQuestion })
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : '真题准备未完成，请检查网络或本机存储后重试')
        setRetry({ source, study: existing })
      }
    } finally {
      createLock.current = false
      if (!controller.signal.aborted) setCreating('')
    }
  }

  async function handleImportOpenSourceFile(file: File) {
    setImporting(true)
    setError('')
    try {
      const content = await file.text()
      const parsed = parseOpenSourcePaperFile(file.name, content)
      const targetSource = sources[0] ?? CET_PAPER_SOURCES.find((s) => s.level === parsed.level) ?? CET_PAPER_SOURCES[0]
      const study = await createCetPaperStudy(targetSource.id, `开源导入 · ${parsed.title}`, parsed.answerKey)
      const withNotes = await saveCetPaperStudy(study.id, { notes: parsed.notesPreview })
      pushToast(`已导入「${parsed.title}」，识别 ${parsed.extractedCount} 题答案`, 'levelup')
      setActive({ source: targetSource, study: withNotes })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '文件解析失败，请确认是 UTF-8 编码的 Markdown 或 JSON 文件')
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="cet-paper-library">
      <div className="cet-paper-intro readable">
        <p className="text-dim">
          {scope === 'listening'
            ? `已收录 ${sources.length} 套完整真题（含第 1–3 套，共 ${sources.length * 25} 道听力题）· 原卷录音支持倍速与 A–B 复读。`
            : scope === 'reading'
              ? `已收录 ${sources.length} 套完整真题（含第 1–3 套，共 ${sources.length * 30} 道阅读客观题 + 写译）· 支持原文点词查词、错题攻坚与奖励结算。`
              : `已收录 ${sources.length} 套完整题目、录音与参考答案，打开即可作答。`}
        </p>
      </div>

      {/* 跨套卷错题攻坚横幅 */}
      {totalWrongCount > 0 && (
        <div className="wq-surface wq-fail-badge mt-4 flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-bold text-fail">
              <Icon name="target" size={18} />
              真题错题攻坚 · {totalWrongCount} 题待消灭
            </div>
            <p className="mt-0.5 text-xs text-dim">
              集中在 {wrongItems[0].sourceTitle}（{wrongItems[0].wrongNumbers.length} 题待订正）
              {wrongItems.length > 1 ? ` 等 ${wrongItems.length} 套卷` : ''}
            </p>
          </div>
          <PixelButton
            size="sm"
            variant="primary"
            icon="sword"
            disabled={Boolean(creating)}
            onClick={() => {
              const top = wrongItems[0]
              const src = CET_PAPER_SOURCES.find((item) => item.id === top.study.sourceId)
              if (src) void open(src, top.study, top.wrongNumbers[0])
            }}
          >
            直达首个错题
          </PixelButton>
        </div>
      )}

      {/* 年份与卷别筛选栏 */}
      <div className="cet-paper-filter readable text-dim">
        <label className="inline-flex items-center gap-2">
          考试年份
          <select className="pixel-input" value={year} onChange={(event) => setYear(event.target.value)}>
            <option value="all">全部年份（{sources.length} 套）</option>
            {years.map((value) => (
              <option key={value} value={value}>{value} 年</option>
            ))}
          </select>
        </label>
        <div className="inline-flex flex-wrap gap-1.5" role="group" aria-label="按套号筛选">
          {(['all', '1', '2', '3'] as const).map((s) => (
            <PixelButton
              key={s}
              size="sm"
              variant={setFilter === s ? 'primary' : 'ghost'}
              aria-pressed={setFilter === s}
              onClick={() => setSetFilter(s)}
            >
              {s === 'all' ? '全部套卷' : `第 ${s} 套`}
            </PixelButton>
          ))}
        </div>
      </div>

      {rows === undefined && <p className="readable py-4 text-dim" role="status">正在读取本机真题档案…</p>}
      {error && (
        <div className="readable mb-3 wq-surface !border-fail p-3" role="alert">
          <p className="text-fail">{error}</p>
          {retry && (
            <PixelButton className="mt-2" size="sm" disabled={Boolean(creating)} onClick={() => void open(retry.source, retry.study)}>
              重试加载这套题
            </PixelButton>
          )}
        </div>
      )}

      <ol className="cet-paper-source-list" aria-label={`${level === 'cet4' ? '四级' : '六级'}站内真题`}>
        {visible.map((source) => {
          const study = latestFor(source)
          const sub = study ? cetPaperSubmissions(study, scope).latest : undefined
          const setNo = cetPaperSetNo(source)
          return (
            <li key={source.id} className="cet-paper-source-row">
              <div className="cet-paper-source-heading">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-bright">{title(source)}</h3>
                    {setNo > 1 && <span className="wq-pill wq-gold-badge px-2 py-0.5 text-[11px] font-semibold">扩容卷</span>}
                  </div>
                  <p className="readable mt-1 text-xs text-dim">
                    {scope === 'listening' ? '听力 25 题 · 原卷录音' : scope === 'reading' ? '阅读 30 题 · 写作 · 翻译' : '55 题 · 写作 · 翻译'}
                    {study && ` · 已答 ${count(study)}/${numbers.length}${sub ? ' · 可订正' : ''}`}
                  </p>
                </div>
                <PixelButton
                  size="sm"
                  variant={study ? 'primary' : 'default'}
                  onClick={() => void open(source, study)}
                  disabled={rows === undefined || Boolean(creating)}
                  aria-label={`${study ? '继续' : '开始'}${source.title}${scope === 'listening' ? '听力' : '阅读与写译'}`}
                  aria-busy={creating === (study?.id ?? source.id)}
                  icon={scope === 'listening' ? 'headphones' : 'book'}
                >
                  {creating === (study?.id ?? source.id) ? '载入中…' : study ? '继续练习' : scope === 'listening' ? '开始听力' : '开始练习'}
                </PixelButton>
              </div>
              {study && (
                <details className="cet-paper-round readable text-dim">
                  <summary>练习记录</summary>
                  <p className="text-xs">本套题的听力和阅读共用草稿，核对结果分别保存。新一轮会另存档案。</p>
                  <PixelButton size="sm" disabled={Boolean(creating)} onClick={() => void open(source)}>
                    新开一轮练习
                  </PixelButton>
                </details>
              )}
            </li>
          )
        })}
      </ol>

      {/* 开源真题扩展包导入与 GitHub 题源目录 */}
      <details className="cet-paper-provenance readable text-dim">
        <summary>扩展更多历年真题（GitHub 开源题库导入）</summary>
        <div className="mt-3 space-y-3">
          <p className="text-sm">
            本站已内置 2023–2026 年共 23 套完整高校真题。若需练习 2015–2023 年更早期真题，可从以下开源仓库获取 Markdown/JSON 题包并一键导入本地答题卡：
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={packInputRef}
              type="file"
              accept=".json,.md,.markdown,.txt"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void handleImportOpenSourceFile(file)
                event.target.value = ''
              }}
            />
            <PixelButton
              size="sm"
              variant="primary"
              icon="plus"
              disabled={importing}
              onClick={() => packInputRef.current?.click()}
            >
              {importing ? '正在解析…' : '导入本地 JSON / Markdown 真题'}
            </PixelButton>
          </div>
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {OPEN_SOURCE_CET_REPOS.map((repo) => (
              <li key={repo.id} className="wq-surface p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <a href={repo.url} target="_blank" rel="noreferrer" className="font-bold text-gold underline underline-offset-2">
                    {repo.name}
                  </a>
                  <span className="font-mono text-[11px] text-dim">{repo.format}</span>
                </div>
                <p className="mt-1 font-medium text-bright">{repo.scope}</p>
                <p className="mt-0.5 text-dim">{repo.highlight}</p>
              </li>
            ))}
          </ul>
        </div>
      </details>

      <details className="cet-paper-provenance readable text-dim">
        <summary>真题来源与历史档案{archives.length > 0 ? ` · ${archives.length} 份` : ''}</summary>
        <p className="text-sm">
          南京大学公开整理版第 1–3 套，完整题目与参考答案已内置在本站，听力录音支持本地缓存或直连高校原卷音频流，并可在作答区随时切换本地 MP3。
        </p>
        {archives.length > 0 && (
          <ul className="mt-2 space-y-2">
            {archives.map(({ source, study }) => (
              <li key={study.id} className="cet-paper-saved-row wq-surface px-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-bright">{study.variant || title(source)}</p>
                  <p className="text-xs text-dim">
                    已答 {count(study)}/{numbers.length} · {new Date(study.updatedAt).toLocaleDateString('zh-CN')}
                  </p>
                </div>
                <PixelButton size="sm" disabled={Boolean(creating)} onClick={() => void open(source, study)}>
                  打开档案
                </PixelButton>
              </li>
            ))}
          </ul>
        )}
      </details>

      {active &&
        (active.paper ? (
          <CetReadyWorkspace
            key={active.study.id}
            paper={active.paper}
            initial={active.study}
            scope={scope}
            startQuestion={active.startQuestion}
            onClose={() => setActive(null)}
          />
        ) : (
          <CetPaperWorkspace key={active.study.id} source={active.source} initial={active.study} onClose={() => setActive(null)} />
        ))}
    </div>
  )
}
