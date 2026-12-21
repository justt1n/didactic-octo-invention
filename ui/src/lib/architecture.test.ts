// Generated parts of ARCHITECTURE.md (between <!-- gen:NAME --> markers), built from the code itself: app.json, the
// transforms, __init__.py routes, App views, userdata files. `pnpm arch` (also run by `pnpm build`) rewrites them;
// this test fails while they are stale, so the diagrams follow every project change.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { buildPrompt, defaults, type AppConfig, type Graph, type Values } from './graph'

const ROOT = new URL('../../../', import.meta.url)
const read = (p: string) => readFileSync(new URL(p, ROOT), 'utf8')
const cfg: AppConfig = JSON.parse(read('app.json'))

type Node = Graph[string] & { _meta?: { title?: string } }
const isLink = (v: unknown): v is [string, number] => Array.isArray(v) && typeof v[0] === 'string'
const q = (s: string) => `"${s.replace(/"/g, '#quot;')}"`
const byId = (a: string, b: string) => Number(a) - Number(b)

/** Compact id list: 1, 4–13, 20 */
const ranges = (ids: string[]) => {
  const n = ids.map(Number).sort((a, b) => a - b)
  const out: string[] = []
  for (let i = 0; i < n.length; i++) {
    let j = i
    while (j + 1 < n.length && n[j + 1] === n[j] + 1) j++
    out.push(j > i ? `${n[i]}–${n[j]}` : `${n[i]}`)
    i = j
  }
  return out.join(', ')
}

// Graphs that add nodes in code (lib/transform.ts), with every optional part on
const TRANSFORMS: { name: string; values: Values }[] = [
  { name: 'Hires colour match · matchHiresColors', values: {} },
  { name: 'Variation · toVariation', values: { var_image: 'x.png', var_w: 832, var_h: 1216, var_strength: 0.6, outside: true } },
  { name: 'Upscale · toUpscale', values: { up_image: 'x.png', up_model: 'm.pth', up_w: 2048, up_h: 3072, up_redraw: 0.3, up_ctx: true } },
]
// model / clip / vae come from the loaders (1, 40) into almost every node: drawn, they hide the data flow
const PLUMBING = new Set(['model', 'clip', 'vae'])
const PROMPT_CLASSES = /^(Primitive|StringFormat|ComfyMathExpression|ImpactStringSelector|CLIPTextEncode)/

function workflow() {
  const tpl = cfg.workflow as Record<string, Node>
  const nodes: Record<string, Node> = { ...tpl }
  const group: Record<string, string> = {}
  const edges = new Set<string>()
  const link = (from: string, to: string, label = '') => edges.add(label ? `n${from} -. ${q(label)} .-> n${to}` : `n${from} --> n${to}`)
  for (const t of TRANSFORMS) {
    const g = buildPrompt(cfg, { ...defaults(cfg), ...t.values })
    for (const [id, n] of Object.entries(g))
      if (!(id in tpl)) {
        nodes[id] = n
        group[id] = t.name
        for (const [k, v] of Object.entries(n.inputs)) if (isLink(v) && v[0] in g && !PLUMBING.has(k)) link(v[0], id)
      }
  }
  // nodes a toggle removes when off exist only with that toggle on
  for (const t of cfg.toggles) for (const id of t.off?.remove ?? []) group[id] ??= `toggle ${t.id} · ${t.label}`
  for (const [id, n] of Object.entries(tpl)) {
    group[id] ??= PROMPT_CLASSES.test(n.class_type) ? 'Prompt' : 'Model & sampling'
    for (const [k, v] of Object.entries(n.inputs)) if (isLink(v) && !PLUMBING.has(k)) link(v[0], id)
  }
  // toggles that rewire links: dotted, labelled with the toggle state that adds them
  for (const t of cfg.toggles)
    for (const [state, map] of [
      ['off', t.off?.rewire],
      ['on', t.on?.set],
    ] as const)
      for (const [target, v] of Object.entries(map ?? {})) if (isLink(v)) link(v[0], target.split('.')[0], `${t.id} ${state}`)

  const stages = cfg.stages as Record<string, string>
  // what a node holds: the form fields writing into it (labels are the app's Vietnamese UI text)
  const fieldsOf: Record<string, string[]> = {}
  for (const f of cfg.fields) for (const t of f.targets ?? []) (fieldsOf[t.split('.')[0]] ??= []).push(f.label)
  const label = (id: string) => {
    const n = nodes[id]
    const fields = [...new Set(fieldsOf[id] ?? [])]
    const note = stages[id] ?? n._meta?.title ?? (fields.length ? `field: ${fields.slice(0, 3).join(', ')}${fields.length > 3 ? '…' : ''}` : '')
    return q(`${id} · ${n.class_type}${note ? `<br/>${note}` : ''}`)
  }
  const groups = [...new Set(Object.values(group))]
  const lines = ['```mermaid', 'flowchart LR']
  groups.forEach((g, i) => {
    lines.push(`  subgraph g${i}[${q(g)}]`)
    for (const id of Object.keys(nodes)
      .filter((k) => group[k] === g)
      .sort(byId))
      lines.push(`    n${id}[${label(id)}]`)
    lines.push('  end')
  })
  lines.push(...[...edges].map((e) => `  ${e}`), '```')
  const table = ['| Group | Node ids |', '|---|---|', ...groups.map((g) => `| ${g} | ${ranges(Object.keys(group).filter((k) => group[k] === g))} |`)]
  return { graph: lines.join('\n'), ids: table.join('\n'), all: Object.keys(nodes) }
}

