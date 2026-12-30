import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const pkgDir = path.resolve(here, '..')

function loadClient(fakeReact, options = {}) {
  const code = fs.readFileSync(path.join(pkgDir, 'client.js'), 'utf8')
  let loaded = null
  const window = {
    __ModuleLoader__: {
      load(definition) { loaded = definition },
    },
  }
  const sandbox = {
    window,
    console,
    setTimeout(fn, ms, ...args) {
      const wait = options.scaleTimeouts && ms >= 10000 ? 20 : ms
      const handle = setTimeout(fn, wait, ...args)
      if (handle && typeof handle.unref === 'function') handle.unref()
      return handle
    },
    clearTimeout,
    setInterval(fn, ms, ...args) {
      const handle = setInterval(fn, ms, ...args)
      if (handle && typeof handle.unref === 'function') handle.unref()
      return handle
    },
    clearInterval,
    Date,
    Promise,
  }
  vm.runInNewContext(code, sandbox, { filename: 'client.js' })
  assert.ok(loaded, 'client module must register with window.__ModuleLoader__')
  assert.equal(loaded.id, 'dsh-attention-center')
  const plugin = loaded.factory((name) => {
    if (name === 'react') return fakeReact
    throw new Error('unexpected require: ' + name)
  })
  return { loaded, plugin }
}

function makeFakeReact() {
  const fakeReact = {
    createElement(type, props, ...children) {
      const merged = Object.assign({}, props || {})
      if (children.length > 0) merged.children = children.length === 1 ? children[0] : children
      return { type, props: merged, children }
    },
    Component: class Component {
      constructor(props) { this.props = props; this.state = {} }
      setState() {}
    },
    useEffect() {},
    useMemo(fn) { return fn() },
    useRef() { return { current: null } },
    useState(initial) { return [initial, () => {}] },
    useSyncExternalStore(_subscribe, getSnapshot) { return getSnapshot() },
  }
  return fakeReact
}

function textOf(node) {
  if (node === null || node === undefined || node === false) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'object') {
    if (node.type === 'style') return ''
    if (typeof node.type === 'function') {
      if (/^class[\s{]/.test(Function.prototype.toString.call(node.type))) {
        return textOf(new node.type(node.props || {}).render())
      }
      return textOf(node.type(node.props || {}))
    }
    if (node.children) return textOf(node.children)
  }
  return ''
}

function findByTestId(node, testId) {
  if (!node || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findByTestId(child, testId)
      if (found) return found
    }
    return null
  }
  if (node.props && node.props['data-testid'] === testId) return node
  if (node.props && typeof node.type === 'function') {
    if (/^class[\s{]/.test(Function.prototype.toString.call(node.type))) {
      const found = findByTestId(new node.type(node.props || {}).render(), testId)
      if (found) return found
    } else {
      const found = findByTestId(node.type(node.props || {}), testId)
      if (found) return found
    }
  }
  if (node.children) {
    const found = findByTestId(node.children, testId)
    if (found) return found
  }
  return null
}

function makeCtx(opts = {}) {
  const registrations = []
  const effects = []
  const events = {}
  const state = {
    list: opts.list || { ids: [], byId: {}, projectionsBySession: {}, phase: 'ready' },
    listListeners: [],
    marks: [],
    opened: [],
    selected: [],
    refreshed: [],
    todoRequests: [],
    catalogCalls: 0,
    localeRegisters: [],
  }
  const ctx = {
    locale: {
      bind: () => (key, params) => key + (params ? JSON.stringify(params) : ''),
      register: (...args) => { state.localeRegisters.push(args); return () => {} },
      getLocale: () => ({ active: opts.locale || 'zh', locales: [], revision: 1 }),
    },
    effect(fn) {
      const dispose = fn()
      effects.push(dispose)
      return () => { if (typeof dispose === 'function') dispose() }
    },
    slots: {
      inject(owner, callback) { return callback() },
      register(options, component) {
        const entry = { options, component, active: true }
        registrations.push(entry)
        return () => { entry.active = false }
      },
    },
    sessions: {
      list: {
        subscribe(listener) {
          state.listListeners.push(listener)
          return () => {
            const index = state.listListeners.indexOf(listener)
            if (index >= 0) state.listListeners.splice(index, 1)
          }
        },
        getSnapshot() { return state.list },
      },
      async refresh() { state.refreshed.push(true) },
      async refreshProjections(id) { state.todoRequests.push(id) },
    },
    uiSession: {
      sessionStatus: {
        async mark(id, unread) { state.marks.push([id, unread]) },
      },
    },
    uiWorkspace: {
      openSession(id) { state.opened.push(id) },
    },
    layout: {
      selectPanel(id) { state.selected.push(id) },
    },
    remote: {
      schedule: {
        async catalog() {
          state.catalogCalls += 1
          if (opts.catalog) return opts.catalog()
          return { ok: true, value: Array.isArray(opts.reminders) ? opts.reminders : [] }
        },
      },
      $on(name, listener) { events[name] = listener; return () => { delete events[name] } },
    },
    on() { return () => {} },
  }
  return { ctx, state, registrations, events, effects }
}

function makeConfig(initial) {
  const values = { ...initial }
  const listeners = new Map()
  const config = {}
  for (const key of Object.keys(values)) {
    config[key] = {
      get: () => values[key],
      subscribe(listener) {
        if (!listeners.has(key)) listeners.set(key, new Set())
        listeners.get(key).add(listener)
        return () => { const set = listeners.get(key); if (set) set.delete(listener) }
      },
    }
  }
  return {
    config,
    set(key, value) {
      values[key] = value
      for (const listener of [...(listeners.get(key) || [])]) listener()
    },
  }
}

