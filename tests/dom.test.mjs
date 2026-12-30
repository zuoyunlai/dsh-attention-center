import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import React from 'react'
import { createRoot } from 'react-dom/client'

const here = path.dirname(fileURLToPath(import.meta.url))
const pkgDir = path.resolve(here, '..')
const act = React.act

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const t = (key, params) => key + (params ? JSON.stringify(params) : '')

function makeDom() {
  return new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    pretendToBeVisual: true,
    url: 'http://localhost/',
  })
}

function loadPlugin(dom) {
  const code = fs.readFileSync(path.join(pkgDir, 'client.js'), 'utf8')
  let loaded = null
  dom.window.__ModuleLoader__ = { load(definition) { loaded = definition } }
  const sandbox = {
    window: dom.window,
    document: dom.window.document,
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Date,
    Promise,
    queueMicrotask,
    MouseEvent: dom.window.MouseEvent,
    KeyboardEvent: dom.window.KeyboardEvent,
    Event: dom.window.Event,
  }
  vm.runInNewContext(code, sandbox, { filename: 'client.js' })
  assert.ok(loaded, 'client module registered')
  return loaded.factory((name) => {
    if (name === 'react') return React
    throw new Error('unexpected require: ' + name)
  })
}

function emptyList() {
  return { ids: [], byId: {}, projectionsBySession: {}, phase: 'ready' }
}

