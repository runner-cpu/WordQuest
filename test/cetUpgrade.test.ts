import { test } from 'node:test'
import assert from 'node:assert/strict'
import { collectWrongPaperItems, estimateObjectiveReferenceScore, parseOpenSourcePaperFile } from '../src/core/cetPackImport.ts'
import { parseHashRoute } from '../src/state/ui.ts'
import { monsterProfile } from '../src/ui/Pixel.tsx'
import type { CetPaperStudy } from '../src/types/cetPaper.ts'

test('parseOpenSourcePaperFile: parses Markdown and JSON CET open-source papers cleanly', () => {
  const md = `# 2022年12月英语四级真题 第1套\n答案：\n1. A 2. C 3. D\n26-30: NBKCD\n46) B 47) D`
  const parsedMd = parseOpenSourcePaperFile('cet4-202212-1.md', md)
  assert.equal(parsedMd.level, 'cet4')
  assert.equal(parsedMd.title, '2022年12月英语四级真题 第1套')
  assert.equal(parsedMd.answerKey[0], 'A')
  assert.equal(parsedMd.answerKey[2], 'D')
  assert.equal(parsedMd.answerKey[25], 'N')
  assert.equal(parsedMd.answerKey[29], 'D')
  assert.equal(parsedMd.answerKey[45], 'B')
  assert.equal(parsedMd.extractedCount, 10)

  const json = JSON.stringify({
    title: '2021年6月六级真题',
    level: 'cet6',
    questions: [{ number: 1, answer: 'C' }, { number: 55, answer: 'A' }],
  })
  const parsedJson = parseOpenSourcePaperFile('cet6-202106.json', json)
  assert.equal(parsedJson.level, 'cet6')
  assert.equal(parsedJson.answerKey[0], 'C')
  assert.equal(parsedJson.answerKey[54], 'A')
  assert.equal(parsedJson.extractedCount, 2)
})

test('collectWrongPaperItems & estimateObjectiveReferenceScore aggregate cross-paper mistakes accurately', () => {
  const key = Array(55).fill('A')
  const answers = Array(55).fill('')
  answers[25] = 'B' // Q26 wrong
  answers[26] = 'A' // Q27 right
  answers[45] = 'A' // Q46 right
  const study: CetPaperStudy = {
    id: 's1',
    sourceId: 'cet4-202606-set1-nju',
    variant: '站内真题',
    createdAt: 1000,
    updatedAt: 2000,
    answers,
    answerKey: key,
    writingDraft: '',
    translationDraft: '',
    notes: '',
    elapsedSeconds: 0,
    files: {},
    sectionSubmissions: {
      reading: {
        first: { answers, answerKey: key, submittedAt: 2000 },
        latest: { answers, answerKey: key, submittedAt: 2000 },
      },
    },
  }
  const wrongs = collectWrongPaperItems([study], 'cet4', 'reading')
  assert.equal(wrongs.length, 1)
  assert.deepEqual(wrongs[0].wrongNumbers, [26])

  const est = estimateObjectiveReferenceScore(answers, key, 'reading')
  assert.ok(est && est.compared === 3 && est.estimated710 > 500 && est.estimated710 < 710)
})

test('parseHashRoute resolves tabs, settings, and deep links safely', () => {
  assert.deepEqual(parseHashRoute('#/listening'), { view: 'main', tab: 'listening', todaySection: null })
  assert.deepEqual(parseHashRoute('#/settings'), { view: 'settings', tab: 'today', todaySection: null })
  assert.deepEqual(parseHashRoute('#/today/cet-prep'), { view: 'main', tab: 'today', todaySection: 'cet-prep' })
  assert.deepEqual(parseHashRoute('#/papers'), { view: 'main', tab: 'today', todaySection: 'cet-prep' })
  assert.equal(parseHashRoute('#/unknown-route'), null)
})

test('monsterProfile produces deterministic differentiated archetypes and bosses', () => {
  const boss = monsterProfile('ubiquitous', 1.6)
  assert.equal(boss.isBoss, true)
  assert.equal(boss.maxHp, 180)
  const mid = monsterProfile('abolish', 1.3)
  assert.equal(mid.isBoss, false)
  assert.equal(mid.maxHp, 120)
  const basic = monsterProfile('campus', 1.0)
  assert.equal(basic.maxHp, 80)
})