const activeEntries = (registrations) => registrations.filter(entry => entry.active !== false)

const tick = (ms = 30) => new Promise(resolve => setTimeout(resolve, ms))

function disposeEffects(effects) {
  for (const dispose of effects) {
    if (typeof dispose === 'function') {
      try { dispose() } catch (error) { /* ignore */ }
    }
  }
}

test('package manifest declares a DSH bundle + web client and targets 0.4.0-rc.2', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'))
  assert.equal(manifest.name, 'dsh-attention-center')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.equal(manifest.dsh.client.immediately, true)
  assert.match(manifest.engines.dsh, /0\.4\.0-rc\.2/)
  assert.ok(fs.existsSync(path.join(pkgDir, 'cordis.patch.yml')))
  const patch = fs.readFileSync(path.join(pkgDir, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /id:\s*attention-center/)
  assert.match(patch, /name:\s*'dsh-attention-center'/)
})

test('apply registers the sidebar entry, trailing badge and main panel', async () => {
  const { plugin } = loadClient(makeFakeReact())
  assert.ok(plugin.inject.includes('slots'))
  assert.ok(plugin.inject.includes('uiSession:sessionStatus'))
  assert.ok(plugin.inject.includes('remote:schedule'))
  const { ctx, registrations, effects } = makeCtx()
  const cfg = makeConfig({ showHeaderBell: true, showSidebar: true })
  plugin.apply(ctx, cfg.config)
  await tick()

  const byName = Object.fromEntries(activeEntries(registrations).map(r => [r.options.name, r]))
  assert.ok(byName['sidebar.panellist'], 'sidebar icon registered')
  assert.equal(byName['sidebar.panellist'].options.id, 'attention-center')
  assert.equal(byName['sidebar.panellist'].options.order, 12)
  assert.equal(typeof byName['sidebar.panellist'].options.label, 'function')
  assert.equal(byName['sidebar.panellist'].options.locale, 'attentionCenter')
  assert.equal(typeof byName['sidebar.panellist'].component, 'function')

  assert.ok(byName['sidebar.panellist.trailing'], 'trailing badge registered')
  assert.equal(byName['sidebar.panellist.trailing'].options.id, 'attention-center')

  assert.ok(byName['main'], 'main panel registered')
  assert.equal(byName['main'].options.key, 'attention-center')
  assert.equal(typeof byName['main'].options.inject, 'function')
  const injected = byName['main'].options.inject()
  assert.ok(injected.attention)
  assert.equal(typeof injected.attention.refresh, 'function')
  assert.equal(typeof injected.attention.markRead, 'function')
  assert.equal(typeof injected.attention.openSession, 'function')
  assert.ok(byName['conversation.session.header.utilities'], 'header bell registered')
  assert.equal(byName['conversation.session.header.utilities'].options.id, 'attention-center-bell')
  assert.equal(byName['conversation.session.header.utilities'].options.order, 40)
  assert.equal(typeof byName['conversation.session.header.utilities'].options.inject, 'function')
  assert.ok(byName['plugins.row.config'], 'row configuration form registered')
  assert.equal(byName['plugins.row.config'].options.key, 'dsh-attention-center#attention-center')
  disposeEffects(effects)
})

test('reminders load through the Schedule remote, follow schedule/changed and degrade on failure', async () => {
  const { plugin } = loadClient(makeFakeReact())
  const reminders = [
    { id: 'r1', kind: 'daily', title: '日报', prompt: '写日报', status: 'active', scheduledAt: '2026-12-31T00:00:00.000Z', target: { kind: 'session', sessionId: 's1' } },
    { id: 'r2', kind: 'at', title: '旧任务', prompt: '', status: 'ended', scheduledAt: '2026-12-01T00:00:00.000Z', target: { kind: 'new' } },
  ]
  const { ctx, registrations, events, effects } = makeCtx({ reminders })
  plugin.apply(ctx)
  await tick()

  const attention = registrations.find(r => r.options.name === 'main').options.inject().attention
  const snapshot = attention.reminders.getSnapshot()
  assert.equal(snapshot.status, 'ready')
  assert.equal(snapshot.items.length, 2)
  assert.ok(snapshot.loadedAt > 0)
  assert.equal(typeof events['schedule/changed'], 'function')

  // a store listener is notified on reload
  let notified = 0
  const off = attention.reminders.subscribe(() => { notified += 1 })
  events['schedule/changed']()
  await tick()
  assert.ok(notified >= 1)
  off()

  // failure path keeps prior items and reports an error
  const failing = loadClient(makeFakeReact())
  const failingCtx = makeCtx({ catalog: () => ({ ok: false, error: { code: 'schedule/denied', message: 'no access' } }) })
  failing.plugin.apply(failingCtx.ctx)
  await tick()
  const failingAttention = failingCtx.registrations.find(r => r.options.name === 'main').options.inject().attention
  assert.equal(failingAttention.reminders.getSnapshot().status, 'error')
  assert.match(failingAttention.reminders.getSnapshot().error, /schedule\/denied/)
  disposeEffects(effects)
  disposeEffects(failingCtx.effects)
})