function makeCtx(opts = {}) {
  const registrations = []
  const effects = []
  const events = {}
  const state = {
    list: opts.list || emptyList(),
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
      bind: () => t,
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
        subscribe() { return () => {} },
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

function disposeEffects(effects) {
  for (const dispose of effects) {
    if (typeof dispose === 'function') {
      try { dispose() } catch { /* ignore */ }
    }
  }
}

function mount(doc, component, props) {
  // ReactDOM reads the global window for event priority; point it at this test's document.
  globalThis.window = doc.defaultView
  globalThis.document = doc
  const container = doc.createElement('div')
  doc.body.appendChild(container)
  const root = createRoot(container)
  act(() => { root.render(React.createElement(component, props)) })
  return {
    container,
    root,
    rerender(nextProps) {
      act(() => { root.render(React.createElement(component, nextProps)) })
    },
    unmount() {
      act(() => { root.unmount() })
      container.remove()
    },
  }
}

const flush = (ms = 20) => act(async () => { await new Promise(resolve => setTimeout(resolve, ms)) })

test('real DOM: type filters switch cards and workspace filter narrows rows', async () => {
  const dom = makeDom()
  const doc = dom.window.document
  const { ctx, registrations, effects } = makeCtx({
    list: {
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
    },
    reminders: [],
  })
  try {
    loadPlugin(dom).apply(ctx)
    const main = registrations.find(r => r.options.name === 'main')
    const view = mount(doc, main.component, {
      ...main.options.inject(), t,
      useSessions: (selector) => selector(ctx.sessions.list.getSnapshot()),
      useSessionStatus: (selector) => selector(new Map()),
    })
    const sectionIds = () => Array.from(view.container.querySelectorAll('section.dsh-ac-card')).map(s => s.getAttribute('data-testid'))
    assert.deepEqual(sectionIds(), ['attention-unread', 'attention-reminders', 'attention-todos'])
    assert.equal(view.container.querySelectorAll('[data-testid^="attention-filter-"]').length, 4)
    assert.equal(view.container.querySelector('[data-testid="attention-filter-all"]').getAttribute('aria-pressed'), 'true')

    await act(async () => {
      view.container.querySelector('[data-testid="attention-filter-reminders"]').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
    })
    assert.deepEqual(sectionIds(), ['attention-reminders'])
    assert.equal(view.container.querySelector('[data-testid="attention-filter-reminders"]').getAttribute('aria-pressed'), 'true')

    await act(async () => {
      view.container.querySelector('[data-testid="attention-filter-all"]').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
    })
    assert.deepEqual(sectionIds(), ['attention-unread', 'attention-reminders', 'attention-todos'])

    const select = view.container.querySelector('[data-testid="attention-workspace-filter"]')
    assert.ok(select, 'workspace select rendered')
    assert.deepEqual(Array.from(select.options).map(o => o.textContent), ['filter.workspace.all', 'alpha', 'beta'])
    await act(async () => {
      select.value = 'E:\\work\\alpha'
      select.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
    })
    const narrowText = view.container.textContent
    assert.ok(narrowText.includes('alpha todo'), 'alpha session todo stays visible')
    assert.ok(!narrowText.includes('beta todo'), 'beta session todo is filtered out')
    view.unmount()
  } finally {
    disposeEffects(effects)
    dom.window.close()
  }
})

test('real DOM: bell opens on focus, closes on Escape with focus return, and reopens on next focus', async () => {
  const dom = makeDom()
  const doc = dom.window.document
  const list = {
    ids: ['s1'],
    byId: { s1: { id: 's1', displayTitle: '会话一', blank: false, updatedAt: 2, origin: undefined, cwd: 'E:\\work\\alpha' } },
    projectionsBySession: { s1: { state: 'ready', error: null, values: { todos: [{ content: 'alpha todo', status: 'pending' }] } } },
    phase: 'ready',
  }
  const { ctx, registrations, effects } = makeCtx({ list, reminders: [] })
  try {
    loadPlugin(dom).apply(ctx)
    const reg = registrations.find(r => r.options.name === 'conversation.session.header.utilities')
    const view = mount(doc, reg.component, {
      ...reg.options.inject(), t,
      useSessions: (selector) => selector(list),
      useSessionStatus: (selector) => selector(new Map()),
      useDocumentPortal: () => undefined,
    })
    const bell = view.container.querySelector('[data-testid="attention-bell"]')
    assert.ok(bell, 'bell rendered')
    const popover = () => view.container.querySelector('[data-testid="attention-bell-popover"]')
    assert.equal(popover(), null)

    act(() => { bell.focus() })
    assert.ok(popover(), 'focus opens the preview')
    assert.equal(bell.getAttribute('aria-expanded'), 'true')

    act(() => { bell.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    assert.equal(popover(), null, 'Escape closes the preview')
    assert.equal(bell.getAttribute('aria-expanded'), 'false')
    assert.equal(doc.activeElement, bell, 'focus returns to the bell')

    act(() => { bell.blur(); bell.focus() })
    assert.ok(popover(), 're-focus opens the preview again (no stale skip flag)')
    view.unmount()
  } finally {
    disposeEffects(effects)
    dom.window.close()
  }
})

test('real DOM: mark-all-read marks visible non-waiting sessions only', async () => {
  const dom = makeDom()
  const doc = dom.window.document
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
  const { ctx, state, registrations, effects } = makeCtx({ list, reminders: [] })
  try {
    loadPlugin(dom).apply(ctx)
    const main = registrations.find(r => r.options.name === 'main')
    const view = mount(doc, main.component, {
      ...main.options.inject(), t,
      useSessions: (selector) => selector(list),
      useSessionStatus: (selector) => selector(statuses),
    })
    const button = view.container.querySelector('[data-testid="attention-mark-all-read"]')
    assert.ok(button, 'mark-all button rendered')
    await act(async () => {
      button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
    })
    await flush(40)
    assert.deepEqual(state.marks.map(([id]) => id).sort(), ['s1', 's3'])
    assert.ok(state.marks.every(([, unread]) => unread === false))
    view.unmount()
  } finally {
    disposeEffects(effects)
    dom.window.close()
  }
})

test('real DOM: settings form guards concurrent writes and survives view switches with real hooks', async () => {
  const dom = makeDom()
  const doc = dom.window.document
  const { ctx, registrations, effects } = makeCtx()
  try {
    loadPlugin(dom).apply(ctx)
    const reg = registrations.find(r => r.options.name === 'plugins.row.config')
    const calls = []
    let resolveWrite
    const form = {
      state: { status: 'ready', writable: true, value: { showHeaderBell: true, showSidebar: false }, revision: 1 },
      mutate(ops) {
        calls.push(ops)
        return new Promise((resolve) => { resolveWrite = resolve })
      },
    }
    const view = mount(doc, reg.component, { view: 'page', form, t })
    const sidebarSwitch = () => view.container.querySelector('[data-testid="attention-setting-showSidebar"]')
    const bellSwitch = () => view.container.querySelector('[data-testid="attention-setting-showHeaderBell"]')
    assert.equal(sidebarSwitch().getAttribute('aria-checked'), 'false')
    assert.equal(bellSwitch().getAttribute('aria-checked'), 'true')

    await act(async () => {
      sidebarSwitch().dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
      sidebarSwitch().dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
    })
    assert.equal(calls.length, 1, 'second click while a write is pending is ignored')
    assert.equal(calls[0][0].path[0], 'showSidebar')
    assert.equal(sidebarSwitch().disabled, true)
    await act(async () => { resolveWrite(true) })
    await flush(10)
    assert.equal(sidebarSwitch().disabled, false)
    assert.ok(view.container.textContent.includes('settings.saved'), 'save notice appears')

    // the Host pushes the new value; the same component instance flips view from page to summary and back
    view.rerender({ view: 'summary', form, t })
    assert.equal(view.container.textContent, 'settings.summary')
    const updatedForm = {
      ...form,
      state: { status: 'ready', writable: true, value: { showHeaderBell: true, showSidebar: true }, revision: 2 },
    }
    view.rerender({ view: 'page', form: updatedForm, t })
    assert.equal(sidebarSwitch().getAttribute('aria-checked'), 'true')
    view.unmount()
  } finally {
    disposeEffects(effects)
    dom.window.close()
  }
})
