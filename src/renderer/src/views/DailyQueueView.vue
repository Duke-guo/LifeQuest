<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { Task, TaskAttachment } from '../../../shared/types'
import { useTasksStore } from '../stores/tasks'
import { todayStr } from '../utils/helpers'
import { allQueueTasks, childProgress, queueForDate } from '../utils/dailyQueue'
import TaskEditModal from '../components/TaskEditModal.vue'
import TaskAttachments from '../components/TaskAttachments.vue'

const store = useTasksStore()
const date = ref(todayStr())
const mode = ref<'all' | 'day'>('all')
const scheduleOnCreate = ref(false)
const title = ref('')
const time = ref('')
const parentId = ref('')
const attachments = ref<TaskAttachment[]>([])
const editing = ref<Task | null>(null)
const busy = ref(false)
const attachmentBusy = ref(false)
const error = ref('')
const titleInput = ref<HTMLInputElement | null>(null)
const queue = computed(() => queueForDate(store.tasks, date.value))
const allTasks = computed(() => allQueueTasks(store.tasks))
const visible = computed(() => mode.value === 'all' ? allTasks.value : queue.value)
const dayLabel = computed(() => date.value === todayStr() ? '今天' : date.value)
const parents = computed(() => store.tasks.filter(t => !t.parentId && !t.queue && t.kind === 'task' && t.status !== 'archived'))
const projects = computed(() => parents.value.map(task => ({ task, progress: childProgress(store.tasks, task.id) })).filter(p => p.progress))
onMounted(async () => { if (!store.loaded) await store.load() })

async function run(action: () => Promise<unknown>): Promise<boolean> {
  if (busy.value) return false
  busy.value = true
  error.value = ''
  try { await action(); return true }
  catch (e) { error.value = e instanceof Error ? e.message : '保存失败，请重试'; return false }
  finally { busy.value = false }
}
async function add(): Promise<void> {
  if (!title.value.trim() || (scheduleOnCreate.value && !date.value) || attachmentBusy.value) return
  const parent = store.tasks.find(t => t.id === parentId.value)
  if (await run(() => store.addTask({
    title: title.value.trim(), type: 'side', kind: 'task', importance: 3, due: null,
    parentId: parent?.id ?? null, seasonId: parent?.seasonId ?? null,
    queue: { date: scheduleOnCreate.value ? date.value : null, time: scheduleOnCreate.value ? time.value || null : null }, attachments: [...attachments.value]
  }))) {
    title.value = ''; time.value = ''; attachments.value = []
    titleInput.value?.focus()
  }
}
function parentName(task: Task): string {
  return store.tasks.find(t => t.id === task.parentId)?.title ?? ''
}
async function toggle(task: Task): Promise<void> {
  await run(() => store.toggleDone(task.id))
}
async function reschedule(task: Task): Promise<void> {
  if (!date.value) return
  await run(() => store.updateTask(task.id, { queue: { date: date.value, time: task.queue?.time ?? null } }))
}
async function unschedule(task: Task): Promise<void> {
  await run(() => store.updateTask(task.id, { queue: { date: null, time: null } }))
}
function prepareChild(id: string): void {
  parentId.value = id
  titleInput.value?.focus()
  titleInput.value?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}
</script>