test('attention actions call the host-owned services (open, mark read, open schedules)', async () => {
  const { plugin } = loadClient(makeFakeReact())
  const { ctx, state, registrations, effects } = makeCtx()
  plugin.apply(ctx)
  await tick()
  const attention = registrations.find(r => r.options.name === 'main').options.inject().attention
  attention.openSession('s1')
  await attention.markRead('s1')
  assert.equal(attention.openSchedules(), true)
  assert.deepEqual(state.opened, ['s1'])
  assert.deepEqual(state.marks, [['s1', false]])
  assert.deepEqual(state.selected, ['schedules'])
  disposeEffects(effects)
})

test('todo projections are requested for recent non-blank, non-subagent sessions and refreshed on demand', async () => {
  const list = {
    ids: ['old', 'child', 'blank', 'fresh', 'mid'],
    byId: {
      old: { id: 'old', displayTitle: 'old', blank: false, updatedAt: 100, origin: undefined },
      child: { id: 'child', displayTitle: 'child', blank: false, updatedAt: 900, origin: 'subagent' },
      blank: { id: 'blank', displayTitle: 'blank', blank: true, updatedAt: 800, origin: undefined },
      fresh: { id: 'fresh', displayTitle: 'fresh', blank: false, updatedAt: 700, origin: undefined },
      mid: { id: 'mid', displayTitle: 'mid', blank: false, updatedAt: 500, origin: undefined },
    },
    projectionsBySession: {},
    phase: 'ready',
  }
  const { plugin } = loadClient(makeFakeReact())
  const { ctx, state, registrations, effects } = makeCtx({ list })
  plugin.apply(ctx)
  await tick(900)
  const requested = new Set(state.todoRequests)
  assert.ok(requested.has('fresh'), 'fresh session requested')
  assert.ok(requested.has('mid'), 'mid session requested')
  assert.ok(requested.has('old'), 'old session requested within bound')
  assert.ok(!requested.has('child'), 'subagent sessions skipped')
  assert.ok(!requested.has('blank'), 'blank sessions skipped')

  // the refresh action re-requests the current candidate projections
  const attention = registrations.find(r => r.options.name === 'main').options.inject().attention
  const before = state.todoRequests.length
  await attention.refresh()
  await tick(30)
  assert.equal(state.refreshed.length, 1)
  assert.equal(state.todoRequests.length, before + 3, 'refresh re-requests all three candidates')
  assert.ok(state.todoRequests.slice(before).includes('fresh'))
  disposeEffects(effects)
})

test('badge counts active reminders + unread/pending sessions + unfinished todos', async () => {
  const { plugin } = loadClient(makeFakeReact())
  const list = {
    ids: ['s1', 's2'],
    byId: {
      s1: { id: 's1', displayTitle: '会话一', blank: false, updatedAt: 10, origin: undefined },
      s2: { id: 's2', displayTitle: '会话二', blank: false, updatedAt: 20, origin: undefined },
    },
    projectionsBySession: {
      s1: { values: { todos: [{ content: 'a', status: 'pending' }, { content: 'b', status: 'completed' }, { content: 'c', status: 'in_progress' }] }, state: 'ready', error: null },
      s2: { values: { todos: [{ content: 'd', status: 'completed' }] }, state: 'ready', error: null },
    },
    phase: 'ready',
  }
  const reminders = [
    { id: 'r1', kind: 'daily', title: '日报', status: 'active', scheduledAt: '2026-12-31T00:00:00.000Z', target: { kind: 'new' } },
    { id: 'r2', kind: 'daily', title: '暂停', status: 'paused', scheduledAt: '2026-12-31T00:00:00.000Z', target: { kind: 'new' } },
  ]
  const statuses = new Map([
    ['s1', { running: false, completionUnread: true, completionFailed: false, pendingInteraction: undefined }],
    ['s2', { running: true, completionUnread: false, completionFailed: false, pendingInteraction: { kind: 'approval', sessionId: 's2', key: 'k' } }],
  ])
  const { ctx, registrations, effects } = makeCtx({ list, reminders })
  const cfg = makeConfig({ showHeaderBell: true, showSidebar: true })
  plugin.apply(ctx, cfg.config)
  await tick()
  const badge = activeEntries(registrations).find(r => r.options.name === 'sidebar.panellist.trailing')
  const injected = badge.options.inject()
  const props = {
    ...injected,
    wide: true,
    t: (key, params) => key + (params ? JSON.stringify(params) : ''),
    useSessions: (selector) => selector(list),
    useSessionStatus: (selector) => selector(statuses),
  }
  const tree = badge.component(props)
  assert.ok(tree, 'badge renders when attention load > 0')
  // container counts: 1 active reminder + 2 unread/pending sessions + 1 session with unfinished todos = 4
  assert.match(textOf(tree), /^4/)
  assert.match(textOf(tree), /badge\.pending/)

  // no attention → badge renders nothing
  const quiet = new Map()
  const quietProps = { ...props, useSessionStatus: (selector) => selector(quiet), useSessions: (selector) => selector({ ...list, projectionsBySession: {} }) }
  const { ctx: quietCtx, registrations: quietRegs, effects: quietEffects } = makeCtx({ list: { ...list, projectionsBySession: {} }, reminders: [] })
  const quietCfg = makeConfig({ showHeaderBell: true, showSidebar: true })
  plugin.apply(quietCtx, quietCfg.config)
  await tick()
  const quietBadge = activeEntries(quietRegs).find(r => r.options.name === 'sidebar.panellist.trailing')
    assert.equal(textOf(quietBadge.component({ ...quietProps, ...quietBadge.options.inject() })).trim(), '')
  disposeEffects(effects)
  disposeEffects(quietEffects)
})

