import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import type { AppConfig } from './graph'
import { knownTags, sentenceToTags } from './keywords'

const cfg = JSON.parse(readFileSync(new URL('../../../app.json', import.meta.url), 'utf8')) as AppConfig
const known = knownTags(cfg)

test('a sentence becomes comma tags: subject, verbs as -ing, prepositions and articles cut', () => {
  expect(sentenceToTags('A young woman in a flowing white hanfu stands on a misty cliff at dawn, wind lifting her long black hair.')).toBe(
    '1girl, flowing white hanfu, standing, misty cliff, dawn, wind lifting, long hair, black hair',
  )
  expect(sentenceToTags('Two women sit by the lake and drink tea')).toBe('2girls, sitting, lake, drinking tea')
  expect(sentenceToTags('')).toBe('')
})

test('dictionary phrases stay whole instead of being cut at "at" / "from"', () => {
  expect(known).toContain('looking at viewer')
  const tags = sentenceToTags('She smiles, looking at viewer, seen from behind', known).split(', ')
  expect(tags).toContain('looking at viewer')
  expect(tags).toContain('smile')
  expect(tags).not.toContain('viewer')
})

test('SDXL / Danbooru forms: hair split, prepositional tags kept through a possessive', () => {
  expect(sentenceToTags('A beautiful woman with long silver hair sits on a rock, looking back over her shoulder, hand on her hip.')).toBe(
    '1girl, long hair, silver hair, sitting, rock, looking back, over shoulder, hand on hip',
  )
  expect(sentenceToTags('She lies on her back in the water and blushes')).toBe('lying, on back, in water, blush')
})
