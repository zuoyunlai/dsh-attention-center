/* dsh-attention-center — browser half.
 * Aggregates the host's existing scattered attention sources into ONE sidebar entry:
 *   - reminders : the Host Schedule catalog (automation tasks / one-shot reminders)
 *   - todos     : the `todos` projection of recent sessions (todo_write plans)
 *   - unread    : the Session status table (unread completions, failures, pending interactions)
 * No build step; loaded by the DSH client module loader. Theme tokens only; no Host/Client package imports.
 */
window.__ModuleLoader__.load({
  id: 'dsh-attention-center',
  factory(require) {
    'use strict'
    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useRef, useState, useSyncExternalStore } = React

    const PANEL_ID = 'attention-center'
    const NS = 'attentionCenter'
    const REMINDER_POLL_MS = 30000
    const TODOS_SESSION_LIMIT = 30
    const TODO_SYNC_DELAY_MS = 700
    const MAX_TODO_ITEMS = 8
    const REMINDER_TIMEOUT_MS = 15000
    const PROJECTION_TIMEOUT_MS = 15000
    let panelSeq = 0

    /* ------------------------------------------------------------------ *
     * Locale dictionaries (registered through the Client locale service). *
     * ------------------------------------------------------------------ */
    const zh = {
      'panel.title': '注意力中心',
      'panel.subtitle': '提醒、待办、未读，一处看清',
      'action.refresh': '刷新',
      'action.refreshing': '刷新中…',
      'action.retry': '重试',
      'action.openSession': '打开会话',
      'action.markRead': '标为已读',
      'action.marking': '处理中…',
      'action.goHandle': '去处理',
      'action.openSchedules': '自动化任务',
      'action.refresh.hint': '刷新提醒与最近会话列表；待办会随会话更新自动同步。',
      'stat.reminders': '提醒',
      'stat.todos': '待办',
      'stat.unread': '未读 / 待处理',
      'section.reminders': '提醒',
      'section.reminders.hint': '来自自动化任务的一次性或周期提醒',
      'section.todos': '待办',
      'todos.hint': '来自最近 {max} 个会话的 todo 计划',
      'section.unread': '未读 / 待处理',
      'section.unread.hint': '未读完成、出错结束或等待你处理的会话',
      'empty.reminders': '暂无进行中的提醒',
      'empty.reminders.hint': '在“自动化任务”里创建的提醒会出现在这里。',
      'empty.todos': '当前没有未完成的待办',
      'empty.todos.hint': '会话中写入的 todo 计划会汇总到这里。',
      'empty.unread': '没有未读或待处理的会话',
      'empty.unread.hint': '已完成但未查看、出错结束或等待你审批 / 回答的会话会出现在这里。',
      'loading': '读取中…',
      'reminder.next': '下次',
      'reminder.paused': '已暂停',
      'untitled': '（无标题）',
      'updated.at': '更新于 {time}',
      'todo.inProgress': '进行中',
      'todo.pending': '待办',
      'todo.done': '已完成',
      'todo.more': '还有 {count} 项未显示',
      'todo.status.inProgress': '进行中',
      'todo.status.pending': '待办',
      'todo.status.completed': '已完成',
      'unread.chip.unread': '未读',
      'unread.chip.failed': '未读 · 上轮出错',
      'unread.running': '运行中',
      'unread.kind.approval': '等待审批',
      'unread.kind.question': '等待回答',
      'unread.kind.planReview': '等待审阅计划',
      'unread.kind.generic': '等待你处理',
      'kind.after': '一次性',
      'kind.at': '一次性',
      'kind.every': '周期',
      'kind.daily': '每日',
      'kind.weekly': '每周',
      'kind.cron': '自定义',
      'kind.rrule': '自定义',
      'time.min': '分钟',
      'time.hour': '小时',
      'time.day': '天',
      'time.in': '{d}后',
      'time.ago': '{d}前',
      'time.now': '即将',
      'time.justNow': '刚刚',
      'error.reminders': '暂时无法读取提醒',
      'error.markRead': '标记已读失败',
      'error.refresh': '刷新失败',
      'error.openSchedules': '无法打开自动化任务页',
      'error.panel': '面板出错：',
      'error.with': '{label}：{message}',
      'error.todos': '待办读取失败',
      'error.todos.hint': '未能读取最近会话的待办投影，可以稍后重试。',
      'todos.partialFailed': '另有 {count} 个会话的待办读取失败',
      'live.markedRead': '已标记为已读',
      'bell.aria': '注意力中心：{count} 项待处理',
      'bell.aria.empty': '注意力中心：暂无待处理内容',
      'bell.popover': '注意力中心预览',
      'bell.empty': '暂无待处理内容',
      'bell.open': '打开注意力中心',
      'pop.todoCount': '{open} 项未完成',
      'settings.summary': '侧边栏入口、会话头部铃铛的显示开关',
      'settings.title': '显示位置',
      'settings.bell.title': '会话头部铃铛',
      'settings.bell.desc': '在会话最上面一行「···」左侧显示铃铛：有内容时出现数字角标，悬停显示内容预览。',
      'settings.sidebar.title': '左侧边栏入口',
      'settings.sidebar.desc': '在左侧边栏显示「注意力中心」导航行与计数徽标。关闭时仍可通过铃铛进入面板。',
      'settings.saved': '已保存',
      'settings.saving': '保存中…',
      'settings.saveFailed': '保存失败，请重试',
      'settings.readonly': '当前配置为只读（Host 不允许写入），请在 profile 配置文件中修改。',
      'settings.unavailable': '配置暂不可用',
      'settings.loading': '读取中…',
      'badge.pending': '{count} 项待处理',
      'action.markAllRead': '全部标为已读',
      'live.markedAllRead': '已将 {count} 个会话标为已读',
      'error.markAllRead': '{count} 个会话标记失败，请重试',
      'reminder.overdue': '已到期',
      'filter.all': '全部',
      'filter.workspace.all': '全部工作区',
      'filter.workspace.none': '未归属',
      'filter.workspace.label': '工作区',
    }

    const en = {
      'panel.title': 'Attention center',
      'panel.subtitle': 'Reminders, todos and unread in one place',
      'action.refresh': 'Refresh',
      'action.refreshing': 'Refreshing…',
      'action.retry': 'Retry',
      'action.openSession': 'Open session',
      'action.markRead': 'Mark read',
      'action.marking': 'Working…',
      'action.goHandle': 'Go handle',
      'action.openSchedules': 'Automation tasks',
      'action.refresh.hint': 'Reload reminders and the recent session list; todos stay in sync with session updates.',
      'stat.reminders': 'Reminders',
      'stat.todos': 'Todos',
      'stat.unread': 'Unread / waiting',
      'section.reminders': 'Reminders',
      'section.reminders.hint': 'One-shot and recurring reminders from Automation tasks',
      'section.todos': 'Todos',
      'todos.hint': 'Todo plans from the {max} most recent sessions',
      'section.unread': 'Unread / waiting',
      'section.unread.hint': 'Sessions with unread completions, errors or a request waiting for you',
      'empty.reminders': 'No reminders in progress',
      'empty.reminders.hint': 'Reminders created in Automation tasks appear here.',
      'empty.todos': 'No unfinished todos right now',
      'empty.todos.hint': 'Todo plans written in sessions are collected here.',
      'empty.unread': 'Nothing unread or waiting',
      'empty.unread.hint': 'Sessions that finished unread, ended with an error or wait for your approval or answer appear here.',
      'loading': 'Loading…',
      'reminder.next': 'Next',
      'reminder.paused': 'Paused',
      'untitled': '(untitled)',
      'updated.at': 'Updated {time}',
      'todo.inProgress': 'In progress',
      'todo.pending': 'Pending',
      'todo.done': 'Done',
      'todo.more': '{count} more not shown',
      'todo.status.inProgress': 'In progress',
      'todo.status.pending': 'Pending',
      'todo.status.completed': 'Done',
      'unread.chip.unread': 'Unread',
      'unread.chip.failed': 'Unread · last turn failed',
      'unread.running': 'Running',
      'unread.kind.approval': 'Awaiting approval',
      'unread.kind.question': 'Awaiting answer',
      'unread.kind.planReview': 'Awaiting plan review',
      'unread.kind.generic': 'Waiting for you',
      'kind.after': 'One-shot',
      'kind.at': 'One-shot',
      'kind.every': 'Recurring',
      'kind.daily': 'Daily',
      'kind.weekly': 'Weekly',
      'kind.cron': 'Custom',
      'kind.rrule': 'Custom',
      'time.min': 'min',
      'time.hour': 'h',
      'time.day': 'd',
      'time.in': 'in {d}',
      'time.ago': '{d} ago',
      'time.now': 'soon',
      'time.justNow': 'just now',
      'error.reminders': 'Unable to read reminders',
      'error.markRead': 'Failed to mark as read',
      'error.refresh': 'Refresh failed',
      'error.openSchedules': 'Could not open the Automation tasks page',
      'error.panel': 'Panel error: ',
      'error.with': '{label}: {message}',
      'error.todos': 'Could not read todos',
      'error.todos.hint': 'The todo projections of recent sessions could not be read. Try again in a moment.',
      'todos.partialFailed': "{count} more sessions' todos could not be read",
      'live.markedRead': 'Marked as read',
      'bell.aria': 'Attention center: {count} pending',
      'bell.aria.empty': 'Attention center: nothing pending',
      'bell.popover': 'Attention center preview',
      'bell.empty': 'Nothing needs attention right now',
      'bell.open': 'Open attention center',
      'pop.todoCount': '{open} open',
      'settings.summary': 'Visibility toggles for the sidebar entry and the session header bell',
      'settings.title': 'Where it appears',
      'settings.bell.title': 'Session header bell',
      'settings.bell.desc': 'Show the bell just before “···” in the session header: a numeric badge appears while there is something to attend to, and hovering shows the preview.',
      'settings.sidebar.title': 'Left sidebar entry',
      'settings.sidebar.desc': 'Show the Attention center navigation row (and its count badge) in the left sidebar. When off, the bell still opens the panel.',
      'settings.saved': 'Saved',
      'settings.saving': 'Saving…',
      'settings.saveFailed': 'Save failed, please try again',
      'settings.readonly': 'Configuration is read-only here (the Host does not allow writes). Edit the profile configuration file instead.',
      'settings.unavailable': 'Configuration is unavailable',
      'settings.loading': 'Loading…',
      'badge.pending': '{count} pending',
      'action.markAllRead': 'Mark all read',
      'live.markedAllRead': '{count} sessions marked as read',
      'error.markAllRead': 'Failed to mark {count} sessions as read; please retry',
      'reminder.overdue': 'Due',
      'filter.all': 'All',
      'filter.workspace.all': 'All workspaces',
      'filter.workspace.none': 'Unassigned',
      'filter.workspace.label': 'Workspace',
    }

    const ja = {
      'panel.title': 'アテンションセンター',
      'panel.subtitle': 'リマインダー・ToDo・未読をまとめて確認',
      'action.refresh': '更新',
      'action.refreshing': '更新中…',
      'action.retry': '再試行',
      'action.openSession': 'セッションを開く',
      'action.markRead': '既読にする',
      'action.marking': '処理中…',
      'action.goHandle': '対応する',
      'action.openSchedules': '自動化タスク',
      'action.refresh.hint': 'リマインダーと最近のセッション一覧を更新します。ToDo はセッションの更新に合わせて同期されます。',
      'stat.reminders': 'リマインダー',
      'stat.todos': 'ToDo',
      'stat.unread': '未読 / 対応待ち',
      'section.reminders': 'リマインダー',
      'section.reminders.hint': '自動化タスクの単発・繰り返しリマインダー',
      'section.todos': 'ToDo',
      'todos.hint': '直近 {max} セッションの ToDo プラン',
      'section.unread': '未読 / 対応待ち',
      'section.unread.hint': '未読の完了、エラー終了、または操作待ちのセッション',
      'empty.reminders': '進行中のリマインダーはありません',
      'empty.reminders.hint': '「自動化タスク」で作成したリマインダーがここに表示されます。',
      'empty.todos': '未完了の ToDo はありません',
      'empty.todos.hint': 'セッションに書き込まれた ToDo プランがここにまとめられます。',
      'empty.unread': '未読または対応待ちのセッションはありません',
      'empty.unread.hint': '未読の完了、エラー終了、承認 / 回答待ちのセッションがここに表示されます。',
      'loading': '読み込み中…',
      'reminder.next': '次回',
      'reminder.paused': '一時停止中',
      'untitled': '（無題）',
      'updated.at': '更新 {time}',
      'todo.inProgress': '進行中',
      'todo.pending': '未着手',
      'todo.done': '完了',
      'todo.more': '他 {count} 件は非表示',
      'todo.status.inProgress': '進行中',
      'todo.status.pending': '未着手',
      'todo.status.completed': '完了',
      'unread.chip.unread': '未読',
      'unread.chip.failed': '未読 · 前回エラー',
      'unread.running': '実行中',
      'unread.kind.approval': '承認待ち',
      'unread.kind.question': '回答待ち',
      'unread.kind.planReview': 'プラン確認待ち',
      'unread.kind.generic': '操作待ち',
      'kind.after': '単発',
      'kind.at': '単発',
      'kind.every': '定期',
      'kind.daily': '毎日',
      'kind.weekly': '毎週',
      'kind.cron': 'カスタム',
      'kind.rrule': 'カスタム',
      'time.min': '分',
      'time.hour': '時間',
      'time.day': '日',
      'time.in': '{d}後',
      'time.ago': '{d}前',
      'time.now': 'まもなく',
      'time.justNow': 'たった今',
      'error.reminders': 'リマインダーを読み込めません',
      'error.markRead': '既読にできませんでした',
      'error.refresh': '更新に失敗しました',
      'error.openSchedules': '自動化タスクのページを開けませんでした',
      'error.panel': 'パネルエラー：',
      'error.with': '{label}：{message}',
      'error.todos': 'ToDo を読み込めません',
      'error.todos.hint': '最近のセッションの ToDo プロジェクションを読み込めませんでした。しばらくしてから再試行してください。',
      'todos.partialFailed': '他に {count} 件のセッションで ToDo を読み込めませんでした',
      'live.markedRead': '既読にしました',
      'bell.aria': 'アテンションセンター：対応待ち {count} 件',
      'bell.aria.empty': 'アテンションセンター：対応待ちはありません',
      'bell.popover': 'アテンションセンターのプレビュー',
      'bell.empty': '対応が必要な項目はありません',
      'bell.open': 'アテンションセンターを開く',
      'pop.todoCount': '未完了 {open} 件',
      'settings.summary': 'サイドバー入口とセッションヘッダーベルの表示切替',
      'settings.title': '表示位置',
      'settings.bell.title': 'セッションヘッダーのベル',
      'settings.bell.desc': 'セッション最上段の「···」の左にベルを表示します。対応項目があると数字バッジが出て、ホバーで内容をプレビューします。',
      'settings.sidebar.title': '左サイドバー入口',
      'settings.sidebar.desc': '左サイドバーに「アテンションセンター」の行と件数バッジを表示します。オフでもベルからパネルを開けます。',
      'settings.saved': '保存しました',
      'settings.saving': '保存中…',
      'settings.saveFailed': '保存に失敗しました。再試行してください',
      'settings.readonly': 'この設定は読み取り専用です（Host が書き込みを許可していません）。プロファイルの設定ファイルを編集してください。',
      'settings.unavailable': '設定は利用できません',
      'settings.loading': '読み込み中…',
      'badge.pending': '対応待ち {count} 件',
      'action.markAllRead': 'すべて既読にする',
      'live.markedAllRead': '{count} 件のセッションを既読にしました',
      'error.markAllRead': '{count} 件のセッションを既読にできませんでした。再試行してください',
      'reminder.overdue': '期限切れ',
      'filter.all': 'すべて',
      'filter.workspace.all': 'すべてのワークスペース',
      'filter.workspace.none': '未所属',
      'filter.workspace.label': 'ワークスペース',
    }

    const es = {
      'panel.title': 'Centro de atención',
      'panel.subtitle': 'Recordatorios, tareas y no leídos en un solo lugar',
      'action.refresh': 'Actualizar',
      'action.refreshing': 'Actualizando…',
      'action.retry': 'Reintentar',
      'action.openSession': 'Abrir sesión',
      'action.markRead': 'Marcar como leído',
      'action.marking': 'Procesando…',
      'action.goHandle': 'Atender',
      'action.openSchedules': 'Tareas de automatización',
      'action.refresh.hint': 'Recarga los recordatorios y la lista de sesiones recientes; las tareas se sincronizan con las actualizaciones de las sesiones.',
      'stat.reminders': 'Recordatorios',
      'stat.todos': 'Tareas',
      'stat.unread': 'No leídos / pendientes',
      'section.reminders': 'Recordatorios',
      'section.reminders.hint': 'Recordatorios puntuales y periódicos de Tareas de automatización',
      'section.todos': 'Tareas',
      'todos.hint': 'Planes de tareas de las {max} sesiones más recientes',
      'section.unread': 'No leídos / pendientes',
      'section.unread.hint': 'Sesiones con finalización no leída, error o una solicitud esperándote',
      'empty.reminders': 'No hay recordatorios en curso',
      'empty.reminders.hint': 'Los recordatorios creados en Tareas de automatización aparecen aquí.',
      'empty.todos': 'No hay tareas sin terminar ahora mismo',
      'empty.todos.hint': 'Los planes de tareas escritos en las sesiones se recopilan aquí.',
      'empty.unread': 'Nada no leído ni pendiente',
      'empty.unread.hint': 'Aquí aparecen las sesiones terminadas sin leer, con error o que esperan tu aprobación o respuesta.',
      'loading': 'Cargando…',
      'reminder.next': 'Próximo',
      'reminder.paused': 'En pausa',
      'untitled': '(sin título)',
      'updated.at': 'Actualizado {time}',
      'todo.inProgress': 'En curso',
      'todo.pending': 'Pendiente',
      'todo.done': 'Hecho',
      'todo.more': '{count} más sin mostrar',
      'todo.status.inProgress': 'En curso',
      'todo.status.pending': 'Pendiente',
      'todo.status.completed': 'Hecho',
      'unread.chip.unread': 'No leído',
      'unread.chip.failed': 'No leído · el último turno falló',
      'unread.running': 'En ejecución',
      'unread.kind.approval': 'Esperando aprobación',
      'unread.kind.question': 'Esperando respuesta',
      'unread.kind.planReview': 'Esperando revisión del plan',
      'unread.kind.generic': 'Esperándote',
      'kind.after': 'Única',
      'kind.at': 'Única',
      'kind.every': 'Periódica',
      'kind.daily': 'Diaria',
      'kind.weekly': 'Semanal',
      'kind.cron': 'Personalizada',
      'kind.rrule': 'Personalizada',
      'time.min': 'min',
      'time.hour': 'h',
      'time.day': 'd',
      'time.in': 'en {d}',
      'time.ago': 'hace {d}',
      'time.now': 'pronto',
      'time.justNow': 'ahora mismo',
      'error.reminders': 'No se pueden leer los recordatorios',
      'error.markRead': 'No se pudo marcar como leído',
      'error.refresh': 'Error al actualizar',
      'error.openSchedules': 'No se pudo abrir la página de Tareas de automatización',
      'error.panel': 'Error del panel: ',
      'error.with': '{label}: {message}',
      'error.todos': 'No se pudieron leer las tareas',
      'error.todos.hint': 'No se pudieron leer las proyecciones de tareas de las sesiones recientes. Inténtalo de nuevo en un momento.',
      'todos.partialFailed': 'No se pudieron leer las tareas de {count} sesiones más',
      'live.markedRead': 'Marcado como leído',
      'bell.aria': 'Centro de atención: {count} pendientes',
      'bell.aria.empty': 'Centro de atención: nada pendiente',
      'bell.popover': 'Vista previa del Centro de atención',
      'bell.empty': 'Nada requiere atención ahora mismo',
      'bell.open': 'Abrir Centro de atención',
      'pop.todoCount': '{open} sin terminar',
      'settings.summary': 'Interruptores de visibilidad para la entrada de la barra lateral y la campana de la cabecera de sesión',
      'settings.title': 'Dónde aparece',
      'settings.bell.title': 'Campana en la cabecera de sesión',
      'settings.bell.desc': 'Muestra la campana justo antes de «···» en la cabecera de la sesión: aparece un número cuando hay algo que atender y al pasar el cursor se muestra la vista previa.',
      'settings.sidebar.title': 'Entrada en la barra lateral izquierda',
      'settings.sidebar.desc': 'Muestra la fila «Centro de atención» (con su contador) en la barra lateral izquierda. Si está desactivado, la campana sigue abriendo el panel.',
      'settings.saved': 'Guardado',
      'settings.saving': 'Guardando…',
      'settings.saveFailed': 'Error al guardar, inténtalo de nuevo',
      'settings.readonly': 'La configuración es de solo lectura aquí (el Host no permite escrituras). Edítala en el archivo de perfil.',
      'settings.unavailable': 'Configuración no disponible',
      'settings.loading': 'Cargando…',
      'badge.pending': '{count} pendientes',
      'action.markAllRead': 'Marcar todo como leído',
      'live.markedAllRead': '{count} sesiones marcadas como leídas',
      'error.markAllRead': 'No se pudieron marcar {count} sesiones como leídas; inténtalo de nuevo',
      'reminder.overdue': 'Vencido',
      'filter.all': 'Todo',
      'filter.workspace.all': 'Todos los espacios de trabajo',
      'filter.workspace.none': 'Sin asignar',
      'filter.workspace.label': 'Espacio de trabajo',
    }

    const fr = {
      'panel.title': 'Centre d’attention',
      'panel.subtitle': 'Rappels, à faire et non lus au même endroit',
      'action.refresh': 'Actualiser',
      'action.refreshing': 'Actualisation…',
      'action.retry': 'Réessayer',
      'action.openSession': 'Ouvrir la session',
      'action.markRead': 'Marquer comme lu',
      'action.marking': 'Traitement…',
      'action.goHandle': 'Traiter',
      'action.openSchedules': 'Tâches d’automatisation',
      'action.refresh.hint': 'Recharge les rappels et la liste des sessions récentes ; les tâches restent synchronisées avec les mises à jour des sessions.',
      'stat.reminders': 'Rappels',
      'stat.todos': 'À faire',
      'stat.unread': 'Non lus / en attente',
      'section.reminders': 'Rappels',
      'section.reminders.hint': 'Rappels ponctuels et périodiques des Tâches d’automatisation',
      'section.todos': 'À faire',
      'todos.hint': 'Plans de tâches des {max} sessions les plus récentes',
      'section.unread': 'Non lus / en attente',
      'section.unread.hint': 'Sessions terminées non lues, en erreur ou attendant une action de votre part',
      'empty.reminders': 'Aucun rappel en cours',
      'empty.reminders.hint': 'Les rappels créés dans Tâches d’automatisation apparaissent ici.',
      'empty.todos': 'Aucune tâche inachevée pour le moment',
      'empty.todos.hint': 'Les plans de tâches écrits dans les sessions sont rassemblés ici.',
      'empty.unread': 'Rien de non lu ni en attente',
      'empty.unread.hint': 'Les sessions terminées non lues, en erreur ou attendant votre approbation ou réponse apparaissent ici.',
      'loading': 'Chargement…',
      'reminder.next': 'Prochain',
      'reminder.paused': 'En pause',
      'untitled': '(sans titre)',
      'updated.at': 'Mis à jour à {time}',
      'todo.inProgress': 'En cours',
      'todo.pending': 'À faire',
      'todo.done': 'Terminé',
      'todo.more': '{count} de plus non affichés',
      'todo.status.inProgress': 'En cours',
      'todo.status.pending': 'À faire',
      'todo.status.completed': 'Terminé',
      'unread.chip.unread': 'Non lu',
      'unread.chip.failed': 'Non lu · dernier tour en échec',
      'unread.running': 'En cours d’exécution',
      'unread.kind.approval': 'En attente d’approbation',
      'unread.kind.question': 'En attente de réponse',
      'unread.kind.planReview': 'En attente de révision du plan',
      'unread.kind.generic': 'En attente de votre action',
      'kind.after': 'Ponctuel',
      'kind.at': 'Ponctuel',
      'kind.every': 'Périodique',
      'kind.daily': 'Quotidien',
      'kind.weekly': 'Hebdomadaire',
      'kind.cron': 'Personnalisé',
      'kind.rrule': 'Personnalisé',
      'time.min': 'min',
      'time.hour': 'h',
      'time.day': 'j',
      'time.in': 'dans {d}',
      'time.ago': 'il y a {d}',
      'time.now': 'bientôt',
      'time.justNow': 'à l’instant',
      'error.reminders': 'Impossible de lire les rappels',
      'error.markRead': 'Échec du marquage comme lu',
      'error.refresh': 'Échec de l’actualisation',
      'error.openSchedules': 'Impossible d’ouvrir la page Tâches d’automatisation',
      'error.panel': 'Erreur du panneau : ',
      'error.with': '{label} : {message}',
      'error.todos': 'Impossible de lire les tâches',
      'error.todos.hint': 'Impossible de lire les projections de tâches des sessions récentes. Réessayez dans un instant.',
      'todos.partialFailed': 'Tâches illisibles pour {count} autre(s) session(s)',
      'live.markedRead': 'Marqué comme lu',
      'bell.aria': 'Centre d’attention : {count} en attente',
      'bell.aria.empty': 'Centre d’attention : rien en attente',
      'bell.popover': 'Aperçu du Centre d’attention',
      'bell.empty': 'Rien ne demande votre attention pour le moment',
      'bell.open': 'Ouvrir le Centre d’attention',
      'pop.todoCount': '{open} inachevée(s)',
      'settings.summary': 'Interrupteurs d’affichage pour l’entrée de la barre latérale et la cloche de l’en-tête de session',
      'settings.title': 'Emplacement d’affichage',
      'settings.bell.title': 'Cloche de l’en-tête de session',
      'settings.bell.desc': 'Affiche la cloche juste avant « ··· » dans l’en-tête de session : un badge numérique apparaît s’il y a quelque chose à traiter et le survol affiche l’aperçu.',
      'settings.sidebar.title': 'Entrée de la barre latérale gauche',
      'settings.sidebar.desc': 'Affiche la ligne « Centre d’attention » (avec son compteur) dans la barre latérale gauche. Désactivée, la cloche ouvre toujours le panneau.',
      'settings.saved': 'Enregistré',
      'settings.saving': 'Enregistrement…',
      'settings.saveFailed': 'Échec de l’enregistrement, veuillez réessayer',
      'settings.readonly': 'La configuration est en lecture seule ici (l’hôte n’autorise pas l’écriture). Modifiez le fichier de profil à la place.',
      'settings.unavailable': 'Configuration indisponible',
      'settings.loading': 'Chargement…',
      'badge.pending': '{count} en attente',
      'action.markAllRead': 'Tout marquer comme lu',
      'live.markedAllRead': '{count} sessions marquées comme lues',
      'error.markAllRead': 'Impossible de marquer {count} sessions comme lues ; réessayez',
      'reminder.overdue': 'Échu',
      'filter.all': 'Tout',
      'filter.workspace.all': 'Tous les espaces de travail',
      'filter.workspace.none': 'Non attribué',
      'filter.workspace.label': 'Espace de travail',
    }

    const de = {
      'panel.title': 'Aufmerksamkeitszentrum',
      'panel.subtitle': 'Erinnerungen, Aufgaben und Ungelesenes an einem Ort',
      'action.refresh': 'Aktualisieren',
      'action.refreshing': 'Aktualisiere…',
      'action.retry': 'Erneut versuchen',
      'action.openSession': 'Sitzung öffnen',
      'action.markRead': 'Als gelesen markieren',
      'action.marking': 'Wird verarbeitet…',
      'action.goHandle': 'Erledigen',
      'action.openSchedules': 'Automatisierungsaufgaben',
      'action.refresh.hint': 'Erinnerungen und die Liste der letzten Sitzungen neu laden; Aufgaben werden mit den Sitzungsaktualisierungen synchron gehalten.',
      'stat.reminders': 'Erinnerungen',
      'stat.todos': 'Aufgaben',
      'stat.unread': 'Ungelesen / ausstehend',
      'section.reminders': 'Erinnerungen',
      'section.reminders.hint': 'Einmalige und wiederkehrende Erinnerungen aus den Automatisierungsaufgaben',
      'section.todos': 'Aufgaben',
      'todos.hint': 'Aufgabenpläne der {max} neuesten Sitzungen',
      'section.unread': 'Ungelesen / ausstehend',
      'section.unread.hint': 'Sitzungen mit ungelesenem Abschluss, Fehler oder einer auf dich wartenden Anfrage',
      'empty.reminders': 'Keine laufenden Erinnerungen',
      'empty.reminders.hint': 'In den Automatisierungsaufgaben erstellte Erinnerungen erscheinen hier.',
      'empty.todos': 'Derzeit keine offenen Aufgaben',
      'empty.todos.hint': 'In Sitzungen geschriebene Aufgabenpläne werden hier gesammelt.',
      'empty.unread': 'Nichts Ungelesenes oder Ausstehendes',
      'empty.unread.hint': 'Sitzungen, die ungelesen fertig wurden, mit einem Fehler endeten oder auf deine Freigabe oder Antwort warten, erscheinen hier.',
      'loading': 'Wird geladen…',
      'reminder.next': 'Nächste',
      'reminder.paused': 'Pausiert',
      'untitled': '(ohne Titel)',
      'updated.at': 'Aktualisiert {time}',
      'todo.inProgress': 'In Arbeit',
      'todo.pending': 'Offen',
      'todo.done': 'Erledigt',
      'todo.more': '{count} weitere nicht angezeigt',
      'todo.status.inProgress': 'In Arbeit',
      'todo.status.pending': 'Offen',
      'todo.status.completed': 'Erledigt',
      'unread.chip.unread': 'Ungelesen',
      'unread.chip.failed': 'Ungelesen · letzter Zugriff fehlgeschlagen',
      'unread.running': 'Läuft',
      'unread.kind.approval': 'Wartet auf Freigabe',
      'unread.kind.question': 'Wartet auf Antwort',
      'unread.kind.planReview': 'Wartet auf Planprüfung',
      'unread.kind.generic': 'Wartet auf dich',
      'kind.after': 'Einmalig',
      'kind.at': 'Einmalig',
      'kind.every': 'Wiederkehrend',
      'kind.daily': 'Täglich',
      'kind.weekly': 'Wöchentlich',
      'kind.cron': 'Benutzerdefiniert',
      'kind.rrule': 'Benutzerdefiniert',
      'time.min': 'Min.',
      'time.hour': 'Std.',
      'time.day': 'T.',
      'time.in': 'in {d}',
      'time.ago': 'vor {d}',
      'time.now': 'bald',
      'time.justNow': 'gerade eben',
      'error.reminders': 'Erinnerungen können nicht gelesen werden',
      'error.markRead': 'Als gelesen markieren fehlgeschlagen',
      'error.refresh': 'Aktualisieren fehlgeschlagen',
      'error.openSchedules': 'Die Seite „Automatisierungsaufgaben“ konnte nicht geöffnet werden',
      'error.panel': 'Panel-Fehler: ',
      'error.with': '{label}: {message}',
      'error.todos': 'Aufgaben können nicht gelesen werden',
      'error.todos.hint': 'Die Aufgabenprojektionen der letzten Sitzungen konnten nicht gelesen werden. Versuche es gleich noch einmal.',
      'todos.partialFailed': 'Aufgaben von {count} weiteren Sitzungen konnten nicht gelesen werden',
      'live.markedRead': 'Als gelesen markiert',
      'bell.aria': 'Aufmerksamkeitszentrum: {count} ausstehend',
      'bell.aria.empty': 'Aufmerksamkeitszentrum: nichts ausstehend',
      'bell.popover': 'Vorschau des Aufmerksamkeitszentrums',
      'bell.empty': 'Derzeit erfordert nichts deine Aufmerksamkeit',
      'bell.open': 'Aufmerksamkeitszentrum öffnen',
      'pop.todoCount': '{open} offen',
      'settings.summary': 'Sichtbarkeitsschalter für den Seitenleisten-Eintrag und die Glocke in der Sitzungskopfzeile',
      'settings.title': 'Anzeigeort',
      'settings.bell.title': 'Glocke in der Sitzungskopfzeile',
      'settings.bell.desc': 'Zeigt die Glocke direkt vor „···“ in der Sitzungskopfzeile: Ein Zahlen-Badge erscheint, solange etwas ansteht, und beim Darüberfahren wird eine Vorschau angezeigt.',
      'settings.sidebar.title': 'Eintrag in der linken Seitenleiste',
      'settings.sidebar.desc': 'Zeigt die Navigationszeile „Aufmerksamkeitszentrum“ (mit Zähler) in der linken Seitenleiste. Ist sie aus, öffnet die Glocke weiterhin das Panel.',
      'settings.saved': 'Gespeichert',
      'settings.saving': 'Speichere…',
      'settings.saveFailed': 'Speichern fehlgeschlagen, bitte erneut versuchen',
      'settings.readonly': 'Die Konfiguration ist hier schreibgeschützt (der Host erlaubt keine Schreibzugriffe). Bearbeite stattdessen die Profilkonfigurationsdatei.',
      'settings.unavailable': 'Konfiguration nicht verfügbar',
      'settings.loading': 'Wird geladen…',
      'badge.pending': '{count} ausstehend',
      'action.markAllRead': 'Alle als gelesen markieren',
      'live.markedAllRead': '{count} Sitzungen als gelesen markiert',
      'error.markAllRead': '{count} Sitzungen konnten nicht als gelesen markiert werden; bitte erneut versuchen',
      'reminder.overdue': 'Überfällig',
      'filter.all': 'Alle',
      'filter.workspace.all': 'Alle Arbeitsbereiche',
      'filter.workspace.none': 'Nicht zugeordnet',
      'filter.workspace.label': 'Arbeitsbereich',
    }

    const ru = {
      'panel.title': 'Центр внимания',
      'panel.subtitle': 'Напоминания, задачи и непрочитанное в одном месте',
      'action.refresh': 'Обновить',
      'action.refreshing': 'Обновление…',
      'action.retry': 'Повторить',
      'action.openSession': 'Открыть сессию',
      'action.markRead': 'Отметить прочитанным',
      'action.marking': 'Обработка…',
      'action.goHandle': 'Разобрать',
      'action.openSchedules': 'Задачи автоматизации',
      'action.refresh.hint': 'Обновляет напоминания и список последних сессий; задачи синхронизируются с обновлениями сессий.',
      'stat.reminders': 'Напоминания',
      'stat.todos': 'Задачи',
      'stat.unread': 'Непрочитанные / ожидают',
      'section.reminders': 'Напоминания',
      'section.reminders.hint': 'Разовые и периодические напоминания из «Задач автоматизации»',
      'section.todos': 'Задачи',
      'todos.hint': 'Планы задач из {max} последних сессий',
      'section.unread': 'Непрочитанные / ожидают',
      'section.unread.hint': 'Сессии с непрочитанным завершением, ошибкой или запросом, ожидающим вас',
      'empty.reminders': 'Нет активных напоминаний',
      'empty.reminders.hint': 'Напоминания, созданные в «Задачах автоматизации», появятся здесь.',
      'empty.todos': 'Незавершённых задач сейчас нет',
      'empty.todos.hint': 'Планы задач, записанные в сессиях, собираются здесь.',
      'empty.unread': 'Непрочитанного и ожидающего ничего нет',
      'empty.unread.hint': 'Здесь появятся сессии, завершённые без прочтения, с ошибкой или ожидающие вашего одобрения или ответа.',
      'loading': 'Загрузка…',
      'reminder.next': 'Следующее',
      'reminder.paused': 'На паузе',
      'untitled': '(без названия)',
      'updated.at': 'Обновлено {time}',
      'todo.inProgress': 'В работе',
      'todo.pending': 'Ожидает',
      'todo.done': 'Готово',
      'todo.more': 'ещё {count} не показано',
      'todo.status.inProgress': 'В работе',
      'todo.status.pending': 'Ожидает',
      'todo.status.completed': 'Готово',
      'unread.chip.unread': 'Непрочитано',
      'unread.chip.failed': 'Непрочитано · последний ход с ошибкой',
      'unread.running': 'Выполняется',
      'unread.kind.approval': 'Ожидает одобрения',
      'unread.kind.question': 'Ожидает ответа',
      'unread.kind.planReview': 'Ожидает проверки плана',
      'unread.kind.generic': 'Ожидает вас',
      'kind.after': 'Разовое',
      'kind.at': 'Разовое',
      'kind.every': 'Периодическое',
      'kind.daily': 'Ежедневное',
      'kind.weekly': 'Еженедельное',
      'kind.cron': 'Пользовательское',
      'kind.rrule': 'Пользовательское',
      'time.min': 'мин',
      'time.hour': 'ч',
      'time.day': 'д',
      'time.in': 'через {d}',
      'time.ago': '{d} назад',
      'time.now': 'скоро',
      'time.justNow': 'только что',
      'error.reminders': 'Не удалось прочитать напоминания',
      'error.markRead': 'Не удалось отметить прочитанным',
      'error.refresh': 'Не удалось обновить',
      'error.openSchedules': 'Не удалось открыть страницу «Задачи автоматизации»',
      'error.panel': 'Ошибка панели: ',
      'error.with': '{label}: {message}',
      'error.todos': 'Не удалось прочитать задачи',
      'error.todos.hint': 'Не удалось прочитать проекции задач последних сессий. Повторите попытку чуть позже.',
      'todos.partialFailed': 'Не удалось прочитать задачи ещё {count} сессий',
      'live.markedRead': 'Отмечено прочитанным',
      'bell.aria': 'Центр внимания: {count} ожидает',
      'bell.aria.empty': 'Центр внимания: ничего не ожидает',
      'bell.popover': 'Предпросмотр центра внимания',
      'bell.empty': 'Сейчас ничего не требует внимания',
      'bell.open': 'Открыть центр внимания',
      'pop.todoCount': '{open} не завершено',
      'settings.summary': 'Переключатели видимости для пункта боковой панели и колокольчика в заголовке сессии',
      'settings.title': 'Где отображать',
      'settings.bell.title': 'Колокольчик в заголовке сессии',
      'settings.bell.desc': 'Показывать колокольчик прямо перед «···» в заголовке сессии: при наличии дел появляется числовой бейдж, а при наведении — предпросмотр.',
      'settings.sidebar.title': 'Пункт в левой боковой панели',
      'settings.sidebar.desc': 'Показывать строку «Центр внимания» (со счётчиком) в левой боковой панели. При отключении панель всё равно открывается колокольчиком.',
      'settings.saved': 'Сохранено',
      'settings.saving': 'Сохранение…',
      'settings.saveFailed': 'Не удалось сохранить, повторите попытку',
      'settings.readonly': 'Конфигурация здесь доступна только для чтения (хост не разрешает запись). Измените файл конфигурации профиля.',
      'settings.unavailable': 'Конфигурация недоступна',
      'settings.loading': 'Загрузка…',
      'badge.pending': 'ожидает {count}',
      'action.markAllRead': 'Отметить всё прочитанным',
      'live.markedAllRead': 'Отмечено прочитанным: {count} сессий',
      'error.markAllRead': 'Не удалось отметить прочитанными сессий: {count}. Повторите попытку.',
      'reminder.overdue': 'Просрочено',
      'filter.all': 'Все',
      'filter.workspace.all': 'Все рабочие области',
      'filter.workspace.none': 'Без рабочей области',
      'filter.workspace.label': 'Рабочая область',
    }

    const pt = {
      'panel.title': 'Central de atenção',
      'panel.subtitle': 'Lembretes, tarefas e não lidos num só lugar',
      'action.refresh': 'Atualizar',
      'action.refreshing': 'A atualizar…',
      'action.retry': 'Tentar novamente',
      'action.openSession': 'Abrir sessão',
      'action.markRead': 'Marcar como lido',
      'action.marking': 'A processar…',
      'action.goHandle': 'Tratar',
      'action.openSchedules': 'Tarefas de automação',
      'action.refresh.hint': 'Atualiza os lembretes e a lista de sessões recentes; as tarefas mantêm-se sincronizadas com as atualizações das sessões.',
      'stat.reminders': 'Lembretes',
      'stat.todos': 'Tarefas',
      'stat.unread': 'Não lidos / pendentes',
      'section.reminders': 'Lembretes',
      'section.reminders.hint': 'Lembretes pontuais e periódicos das Tarefas de automação',
      'section.todos': 'Tarefas',
      'todos.hint': 'Planos de tarefas das {max} sessões mais recentes',
      'section.unread': 'Não lidos / pendentes',
      'section.unread.hint': 'Sessões com conclusão não lida, erro ou um pedido a aguardar por você',
      'empty.reminders': 'Sem lembretes em curso',
      'empty.reminders.hint': 'Os lembretes criados em Tarefas de automação aparecem aqui.',
      'empty.todos': 'Sem tarefas por concluir neste momento',
      'empty.todos.hint': 'Os planos de tarefas escritos nas sessões são reunidos aqui.',
      'empty.unread': 'Nada não lido nem pendente',
      'empty.unread.hint': 'Aparecem aqui as sessões concluídas sem leitura, terminadas com erro ou a aguardar a sua aprovação ou resposta.',
      'loading': 'A carregar…',
      'reminder.next': 'Próximo',
      'reminder.paused': 'Em pausa',
      'untitled': '(sem título)',
      'updated.at': 'Atualizado às {time}',
      'todo.inProgress': 'Em curso',
      'todo.pending': 'Por fazer',
      'todo.done': 'Concluído',
      'todo.more': 'mais {count} não mostrados',
      'todo.status.inProgress': 'Em curso',
      'todo.status.pending': 'Por fazer',
      'todo.status.completed': 'Concluído',
      'unread.chip.unread': 'Não lido',
      'unread.chip.failed': 'Não lido · último turno falhou',
      'unread.running': 'Em execução',
      'unread.kind.approval': 'A aguardar aprovação',
      'unread.kind.question': 'A aguardar resposta',
      'unread.kind.planReview': 'A aguardar revisão do plano',
      'unread.kind.generic': 'À sua espera',
      'kind.after': 'Pontual',
      'kind.at': 'Pontual',
      'kind.every': 'Periódico',
      'kind.daily': 'Diário',
      'kind.weekly': 'Semanal',
      'kind.cron': 'Personalizado',
      'kind.rrule': 'Personalizado',
      'time.min': 'min',
      'time.hour': 'h',
      'time.day': 'd',
      'time.in': 'em {d}',
      'time.ago': 'há {d}',
      'time.now': 'em breve',
      'time.justNow': 'agora mesmo',
      'error.reminders': 'Não foi possível ler os lembretes',
      'error.markRead': 'Falha ao marcar como lido',
      'error.refresh': 'Falha ao atualizar',
      'error.openSchedules': 'Não foi possível abrir a página Tarefas de automação',
      'error.panel': 'Erro do painel: ',
      'error.with': '{label}: {message}',
      'error.todos': 'Não foi possível ler as tarefas',
      'error.todos.hint': 'Não foi possível ler as projeções de tarefas das sessões recentes. Tente novamente daqui a pouco.',
      'todos.partialFailed': 'Não foi possível ler as tarefas de mais {count} sessões',
      'live.markedRead': 'Marcado como lido',
      'bell.aria': 'Central de atenção: {count} pendentes',
      'bell.aria.empty': 'Central de atenção: nada pendente',
      'bell.popover': 'Pré-visualização da Central de atenção',
      'bell.empty': 'Nada requer atenção neste momento',
      'bell.open': 'Abrir Central de atenção',
      'pop.todoCount': '{open} por concluir',
      'settings.summary': 'Interruptores de visibilidade para a entrada da barra lateral e o sino do cabeçalho da sessão',
      'settings.title': 'Onde aparece',
      'settings.bell.title': 'Sino do cabeçalho da sessão',
      'settings.bell.desc': 'Mostrar o sino mesmo antes de «···» no cabeçalho da sessão: aparece um badge numérico quando há algo a tratar e ao passar o cursor vê a pré-visualização.',
      'settings.sidebar.title': 'Entrada na barra lateral esquerda',
      'settings.sidebar.desc': 'Mostrar a linha «Central de atenção» (com contador) na barra lateral esquerda. Se desligado, o sino continua a abrir o painel.',
      'settings.saved': 'Guardado',
      'settings.saving': 'A guardar…',
      'settings.saveFailed': 'Falha ao guardar, tente novamente',
      'settings.readonly': 'A configuração está em modo só de leitura aqui (o Host não permite escritas). Edite o ficheiro de perfil em vez disso.',
      'settings.unavailable': 'Configuração indisponível',
      'settings.loading': 'A carregar…',
      'badge.pending': '{count} pendentes',
      'action.markAllRead': 'Marcar todas como lidas',
      'live.markedAllRead': '{count} sessões marcadas como lidas',
      'error.markAllRead': 'Não foi possível marcar {count} sessões como lidas; tente novamente',
      'reminder.overdue': 'Em atraso',
      'filter.all': 'Todas',
      'filter.workspace.all': 'Todas as áreas de trabalho',
      'filter.workspace.none': 'Sem área de trabalho',
      'filter.workspace.label': 'Área de trabalho',
    }

    const DICTS = { zh, en, ja, es, fr, de, ru, pt }

    /* ------------------------------------------------------------------ *
     * Pure helpers (defensive: feed data comes from several Host views).  *
     * ------------------------------------------------------------------ */
    function errorText(error) {
      if (error === null || error === undefined) return 'unknown'
      if (typeof error === 'string') return error
      if (typeof error.message === 'string' && error.message) return error.message
      if (typeof error.code === 'string' && error.code) return error.code
      try { return JSON.stringify(error) } catch (e) { return String(error) }
    }

    /** Bound a remote call: reject with a coded timeout error instead of waiting forever. */
    function withTimeout(promise, ms, code) {
      let timer = null
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
          const error = new Error('timed out after ' + ms + 'ms')
          error.code = code || 'timeout'
          reject(error)
        }, ms)
      })
      return Promise.race([Promise.resolve(promise), timeout]).finally(() => {
        if (timer) { clearTimeout(timer); timer = null }
      })
    }

    function shorten(text, max) {
      const value = String(text === null || text === undefined ? '' : text).replace(/\s+/g, ' ').trim()
      return value.length > max ? value.slice(0, max - 1) + '…' : value
    }

    function safeInt(value) {
      const n = Number(value)
      return Number.isFinite(n) ? n : 0
    }

    function safeTime(value) {
      if (typeof value === 'number') return Number.isFinite(value) ? value : 0
      if (typeof value !== 'string' || !value) return 0
      const parsed = Date.parse(value)
      return Number.isFinite(parsed) ? parsed : 0
    }

    /** Format a clock time in the active Host locale (falls back to the browser locale). */
    function formatClock(ms, localeId) {
      if (!Number.isFinite(ms) || ms <= 0) return ''
      try { return new Date(ms).toLocaleTimeString(localeId || undefined, { hour: '2-digit', minute: '2-digit', hour12: false }) } catch (e) {
        try { return new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false }) } catch (e2) { return '' }
      }
    }

    /** Format a date + time in the active Host locale (falls back to the browser locale). */
    function formatAbsolute(ms, localeId) {
      if (!Number.isFinite(ms) || ms <= 0) return ''
      try {
        const date = new Date(ms)
        const locale = localeId || undefined
        return date.toLocaleDateString(locale, { month: '2-digit', day: '2-digit' }) + ' ' + date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false })
      } catch (e) {
        try {
          const date = new Date(ms)
          return date.toLocaleDateString(undefined, { month: '2-digit', day: '2-digit' }) + ' ' + date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })
        } catch (e2) {
          try { return new Date(ms).toISOString() } catch (e3) { return '' }
        }
      }
    }

    function formatRelative(ms, t, now) {
      if (!Number.isFinite(ms) || ms <= 0) return ''
      const diff = ms - (Number.isFinite(now) ? now : Date.now())
      const abs = Math.abs(diff)
      const MIN = 60000
      const HOUR = 60 * MIN
      const DAY = 24 * HOUR
      if (abs < 45000) return t(diff >= 0 ? 'time.now' : 'time.justNow')
      let value
      if (abs < HOUR) value = String(Math.max(1, Math.round(abs / MIN))) + ' ' + t('time.min')
      else if (abs < DAY) value = String(Math.round(abs / HOUR)) + ' ' + t('time.hour')
      else value = String(Math.round(abs / DAY)) + ' ' + t('time.day')
      return t(diff >= 0 ? 'time.in' : 'time.ago', { d: value })
    }

    function reminderKindLabel(kind, t) {
      switch (kind) {
        case 'after': return t('kind.after')
        case 'at': return t('kind.at')
        case 'every': return t('kind.every')
        case 'daily': return t('kind.daily')
        case 'weekly': return t('kind.weekly')
        case 'cron': return t('kind.cron')
        case 'rrule': return t('kind.rrule')
        default: return ''
      }
    }

    function pendingLabel(kind, t) {
      switch (kind) {
        case 'approval': return t('unread.kind.approval')
        case 'question': return t('unread.kind.question')
        case 'plan-review': return t('unread.kind.planReview')
        default: return t('unread.kind.generic')
      }
    }

    function todoStatusLabel(status, t) {
      switch (status) {
        case 'completed': return t('todo.status.completed')
        case 'in_progress': return t('todo.status.inProgress')
        default: return t('todo.status.pending')
      }
    }

    function unreadRank(item) {
      if (item.kind) return 0
      if (item.failed) return 1
      return 2
    }

    function scheduleTargetSession(entry) {
      const target = entry && entry.target
      if (!target) return null
      if (target.kind === 'session' || target.kind === 'new_once') return typeof target.sessionId === 'string' ? target.sessionId : null
      return null
    }

    /** A workspace bucket key derived from the session's working directory ('' rows share __none__). */
    function workspaceKeyOf(sessions, id) {
      const row = id && sessions ? sessions[id] : null
      const cwd = row && typeof row.cwd === 'string' ? row.cwd.trim() : ''
      return cwd || '__none__'
    }

    /** Short display name for a workspace bucket: the directory basename, or a localized "unassigned". */
    function workspaceLabelOf(key, t) {
      if (key === '__none__') return t('filter.workspace.none')
      const trimmed = String(key).replace(/[\\/]+$/, '')
      const parts = trimmed.split(/[\\/]/)
      return parts[parts.length - 1] || trimmed || key
    }

    /** Newest non-blank, non-subagent sessions whose todos are worth reading. */
    function pickCandidateIds(state, limit) {
      if (!state || !Array.isArray(state.ids) || !state.byId) return []
      const rows = []
      for (const id of state.ids) {
        const row = state.byId[id]
        if (!row || row.blank) continue
        if (row.origin === 'subagent') continue
        rows.push(row)
      }
      rows.sort((a, b) => safeInt(b.updatedAt) - safeInt(a.updatedAt))
      const out = []
      for (const row of rows) {
        if (!row || typeof row.id !== 'string') continue
        out.push(row.id)
        if (out.length >= limit) break
      }
      return out
    }

    /**
     * Compact attention model shared with the header bell preview.
     * Same container counts as the sidebar badge and the main panel tiles.
     */
    function buildAttentionModel(list, statuses, reminderSnap, t) {
      const sessions = (list && list.byId) || {}
      const items = reminderSnap && Array.isArray(reminderSnap.items) ? reminderSnap.items : []
      const reminders = items
        .filter(item => item && item.status === 'active')
        .sort((a, b) => safeTime(a.scheduledAt) - safeTime(b.scheduledAt))
      const unread = []
      if (statuses && typeof statuses.forEach === 'function') {
        statuses.forEach((status, id) => {
          if (!status) return
          const row = sessions[id]
          if (!row) return
          if (!status.completionUnread && !status.pendingInteraction) return
          unread.push({
            id,
            title: row.displayTitle || t('untitled'),
            failed: !!status.completionFailed,
            kind: status.pendingInteraction && typeof status.pendingInteraction.kind === 'string' ? status.pendingInteraction.kind : null,
            updatedAt: safeInt(row.updatedAt),
          })
        })
        unread.sort((a, b) => unreadRank(a) - unreadRank(b) || b.updatedAt - a.updatedAt)
      }
      const todos = []
      const projections = (list && list.projectionsBySession) || {}
      // Same bounded, non-blank, non-subagent candidate set that the plugin requests
      // projections for — every consumer (sidebar badge, bell, panel) shares this scope.
      for (const id of pickCandidateIds(list, TODOS_SESSION_LIMIT)) {
        const row = sessions[id]
        if (!row) continue
        const snap = projections[id]
        const listTodos = snap && snap.values && snap.values.todos
        if (!Array.isArray(listTodos) || listTodos.length === 0) continue
        const open = listTodos.filter(item => item && item.status !== 'completed').length
        if (open === 0) continue
        todos.push({ id, title: row.displayTitle || t('untitled'), openCount: open, updatedAt: safeInt(row.updatedAt) })
      }
      todos.sort((a, b) => b.updatedAt - a.updatedAt)
      return { reminders, unread, todos, total: reminders.length + unread.length + todos.length }
    }

    /* ------------------------------------------------------------------ *
     * Icons (inline, original; inherit currentColor).                      *
     * ------------------------------------------------------------------ */
    function IconBell({ size }) {
      const s = typeof size === 'number' ? size : 16
      return h('svg', { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false', style: { display: 'block', flex: 'none' } },
        h('path', { d: 'M12 3.6a5.3 5.3 0 0 0-5.3 5.3v3c0 1.9-.7 3.3-2 4.7-.5.6-.1 1.6.8 1.6h13c.9 0 1.3-1 .8-1.6-1.3-1.4-2-2.8-2-4.7v-3A5.3 5.3 0 0 0 12 3.6Z' }),
        h('path', { d: 'M9.7 19.6a2.5 2.5 0 0 0 4.6 0' }),
      )
    }

    function IconChecklist({ size }) {
      const s = typeof size === 'number' ? size : 16
      return h('svg', { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false', style: { display: 'block', flex: 'none' } },
        h('path', { d: 'M4.5 6.6 6 8.1l2.6-2.9' }),
        h('path', { d: 'M4.5 12.2 6 13.7l2.6-2.9' }),
        h('path', { d: 'M4.5 17.8 6 19.3l2.6-2.9' }),
        h('path', { d: 'M11.5 7h8' }),
        h('path', { d: 'M11.5 12.6h8' }),
        h('path', { d: 'M11.5 18.2h8' }),
      )
    }

    function IconInbox({ size }) {
      const s = typeof size === 'number' ? size : 16
      return h('svg', { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false', style: { display: 'block', flex: 'none' } },
        h('path', { d: 'M4 13.5 6.4 5.7c.2-.6.8-1 1.4-1h8.4c.6 0 1.2.4 1.4 1L20 13.5' }),
        h('path', { d: 'M4 13.5h4.2l1 2.2h5.6l1-2.2H20v3.6c0 1.1-.9 2-2 2H6c-1.1 0-2-.9-2-2v-3.6Z' }),
      )
    }

    /* ------------------------------------------------------------------ *
     * Presentational rows.                                                 *
     * ------------------------------------------------------------------ */
    function reminderRow(item, ctx) {
      const { t, sessions, onOpen, onOpenSchedules, now, localeId } = ctx
      const paused = item.status === 'paused'
      const nextMs = safeTime(item.scheduledAt)
      const rel = formatRelative(nextMs, t, now)
      const abs = formatAbsolute(nextMs, localeId)
      const targetId = scheduleTargetSession(item)
      const canOpenSession = !!(targetId && sessions && sessions[targetId])
      const canOpenSchedules = typeof onOpenSchedules === 'function'
      const currentMs = Number.isFinite(now) ? now : Date.now()
      const overdue = !paused && nextMs > 0 && nextMs < currentMs
      const kindLabel = reminderKindLabel(item.kind, t)
      const whenText = paused
        ? ''
        : ([overdue ? t('reminder.overdue') : t('reminder.next'), abs].filter(Boolean).join(' ') + (rel ? ' · ' + rel : ''))
      const chips = []
      if (paused) chips.push(h('span', { key: 'paused', className: 'dsh-ac-chip' }, t('reminder.paused')))
      else if (abs) chips.push(h('span', { key: 'when', className: 'dsh-ac-chip ' + (overdue ? 'is-error' : 'is-accent') }, whenText))
      if (kindLabel) chips.push(h('span', { key: 'kind', className: 'dsh-ac-chip is-muted' }, kindLabel))
      return h('li', { key: item.id, className: 'dsh-ac-item', 'data-testid': 'attention-reminder-item' },
        h('span', { className: 'dsh-ac-state-dot is-reminder', 'aria-hidden': true }),
        h('div', { className: 'dsh-ac-item-main' },
          canOpenSession
            ? h('button', { type: 'button', className: 'dsh-ac-link', onClick: () => onOpen(targetId), title: t('action.openSession') }, item.title || t('untitled'))
            : canOpenSchedules
              ? h('button', { type: 'button', className: 'dsh-ac-link', onClick: () => onOpenSchedules(), title: t('action.openSchedules') }, item.title || t('untitled'))
            : h('span', { className: 'dsh-ac-item-title' }, item.title || t('untitled')),
          chips.length > 0 ? h('div', { className: 'dsh-ac-chips' }, chips) : null,
          item.prompt ? h('div', { className: 'dsh-ac-prompt' }, shorten(item.prompt, 220)) : null,
        ),
        canOpenSession
          ? h('div', { className: 'dsh-ac-item-side' },
            h('button', { type: 'button', className: 'dsh-ac-btn dsh-ac-btn-ghost', onClick: () => onOpen(targetId) }, t('action.openSession')),
          )
          : canOpenSchedules
            ? h('div', { className: 'dsh-ac-item-side' },
              h('button', { type: 'button', className: 'dsh-ac-btn dsh-ac-btn-ghost', onClick: () => onOpenSchedules() }, t('action.openSchedules') + ' ›'),
            )
          : null,
      )
    }

    function todoGroupRow(group, ctx) {
      const { t, onOpen } = ctx
      const inProgress = group.items.filter(item => item && item.status === 'in_progress').length
      const pending = group.items.filter(item => item && item.status === 'pending').length
      const completed = group.items.filter(item => item && item.status === 'completed').length
      const visible = group.items.slice(0, MAX_TODO_ITEMS)
      const hidden = group.items.length - visible.length
      return h('li', { key: group.id, className: 'dsh-ac-group', 'data-session-id': group.id },
        h('div', { className: 'dsh-ac-group-head' },
          h('button', { type: 'button', className: 'dsh-ac-link dsh-ac-group-title', onClick: () => onOpen(group.id), title: t('action.openSession') }, group.title),
          h('div', { className: 'dsh-ac-chips' },
            inProgress > 0 ? h('span', { className: 'dsh-ac-chip is-accent' }, t('todo.inProgress') + ' ' + inProgress) : null,
            pending > 0 ? h('span', { className: 'dsh-ac-chip' }, t('todo.pending') + ' ' + pending) : null,
            completed > 0 ? h('span', { className: 'dsh-ac-chip is-muted' }, t('todo.done') + ' ' + completed) : null,
          ),
        ),
        h('ul', { className: 'dsh-ac-todo-list' },
          visible.map((item, index) => h('li', { key: String(index) + ':' + String(item && item.content).slice(0, 40), className: 'dsh-ac-todo', 'data-status': item && item.status },
            h('span', { className: 'dsh-ac-todo-mark', 'data-status': item && item.status, 'aria-hidden': true }, item && item.status === 'completed' ? '✓' : item && item.status === 'in_progress' ? '●' : '○'),
            h('span', { className: 'dsh-ac-todo-text', 'data-status': item && item.status, title: item && item.content }, item && item.content),
            h('span', { className: 'dsh-ac-sr' }, ' · ' + todoStatusLabel(item && item.status, t)),
          )),
          hidden > 0 ? h('li', { key: 'more', className: 'dsh-ac-todo-more' }, t('todo.more', { count: hidden })) : null,
        ),
      )
    }

    function unreadRow(item, ctx) {
      const { t, onOpen, onMarkRead, working, anyWorking, localeId } = ctx
      const waiting = !!item.kind
      return h('li', { key: item.id, className: 'dsh-ac-item', 'data-session-id': item.id, 'data-testid': 'attention-unread-item' },
        h('span', { className: 'dsh-ac-state-dot' + (item.failed ? ' is-error' : waiting ? ' is-waiting' : ''), 'aria-hidden': true }),
        h('div', { className: 'dsh-ac-item-main' },
          h('button', { type: 'button', className: 'dsh-ac-link', onClick: () => onOpen(item.id), title: t('action.openSession') }, item.title),
          h('div', { className: 'dsh-ac-chips' },
            waiting ? h('span', { className: 'dsh-ac-chip is-accent' }, pendingLabel(item.kind, t)) : null,
            !waiting && item.failed ? h('span', { className: 'dsh-ac-chip is-error' }, t('unread.chip.failed')) : null,
            !waiting && !item.failed ? h('span', { className: 'dsh-ac-chip' }, t('unread.chip.unread')) : null,
            item.running ? h('span', { className: 'dsh-ac-chip is-muted' }, t('unread.running')) : null,
            item.updatedAt > 0 ? h('span', { className: 'dsh-ac-when' }, formatAbsolute(item.updatedAt, localeId)) : null,
          ),
        ),
        h('div', { className: 'dsh-ac-item-side' },
          waiting
            ? h('button', { type: 'button', className: 'dsh-ac-btn dsh-ac-btn-ghost', onClick: () => onOpen(item.id) }, t('action.goHandle'))
            : h('button', {
              type: 'button',
              className: 'dsh-ac-btn dsh-ac-btn-ghost',
              onClick: () => onMarkRead(item.id),
              disabled: anyWorking,
              'aria-busy': working ? 'true' : undefined,
              'data-testid': 'attention-mark-read',
            }, working ? t('action.marking') : t('action.markRead')),
        ),
      )
    }

    /* ------------------------------------------------------------------ *
     * Styles (theme tokens with safe fallbacks; scoped under .dsh-ac-*).  *
     * ------------------------------------------------------------------ */
    const CSS_TEXT = `
.dsh-ac-root {
  width: 100%;
  min-height: 100%;
  box-sizing: border-box;
  overflow: auto;
  background: var(--dsw-alias-bg-base, #ffffff);
  color: var(--dsw-alias-label-primary, #1f2328);
  font-family: var(--dsw-font-s-14-font-family, inherit);
  font-size: 14px;
  line-height: 1.5;
}
.dsh-ac-root *, .dsh-ac-root *::before, .dsh-ac-root *::after { box-sizing: border-box; }
.dsh-ac-inner { max-width: 980px; margin: 0 auto; padding: 28px 28px 56px; }
.dsh-ac-header { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 20px; }
.dsh-ac-h1 { margin: 0; font-size: 24px; font-weight: 600; line-height: 1.25; }
.dsh-ac-sub { margin: 4px 0 0; font-size: 13px; color: var(--dsw-alias-label-secondary, #6b7280); }
.dsh-ac-header-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.dsh-ac-updated { font-size: 12px; color: var(--dsw-alias-label-tertiary, #8b8f98); font-variant-numeric: tabular-nums; }
.dsh-ac-btn {
  appearance: none;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14));
  background: var(--dsw-alias-bg-layer-1, #f5f6f8);
  color: var(--dsw-alias-label-primary, #1f2328);
  font: inherit;
  font-size: 13px;
  line-height: 1.2;
  padding: 8px 14px;
  border-radius: var(--dsw-radius-md, 8px);
  cursor: pointer;
  white-space: nowrap;
  transition: background 140ms ease, border-color 140ms ease, opacity 140ms ease;
}
.dsh-ac-btn:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.05)); }
.dsh-ac-btn:disabled { opacity: .55; cursor: default; }
.dsh-ac-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4d6bfe); outline-offset: 1px; }
.dsh-ac-btn-primary { background: var(--dsw-alias-brand-primary, #4d6bfe); border-color: transparent; color: var(--dsw-alias-label-on-color, #ffffff); }
.dsh-ac-btn-primary:hover { background: var(--dsw-alias-brand-primary, #4d6bfe); filter: brightness(1.06); }
.dsh-ac-btn-ghost { background: transparent; border-color: var(--dsw-alias-border-l1, rgba(0,0,0,.1)); padding: 6px 10px; font-size: 12px; color: var(--dsw-alias-label-secondary, #6b7280); }
.dsh-ac-btn-ghost:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.05)); color: var(--dsw-alias-label-primary, #1f2328); }
.dsh-ac-textbtn { appearance: none; border: 0; background: transparent; padding: 4px 6px; margin: 0; font: inherit; font-size: 12px; color: var(--dsw-alias-brand-primary, #4d6bfe); cursor: pointer; border-radius: var(--dsw-radius-sm, 6px); white-space: nowrap; }
.dsh-ac-textbtn:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.05)); }
.dsh-ac-textbtn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4d6bfe); outline-offset: 1px; }
.dsh-ac-alert { margin: 0 0 16px; padding: 10px 14px; border-radius: var(--dsw-radius-md, 8px); border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.08)); background: var(--dsw-alias-interactive-bg-hover-danger, rgba(192,57,43,.08)); color: var(--dsw-alias-label-error, #b42318); font-size: 13px; }
.dsh-ac-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-bottom: 20px; }
.dsh-ac-stat { display: flex; flex-direction: column; gap: 4px; min-width: 0; padding: 14px 16px; border-radius: var(--dsw-radius-lg, 12px); border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.08)); background: var(--dsw-alias-bg-layer-1, #f7f8fa); }
.dsh-ac-stat-label { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--dsw-alias-label-secondary, #6b7280); }
.dsh-ac-stat-value { font-size: 26px; font-weight: 600; line-height: 1.2; font-variant-numeric: tabular-nums; }
.dsh-ac-filters { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin: 0 0 16px; }
.dsh-ac-seg { display: inline-flex; align-items: center; gap: 2px; padding: 2px; border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.08)); border-radius: 999px; background: var(--dsw-alias-bg-layer-1, #f7f8fa); flex-wrap: wrap; }
.dsh-ac-segbtn { appearance: none; border: 0; background: transparent; padding: 5px 10px; border-radius: 999px; font: inherit; font-size: 12px; color: var(--dsw-alias-label-secondary, #6b7280); cursor: pointer; white-space: nowrap; }
.dsh-ac-segbtn:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.05)); color: var(--dsw-alias-label-primary, #1f2328); }
.dsh-ac-segbtn.is-active { background: var(--dsw-alias-brand-primary, #4d6bfe); color: var(--dsw-alias-label-on-color, #ffffff); }
.dsh-ac-segbtn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4d6bfe); outline-offset: 1px; }
.dsh-ac-wsfilter { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--dsw-alias-label-secondary, #6b7280); min-width: 0; }
.dsh-ac-wsfilter-label { white-space: nowrap; }
.dsh-ac-select { appearance: none; font: inherit; font-size: 12px; color: var(--dsw-alias-label-primary, #1f2328); background: var(--dsw-alias-bg-layer-1, #f7f8fa); border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.16)); border-radius: var(--dsw-radius-sm, 6px); padding: 4px 8px; max-width: 210px; }
.dsh-ac-select:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4d6bfe); outline-offset: 1px; }
.dsh-ac-sections { display: grid; gap: 16px; }
.dsh-ac-card { border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.08)); background: var(--dsw-alias-bg-layer-1, #f7f8fa); border-radius: var(--dsw-radius-lg, 12px); overflow: hidden; }
.dsh-ac-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 14px 16px 10px; }
.dsh-ac-card-title { display: inline-flex; align-items: center; gap: 8px; margin: 0; font-size: 15px; font-weight: 600; line-height: 1.4; }
.dsh-ac-count { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 18px; padding: 0 6px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.06)); color: var(--dsw-alias-label-secondary, #6b7280); font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums; }
.dsh-ac-hint { margin: 4px 0 0; font-size: 12px; color: var(--dsw-alias-label-tertiary, #8b8f98); }
.dsh-ac-list { list-style: none; margin: 0; padding: 0 8px 8px; display: flex; flex-direction: column; gap: 2px; }
.dsh-ac-reminder-group { list-style: none; }
.dsh-ac-subhead { display: flex; align-items: center; gap: 6px; padding: 6px 8px 2px 18px; }
.dsh-ac-subhead-title { font-size: 12px; font-weight: 500; color: var(--dsw-alias-label-secondary, #6b7280); }
.dsh-ac-sublist { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.dsh-ac-item { display: flex; align-items: flex-start; gap: 10px; padding: 9px 8px; border-radius: var(--dsw-radius-md, 8px); }
.dsh-ac-item:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.04)); }
.dsh-ac-item-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.dsh-ac-item-side { flex: none; display: flex; align-items: center; gap: 6px; padding-top: 1px; }
.dsh-ac-item-title { font-weight: 500; overflow-wrap: anywhere; }
.dsh-ac-link { appearance: none; border: 0; margin: 0; padding: 0; background: transparent; font: inherit; font-weight: 500; color: var(--dsw-alias-label-primary, #1f2328); text-align: left; cursor: pointer; overflow-wrap: anywhere; border-radius: var(--dsw-radius-sm, 6px); }
.dsh-ac-link:hover { color: var(--dsw-alias-brand-primary, #4d6bfe); text-decoration: underline; text-underline-offset: 2px; }
.dsh-ac-link:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4d6bfe); outline-offset: 2px; }
.dsh-ac-state-dot { flex: none; width: 8px; height: 8px; margin-top: 6px; border-radius: 50%; background: var(--dsw-alias-label-tertiary, #9aa1ad); }
.dsh-ac-state-dot.is-reminder { background: var(--dsw-alias-brand-primary, #4d6bfe); }
.dsh-ac-state-dot.is-waiting { background: var(--dsw-alias-brand-primary, #4d6bfe); }
.dsh-ac-state-dot.is-error { background: var(--dsw-alias-label-error, #c0392b); }
.dsh-ac-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.dsh-ac-chip { display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.05)); color: var(--dsw-alias-label-secondary, #6b7280); font-size: 11px; line-height: 1; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.dsh-ac-chip.is-accent { color: var(--dsw-alias-brand-primary, #4d6bfe); background: var(--dsw-alias-interactive-bg-hover-accent, rgba(77,107,254,.1)); }
.dsh-ac-chip.is-muted { color: var(--dsw-alias-label-tertiary, #8b8f98); }
.dsh-ac-chip.is-error { color: var(--dsw-alias-label-error, #b42318); background: var(--dsw-alias-interactive-bg-hover-danger, rgba(192,57,43,.08)); }
.dsh-ac-when { font-size: 12px; color: var(--dsw-alias-label-tertiary, #8b8f98); font-variant-numeric: tabular-nums; white-space: nowrap; }
.dsh-ac-prompt { font-size: 12px; color: var(--dsw-alias-label-secondary, #6b7280); display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
.dsh-ac-group { list-style: none; padding: 8px; border-radius: var(--dsw-radius-md, 8px); }
.dsh-ac-group:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.04)); }
.dsh-ac-group-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 4px; }
.dsh-ac-group-title { font-weight: 600; }
.dsh-ac-todo-list { list-style: none; margin: 0; padding: 0 0 0 2px; display: flex; flex-direction: column; gap: 2px; }
.dsh-ac-todo { display: flex; align-items: flex-start; gap: 8px; font-size: 13px; line-height: 1.5; }
.dsh-ac-todo-mark { flex: none; width: 14px; text-align: center; font-size: 11px; line-height: 20px; color: var(--dsw-alias-label-tertiary, #9aa1ad); }
.dsh-ac-todo-mark[data-status="in_progress"] { color: var(--dsw-alias-brand-primary, #4d6bfe); }
.dsh-ac-todo-mark[data-status="completed"] { color: var(--dsw-alias-label-tertiary, #8b8f98); }
.dsh-ac-todo-text { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.dsh-ac-todo-text[data-status="completed"] { color: var(--dsw-alias-label-tertiary, #8b8f98); text-decoration: line-through; }
.dsh-ac-todo-text[data-status="in_progress"] { font-weight: 500; }
.dsh-ac-todo-more { font-size: 12px; color: var(--dsw-alias-label-tertiary, #8b8f98); padding: 2px 0 0 22px; }
.dsh-ac-empty { padding: 16px 16px 20px; font-size: 13px; color: var(--dsw-alias-label-secondary, #6b7280); }
.dsh-ac-empty-hint { margin-top: 4px; font-size: 12px; color: var(--dsw-alias-label-tertiary, #8b8f98); }
.dsh-ac-inline-error { padding: 0 16px 10px; font-size: 12px; color: var(--dsw-alias-label-error, #b42318); }
.dsh-ac-inline-note { padding: 0 16px 10px; font-size: 12px; color: var(--dsw-alias-label-tertiary, #8b8f98); }
.dsh-ac-focusable:focus { outline: 2px solid var(--dsw-alias-brand-primary, #4d6bfe); outline-offset: 2px; border-radius: var(--dsw-radius-sm, 6px); }
.dsh-ac-sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
@media (max-width: 720px) {
  .dsh-ac-inner { padding: 20px 14px 40px; }
  .dsh-ac-stats { grid-template-columns: 1fr; }
  .dsh-ac-card-head { flex-wrap: wrap; }
  .dsh-ac-item { flex-wrap: wrap; }
  .dsh-ac-item-side { width: 100%; padding-left: 18px; }
}
`

    /* ------------------------------------------------------------------ *
     * Components.                                                         *
     * ------------------------------------------------------------------ */
    class Boundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }
      static getDerivedStateFromError(error) { return { error } }
      componentDidCatch(error) {
        try { console.error('[attention-center] panel error:', error) } catch (e) { /* ignore */ }
      }
      render() {
        if (this.state.error) {
          const t = typeof this.props.t === 'function' ? this.props.t : (key) => key
          return h('div', { className: 'dsh-ac-root' },
            h('style', null, CSS_TEXT),
            h('div', { className: 'dsh-ac-inner' },
              h('div', { className: 'dsh-ac-card', style: { padding: 20 } },
                h('div', { className: 'dsh-ac-alert', role: 'alert', style: { marginBottom: 12 } }, t('error.panel') + errorText(this.state.error)),
                h('button', { type: 'button', className: 'dsh-ac-btn', onClick: () => this.setState({ error: null }) }, t('action.retry')),
              ),
            ),
          )
        }
        return this.props.children
      }
    }

    /** Keeps an error in a header/sidebar entry from breaking the host's surrounding UI. */
    class SilentBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { failed: false }
      }
      static getDerivedStateFromError() { return { failed: true } }
      componentDidCatch(error) {
        try { console.error('[attention-center] entry error:', error) } catch (e) { /* ignore */ }
      }
      render() {
        return this.state.failed ? null : this.props.children
      }
    }

    function SidebarPanelIcon({ size }) {
      return h('svg', {
        width: typeof size === 'number' ? size : 16,
        height: typeof size === 'number' ? size : 16,
        viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7,
        strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false',
        style: { display: 'block', flex: 'none' },
      },
        h('path', { d: 'M12 3.6a5.3 5.3 0 0 0-5.3 5.3v3c0 1.9-.7 3.3-2 4.7-.5.6-.1 1.6.8 1.6h13c.9 0 1.3-1 .8-1.6-1.3-1.4-2-2.8-2-4.7v-3A5.3 5.3 0 0 0 12 3.6Z' }),
        h('path', { d: 'M9.7 19.6a2.5 2.5 0 0 0 4.6 0' }),
      )
    }

    function statCard(label, value, icon, key) {
      return h('div', { key, className: 'dsh-ac-stat' },
        h('span', { className: 'dsh-ac-stat-label' }, icon, h('span', null, label)),
        h('span', { className: 'dsh-ac-stat-value' }, String(value)),
      )
    }

    function SidebarPanelBadge(props) {
      const { wide, t, useSessions, useSessionStatus, attention } = props
      const list = useSessions(s => s)
      const statuses = useSessionStatus(s => s)
      const reminderSnap = useSyncExternalStore(attention.reminders.subscribe, attention.reminders.getSnapshot)
      let total = 0
      try { total = buildAttentionModel(list, statuses, reminderSnap, t).total } catch (e) { total = 0 }
      if (!(total > 0)) return null
      const text = total > 99 ? '99+' : String(total)
      const srStyle = { position: 'absolute', width: 1, height: 1, margin: -1, padding: 0, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 }
      if (wide) {
        return h('span', { className: 'dsh-ac-badge', 'data-testid': 'attention-center-badge', style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 18, height: 18, padding: '0 5px', borderRadius: 999, fontSize: 10, fontWeight: 600, lineHeight: '18px', color: 'var(--dsw-alias-label-on-color, #ffffff)', background: 'var(--dsw-alias-brand-primary, #4d6bfe)', fontVariantNumeric: 'tabular-nums' } },
          h('span', { 'aria-hidden': true }, text),
          h('span', { style: srStyle }, t('badge.pending', { count: text })),
        )
      }
      return h('span', { className: 'dsh-ac-badge-dot', 'data-testid': 'attention-center-badge', style: { display: 'block', width: 6, height: 6, borderRadius: '50%', background: 'var(--dsw-alias-brand-primary, #4d6bfe)' } },
        h('span', { style: srStyle }, t('badge.pending', { count: text })),
      )
    }

    function SafeSidebarBadge(props) {
      return h(SilentBoundary, null, h(SidebarPanelBadge, props))
    }

    const POPOVER_LIMITS = { unread: 5, reminders: 3, todos: 3 }

    const BELL_CSS_TEXT = `
.dsh-ac-bell-wrap { position: relative; display: inline-flex; align-items: center; }
.dsh-ac-bell-btn { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; margin: 0; appearance: none; border: 0; border-radius: var(--dsw-radius-md, 8px); background: transparent; color: var(--dsw-alias-label-primary, inherit); cursor: pointer; }
.dsh-ac-bell-btn:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.05)); }
.dsh-ac-bell-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4d6bfe); outline-offset: 1px; }
.dsh-ac-bell-badge { position: absolute; top: 1px; right: 0; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; min-width: 14px; height: 14px; padding: 0 3px; border-radius: 999px; background: var(--dsw-alias-brand-primary, #4d6bfe); color: var(--dsw-alias-label-on-color, #ffffff); font-size: 9px; font-weight: 600; line-height: 14px; font-variant-numeric: tabular-nums; pointer-events: none; }
.dsh-ac-bell-pop { position: fixed; z-index: 2147483000; width: 320px; max-width: calc(100vw - 16px); max-height: min(70vh, 480px); overflow: auto; box-sizing: border-box; padding: 12px; border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.1)); border-radius: var(--dsw-radius-lg, 12px); background: var(--dsw-alias-bg-overlay, #ffffff); color: var(--dsw-alias-label-primary, #1f2328); box-shadow: var(--dsw-shadow-lv3, 0 8px 24px rgba(0,0,0,.18)); font-family: var(--dsw-font-s-14-font-family, inherit); font-size: 13px; line-height: 1.45; text-align: left; }
.dsh-ac-bell-pop-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
.dsh-ac-bell-pop-title { font-size: 13px; font-weight: 600; margin: 0; }
.dsh-ac-bell-pop-count { font-size: 11px; color: var(--dsw-alias-label-secondary, #6b7280); white-space: nowrap; font-variant-numeric: tabular-nums; }
.dsh-ac-bell-pop-sec { margin-top: 8px; }
.dsh-ac-bell-pop-sec-title { margin: 0 0 4px; font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-tertiary, #8b8f98); }
.dsh-ac-bell-pop-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.dsh-ac-bell-pop-item { display: block; width: 100%; box-sizing: border-box; appearance: none; text-align: left; border: 0; background: transparent; padding: 6px 8px; border-radius: var(--dsw-radius-sm, 6px); font: inherit; color: inherit; cursor: pointer; }
.dsh-ac-bell-pop-item.is-static { cursor: default; }
.dsh-ac-bell-pop-item:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.05)); }
.dsh-ac-bell-pop-item.is-static:hover { background: transparent; }
.dsh-ac-bell-pop-item:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4d6bfe); outline-offset: -2px; }
.dsh-ac-bell-pop-item-main { display: flex; align-items: center; gap: 6px; min-width: 0; }
.dsh-ac-bell-pop-item-title { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
.dsh-ac-bell-pop-chip { flex: none; height: 16px; line-height: 16px; padding: 0 6px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.06)); color: var(--dsw-alias-label-secondary, #6b7280); font-size: 10px; white-space: nowrap; }
.dsh-ac-bell-pop-chip.is-accent { color: var(--dsw-alias-brand-primary, #4d6bfe); background: var(--dsw-alias-interactive-bg-hover-accent, rgba(77,107,254,.1)); }
.dsh-ac-bell-pop-chip.is-error { color: var(--dsw-alias-label-error, #b42318); background: var(--dsw-alias-interactive-bg-hover-danger, rgba(192,57,43,.08)); }
.dsh-ac-bell-pop-meta { display: block; margin-top: 1px; font-size: 11px; color: var(--dsw-alias-label-tertiary, #8b8f98); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
.dsh-ac-bell-pop-empty { padding: 10px 4px; font-size: 12px; color: var(--dsw-alias-label-tertiary, #8b8f98); }
.dsh-ac-bell-pop-foot { margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.08)); display: flex; justify-content: flex-end; }
.dsh-ac-bell-pop-open { appearance: none; border: 0; background: transparent; padding: 4px 6px; font: inherit; font-size: 12px; color: var(--dsw-alias-brand-primary, #4d6bfe); cursor: pointer; border-radius: var(--dsw-radius-sm, 6px); white-space: nowrap; }
.dsh-ac-bell-pop-open:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.05)); }
.dsh-ac-bell-pop-open:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4d6bfe); outline-offset: 1px; }
`

    /**
     * Session-header utility: bell with a numeric badge while attention has content,
     * a hover / focus preview popover, and click-through to the Attention center panel.
     */
    function AttentionHeaderBell(props) {
      const { t, useSessions, useSessionStatus, useDocumentPortal, attention } = props
      const list = useSessions(s => s)
      const statuses = useSessionStatus(s => s)
      const reminderSnap = useSyncExternalStore(attention.reminders.subscribe, attention.reminders.getSnapshot)
      const [open, setOpen] = useState(false)
      const [pos, setPos] = useState(null)
      const wrapRef = useRef(null)
      const btnRef = useRef(null)
      const popRef = useRef(null)
      const timerRef = useRef(null)
      const skipFocusOpenRef = useRef(false)
      const model = useMemo(() => buildAttentionModel(list, statuses, reminderSnap, t), [list, statuses, reminderSnap, t])
      const total = model.total
      const badgeText = total > 99 ? '99+' : String(total)
      const Portal = typeof useDocumentPortal === 'function' ? useDocumentPortal() : null
      const localeId = typeof attention.localeId === 'function' ? attention.localeId() : undefined

      const cancelClose = () => {
        if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null }
      }
      const scheduleClose = () => {
        cancelClose()
        timerRef.current = setTimeout(() => { timerRef.current = null; setOpen(false) }, 200)
      }
      const pick = (fn) => {
        cancelClose()
        setOpen(false)
        try { if (typeof fn === 'function') fn() } catch (error) { /* navigation failures stay with the host */ }
      }

      useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current) }, [])

      useEffect(() => {
        if (!open) return undefined
        const place = () => {
          const rect = btnRef.current && typeof btnRef.current.getBoundingClientRect === 'function' ? btnRef.current.getBoundingClientRect() : null
          if (!rect) return
          setPos({
            top: Math.round(rect.bottom + 8) + 'px',
            right: Math.max(8, Math.round((window.innerWidth || 0) - rect.right)) + 'px',
          })
        }
        place()
        const onResize = () => { place() }
        const onPointerDown = (event) => {
          const target = event && event.target
          if (wrapRef.current && target && typeof wrapRef.current.contains === 'function' && wrapRef.current.contains(target)) return
          if (popRef.current && target && typeof popRef.current.contains === 'function' && popRef.current.contains(target)) return
          setOpen(false)
        }
        const onScroll = (event) => {
          const target = event && event.target
          if (target && popRef.current && typeof popRef.current.contains === 'function' && popRef.current.contains(target)) return
          setOpen(false)
        }
        window.addEventListener('resize', onResize)
        document.addEventListener('pointerdown', onPointerDown, true)
        window.addEventListener('scroll', onScroll, true)
        return () => {
          window.removeEventListener('resize', onResize)
          document.removeEventListener('pointerdown', onPointerDown, true)
          window.removeEventListener('scroll', onScroll, true)
        }
      }, [open])

      const onEscape = (event) => {
        if (!event || event.key !== 'Escape' || !open) return
        cancelClose()
        const active = typeof document !== 'undefined' ? document.activeElement : null
        const needsFocus = !(active === btnRef.current)
        if (needsFocus) skipFocusOpenRef.current = true
        else skipFocusOpenRef.current = false
        setOpen(false)
        if (needsFocus) {
          try { if (btnRef.current && typeof btnRef.current.focus === 'function') btnRef.current.focus() } catch (error) { /* ignore */ }
        }
        Promise.resolve().then(() => { skipFocusOpenRef.current = false })
      }

      const item = (key, title, chip, tone, meta, onSelect) => {
        const inner = [
          h('span', { key: 'main', className: 'dsh-ac-bell-pop-item-main' },
            h('span', { className: 'dsh-ac-bell-pop-item-title' }, title),
            chip ? h('span', { key: 'chip', className: 'dsh-ac-bell-pop-chip' + (tone ? ' is-' + tone : '') }, chip) : null,
          ),
          meta ? h('span', { key: 'meta', className: 'dsh-ac-bell-pop-meta' }, meta) : null,
        ]
        if (typeof onSelect !== 'function') {
          return h('li', { key }, h('div', { className: 'dsh-ac-bell-pop-item is-static' }, inner))
        }
        return h('li', { key },
          h('button', { type: 'button', className: 'dsh-ac-bell-pop-item', onClick: () => pick(onSelect) }, inner),
        )
      }

      const sections = []
      if (model.unread.length > 0) {
        sections.push(h('div', { key: 'unread', className: 'dsh-ac-bell-pop-sec' },
          h('div', { className: 'dsh-ac-bell-pop-sec-title' }, t('section.unread')),
          h('ul', { className: 'dsh-ac-bell-pop-list' }, model.unread.slice(0, POPOVER_LIMITS.unread).map(entry => {
            const waiting = !!entry.kind
            const chip = waiting ? pendingLabel(entry.kind, t) : (entry.failed ? t('unread.chip.failed') : t('unread.chip.unread'))
            const tone = waiting ? 'accent' : (entry.failed ? 'error' : '')
            return item('u:' + entry.id, entry.title, chip, tone, null, () => attention.openSession(entry.id))
          })),
        ))
      }
      if (model.reminders.length > 0) {
        sections.push(h('div', { key: 'reminders', className: 'dsh-ac-bell-pop-sec' },
          h('div', { className: 'dsh-ac-bell-pop-sec-title' }, t('section.reminders')),
          h('ul', { className: 'dsh-ac-bell-pop-list' }, model.reminders.slice(0, POPOVER_LIMITS.reminders).map(entry => {
            const when = formatAbsolute(safeTime(entry.scheduledAt), localeId)
            const targetId = scheduleTargetSession(entry)
            const canOpen = !!(targetId && list && list.byId && list.byId[targetId])
            return item('r:' + entry.id, entry.title || t('untitled'), t('reminder.next'), 'accent', when, canOpen ? () => attention.openSession(targetId) : null)
          })),
        ))
      }
      if (model.todos.length > 0) {
        sections.push(h('div', { key: 'todos', className: 'dsh-ac-bell-pop-sec' },
          h('div', { className: 'dsh-ac-bell-pop-sec-title' }, t('section.todos')),
          h('ul', { className: 'dsh-ac-bell-pop-list' }, model.todos.slice(0, POPOVER_LIMITS.todos).map(entry => item(
            't:' + entry.id, entry.title, t('pop.todoCount', { open: entry.openCount }), 'accent', null, () => attention.openSession(entry.id),
          ))),
        ))
      }

      const popNode = h('div', {
        ref: popRef, className: 'dsh-ac-bell-pop', role: 'dialog', 'aria-label': t('bell.popover'),
        'data-testid': 'attention-bell-popover', style: { top: pos ? pos.top : 0, right: pos ? pos.right : '8px' },
        onMouseEnter: () => { cancelClose() },
        onMouseLeave: () => { scheduleClose() },
      },
        h('div', { className: 'dsh-ac-bell-pop-head' },
          h('span', { className: 'dsh-ac-bell-pop-title' }, t('panel.title')),
          total > 0 ? h('span', { className: 'dsh-ac-bell-pop-count' }, t('badge.pending', { count: badgeText })) : null,
        ),
        sections.length > 0 ? sections : h('div', { className: 'dsh-ac-bell-pop-empty' }, t('bell.empty')),
        h('div', { className: 'dsh-ac-bell-pop-foot' },
          h('button', { type: 'button', className: 'dsh-ac-bell-pop-open', 'data-testid': 'attention-bell-open', onClick: () => pick(() => attention.openPanel()) }, t('bell.open') + ' →'),
        ),
      )

      return h('span', {
        className: 'dsh-ac-bell-wrap', ref: wrapRef,
        onKeyDown: onEscape,
        onMouseEnter: () => { cancelClose(); setOpen(true) },
        onMouseLeave: () => { scheduleClose() },
        onFocus: () => {
          if (skipFocusOpenRef.current) { skipFocusOpenRef.current = false; return }
          cancelClose(); setOpen(true)
        },
        onBlur: (event) => {
          const next = event && event.relatedTarget
          if (next && wrapRef.current && typeof wrapRef.current.contains === 'function' && wrapRef.current.contains(next)) return
          if (next && popRef.current && typeof popRef.current.contains === 'function' && popRef.current.contains(next)) return
          scheduleClose()
        },
      },
        h('style', null, BELL_CSS_TEXT),
        h('button', {
          type: 'button', ref: btnRef, className: 'dsh-ac-bell-btn', 'data-testid': 'attention-bell',
          'aria-label': total > 0 ? t('bell.aria', { count: badgeText }) : t('bell.aria.empty'),
          'aria-haspopup': 'dialog', 'aria-expanded': open ? 'true' : 'false',
          onClick: () => pick(() => attention.openPanel()),
        },
          h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false', style: { display: 'block' } },
            h('path', { d: 'M12 3.6a5.3 5.3 0 0 0-5.3 5.3v3c0 1.9-.7 3.3-2 4.7-.5.6-.1 1.6.8 1.6h13c.9 0 1.3-1 .8-1.6-1.3-1.4-2-2.8-2-4.7v-3A5.3 5.3 0 0 0 12 3.6Z' }),
            h('path', { d: 'M9.7 19.6a2.5 2.5 0 0 0 4.6 0' }),
          ),
          total > 0 ? h('span', { className: 'dsh-ac-bell-badge', 'aria-hidden': true }, badgeText) : null,
        ),
        open && pos ? (Portal ? h(Portal, { onKeyDown: onEscape }, popNode) : popNode) : null,
      )
    }

    function SafeHeaderBell(props) {
      return h(SilentBoundary, null, h(AttentionHeaderBell, props))
    }

    function AttentionPanel(props) {
      const { t, useSessions, useSessionStatus, attention } = props
      const list = useSessions(s => s)
      const statuses = useSessionStatus(s => s)
      const reminderSnap = useSyncExternalStore(attention.reminders.subscribe, attention.reminders.getSnapshot)
      const [busy, setBusy] = useState(false)
      const [workingId, setWorkingId] = useState(null)
      const [markingAll, setMarkingAll] = useState(false)
      const [sectionFilter, setSectionFilter] = useState('all')
      const [workspaceFilter, setWorkspaceFilter] = useState('all')
      const [actionError, setActionError] = useState(null)
      const [now, setNow] = useState(() => Date.now())
      const [liveMessage, setLiveMessage] = useState('')
      const unreadHeadingRef = useRef(null)
      const focusTimerRef = useRef(null)
      const uidRef = useRef(null)
      if (!uidRef.current) uidRef.current = 'dsh-ac-' + (++panelSeq)
      const uid = uidRef.current
      const localeId = typeof attention.localeId === 'function' ? attention.localeId() : undefined

      useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 30000)
        return () => clearInterval(timer)
      }, [])

      useEffect(() => () => {
        if (focusTimerRef.current) { clearTimeout(focusTimerRef.current); focusTimerRef.current = null }
      }, [])

      const sessions = (list && list.byId) || {}

      const reminderItems = reminderSnap && Array.isArray(reminderSnap.items) ? reminderSnap.items : []

      const activeReminders = useMemo(() => reminderItems
        .filter(item => item && item.status === 'active')
        .sort((a, b) => safeTime(a.scheduledAt) - safeTime(b.scheduledAt)), [reminderSnap])

      const pausedReminders = useMemo(() => reminderItems.filter(item => item && item.status === 'paused'), [reminderSnap])

      const unreadItems = useMemo(() => {
        const out = []
        if (!statuses || typeof statuses.forEach !== 'function') return out
        statuses.forEach((status, id) => {
          if (!status) return
          const row = sessions[id]
          if (!row) return
          if (!status.completionUnread && !status.pendingInteraction) return
          out.push({
            id,
            title: row.displayTitle || t('untitled'),
            failed: !!status.completionFailed,
            kind: status.pendingInteraction && typeof status.pendingInteraction.kind === 'string' ? status.pendingInteraction.kind : null,
            running: !!status.running,
            updatedAt: safeInt(row.updatedAt),
          })
        })
        out.sort((a, b) => unreadRank(a) - unreadRank(b) || b.updatedAt - a.updatedAt)
        return out
      }, [statuses, list, t])

      const todoGroups = useMemo(() => {
        const out = []
        const projections = (list && list.projectionsBySession) || {}
        for (const id of pickCandidateIds(list, TODOS_SESSION_LIMIT)) {
          const row = sessions[id]
          if (!row) continue
          const snap = projections[id]
          const todos = snap && snap.values && snap.values.todos
          if (!Array.isArray(todos) || todos.length === 0) continue
          const open = todos.filter(item => item && item.status !== 'completed')
          if (open.length === 0) continue
          out.push({
            id,
            title: row.displayTitle || t('untitled'),
            items: todos,
            openCount: open.length,
            updatedAt: safeInt(row.updatedAt),
          })
        }
        out.sort((a, b) => b.updatedAt - a.updatedAt)
        return out
      }, [list, t])

      const candidateIds = useMemo(() => pickCandidateIds(list, TODOS_SESSION_LIMIT), [list])

      /** Loading / error / ready of the bounded todo projection reads shown in this panel. */
      const todoLoad = useMemo(() => {
        if (!list || list.phase !== 'ready') return { state: 'loading', failed: 0, settled: 0 }
        if (candidateIds.length === 0) return { state: 'ready', failed: 0, settled: 0 }
        const projections = (list && list.projectionsBySession) || {}
        let pending = 0
        let failed = 0
        let settled = 0
        for (const id of candidateIds) {
          const snap = projections[id]
          const state = snap ? snap.state : 'missing'
          if (state === 'loading' || state === 'idle' || state === 'missing') pending += 1
          else if (state === 'error') { failed += 1; settled += 1 }
          else settled += 1
        }
        if (pending > 0) return { state: 'loading', failed, settled }
        if (failed > 0 && failed === settled) return { state: 'error', failed, settled }
        return { state: 'ready', failed, settled }
      }, [list, candidateIds])

      /* Workspace buckets come from each item's session working directory; items without one share __none__. */
      const workspaceMap = new Map()
      const noteWorkspace = (id) => {
        const key = workspaceKeyOf(sessions, id)
        if (!workspaceMap.has(key)) workspaceMap.set(key, { key, label: workspaceLabelOf(key, t) })
      }
      for (const item of unreadItems) noteWorkspace(item.id)
      for (const item of activeReminders.concat(pausedReminders)) noteWorkspace(scheduleTargetSession(item))
      for (const group of todoGroups) noteWorkspace(group.id)
      const workspaceOptions = Array.from(workspaceMap.values()).sort((a, b) => String(a.label).localeCompare(String(b.label)))
      const activeWorkspace = workspaceFilter !== 'all' && workspaceMap.has(workspaceFilter) ? workspaceFilter : 'all'
      const inWorkspace = (id) => activeWorkspace === 'all' || workspaceKeyOf(sessions, id) === activeWorkspace
      const visibleUnread = unreadItems.filter(item => inWorkspace(item.id))
      const visibleActiveReminders = activeReminders.filter(item => inWorkspace(scheduleTargetSession(item)))
      const visiblePausedReminders = pausedReminders.filter(item => inWorkspace(scheduleTargetSession(item)))
      const visibleTodoGroups = todoGroups.filter(group => inWorkspace(group.id))
      const groupedReminders = (() => {
        const map = new Map()
        for (const item of visibleActiveReminders.concat(visiblePausedReminders)) {
          const targetId = scheduleTargetSession(item)
          const key = targetId || '__none__'
          if (!map.has(key)) map.set(key, [])
          map.get(key).push(item)
        }
        return Array.from(map.entries())
      })()
      const counts = {
        reminders: visibleActiveReminders.length,
        todos: visibleTodoGroups.length,
        unread: visibleUnread.length,
      }

      const onRefresh = () => {
        if (busy) return
        setBusy(true)
        setActionError(null)
        Promise.resolve()
          .then(() => attention.refresh())
          .catch(error => { setActionError(t('error.with', { label: t('error.refresh'), message: errorText(error) })) })
          .finally(() => { setBusy(false) })
      }

      const onMarkRead = (id) => {
        if (workingId) return
        setWorkingId(id)
        setActionError(null)
        setLiveMessage('')
        Promise.resolve()
          .then(() => attention.markRead(id))
          .then(() => {
            setLiveMessage(t('live.markedRead'))
            if (focusTimerRef.current) clearTimeout(focusTimerRef.current)
            focusTimerRef.current = setTimeout(() => {
              focusTimerRef.current = null
              try {
                const heading = unreadHeadingRef.current
                if (heading && typeof heading.focus === 'function') heading.focus()
              } catch (error) { /* focus is a best-effort enhancement */ }
            }, 60)
          })
          .catch(error => { setActionError(t('error.with', { label: t('error.markRead'), message: errorText(error) })) })
          .finally(() => { setWorkingId(null) })
      }

      /** Mark every unread session that does not wait for an interaction (waiting rows keep "Go handle"). */
      const onMarkAllRead = () => {
        if (workingId || markingAll) return
        const ids = visibleUnread.filter(item => item && !item.kind && item.id).map(item => item.id)
        if (ids.length === 0) return
        setMarkingAll(true)
        setActionError(null)
        setLiveMessage('')
        const failed = []
        Promise.resolve()
          .then(async () => {
            for (let index = 0; index < ids.length; index += 4) {
              const batch = ids.slice(index, index + 4)
              const results = await Promise.allSettled(batch.map(id => Promise.resolve().then(() => attention.markRead(id))))
              results.forEach((result, i) => { if (result.status === 'rejected') failed.push(batch[i]) })
            }
            if (failed.length > 0) setActionError(t('error.markAllRead', { count: failed.length }))
            else setLiveMessage(t('live.markedAllRead', { count: ids.length }))
          })
          .catch(() => { setActionError(t('error.markAllRead', { count: ids.length })) })
          .finally(() => { setMarkingAll(false) })
      }

      const onOpen = (id) => {
        try { attention.openSession(id) } catch (error) { setActionError(errorText(error)) }
      }

      const onOpenSchedules = () => {
        let ok = false
        try { ok = attention.openSchedules() } catch (error) { ok = false }
        if (!ok) setActionError(t('error.openSchedules'))
      }

      const rowCtx = { t, sessions, onOpen, onOpenSchedules, now, localeId }
      const unreadCtx = { t, onOpen, onMarkRead, working: workingId !== null, anyWorking: workingId !== null || markingAll, localeId }
      const markableCount = visibleUnread.filter(item => item && !item.kind).length

      const reminderLoading = reminderSnap && (reminderSnap.status === 'loading' || reminderSnap.status === 'idle')
      const remindersBody = visibleActiveReminders.length > 0 || visiblePausedReminders.length > 0
        ? h('ul', { className: 'dsh-ac-list' },
          groupedReminders.map(([targetId, items]) => {
            const targetSession = targetId && targetId !== '__none__' ? sessions[targetId] : null
            return h('li', { key: targetId, className: 'dsh-ac-reminder-group' },
              targetSession ? h('div', { className: 'dsh-ac-subhead' },
                h('button', { type: 'button', className: 'dsh-ac-link dsh-ac-subhead-title', onClick: () => onOpen(targetId), title: t('action.openSession') }, targetSession.displayTitle || t('untitled')),
              ) : null,
              h('ul', { className: 'dsh-ac-sublist' }, items.map(item => reminderRow(item, rowCtx))),
            )
          }),
        )
        : (reminderLoading
          ? h('div', { className: 'dsh-ac-empty' }, t('loading'))
          : h('div', { className: 'dsh-ac-empty' },
            h('div', null, t('empty.reminders')),
            h('div', { className: 'dsh-ac-empty-hint' }, t('empty.reminders.hint')),
          ))

      const todosBody = visibleTodoGroups.length > 0
        ? [
          h('ul', { key: 'todo-groups', className: 'dsh-ac-list' }, visibleTodoGroups.map(group => todoGroupRow(group, rowCtx))),
          todoLoad.failed > 0 ? h('div', { key: 'todo-partial', className: 'dsh-ac-inline-note', role: 'status' }, t('todos.partialFailed', { count: todoLoad.failed })) : null,
        ]
        : todoLoad.state === 'loading'
          ? h('div', { className: 'dsh-ac-empty', 'data-state': 'loading' }, t('loading'))
          : todoLoad.state === 'error'
            ? h('div', { className: 'dsh-ac-empty', 'data-state': 'error' },
              h('div', null, t('error.todos')),
              h('div', { className: 'dsh-ac-empty-hint' }, t('error.todos.hint')),
              h('button', { type: 'button', className: 'dsh-ac-btn dsh-ac-btn-ghost', style: { marginTop: 10 }, onClick: onRefresh, disabled: busy }, busy ? t('action.refreshing') : t('action.retry')),
            )
            : h('div', { className: 'dsh-ac-empty', 'data-state': 'empty' },
              h('div', null, t('empty.todos')),
              h('div', { className: 'dsh-ac-empty-hint' }, t('empty.todos.hint')),
            )

      const unreadSection = h('section', { className: 'dsh-ac-card', 'aria-labelledby': uid + '-unread-title', 'data-testid': 'attention-unread' },
        h('div', { className: 'dsh-ac-card-head' },
          h('div', null,
            h('h2', { id: uid + '-unread-title', ref: unreadHeadingRef, tabIndex: -1, className: 'dsh-ac-card-title dsh-ac-focusable' }, h(IconInbox, { size: 16 }), t('section.unread'), h('span', { className: 'dsh-ac-count', 'aria-hidden': true }, String(counts.unread))),
            h('p', { className: 'dsh-ac-hint' }, t('section.unread.hint')),
          ),
          markableCount > 0
            ? h('button', {
              type: 'button', className: 'dsh-ac-textbtn', onClick: onMarkAllRead,
              disabled: workingId !== null || markingAll, 'data-testid': 'attention-mark-all-read',
              title: t('action.markAllRead'),
            }, markingAll ? t('action.marking') : t('action.markAllRead'))
            : null,
        ),
        visibleUnread.length === 0
          ? h('div', { className: 'dsh-ac-empty' },
            h('div', null, t('empty.unread')),
            h('div', { className: 'dsh-ac-empty-hint' }, t('empty.unread.hint')),
          )
          : h('ul', { className: 'dsh-ac-list' }, visibleUnread.map(item => unreadRow(item, unreadCtx))),
      )

      const remindersSection = h('section', { className: 'dsh-ac-card', 'aria-labelledby': uid + '-reminders-title', 'data-testid': 'attention-reminders' },
        h('div', { className: 'dsh-ac-card-head' },
          h('div', null,
            h('h2', { id: uid + '-reminders-title', className: 'dsh-ac-card-title' }, h(IconBell, { size: 16 }), t('section.reminders'), h('span', { className: 'dsh-ac-count', 'aria-hidden': true }, String(counts.reminders))),
            h('p', { className: 'dsh-ac-hint' }, t('section.reminders.hint')),
          ),
          h('button', { type: 'button', className: 'dsh-ac-textbtn', onClick: onOpenSchedules }, t('action.openSchedules') + ' ›'),
        ),
        reminderSnap && reminderSnap.status === 'error'
          ? h('div', { className: 'dsh-ac-inline-error', role: 'status' }, t('error.with', { label: t('error.reminders'), message: shorten(reminderSnap.error || '', 120) }))
          : null,
        remindersBody,
      )

      const todosSection = h('section', { className: 'dsh-ac-card', 'aria-labelledby': uid + '-todos-title', 'data-testid': 'attention-todos' },
        h('div', { className: 'dsh-ac-card-head' },
          h('div', null,
            h('h2', { id: uid + '-todos-title', className: 'dsh-ac-card-title' }, h(IconChecklist, { size: 16 }), t('section.todos'), h('span', { className: 'dsh-ac-count', 'aria-hidden': true }, String(counts.todos))),
            h('p', { className: 'dsh-ac-hint' }, t('todos.hint', { max: TODOS_SESSION_LIMIT })),
          ),
        ),
        todosBody,
      )

      return h('div', { className: 'dsh-ac-root', 'data-testid': 'attention-center' },
        h('style', null, CSS_TEXT),
        h('div', { className: 'dsh-ac-live dsh-ac-sr', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' }, liveMessage),
        h('div', { className: 'dsh-ac-inner' },
          h('header', { className: 'dsh-ac-header' },
            h('div', { className: 'dsh-ac-heading' },
              h('h1', { className: 'dsh-ac-h1' }, t('panel.title')),
              h('p', { className: 'dsh-ac-sub' }, t('panel.subtitle')),
            ),
            h('div', { className: 'dsh-ac-header-actions' },
              reminderSnap && reminderSnap.loadedAt
                ? h('span', { className: 'dsh-ac-updated' }, t('updated.at', { time: formatClock(reminderSnap.loadedAt, localeId) }))
                : null,
              h('button', {
                type: 'button', className: 'dsh-ac-btn dsh-ac-btn-primary', onClick: onRefresh,
                disabled: busy, 'aria-busy': busy ? 'true' : undefined, title: t('action.refresh.hint'), 'data-testid': 'attention-refresh',
              }, busy ? t('action.refreshing') : t('action.refresh')),
            ),
          ),
          actionError ? h('div', { className: 'dsh-ac-alert', role: 'alert' }, actionError) : null,
          h('div', { className: 'dsh-ac-stats' },
            statCard(t('stat.unread'), counts.unread, h(IconInbox, { size: 14 }), 'unread'),
            statCard(t('stat.reminders'), counts.reminders, h(IconBell, { size: 14 }), 'reminders'),
            statCard(t('stat.todos'), counts.todos, h(IconChecklist, { size: 14 }), 'todos'),
          ),
          h('div', { className: 'dsh-ac-filters', 'data-testid': 'attention-filters' },
            h('div', { className: 'dsh-ac-seg', role: 'group', 'aria-label': t('panel.title') },
              [
                { key: 'all', label: t('filter.all'), suffix: ' ' + String(counts.unread + counts.reminders + counts.todos) },
                { key: 'unread', label: t('section.unread'), suffix: '' },
                { key: 'reminders', label: t('section.reminders'), suffix: '' },
                { key: 'todos', label: t('section.todos'), suffix: '' },
              ].map(entry => {
                const active = sectionFilter === entry.key
                return h('button', {
                  key: entry.key, type: 'button', className: 'dsh-ac-segbtn' + (active ? ' is-active' : ''),
                  'aria-pressed': active ? 'true' : 'false', 'data-testid': 'attention-filter-' + entry.key,
                  onClick: () => setSectionFilter(entry.key),
                }, entry.label + entry.suffix)
              }),
            ),
            workspaceOptions.length > 1
              ? h('label', { className: 'dsh-ac-wsfilter' },
                h('span', { className: 'dsh-ac-wsfilter-label' }, t('filter.workspace.label')),
                h('select', {
                  className: 'dsh-ac-select', value: activeWorkspace, 'aria-label': t('filter.workspace.label'),
                  'data-testid': 'attention-workspace-filter',
                  onChange: (event) => {
                    const value = event && event.target ? event.target.value : 'all'
                    setWorkspaceFilter(typeof value === 'string' && value ? value : 'all')
                  },
                }, [
                  h('option', { key: 'all', value: 'all' }, t('filter.workspace.all')),
                  ...workspaceOptions.map(opt => h('option', { key: opt.key, value: opt.key }, String(opt.label))),
                ]),
              )
              : null,
          ),
          h('div', { className: 'dsh-ac-sections' },
            sectionFilter === 'all' || sectionFilter === 'unread' ? unreadSection : null,
            sectionFilter === 'all' || sectionFilter === 'reminders' ? remindersSection : null,
            sectionFilter === 'all' || sectionFilter === 'todos' ? todosSection : null,
          ),
        ),
      )
    }

    function PanelPage(props) {
      return h(Boundary, { t: props.t }, h(AttentionPanel, props))
    }

    const SETTINGS_CSS_TEXT = `
.dsh-ac-set { display: flex; flex-direction: column; gap: 10px; font-family: var(--dsw-font-s-14-font-family, inherit); color: var(--dsw-alias-label-primary, #1f2328); }
.dsh-ac-set-heading { margin: 0 0 2px; font-size: 13px; font-weight: 600; }
.dsh-ac-set-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 12px 14px; border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.08)); border-radius: var(--dsw-radius-lg, 12px); background: var(--dsw-alias-bg-layer-1, #f7f8fa); }
.dsh-ac-set-text { min-width: 0; }
.dsh-ac-set-title { font-size: 13px; font-weight: 500; line-height: 1.4; }
.dsh-ac-set-desc { margin: 2px 0 0; font-size: 12px; color: var(--dsw-alias-label-secondary, #6b7280); line-height: 1.5; }
.dsh-ac-set-hint { font-size: 12px; color: var(--dsw-alias-label-tertiary, #8b8f98); }
.dsh-ac-set-note { font-size: 12px; color: var(--dsw-alias-brand-primary, #4d6bfe); }
.dsh-ac-set-error { font-size: 12px; color: var(--dsw-alias-label-error, #b42318); }
.dsh-ac-switch { flex: none; position: relative; width: 36px; height: 20px; margin-top: 1px; box-sizing: border-box; padding: 0; appearance: none; border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.16)); border-radius: 999px; background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.08)); cursor: pointer; transition: background 140ms ease, border-color 140ms ease; }
.dsh-ac-switch.is-on { background: var(--dsw-alias-brand-primary, #4d6bfe); border-color: transparent; }
.dsh-ac-switch:disabled { opacity: .55; cursor: default; }
.dsh-ac-switch:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4d6bfe); outline-offset: 2px; }
.dsh-ac-switch-knob { position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: #ffffff; box-shadow: 0 1px 2px rgba(0,0,0,.25); transition: transform 140ms ease; }
.dsh-ac-switch.is-on .dsh-ac-switch-knob { transform: translateX(16px); }
`

    /**
     * Row configuration page on the Plugins page ("plugins.row.config"),
     * keyed by `dsh-attention-center#attention-center`. The page owner passes
     * the Host-owned config snapshot and mutation command through `form`.
     */
    function AttentionSettingsForm(props) {
      const { t, view, form } = props
      const [saving, setSaving] = useState(null)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const busyRef = useRef(false)
      if (view === 'summary') return t('settings.summary')
      const state = form && form.state ? form.state : null
      const status = state ? state.status : 'loading'
      const writable = !!(state && state.writable)
      const value = state && state.value && typeof state.value === 'object' ? state.value : {}
      const bellOn = value.showHeaderBell !== false
      const sidebarOn = value.showSidebar === true

      const commit = (field, next) => {
        if (busyRef.current) return
        if (!form || typeof form.mutate !== 'function' || !writable) return
        busyRef.current = true
        setSaving(field)
        setError('')
        setNotice('')
        Promise.resolve()
          .then(() => form.mutate([{ op: 'set', path: [field], value: next }]))
          .then(ok => {
            if (ok) setNotice(t('settings.saved'))
            else setError(t('settings.saveFailed'))
          })
          .catch(() => { setError(t('settings.saveFailed')) })
          .finally(() => { busyRef.current = false; setSaving(null) })
      }

      const row = (field, titleKey, descKey, checked) => h('div', { key: field, className: 'dsh-ac-set-row' },
        h('div', { className: 'dsh-ac-set-text' },
          h('div', { className: 'dsh-ac-set-title' }, t(titleKey)),
          h('p', { className: 'dsh-ac-set-desc' }, t(descKey)),
        ),
        h('button', {
          type: 'button', role: 'switch', 'aria-checked': checked ? 'true' : 'false', 'aria-label': t(titleKey),
          className: 'dsh-ac-switch' + (checked ? ' is-on' : ''),
          disabled: !writable || !!saving, 'data-testid': 'attention-setting-' + field,
          onClick: () => commit(field, !checked),
        }, h('span', { className: 'dsh-ac-switch-knob', 'aria-hidden': true })),
      )

      return h('section', { className: 'dsh-ac-set', 'data-testid': 'attention-settings' },
        h('style', null, SETTINGS_CSS_TEXT),
        h('div', { className: 'dsh-ac-set-head' }, h('h4', { className: 'dsh-ac-set-heading' }, t('settings.title'))),
        status === 'loading' ? h('div', { className: 'dsh-ac-set-hint' }, t('settings.loading')) : null,
        status === 'unavailable' ? h('div', { className: 'dsh-ac-set-hint' }, t('settings.unavailable')) : null,
        status === 'ready'
          ? [
            row('showHeaderBell', 'settings.bell.title', 'settings.bell.desc', bellOn),
            row('showSidebar', 'settings.sidebar.title', 'settings.sidebar.desc', sidebarOn),
          ]
          : null,
        status === 'ready' && !writable ? h('div', { className: 'dsh-ac-set-hint' }, t('settings.readonly')) : null,
        error ? h('div', { className: 'dsh-ac-set-error', role: 'alert' }, error) : null,
        notice ? h('div', { className: 'dsh-ac-set-note', role: 'status' }, notice) : null,
        saving ? h('div', { className: 'dsh-ac-set-hint', role: 'status' }, t('settings.saving')) : null,
      )
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote:schedule', 'sessions', 'uiSession', 'uiSession:sessionStatus', 'uiWorkspace', 'layout'],
      apply(ctx, config) {
        const t = ctx.locale.bind(NS)

        ctx.effect(() => ctx.locale.register(NS, DICTS), 'attention-center: dictionaries')

        /* ---------- reminders store (external store for useSyncExternalStore) ---------- */
        let reminderSnap = { status: 'idle', items: [], error: null, loadedAt: 0 }
        const reminderListeners = new Set()
        const emitReminders = () => {
          for (const listener of Array.from(reminderListeners)) {
            try { listener() } catch (error) { /* a listener must not break the store */ }
          }
        }
        const setReminderSnap = (next) => { reminderSnap = next; emitReminders() }
        const reminders = {
          subscribe(listener) {
            reminderListeners.add(listener)
            return () => { reminderListeners.delete(listener) }
          },
          getSnapshot() { return reminderSnap },
        }
        let remindersInflight = null
        const loadReminders = () => {
          if (remindersInflight) return remindersInflight
          const remote = ctx.remote
          const scheduleRemote = remote && remote.schedule
          if (!scheduleRemote || typeof scheduleRemote.catalog !== 'function') {
            if (reminderSnap.status !== 'error' || reminderSnap.error !== 'schedule-unavailable') {
              setReminderSnap({ status: 'error', items: reminderSnap.items, error: 'schedule-unavailable', loadedAt: reminderSnap.loadedAt })
            }
            return Promise.resolve()
          }
          if (reminderSnap.status === 'idle') {
            setReminderSnap({ status: 'loading', items: reminderSnap.items, error: null, loadedAt: reminderSnap.loadedAt })
          }
          remindersInflight = (async () => {
            try {
              let result
              try {
                result = await withTimeout(scheduleRemote.catalog(), REMINDER_TIMEOUT_MS, 'schedule/timeout')
              } catch (error) {
                const code = error && typeof error.code === 'string' && error.code ? error.code : 'remote-failed'
                result = { ok: false, error: { code, message: errorText(error) } }
              }
              if (result && result.ok === true) {
                setReminderSnap({ status: 'ready', items: Array.isArray(result.value) ? result.value : [], error: null, loadedAt: Date.now() })
              } else {
                const failure = result && result.error
                const message = failure && typeof failure === 'object'
                  ? (typeof failure.code === 'string' ? failure.code : errorText(failure))
                  : String(failure || 'remote-failed')
                setReminderSnap({ status: 'error', items: reminderSnap.items, error: String(message), loadedAt: reminderSnap.loadedAt })
              }
            } finally {
              remindersInflight = null
            }
          })()
          return remindersInflight
        }

        /* ---------- todo projections: request lazily for recent sessions (bounded, 4 at a time) ---------- */
        // The Host's refreshProjections() is idempotent (single-flight, and resolves immediately
        // once a projection is loaded), so no plugin-side "requested" set is needed.
        let todoRun = Promise.resolve()
        const requestTodoProjections = (ids) => {
          const fresh = []
          const seen = new Set()
          for (const id of ids || []) {
            if (typeof id !== 'string' || seen.has(id)) continue
            seen.add(id)
            fresh.push(id)
          }
          if (fresh.length === 0) return todoRun
          todoRun = todoRun.then(async () => {
            const sessionsService = ctx.sessions
            if (!sessionsService || typeof sessionsService.refreshProjections !== 'function') return
            for (let index = 0; index < fresh.length; index += 4) {
              const batch = fresh.slice(index, index + 4)
              await Promise.all(batch.map(id => Promise.resolve()
                .then(() => sessionsService.refreshProjections(id))
                .then(value => withTimeout(value, PROJECTION_TIMEOUT_MS, 'projections/timeout'))
                .catch(() => {})))
            }
          }).catch(() => {})
          return todoRun
        }

        let todoSyncTimer = null
        let todoListKey = ''
        const syncTodoCandidates = () => {
          let list = null
          try { list = ctx.sessions.list.getSnapshot() } catch (error) { return }
          // The key is the ordered candidate set itself (updatedAt-ranked, non-blank,
          // non-subagent, capped at TODOS_SESSION_LIMIT): any membership change — including
          // one caused only by a changed updatedAt — re-schedules the projection requests.
          const key = pickCandidateIds(list, TODOS_SESSION_LIMIT).join('|')
          if (key === todoListKey) return
          todoListKey = key
          if (todoSyncTimer) clearTimeout(todoSyncTimer)
          todoSyncTimer = setTimeout(() => {
            todoSyncTimer = null
            let current = null
            try { current = ctx.sessions.list.getSnapshot() } catch (error) { return }
            requestTodoProjections(pickCandidateIds(current, TODOS_SESSION_LIMIT))
          }, TODO_SYNC_DELAY_MS)
        }

        const refresh = async () => {
          try { await ctx.sessions.refresh() } catch (error) { /* list refresh is best effort */ }
          let list = null
          try { list = ctx.sessions.list.getSnapshot() } catch (error) { list = null }
          const ids = pickCandidateIds(list, TODOS_SESSION_LIMIT)
          // Retry failed / not-yet-loaded projections in the background: the Host's
          // refreshProjections is idempotent for loaded projections, and a slow
          // projection must not keep the Refresh button busy indefinitely.
          const remindersPromise = loadReminders()
          void requestTodoProjections(ids)
          await remindersPromise
        }

        const attention = {
          reminders,
          refresh,
          /** Active Host locale id (for date/time formatting); undefined when the locale service has none. */
          localeId() {
            try {
              const snapshot = typeof ctx.locale.getLocale === 'function' ? ctx.locale.getLocale() : null
              if (snapshot && typeof snapshot.active === 'string' && snapshot.active) return snapshot.active
            } catch (error) { /* ignore */ }
            try {
              const snapshot = typeof ctx.locale.getSnapshot === 'function' ? ctx.locale.getSnapshot() : null
              if (snapshot && typeof snapshot.active === 'string' && snapshot.active) return snapshot.active
            } catch (error) { /* ignore */ }
            return undefined
          },
          openSession(id) {
            if (typeof id !== 'string' || !id) return
            ctx.uiWorkspace.openSession(id)
          },
          markRead(id) { return ctx.uiSession.sessionStatus.mark(id, false) },
          markUnread(id) { return ctx.uiSession.sessionStatus.mark(id, true) },
          openPanel() {
            try { ctx.layout.selectPanel(PANEL_ID); return true } catch (error) { return false }
          },
          openSchedules() {
            try { ctx.layout.selectPanel('schedules'); return true } catch (error) { return false }
          },
        }

        /* ---------- effects ---------- */
        ctx.effect(() => {
          let off = null
          try { off = ctx.sessions.list.subscribe(syncTodoCandidates) } catch (error) { off = null }
          syncTodoCandidates()
          return () => {
            if (todoSyncTimer) { clearTimeout(todoSyncTimer); todoSyncTimer = null }
            if (typeof off === 'function') { try { off() } catch (error) { /* ignore */ } }
          }
        }, 'attention-center: todo candidates')

        ctx.effect(() => {
          loadReminders()
          const timer = setInterval(() => { loadReminders() }, REMINDER_POLL_MS)
          let offSchedule = null
          try {
            offSchedule = ctx.remote && typeof ctx.remote.$on === 'function'
              ? ctx.remote.$on('schedule/changed', () => { loadReminders() })
              : null
          } catch (error) { offSchedule = null }
          let offReset = null
          try {
            offReset = typeof ctx.on === 'function'
              ? ctx.on('connection/reset', () => {
                todoListKey = ''
                syncTodoCandidates()
                loadReminders()
              })
              : null
          } catch (error) { offReset = null }
          return () => {
            clearInterval(timer)
            if (typeof offSchedule === 'function') { try { offSchedule() } catch (error) { /* ignore */ } }
            if (typeof offReset === 'function') { try { offReset() } catch (error) { /* ignore */ } }
          }
        }, 'attention-center: reminders')

        /* ---------- slot contributions ---------- */
        const safeSlotInject = (key, register) => {
          try {
            ctx.slots.inject(key, register)
          } catch (error) {
            try { console.error('[attention-center] slot unavailable:', key, error) } catch (e) { /* ignore */ }
          }
        }
        // The aggregated panel itself always exists: the bell opens it even when the sidebar row is hidden.
        safeSlotInject('main', () => ctx.slots.register({
          name: 'main', key: PANEL_ID, locale: NS,
          inject: () => ({ attention }),
        }, PanelPage))

        // Row configuration page on the Plugins page.
        safeSlotInject('plugins.row.config', () => ctx.slots.register({
          name: 'plugins.row.config', key: 'dsh-attention-center#attention-center', locale: NS,
        }, AttentionSettingsForm))

        /* ---------- visibility toggles (Host-synced config, live) ---------- */
        const mountDisposers = { sidebar: [], bell: [] }
        let sidebarShown = null
        let bellShown = null
        const disposeList = (list) => {
          for (const dispose of list.splice(0)) {
            try { if (typeof dispose === 'function') dispose() } catch (error) { /* ignore */ }
          }
        }
        const registerSidebar = () => {
          if (sidebarShown === true) return
          sidebarShown = true
          try {
            mountDisposers.sidebar.push(ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
              name: 'sidebar.panellist', id: PANEL_ID, order: 12, locale: NS, label: () => t('panel.title'),
            }, SidebarPanelIcon)))
            mountDisposers.sidebar.push(ctx.slots.inject('sidebar.panellist.trailing', () => ctx.slots.register({
              name: 'sidebar.panellist.trailing', id: PANEL_ID, order: 12, locale: NS,
              inject: () => ({ attention }),
            }, SafeSidebarBadge)))
          } catch (error) { /* slots unavailable */ }
        }
        const unregisterSidebar = () => {
          if (sidebarShown !== true) return
          sidebarShown = false
          disposeList(mountDisposers.sidebar)
        }
        const registerBell = () => {
          if (bellShown === true) return
          bellShown = true
          try {
            mountDisposers.bell.push(ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
              name: 'conversation.session.header.utilities', id: 'attention-center-bell', order: 40, locale: NS,
              inject: () => ({ attention }),
            }, SafeHeaderBell)))
          } catch (error) { /* slots unavailable */ }
        }
        const unregisterBell = () => {
          if (bellShown !== true) return
          bellShown = false
          disposeList(mountDisposers.bell)
        }
        const readToggle = (field, fallback) => {
          try {
            const ref = config && config[field]
            if (ref && typeof ref.get === 'function') {
              const value = ref.get()
              if (typeof value === 'boolean') return value
            }
          } catch (error) { /* fall through to the default */ }
          return fallback
        }
        const syncVisibility = () => {
          if (readToggle('showSidebar', false)) registerSidebar()
          else unregisterSidebar()
          if (readToggle('showHeaderBell', true)) registerBell()
          else unregisterBell()
        }
        const toggleSubscriptions = []
        for (const field of ['showSidebar', 'showHeaderBell']) {
          try {
            const ref = config && config[field]
            if (ref && typeof ref.subscribe === 'function') {
              const off = ref.subscribe(syncVisibility)
              if (typeof off === 'function') toggleSubscriptions.push(off)
            }
          } catch (error) { /* ignore */ }
        }
        syncVisibility()
        ctx.effect(() => () => {
          for (const off of toggleSubscriptions.splice(0)) { try { off() } catch (error) { /* ignore */ } }
          unregisterSidebar()
          unregisterBell()
        }, 'attention-center: visibility')
      },
    }
  },
})