test('panel renders reminder rows, todo groups and unread rows from aggregated data', async () => {
  const { plugin } = loadClient(makeFakeReact())
  const list = {
    ids: ['s1', 's2'],
    byId: {
      s1: { id: 's1', displayTitle: '会话一', blank: false, updatedAt: 100, origin: undefined },
      s2: { id: 's2', displayTitle: '会话二', blank: false, updatedAt: 200, origin: undefined },
    },
    projectionsBySession: {
      s1: { values: { todos: [
        { content: '写测试', status: 'pending' },
        { content: '改文档', status: 'in_progress' },
        { content: '已完成项', status: 'completed' },
      ] }, state: 'ready', error: null },
      s2: { values: { todos: [{ content: '已全做完', status: 'completed' }] }, state: 'ready', error: null },
    },
    phase: 'ready',
  }
  const statuses = new Map([
    ['s1', { running: false, completionUnread: true, completionFailed: true, pendingInteraction: undefined }],
    ['s2', { running: true, completionUnread: false, completionFailed: false, pendingInteraction: { kind: 'approval', sessionId: 's2', key: 'k' } }],
  ])
  const reminders = [
    { id: 'r1', kind: 'daily', title: '每日简报', prompt: '汇总昨天的工作', status: 'active', scheduledAt: '2099-01-01T01:00:00.000Z', target: { kind: 'session', sessionId: 's1' } },
    { id: 'r2', kind: 'at', title: '暂停的提醒', prompt: '', status: 'paused', scheduledAt: '2099-01-02T01:00:00.000Z', target: { kind: 'new' } },
    { id: 'r3', kind: 'every', title: '周期巡检', prompt: '', status: 'active', scheduledAt: '2099-01-01T02:00:00.000Z', target: { kind: 'new' } },
  ]
  const { ctx, registrations, effects } = makeCtx({ list, reminders })
  try {
    plugin.apply(ctx)
    await tick()
    const main = registrations.find(r => r.options.name === 'main')
    const props = {
      ...main.options.inject(),
      t: (key, params) => key + (params ? JSON.stringify(params) : ''),
      useSessions: (selector) => selector(list),
      useSessionStatus: (selector) => selector(statuses),
    }
    const pageEl = main.component(props)
    assert.equal(typeof pageEl.type, 'function')
    const instance = new pageEl.type(pageEl.props)
    const tree = textOf(instance.render())

    // reminders: active ones sorted by next occurrence, paused shown, prompt snippet kept
    assert.ok(tree.includes('每日简报'))
    assert.ok(tree.includes('周期巡检'))
    assert.ok(tree.includes('暂停的提醒'))
    assert.ok(tree.indexOf('每日简报') < tree.indexOf('周期巡检'), 'earlier reminder first')
    assert.ok(tree.includes('汇总昨天的工作'))

    // todos: only sessions with unfinished items; counts and status text present
    assert.ok(tree.includes('写测试'))
    assert.ok(tree.includes('改文档'))
    assert.ok(tree.includes('已完成项'))
    assert.ok(!tree.includes('已全做完'), 'fully completed list is not shown as a todo group')
    assert.ok(tree.includes('todo.inProgress'))
    assert.ok(tree.includes('todo.pending'))

    // unread: failed-unread and approval-waiting rows, with 去处理 for the waiting one
    assert.ok(tree.includes('unread.chip.failed'))
    assert.ok(tree.includes('unread.kind.approval'))
    assert.ok(tree.includes('action.goHandle'))

    assert.ok(tree.includes('stat.reminders'))
    assert.ok(tree.includes('stat.todos'))
    assert.ok(tree.includes('stat.unread'))
    assert.ok(tree.includes('{"max":30}'), 'todos.hint max param rendered')
  } finally {
    disposeEffects(effects)
  }
})

test('todo section distinguishes loading, error and empty states', async () => {
  const { plugin } = loadClient(makeFakeReact())
  const baseList = {
    ids: ['s1'],
    byId: { s1: { id: 's1', displayTitle: '会话一', blank: false, updatedAt: 1, origin: undefined } },
    projectionsBySession: {},
    phase: 'ready',
  }
  const { ctx, registrations, effects } = makeCtx({ list: baseList, reminders: [] })
  try {
    plugin.apply(ctx)
    await tick()
    const main = registrations.find(r => r.options.name === 'main')
    const render = (listOverride, statuses = new Map()) => {
      const props = {
        ...main.options.inject(),
        t: (key, params) => key + (params ? JSON.stringify(params) : ''),
        useSessions: (selector) => selector(listOverride),
        useSessionStatus: (selector) => selector(statuses),
      }
      const pageEl = main.component(props)
      const instance = new pageEl.type(pageEl.props)
      return textOf(instance.render())
    }

    const loadingTree = render(baseList)
    assert.ok(loadingTree.includes('loading'), 'missing projection snapshot renders loading')
    assert.ok(!loadingTree.includes('empty.todos'), 'not reported empty while projections are pending')

    const errorTree = render({
      ...baseList,
      projectionsBySession: { s1: { state: 'error', values: {}, error: { code: 'gateway/internal' } } },
    })
    assert.ok(errorTree.includes('error.todos'))
    assert.ok(errorTree.includes('action.retry'))
    assert.ok(!errorTree.includes('empty.todos'))

    const emptyTree = render({
      ...baseList,
      projectionsBySession: { s1: { state: 'ready', values: { todos: [] }, error: null } },
    })
    assert.ok(emptyTree.includes('empty.todos'))
    assert.ok(!emptyTree.includes('error.todos'))

    const partialTree = render({
      ...baseList,
      ids: ['s1', 's2'],
      byId: {
        ...baseList.byId,
        s2: { id: 's2', displayTitle: '会话二', blank: false, updatedAt: 2, origin: undefined },
      },
      projectionsBySession: {
        s1: { state: 'ready', values: { todos: [{ content: '待办 A', status: 'pending' }] }, error: null },
        s2: { state: 'error', values: {}, error: null },
      },
    })
    assert.ok(partialTree.includes('待办 A'), 'loaded session still rendered')
    assert.ok(partialTree.includes('todos.partialFailed'), 'partial failure is reported')
  } finally {
    disposeEffects(effects)
  }
})

