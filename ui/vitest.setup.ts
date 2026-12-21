// Vitest setup (vite.config.ts): load the shipped minor word list, as App does at page load.
import { readFileSync } from 'node:fs'
import { setMinorWords } from './src/lib/reveal'

setMinorWords(JSON.parse(readFileSync(new URL('../config/minor_words.json', import.meta.url), 'utf8')))