function toggles() {
  const fx = (s: { set?: object; remove?: string[]; rewire?: object; bypass?: object } | undefined) =>
    [
      s?.remove?.length && `removes ${ranges(s.remove)}`,
      s?.rewire && `rewires ${Object.keys(s.rewire).join(', ')}`,
      s?.bypass && `bypasses ${Object.keys(s.bypass).join(', ')}`,
      s?.set &&
        `sets ${[...new Set(Object.keys(s.set).map((k) => k.split('.')[0]))].join(', ')} (${[...new Set(Object.keys(s.set).map((k) => k.slice(k.indexOf('.') + 1)))].join(', ')})`,
    ]
      .filter(Boolean)
      .join('; ') || '—'
  return [
    '| Toggle | Label (UI) | Default | Requires | When on | When off |',
    '|---|---|---|---|---|---|',
    ...cfg.toggles.map(
      (t) => `| \`${t.id}\` | ${t.label} | ${t.default ? 'on' : 'off'} | ${t.requires ? `\`${t.requires}\`` : '—'} | ${fx(t.on)} | ${fx(t.off)} |`,
    ),
  ].join('\n')
}

function overview(nodeCount: number) {
  const routes = [...read('__init__.py').matchAll(/@routes\.(get|post)\("([^"]+)"\)/g)].map((m) => `${m[1].toUpperCase()} ${m[2]}`)
  const views = /type View =([^\n]+)/
    .exec(read('ui/src/App.tsx'))![1]
    .match(/'(\w+)'/g)!
    .map((v) => v.slice(1, -1))
  const userFiles = [...new Set(read('ui/src/lib/comfy.ts').match(/xianxia_\w+\.json/g))].sort()
  const models = [
    ...new Set(
      Object.values(cfg.workflow).flatMap((n) =>
        Object.entries(n.inputs)
          .filter(([k, v]) => /_name$/.test(k) && typeof v === 'string' && /\.\w+$/.test(v))
          .map(([, v]) => String(v)),
      ),
    ),
  ]
  const remote = ['pc', 'colab'].filter((d) => existsSync(new URL(`${d}/`, ROOT)))
  const catalog = Object.values(cfg.builders).reduce((s, b) => s + (b.catalog?.length ?? 0), 0)
  const L = (...xs: string[]) => q(xs.join('<br/>'))
  return [
    '```mermaid',
    'flowchart LR',
    `  subgraph app[${q('Tiên Hiệp Studio · this repo (standalone app)')}]`,
    `    subgraph web[${q('Web UI · ui/ (prebuilt in ui/dist, runs in the browser)')}]`,
    `      tabs[${L('Tabs', views.join(' · '))}]`,
    `      build[${L('buildPrompt · lib/graph.ts', 'form → API graph', 'guardGraph filters blocked words')}]`,
    '    end',
    `    routes[${L('Server plugin · __init__.py', 'loaded by ComfyUI at start', ...routes)}]`,
    `    appjson[(${L('app.json', `${cfg.fields.length} fields · ${cfg.toggles.length} toggles · ${cfg.modes.length} modes`, `${nodeCount} nodes · ${catalog} catalog items`)})]`,
    `    minor[(${L('config/minor_words.json', 'blocked words (minors)')})]`,
    `    scripts[${L('scripts/', 'setup.sh · run.sh · studio.zsh')}]`,
    '  end',
    `  subgraph engine[${q('Image engine · ComfyUI in ./comfyui (installed by setup.sh, pinned)')}]`,
    `    api[${L('ComfyUI core API · :8188', '/prompt · /ws · /queue · /view', '/upload/image · /api/userdata')}]`,
    `    run[${L('Runs the graph', 'core nodes + Impact-Pack + Subpack')}]`,
    `    user[(${L('user/default/', ...userFiles)})]`,
    `    models[(${L('models/', ...models)})]`,
    `    out[(${L('output/', `${cfg.output_prefix}*.png`)})]`,
    '  end',
    ...(remote.length ? [`  remote[${L('Other GPU (optional)', remote.map((d) => `${d}/`).join(' · '))}]`] : []),
    '  scripts -- "installs, starts" --> api',
    '  appjson --> routes',
    '  minor --> routes',
    '  routes -- "config, models, progress, delete" --> tabs',
    '  tabs --> build',
    '  build -- "API graph" --> api',
    '  api -- "images, progress (ws)" --> tabs',
    '  user <-- "/api/userdata" --> api',
    '  api --> run',
    '  models --> run',
    '  run --> out',
    ...(remote.length ? ['  build -. "same graph, other machine" .-> remote'] : []),
    '```',
  ].join('\n')
}

test('ARCHITECTURE.md generated parts match the code (pnpm arch rewrites them)', () => {
  const wf = workflow()
  const blocks: Record<string, string> = { overview: overview(wf.all.length), workflow: wf.graph, toggles: toggles(), ids: wf.ids }
  const md = read('ARCHITECTURE.md')
  let next = md
  for (const [name, body] of Object.entries(blocks)) {
    const re = new RegExp(`(<!-- gen:${name} -->\\n)[\\s\\S]*?(<!-- /gen:${name} -->)`)
    expect(re.test(next), `ARCHITECTURE.md lacks the gen:${name} marker`).toBe(true)
    next = next.replace(re, (_, a: string, b: string) => `${a}${body}\n${b}`)
  }
  if (process.env.UPDATE_DOCS) writeFileSync(new URL('ARCHITECTURE.md', ROOT), next)
  else expect(next, 'ARCHITECTURE.md is stale: run `pnpm arch` in ui/').toBe(md)
})