test('header bell shows a numeric badge only with content and opens the attention panel on click', async () => {
  const { plugin } = loadClient(makeFakeReact())
  const list = {
    ids: ['s1'],
    byId: { s1: { id: 's1', displayTitle: '会话一', blank: false, updatedAt: 5, origin: undefined } },
    projectionsBySession: { s1: { state: 'ready', values: { todos: [{ content: 'A', status: 'pending' }] }, error: null } },
    phase: 'ready',
  }
  const statuses = new Map([
    ['s1', { running: false, completionUnread: true, completionFailed: false, pendingInteraction: undefined }],
  ])
  const reminders = [
    { id: 'r1', kind: 'daily', title: '每日简报', status: 'active', scheduledAt: '2099-01-01T01:00:00.000Z', target: { kind: 'new' } },
  ]
  const makeBell = (reg, props) => {
    const injected = reg.options.inject()
    const merged = {
      ...injected,
      t: (key, params) => key + (params ? JSON.stringify(params) : ''),
      useSessions: (selector) => selector(props.list),
      useSessionStatus: (selector) => selector(props.statuses),
      useDocumentPortal: () => undefined,
    }
    return reg.component(merged)
  }

  const { ctx, state, registrations, effects } = makeCtx({ list, reminders })
  try {
    plugin.apply(ctx)
    await tick()
    const reg = registrations.find(r => r.options.name === 'conversation.session.header.utilities')
    const tree = makeBell(reg, { list, statuses })
    const button = findByTestId(tree, 'attention-bell')
    assert.ok(button, 'bell button rendered')
    // total = 1 reminder + 1 unread session + 1 todo session = 3
    assert.match(button.props['aria-label'], /bell\.aria/)
    assert.match(button.props['aria-label'], /"count":"3"/)
    assert.ok(textOf(button).includes('3'), 'visible numeric badge rendered')
    assert.equal(button.props['aria-haspopup'], 'dialog')
    // clicking the bell opens the Attention center panel
    button.props.onClick()
    assert.deepEqual(state.selected, ['attention-center'])

    // no attention → no numeric badge and empty aria label
    const { ctx: quietCtx, registrations: quietRegs, effects: quietEffects } = makeCtx({
      list: { ...list, projectionsBySession: {} },
      reminders: [],
    })
    plugin.apply(quietCtx)
    await tick()
    const quietReg = quietRegs.find(r => r.options.name === 'conversation.session.header.utilities')
    const quietTree = makeBell(quietReg, { list: { ...list, projectionsBySession: {} }, statuses: new Map() })
    const quietButton = findByTestId(quietTree, 'attention-bell')
    assert.ok(quietButton, 'bell button still rendered without attention content')
    assert.match(quietButton.props['aria-label'], /bell\.aria\.empty/)
    assert.equal(textOf(quietButton).replace(/\s+/g, ''), '', 'no numeric badge when nothing needs attention')
    disposeEffects(quietEffects)
  } finally {
    disposeEffects(effects)
  }
})

test('visibility defaults to bell-on/sidebar-off and reacts live to Host config', async () => {
  const { plugin } = loadClient(makeFakeReact())
  const cfg = makeConfig({ showHeaderBell: true, showSidebar: false })
  const { ctx, registrations, effects } = makeCtx()
  try {
    plugin.apply(ctx, cfg.config)
    await tick()
    const names = () => activeEntries(registrations).map(r => r.options.name)
    assert.ok(names().includes('main'), 'panel always registered')
    assert.ok(names().includes('conversation.session.header.utilities'), 'bell shown by default')
    assert.ok(!names().includes('sidebar.panellist'), 'sidebar hidden by default')
    assert.ok(!names().includes('sidebar.panellist.trailing'), 'sidebar badge hidden by default')

    cfg.set('showSidebar', true)
    assert.ok(names().includes('sidebar.panellist'), 'sidebar appears when enabled')
    assert.ok(names().includes('sidebar.panellist.trailing'), 'sidebar badge appears when enabled')

    cfg.set('showHeaderBell', false)
    assert.ok(!names().includes('conversation.session.header.utilities'), 'bell disappears when disabled')
    assert.ok(names().includes('main'), 'panel stays reachable without either entry')

    cfg.set('showSidebar', false)
    assert.ok(!names().includes('sidebar.panellist'))
    assert.ok(!names().includes('sidebar.panellist.trailing'))
  } finally {
    disposeEffects(effects)
  }
})