<template>
  <section class="daily-queue">
    <header class="queue-head">
      <div><p class="eyebrow">先记下来，再安排自己的节奏</p><h1>小事清单</h1><p class="sub">所有想做的小事放在这里，再挑选今天要完成的。</p></div>
      <div class="date-nav"><label>选择日期 <input v-model="date" aria-label="查看队列日期" type="date" required /></label><button type="button" @click="date = todayStr()">今天</button></div>
    </header>

    <form class="queue-form" @submit.prevent="add">
      <h2>记下一件小事</h2>
      <div class="quick-fields">
        <label class="title-field">做什么<input ref="titleInput" v-model="title" class="queue-title-input" placeholder="交数学作业 / 背 50 个单词 / 跑步 2 公里" required /></label>
        <label v-if="scheduleOnCreate">计划时间<input v-model="time" aria-label="小任务计划时间" type="time" /></label>
        <label>所属大任务<select v-model="parentId" aria-label="所属大任务"><option value="">独立的小事</option><option v-for="p in parents" :key="p.id" :value="p.id">{{ p.title }}</option></select></label>
        <button class="primary queue-add" :disabled="busy || attachmentBusy || (scheduleOnCreate && !date)" type="submit">加入总清单</button>
      </div>
      <label class="schedule-on-create"><input v-model="scheduleOnCreate" type="checkbox" />同时安排到{{ dayLabel || '所选日期' }}</label>
      <p class="hint">{{ scheduleOnCreate ? '这件小事会同时出现在总清单和当天安排中，时间可留空。' : '先放进总清单，不需要定日期；想今天做时，再从列表中挑选。' }}</p>
      <details><summary>添加要求文件等附件<span v-if="attachments.length">（{{ attachments.length }}）</span></summary><TaskAttachments v-model="attachments" @busy="attachmentBusy = $event" /></details>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>

    <nav class="queue-tabs" aria-label="小事清单视图">
      <button type="button" :aria-pressed="mode === 'all'" :class="{ active: mode === 'all' }" @click="mode = 'all'">全部小事 <span>{{ allTasks.pending.length }}</span></button>
      <button type="button" :aria-pressed="mode === 'day'" :class="{ active: mode === 'day' }" @click="mode = 'day'">{{ dayLabel }}安排 <span>{{ queue.pending.length }}</span></button>
    </nav>

    <div class="queue-layout">
      <div>
        <section class="queue-section">
          <header class="section-head"><h2>{{ mode === 'all' ? '全部未完成' : '接下来' }}</h2><span>{{ visible.pending.length }} 件小事</span></header>
          <p v-if="!visible.pending.length" class="empty">{{ mode === 'all' ? '想到什么就记下来，不用急着决定哪天做。' : '还没有待办安排，可以从「全部小事」挑选今天要做的。' }}</p>
          <ol class="queue-list">
            <li v-for="t in visible.pending" :key="t.id" class="queue-row" :data-task-id="t.id">
              <button class="queue-check" :disabled="busy" :aria-label="`完成：${t.title}`" @click="toggle(t)">✓</button>
              <time v-if="mode === 'day'">{{ t.queue?.time || '时间未定' }}</time>
              <button class="queue-task-name" @click="editing = t"><strong>{{ t.title }}</strong><small v-if="parentName(t)">{{ parentName(t) }}</small><small v-if="t.attachments?.length">附件 {{ t.attachments.length }} 个</small></button>
              <div v-if="mode === 'all'" class="plan-choice">
                <small>{{ t.queue?.date ? `${t.queue.date} ${t.queue.time || '时间未定'}` : '尚未安排' }}</small>
                <button v-if="t.queue?.date !== date" type="button" class="pick-day" :disabled="busy || !date" @click="reschedule(t)">{{ dayLabel }}做</button>
                <button v-else type="button" class="unpick-day" :disabled="busy" @click="unschedule(t)">已选{{ dayLabel }} · 取消安排</button>
              </div>
              <button v-else type="button" class="edit-action" :disabled="busy" @click="unschedule(t)">取消安排</button>
              <button class="edit-action" @click="editing = t">编辑</button>
            </li>
          </ol>
        </section>

        <details class="queue-section completed-section" open>
          <summary>已完成{{ mode === 'all' ? ' · 全部' : '' }} <span>{{ visible.completed.length }}</span></summary>
          <p v-if="!visible.completed.length" class="empty">完成的小事会留在这里，随时可以查看。</p>
          <ul class="queue-list">
            <li v-for="t in visible.completed" :key="t.id" class="queue-row completed" :data-task-id="t.id">
              <button class="queue-check" :disabled="busy" :aria-label="`撤销完成：${t.title}`" @click="toggle(t)">✓</button>
              <time v-if="mode === 'day'">{{ t.queue?.time || '时间未定' }}</time>
              <button class="queue-task-name" @click="editing = t"><strong>{{ t.title }}</strong><small>{{ parentName(t) }}</small></button>
              <button class="edit-action" :disabled="busy" @click="toggle(t)">撤销</button>
            </li>
          </ul>
        </details>

        <details v-if="mode === 'day' && queue.overdue.length" class="queue-section carry-section">
          <summary>之前未完成 <span>{{ queue.overdue.length }}</span></summary>
          <p class="hint">原来的安排仍在，可以按自己的节奏重新安排。</p>
          <div v-for="t in queue.overdue" :key="t.id" class="carry-row">
            <span>{{ t.queue?.date }}</span><button class="queue-task-name" @click="editing = t">{{ t.title }}</button><button :disabled="busy" @click="reschedule(t)">移到 {{ date }}</button>
          </div>
        </details>
      </div>

      <aside class="project-panel">
        <h2>大任务进度</h2><p class="hint">完成一个小步骤，大任务也向前一点。</p>
        <p v-if="!projects.length" class="empty">在原任务页创建论文等大任务，再把小事关联到它，就能在这里看进度。</p>
        <article v-for="p in projects" :key="p.task.id" class="project-card">
          <button class="project-name" @click="editing = p.task">{{ p.task.title }}</button>
          <div class="progress-label"><span>{{ p.progress!.done }} / {{ p.progress!.total }} 个步骤</span><strong>{{ p.progress!.percent }}%</strong></div>
          <progress :value="p.progress!.done" :max="p.progress!.total" :aria-label="`${p.task.title}的子任务进度`"></progress>
          <button class="add-step" @click="prepareChild(p.task.id)">＋ 记下下一步</button>
        </article>
        <p class="hint">按未归档的直接子任务计算；大任务是否结束，由你决定。</p>
      </aside>
    </div>
    <TaskEditModal v-if="editing" :key="editing.id" :task="editing" @close="editing = null" />
  </section>
</template>

<style scoped>
.queue-tabs { display: flex; gap: .6rem; margin-bottom: 1.2rem; flex-wrap: wrap; }
.queue-tabs button { padding: .6rem 1rem; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); color: var(--text-2); }
.queue-tabs button.active { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
.queue-tabs span { margin-left: .4rem; font-family: var(--font-num); }
.schedule-on-create { flex-direction: row; align-items: center; margin-top: .8rem; }
.plan-choice { display: flex; flex-direction: column; align-items: flex-end; gap: .35rem; max-width: 200px; text-align: right; }
.plan-choice small { color: var(--text-3); font-size: .7rem; }
.pick-day, .unpick-day { padding: .35rem .55rem; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--accent); font-size: .74rem; }
.unpick-day { background: var(--accent-soft); }
.queue-head, .date-nav, .quick-fields, .section-head, .progress-label { display: flex; align-items: center; gap: 1rem; }
.queue-head, .section-head, .progress-label { justify-content: space-between; }
.queue-head { margin-bottom: 1.7rem; flex-wrap: wrap; }
h1 { font-size: 2rem; margin: .25rem 0; } h2 { font-size: 1.05rem; margin: 0 0 .7rem; }
.eyebrow { color: var(--accent); font-size: .78rem; } .sub { color: var(--text-2); font-size: .86rem; }
button, input, select { font: inherit; } button { cursor: pointer; } button:disabled { opacity: .5; cursor: wait; }
input, select { border: 1px solid var(--border); border-radius: 9px; background: var(--bg); color: var(--text); padding: .6rem; min-width: 0; }
label { display: flex; flex-direction: column; gap: .35rem; color: var(--text-2); font-size: .78rem; }
.date-nav button, .carry-row > button:last-child { padding: .5rem .7rem; border: 1px solid var(--border); border-radius: 9px; background: var(--surface); color: var(--text-2); }
.queue-form { background: var(--surface); border: 1px solid var(--border); border-radius: 18px; padding: 1.2rem; margin-bottom: 1.5rem; }
.quick-fields { align-items: end; flex-wrap: wrap; gap: .7rem; } .title-field { flex: 1; min-width: 220px; }
.primary { border: 0; border-radius: 9px; padding: .7rem 1rem; background: var(--accent); color: white; }
.hint { font-size: .74rem; color: var(--text-3); line-height: 1.7; margin: .65rem 0; }
summary { cursor: pointer; color: var(--text-2); font-size: .86rem; padding: .5rem 0; } summary span { margin-left: .4rem; color: var(--text-3); }
.queue-layout { display: grid; grid-template-columns: minmax(0, 1fr) 280px; gap: 1.5rem; }
.queue-section { margin-bottom: 1.2rem; } .section-head h2 { margin-bottom: 0; } .section-head span { font-size: .8rem; color: var(--text-3); }
.queue-list { padding: 0; margin: .7rem 0; list-style: none; }
.queue-row { display: flex; align-items: center; gap: .8rem; padding: .95rem .8rem; background: var(--surface); border: 1px solid var(--border); border-radius: 12px; margin-bottom: .55rem; }
.queue-check { flex-shrink: 0; width: 28px; height: 28px; border: 1px solid var(--border); border-radius: 50%; background: var(--bg); color: var(--text-3); }
.queue-check:hover, .completed .queue-check { background: var(--accent); color: white; border-color: var(--accent); }
time { width: 65px; flex-shrink: 0; font-family: var(--font-num); font-size: .8rem; color: var(--text-3); }
.queue-task-name { border: 0; background: none; color: var(--text); padding: 0; text-align: left; min-width: 0; flex: 1; overflow-wrap: anywhere; }
.queue-task-name strong { font-size: .92rem; font-weight: 500; } .queue-task-name small { display: block; color: var(--text-3); font-size: .72rem; margin-top: .25rem; }
.edit-action, .add-step { border: 0; background: none; color: var(--accent); font-size: .76rem; padding: .3rem; }
.completed strong { text-decoration: line-through; color: var(--text-3); }
.empty { font-size: .84rem; color: var(--text-3); padding: 1rem 0; line-height: 1.8; }
.project-panel { border-left: 1px solid var(--border); padding-left: 1.3rem; }
.project-card { margin: 1rem 0; padding: 1rem; background: var(--surface); border-radius: 12px; border: 1px solid var(--border); }
.project-name { border: 0; background: none; color: var(--text); text-align: left; font-size: .94rem; padding: 0; overflow-wrap: anywhere; }
.progress-label { font-size: .74rem; color: var(--text-3); margin: .9rem 0 .35rem; }
progress { width: 100%; height: 8px; accent-color: var(--accent); } .add-step { display: block; margin-top: .65rem; }
.carry-row { display: flex; gap: .7rem; align-items: center; margin: .6rem 0; font-size: .76rem; } .carry-row > span { color: var(--text-3); }
.error { color: var(--danger); font-size: .86rem; }
@media (max-width: 900px) { .queue-layout { grid-template-columns: 1fr; } .project-panel { border-left: 0; padding-left: 0; } }
</style>