test('row configuration form renders switches and writes through the Host config form', async () => {
  const { plugin } = loadClient(makeFakeReact())
  const { ctx, registrations, effects } = makeCtx()
  try {
    plugin.apply(ctx)
    await tick()
    const reg = activeEntries(registrations).find(r => r.options.name === 'plugins.row.config')
    assert.ok(reg)
    const calls = []
    const form = {
      state: { status: 'ready', writable: true, value: { showHeaderBell: true, showSidebar: false }, base: undefined, user: undefined, revision: 7 },
      mutate(ops, revision) { calls.push({ ops, revision }); return Promise.resolve(true) },
    }
    const t = (key, params) => key + (params ? JSON.stringify(params) : '')
    assert.equal(reg.component({ view: 'summary', form, t }), 'settings.summary')
    const tree = reg.component({ view: 'page', form, t })
    const bell = findByTestId(tree, 'attention-setting-showHeaderBell')
    const sidebar = findByTestId(tree, 'attention-setting-showSidebar')
    assert.ok(bell && sidebar)
    assert.equal(bell.props.role, 'switch')
    assert.equal(bell.props['aria-checked'], 'true')
    assert.equal(sidebar.props['aria-checked'], 'false')
    assert.equal(sidebar.props.disabled, false)
    sidebar.props.onClick()
    // a second click in the same tick (before React re-renders) is ignored by the synchronous guard
    sidebar.props.onClick()
    await tick(10)
    assert.deepEqual(JSON.parse(JSON.stringify(calls)), [{ ops: [{ op: 'set', path: ['showSidebar'], value: true }] }])

    // defaults when the Host value is still empty: bell on, sidebar off
    const fallbackTree = reg.component({ view: 'page', form: { ...form, state: { ...form.state, value: {}, revision: 1 } }, t })
    assert.equal(findByTestId(fallbackTree, 'attention-setting-showHeaderBell').props['aria-checked'], 'true')
    assert.equal(findByTestId(fallbackTree, 'attention-setting-showSidebar').props['aria-checked'], 'false')

    // read-only: switches disabled and no write
    const readOnlyTree = reg.component({ view: 'page', form: { ...form, state: { ...form.state, writable: false } }, t })
    const readOnlyBtn = findByTestId(readOnlyTree, 'attention-setting-showSidebar')
    assert.equal(readOnlyBtn.props.disabled, true)
    readOnlyBtn.props.onClick()
    await tick(10)
    assert.equal(calls.length, 1)
  } finally {
    disposeEffects(effects)
  }
})

test('i18n: eight Host locales are registered with identical keys and placeholders', async () => {
  const { plugin } = loadClient(makeFakeReact())
  const { ctx, state, registrations, effects } = makeCtx({ locale: 'ja' })
  try {
    plugin.apply(ctx)
    const registered = state.localeRegisters.find(args => args[0] === 'attentionCenter')
    assert.ok(registered, 'attentionCenter namespace registered')
    const dicts = registered[1]
    const ids = Object.keys(dicts).sort()
    assert.deepEqual(ids, ['de', 'en', 'es', 'fr', 'ja', 'pt', 'ru', 'zh'])
    const base = dicts.zh
    const baseKeys = Object.keys(base).sort()
    const placeholders = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort().join(',')
    for (const id of ids) {
      const dict = dicts[id]
      assert.deepEqual(Object.keys(dict).sort(), baseKeys, id + ': key set matches zh')
      for (const key of baseKeys) {
        assert.ok(typeof dict[key] === 'string' && dict[key].trim().length > 0, id + ': ' + key + ' is a non-empty string')
        assert.equal(placeholders(dict[key]), placeholders(base[key]), id + ': ' + key + ' placeholders match')
      }
    }
    // the active Host locale is exposed for date/time formatting
    const main = activeEntries(registrations).find(entry => entry.options.name === 'main')
    assert.equal(main.options.inject().attention.localeId(), 'ja')
  } finally {
    disposeEffects(effects)
  }
})

test('i18n: plugin metadata exists for all eight locales and details resolve', () => {
  for (const id of ['zh', 'en', 'ja', 'es', 'fr', 'de', 'ru', 'pt']) {
    const file = path.join(pkgDir, 'locale', id + '.json')
    assert.ok(fs.existsSync(file), 'locale/' + id + '.json exists')
    const meta = JSON.parse(fs.readFileSync(file, 'utf8')).meta
    assert.ok(typeof meta.title === 'string' && meta.title.trim().length > 0, id + ': title')
    assert.ok(typeof meta.description === 'string' && meta.description.trim().length > 0, id + ': description')
    if (meta.detail !== undefined) {
      assert.ok(fs.existsSync(path.join(pkgDir, meta.detail)), id + ': detail ' + meta.detail + ' exists')
    }
  }
})

function makeTodoListWithChild(count) {
  const rows = {}
  const ids = []
  for (let i = 1; i <= count; i++) {
    const id = 's' + String(i).padStart(2, '0')
    ids.push(id)
    rows[id] = { id, displayTitle: 'session ' + id, blank: false, updatedAt: i, origin: undefined }
  }
  ids.push('child1')
  rows.child1 = { id: 'child1', displayTitle: 'subagent child', blank: false, updatedAt: 5, origin: 'subagent' }
  const projections = {}
  for (const id of ids) {
    projections[id] = {
      state: 'ready',
      error: null,
      values: { todos: [{ content: 'todo ' + id, status: 'pending' }] },
    }
  }
  return { ids, byId: rows, projectionsBySession: projections, phase: 'ready' }
}

test('todo candidates re-sync when updatedAt alone moves a session into the top 30', async () => {
  const { plugin } = loadClient(makeFakeReact())
  const rows = {}
  const ids = []
  for (let i = 1; i <= 31; i++) {
    const id = 's' + String(i).padStart(2, '0')
    ids.push(id)
    rows[id] = { id, displayTitle: id, blank: false, updatedAt: i, origin: undefined }
  }
  const list = { ids, byId: rows, projectionsBySession: {}, phase: 'ready' }
  const { ctx, state, effects } = makeCtx({ list })
  try {
    plugin.apply(ctx)
    await tick(900)
    assert.equal(state.todoRequests.length, 30, 'only the top 30 candidates are requested')
    assert.ok(!state.todoRequests.includes('s01'), 'rank 31 is not requested initially')
    // Activity on the oldest session moves it into the top 30 without changing id order, blank or origin.
    rows.s01.updatedAt = 9999
    for (const listener of [...state.listListeners]) listener()
    await tick(900)
    assert.ok(state.todoRequests.includes('s01'), 'promoted session is requested after an updatedAt-only change')
  } finally {
    disposeEffects(effects)
  }
})

test('todo display and all attention totals share the same 30-session non-subagent scope', async () => {
  const { plugin } = loadClient(makeFakeReact())
  const list = makeTodoListWithChild(31)
  const { ctx, registrations, effects } = makeCtx({ list, reminders: [] })
  const cfg = makeConfig({ showHeaderBell: true, showSidebar: true })
  const t = (key, params) => key + (params ? JSON.stringify(params) : '')
  try {
    plugin.apply(ctx, cfg.config)
    await tick(30)

    // sidebar badge: 30 sessions with todos (rank-31 s01 and the subagent are excluded)
    const badge = activeEntries(registrations).find(r => r.options.name === 'sidebar.panellist.trailing')
    const badgeTree = badge.component({
      ...badge.options.inject(), wide: true, t,
      useSessions: (selector) => selector(list),
      useSessionStatus: (selector) => selector(new Map()),
    })
    assert.match(textOf(badgeTree), /^30/)

    // header bell total uses the same model
    const bellReg = activeEntries(registrations).find(r => r.options.name === 'conversation.session.header.utilities')
    const bellTree = bellReg.component({
      ...bellReg.options.inject(), t,
      useSessions: (selector) => selector(list),
      useSessionStatus: (selector) => selector(new Map()),
      useDocumentPortal: () => undefined,
    })
    const bellButton = findByTestId(bellTree, 'attention-bell')
    assert.ok(bellButton, 'bell rendered')
    assert.match(bellButton.props['aria-label'], /"count":"30"/)

    // panel groups: 30, never the rank-31 row or the subagent
    const main = activeEntries(registrations).find(r => r.options.name === 'main')
    const pageEl = main.component({
      ...main.options.inject(), t,
      useSessions: (selector) => selector(list),
      useSessionStatus: (selector) => selector(new Map()),
    })
    const panelText = textOf(pageEl)
    assert.ok(panelText.includes('todo s31'), 'most recent session shown')
    assert.ok(panelText.includes('todo s02'), 'rank-30 session shown')
    assert.ok(!panelText.includes('todo s01'), 'rank-31 session excluded')
    assert.ok(!panelText.includes('todo child1'), 'subagent todo excluded')
    assert.ok(panelText.includes('todo s31'))
  } finally {
    disposeEffects(effects)
  }
})

test('a reminder catalog that never settles times out into an error state', async () => {
  const { plugin } = loadClient(makeFakeReact(), { scaleTimeouts: true })
  const { ctx, registrations, effects } = makeCtx({ catalog: () => new Promise(() => {}) })
  try {
    plugin.apply(ctx)
    await tick(150)
    const attention = registrations.find(r => r.options.name === 'main').options.inject().attention
    const snap = attention.reminders.getSnapshot()
    assert.equal(snap.status, 'error')
    assert.equal(snap.error, 'schedule/timeout')
  } finally {
    disposeEffects(effects)
  }
})

test('unread card supports mark-all-read for non-waiting sessions only', async () => {
  const { plugin } = loadClient(makeFakeReact())
  const list = {
    ids: ['s1', 's2', 's3'],
    byId: {
      s1: { id: 's1', displayTitle: '会话一', blank: false, updatedAt: 3, origin: undefined },
      s2: { id: 's2', displayTitle: '会话二', blank: false, updatedAt: 2, origin: undefined },
      s3: { id: 's3', displayTitle: '会话三', blank: false, updatedAt: 1, origin: undefined },
    },
    projectionsBySession: {},
    phase: 'ready',
  }
  const statuses = new Map([
    ['s1', { running: false, completionUnread: true, completionFailed: false, pendingInteraction: undefined }],
    ['s2', { running: false, completionUnread: false, completionFailed: false, pendingInteraction: { kind: 'approval', sessionId: 's2', key: 'k' } }],
    ['s3', { running: false, completionUnread: true, completionFailed: true, pendingInteraction: undefined }],
  ])
  const { ctx, state, registrations, effects } = makeCtx({ list })
  const t = (key, params) => key + (params ? JSON.stringify(params) : '')
  try {
    plugin.apply(ctx)
    await tick(30)
    const main = activeEntries(registrations).find(r => r.options.name === 'main')
    const pageEl = main.component({
      ...main.options.inject(), t,
      useSessions: (selector) => selector(list),
      useSessionStatus: (selector) => selector(statuses),
    })
    const button = findByTestId(pageEl, 'attention-mark-all-read')
    assert.ok(button, 'mark-all button rendered when there are markable unread sessions')
    button.props.onClick()
    await tick(60)
    const marked = state.marks.map(([id, unread]) => id + ':' + unread).sort()
    assert.deepEqual(marked, ['s1:false', 's3:false'], 'waiting-for-interaction session s2 is not marked read')
    // no mark-all button when every unread row is waiting for an interaction
    const waitingOnly = new Map([
      ['s2', { running: false, completionUnread: false, completionFailed: false, pendingInteraction: { kind: 'question', sessionId: 's2', key: 'k2' } }],
    ])
    const pageWaiting = main.component({
      ...main.options.inject(), t,
      useSessions: (selector) => selector(list),
      useSessionStatus: (selector) => selector(waitingOnly),
    })
    assert.equal(findByTestId(pageWaiting, 'attention-mark-all-read'), null)
  } finally {
    disposeEffects(effects)
  }
})

test('overdue reminders are labelled and reminders without a session open Automation tasks', async () => {
  const { plugin } = loadClient(makeFakeReact())
  const reminders = [
    { id: 'r1', kind: 'at', title: '已过期的提醒', prompt: '该跑了', status: 'active', scheduledAt: '2000-01-01T00:00:00.000Z', target: { kind: 'new' } },
  ]
  const { ctx, registrations, effects } = makeCtx({ list: { ids: [], byId: {}, projectionsBySession: {}, phase: 'ready' }, reminders })
  const t = (key, params) => key + (params ? JSON.stringify(params) : '')
  try {
    plugin.apply(ctx)
    await tick(30)
    const main = activeEntries(registrations).find(r => r.options.name === 'main')
    const pageEl = main.component({
      ...main.options.inject(), t,
      useSessions: (selector) => selector({ ids: [], byId: {}, projectionsBySession: {}, phase: 'ready' }),
      useSessionStatus: (selector) => selector(new Map()),
    })
    const text = textOf(pageEl)
    assert.ok(text.includes('reminder.overdue'), 'overdue reminder uses the overdue label')
    assert.ok(!text.includes('reminder.next'), 'overdue reminder does not say Next')
    const scheduleButtons = []
    ;(function collect(node) {
      if (!node || typeof node !== 'object') return
      if (Array.isArray(node)) { node.forEach(collect); return }
      if (node.type === 'style') return
      if (typeof node.type === 'function') {
        if (/^class[\s{]/.test(Function.prototype.toString.call(node.type))) collect(new node.type(node.props || {}).render())
        else collect(node.type(node.props || {}))
        return
      }
      if (node.props && typeof node.props.onClick === 'function' && node.props.className === 'dsh-ac-btn dsh-ac-btn-ghost') scheduleButtons.push(node)
      if (node.children) collect(node.children)
      if (node.props && node.props.children) collect(node.props.children)
    })(pageEl)
    assert.ok(scheduleButtons.length >= 1, 'reminder row exposes an Automation tasks action when it has no openable session')
    assert.ok(scheduleButtons.some(b => String(b.props.children).includes('action.openSchedules')))
  } finally {
    disposeEffects(effects)
  }
})

test('panel exposes type filters and a workspace filter when items span multiple working directories', async () => {
  const { plugin } = loadClient(makeFakeReact())
  const list = {
    ids: ['s1', 's2'],
    byId: {
      s1: { id: 's1', displayTitle: '会话一', blank: false, updatedAt: 2, origin: undefined, cwd: 'E:\\work\\alpha' },
      s2: { id: 's2', displayTitle: '会话二', blank: false, updatedAt: 1, origin: undefined, cwd: 'E:\\work\\beta' },
    },
    projectionsBySession: {
      s1: { state: 'ready', error: null, values: { todos: [{ content: 'alpha todo', status: 'pending' }] } },
      s2: { state: 'ready', error: null, values: { todos: [{ content: 'beta todo', status: 'in_progress' }] } },
    },
    phase: 'ready',
  }
  const { ctx, registrations, effects } = makeCtx({ list, reminders: [] })
  const t = (key, params) => key + (params ? JSON.stringify(params) : '')
  try {
    plugin.apply(ctx)
    await tick(30)
    const main = activeEntries(registrations).find(r => r.options.name === 'main')
    const pageEl = main.component({
      ...main.options.inject(), t,
      useSessions: (selector) => selector(list),
      useSessionStatus: (selector) => selector(new Map()),
    })
    const filters = findByTestId(pageEl, 'attention-filters')
    assert.ok(filters, 'filter bar rendered')
    const allButton = findByTestId(pageEl, 'attention-filter-all')
    assert.equal(allButton.props['aria-pressed'], 'true')
    for (const key of ['unread', 'reminders', 'todos']) {
      const btn = findByTestId(pageEl, 'attention-filter-' + key)
      assert.ok(btn, 'filter button ' + key + ' rendered')
      assert.equal(btn.props['aria-pressed'], 'false')
    }
    const select = findByTestId(pageEl, 'attention-workspace-filter')
    assert.ok(select, 'workspace select rendered when two working directories have attention items')
    const options = JSON.parse(JSON.stringify((select.props.children || []).map(opt => opt.props.children)))
    assert.deepEqual(options, ['filter.workspace.all', 'alpha', 'beta'])
    // with a single workspace bucket the select is hidden
    const single = {
      ...list,
      byId: {
        ...list.byId,
        s2: { ...list.byId.s2, cwd: 'E:\\work\\alpha' },
      },
    }
    const pageSingle = main.component({
      ...main.options.inject(), t,
      useSessions: (selector) => selector(single),
      useSessionStatus: (selector) => selector(new Map()),
    })
    assert.equal(findByTestId(pageSingle, 'attention-workspace-filter'), null)
  } finally {
    disposeEffects(effects)
  }
})
