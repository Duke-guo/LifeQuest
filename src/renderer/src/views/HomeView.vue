<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useTasksStore } from '../stores/tasks'
import { useJournalIndexStore } from '../stores/journalIndex'
import { useSemesterStore } from '../stores/semester'
import { useGamificationStore } from '../stores/gamification'
import { useConfirmStore } from '../stores/confirm'
import { eventsFromTasks, eventHours, nextOccurrence, WEATHER_META, MOOD_META } from '../utils/schedule'
import { computeDayColor } from '../utils/dayColor'
import { noteFromTask } from '../utils/noteActions'
import { deadlineShort, deadlineText, deadlineTier, upcomingDeadlines } from '../utils/deadline'
import { toDateStr } from '../utils/helpers'
import { queueForDate } from '../utils/dailyQueue'
import AppIcon from '../components/AppIcon.vue'
import TaskItem from '../components/TaskItem.vue'
import TaskEditModal from '../components/TaskEditModal.vue'
import type { Task } from '../../../shared/types'

const emit = defineEmits<{
  navigate: [key: string]
  openJournal: [date: string]
  openNote: [id: string]
  openCalendar: [date: string, mode?: 'day' | 'week', taskId?: string]
}>()

const tasksStore = useTasksStore()
const journalIndex = useJournalIndexStore()
const semesterStore = useSemesterStore()
const gStore = useGamificationStore()
const confirm = useConfirmStore()

const editing = ref<Task | null>(null)

onMounted(async () => {
  if (!tasksStore.loaded) await tasksStore.load()
  await journalIndex.load()
  await semesterStore.load()
  await gStore.refresh()
})

const today = toDateStr(new Date())
const todaySmallTasks = computed(() => queueForDate(tasksStore.tasks, today))
const smallTasksExpanded = ref(false)
const smallTaskBusy = ref(false)
const smallTaskError = ref('')
const visibleSmallTasks = computed(() => smallTasksExpanded.value
  ? todaySmallTasks.value.pending
  : todaySmallTasks.value.pending.slice(0, 5))
function smallTaskParent(t: Task): string {
  return tasksStore.tasks.find(parent => parent.id === t.parentId)?.title ?? ''
}
async function toggleSmallTask(t: Task): Promise<void> {
  if (smallTaskBusy.value) return
  smallTaskBusy.value = true
  smallTaskError.value = ''
  try { await tasksStore.toggleDone(t.id) }
  catch (e) { smallTaskError.value = e instanceof Error ? e.message : '保存失败，请重试' }
  finally { smallTaskBusy.value = false }
}

const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 6) return '夜已深'
  if (h < 11) return '早上好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
})

const dateText = computed(() => {
  const d = new Date()
  const wd = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()]
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 · 星期${wd}`
})

const weekNo = computed(() => semesterStore.weekOf(today))

/** 今天实际发生的事项 */
const todayTasks = computed(() => {
  const evs = eventsFromTasks(tasksStore.tasks, today, today, semesterStore.noClassDates)
  const ids = new Set(evs.map((e) => e.refId))
  return tasksStore.tasks
    .filter((t) => ids.has(t.id))
    .sort((a, b) => {
      if (a.status === 'done' && b.status !== 'done') return 1
      if (b.status === 'done' && a.status !== 'done') return -1
      return (a.startTime ?? '99:99').localeCompare(b.startTime ?? '99:99')
    })
})

const PHASE_TEXT: Record<string, string> = {
  class: '上课中',
  exam: '考试周',
  holiday: '放假中',
  weekend: '周末',
  before: '还没开学',
  after: '学期已结束'
}

const phaseText = computed(
  () => PHASE_TEXT[semesterStore.phaseOf(today, todayTasks.value.length > 0)] ?? ''
)

const todayHours = computed(() =>
  eventsFromTasks(tasksStore.tasks, today, today, semesterStore.noClassDates).reduce(
    (s, e) => s + eventHours(e),
    0
  )
)

const todayColor = computed(() => {
  const j = journalIndex.on(today)
  const evs = eventsFromTasks(tasksStore.tasks, today, today, semesterStore.noClassDates)
  const star = evs.some((e) => (e.meta?.importance ?? 0) >= 5)
  return computeDayColor(today, todayHours.value, todayTasks.value.length, j?.mood, j?.weather, 0, star)
})

const todayJournal = computed(() => journalIndex.on(today))

/** 学期进度 */
const semesterProgress = computed(() => {
  const sem = semesterStore.semester
  if (!sem.start || !sem.teachingEnd) return null
  const total = Math.max(
    1,
    Math.round((new Date(sem.teachingEnd).getTime() - new Date(sem.start).getTime()) / 604800000)
  )
  const done = weekNo.value ?? 0
  return { total, week: done, percent: Math.min(100, Math.round((done / total) * 100)) }
})

/** 距期末还有几天 */
const daysToExam = computed(() => {
  const sem = semesterStore.semester
  if (!sem.examStart) return null
  const d = Math.ceil((new Date(sem.examStart).getTime() - new Date(today).getTime()) / 86400000)
  return d
})

/** 本周 7 天（周一起）：每天的实际负担与颜色 */
const weekDays = computed(() => {
  const d = new Date()
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7))
  const labels = ['一', '二', '三', '四', '五', '六', '日']
  return labels.map((label, i) => {
    const cur = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i)
    const ds = toDateStr(cur)
    const evs = eventsFromTasks(tasksStore.tasks, ds, ds, semesterStore.noClassDates)
    const hours = evs.reduce((s, e) => s + eventHours(e), 0)
    const j = journalIndex.on(ds)
    const star = evs.some((e) => (e.meta?.importance ?? 0) >= 5)
    return {
      date: ds,
      label,
      num: cur.getDate(),
      count: evs.length,
      hours,
      color: computeDayColor(ds, hours, evs.length, j?.mood, j?.weather, 0, star),
      isToday: ds === today
    }
  })
})

const weekHours = computed(() => weekDays.value.reduce((s, d) => s + d.hours, 0))

/** 最近三天的日记（今天 + 前两天），够回顾又不会堆一屏 */
const recentJournals = computed(() => {
  const from = toDateStr(new Date(Date.now() - 2 * 86400000))
  return journalIndex.entries
    .filter((e) => e.date >= from && e.date <= today)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 3)
})

/** 接下来 14 天里的重要事项 */
const upcoming = computed(() => {
  const from = today
  const end = toDateStr(new Date(Date.now() + 14 * 86400000))
  const evs = eventsFromTasks(tasksStore.tasks, from, end, semesterStore.noClassDates)
  const seen = new Set<string>()
  return evs
    .filter((e) => (e.meta?.importance ?? 0) >= 4)
    .filter((e) => {
      if (seen.has(e.refId)) return false
      seen.add(e.refId)
      return true
    })
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 6)
})

/** 还在盯着的截止任务：首页只摆两周内的，逾期的一并露出来 */
const deadlines = computed(() => upcomingDeadlines(tasksStore.tasks, today, 14, 14))

/** 「在首页展示」的重要事项（考试这类），按日期升序 */
const homeStars = computed(() =>
  tasksStore.tasks
    .filter((t) => t.showOnHome && t.status !== 'done' && t.status !== 'archived')
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))
)

async function toggleTask(t: Task): Promise<void> {
  await tasksStore.toggleDone(t.id, today)
}

/** 一键为今天这节课写笔记 */
async function writeNote(t: Task): Promise<void> {
  const id = await noteFromTask(t)
  emit('openNote', id)
}

async function removeTask(t: Task): Promise<void> {
  const ok = await confirm.ask({
    title: '删除这件事？',
    message: `「${t.title}」`,
    detail: '删掉后可以在任务页「历史添加」里一键找回。',
    confirmText: '删除'
  })
  if (!ok) return
  await tasksStore.removeTask(t.id)
}

/** 跳去日历，定位到这件事所在的（或将来最近的）那一周 */
function locate(t: Task): void {
  const date = nextOccurrence(t, today, semesterStore.noClassDates) ?? t.due
  if (date) emit('openCalendar', date, 'week', t.id)
}

/** 从「这件事都会在哪几天出现」的窗口里选了某一天 → 去那一周 */
function locateOn(t: Task, date: string): void {
  emit('openCalendar', date, 'week', t.id)
}
</script>

<template>
  <div class="home">
    <!-- 问候 -->
    <header class="hero">
      <div class="hero-left">
        <h1>{{ greeting }}</h1>
        <p class="hero-date">{{ dateText }}</p>
        <div class="hero-tags">
          <span v-if="weekNo" class="tag week">第 {{ weekNo }} 周</span>
          <span v-if="phaseText" class="tag phase">{{ phaseText }}</span>
          <span class="tag busy" :style="{ background: todayColor.chipBg, color: todayColor.chipFg }">
            {{ todayColor.tier }}<template v-if="todayTasks.length"> · {{ todayTasks.length }} 项</template>
          </span>
          <span v-if="todayJournal?.weather" class="tag">
            <AppIcon :name="todayJournal.weather" :size="13" />
            {{ WEATHER_META[todayJournal.weather].label }}
          </span>
          <span v-if="todayJournal?.mood" class="tag">
            <AppIcon :name="`mood-${todayJournal.mood}`" :size="13" />
            {{ MOOD_META[todayJournal.mood].label }}
          </span>
        </div>
      </div>

      <!-- 快捷入口 -->
      <div class="quick">
        <button class="q-btn" @click="emit('openJournal', today)">
          <AppIcon name="journal" :size="18" />写今天日记
        </button>
        <button class="q-btn" @click="emit('navigate', 'queue')">
          <AppIcon name="tasks" :size="18" />小事清单
        </button>
        <button class="q-btn" @click="emit('navigate', 'tasks')">
          <AppIcon name="tasks" :size="18" />加任务
        </button>
        <button class="q-btn" @click="emit('navigate', 'calendar')">
          <AppIcon name="calendar" :size="18" />看日历
        </button>
      </div>
    </header>

    <!-- 重要提醒：自己勾了「在首页展示」的事项（考试等） -->
    <section v-if="homeStars.length" class="card ddl-card">
      <div class="card-head">
        <h3>★ 重要提醒</h3>
        <span class="card-sub">这些是你标记为「在首页展示」的事项</span>
      </div>
      <div class="ddl-list">
        <div
          v-for="t in homeStars"
          :key="`hs-${t.id}`"
          class="ddl-row star-row"
          title="点一下去日历定位到这一天"
          @click="locate(t)"
        >
          <span class="ddl-badge star-badge">重要</span>
          <span class="ddl-title">{{ t.title }}</span>
          <span class="ddl-when">{{ t.due ? t.due.slice(5) + (t.dueTime ? ' ' + t.dueTime : '') : '未定日期' }}</span>
        </div>
      </div>
    </section>

    <!-- 临近截止：每天露一次脸，直到交掉 -->
    <section v-if="deadlines.length" class="card ddl-card">
      <div class="card-head">
        <h3>⚑ 临近截止</h3>
        <span class="card-sub">越接近截止，重要度会自动抬高</span>
      </div>
      <div class="ddl-list">
        <div
          v-for="t in deadlines"
          :key="`dl-${t.id}`"
          class="ddl-row"
          :class="`t-${deadlineTier(t, today)}`"
          title="点一下去日历定位到这一天"
          @click="locate(t)"
        >
          <span class="ddl-badge">{{ deadlineShort(t, today) }}</span>
          <span class="ddl-title">{{ t.title }}</span>
          <span class="ddl-when">截止 {{ t.due!.slice(5) }}{{ t.dueTime ? ' ' + t.dueTime : '' }}</span>
        </div>
      </div>
    </section>

    <div class="cols">
      <div class="main-col">
        <!-- 今天 -->
        <section class="card">
          <div class="card-head">
            <h3>今天的安排</h3>
            <span class="card-sub">{{ todayTasks.length }} 项 · 约 {{ Math.round(todayHours) }} 小时</span>
          </div>
          <div v-if="todayTasks.length === 0" class="none">今天还没有安排</div>
          <TaskItem
            v-for="t in todayTasks"
            :key="t.id"
            :task="t"
            :today="today"
            :date="today"
            @toggle="toggleTask(t)"
            @edit="editing = t"
            @remove="removeTask(t)"
            @note="writeNote(t)"
                @locate="locate(t)"
            @locate-on="(d: string) => locateOn(t, d)"
                @edit-child="editing = $event"
          />
        </section>

        <section class="card small-tasks-card" aria-labelledby="small-tasks-heading">
          <div class="card-head small-tasks-head">
            <div class="small-tasks-heading"><h3 id="small-tasks-heading">今天的小事</h3><span class="card-sub">待办 {{ todaySmallTasks.pending.length }} · 已完成 {{ todaySmallTasks.completed.length }}</span></div>
            <button class="small-tasks-link" @click="emit('navigate', 'queue')">挑选 / 查看全部 →</button>
          </div>
          <p v-if="!todaySmallTasks.pending.length" class="small-tasks-empty">{{ todaySmallTasks.completed.length ? '今天挑选的小事都完成了。' : '今天还没挑选小事，从总清单里选几件吧。' }}</p>
          <ul v-else class="small-tasks-list" :class="{ expanded: smallTasksExpanded }">
            <li v-for="t in visibleSmallTasks" :key="t.id" class="small-task-row" :data-task-id="t.id">
              <button class="small-task-check" :disabled="smallTaskBusy" :aria-label="`完成小事：${t.title}`" @click="toggleSmallTask(t)"></button>
              <time class="small-task-time">{{ t.queue?.time || '未定' }}</time>
              <button class="small-task-title" :title="t.title" @click="editing = t">{{ t.title }}</button>
              <span v-if="smallTaskParent(t)" class="small-task-parent" :title="smallTaskParent(t)">{{ smallTaskParent(t) }}</span>
            </li>
          </ul>
          <button v-if="todaySmallTasks.pending.length > 5" class="small-tasks-more" :aria-expanded="smallTasksExpanded" @click="smallTasksExpanded = !smallTasksExpanded">{{ smallTasksExpanded ? '收起' : `还有 ${todaySmallTasks.pending.length - 5} 件，展开` }}</button>
          <details v-if="todaySmallTasks.completed.length" class="small-tasks-completed">
            <summary>已完成 {{ todaySmallTasks.completed.length }} 件</summary>
            <ul class="small-tasks-list">
              <li v-for="t in todaySmallTasks.completed" :key="t.id" class="small-task-row completed" :data-task-id="t.id">
                <button class="small-task-check" :disabled="smallTaskBusy" :aria-label="`撤销完成小事：${t.title}`" @click="toggleSmallTask(t)">✓</button>
                <time class="small-task-time">{{ t.queue?.time || '未定' }}</time>
                <button class="small-task-title" :title="t.title" @click="editing = t">{{ t.title }}</button>
                <button class="small-tasks-link" :disabled="smallTaskBusy" @click="toggleSmallTask(t)">撤销</button>
              </li>
            </ul>
          </details>
          <p v-if="smallTaskError" class="small-task-error" role="alert">{{ smallTaskError }}</p>
        </section>
      </div>

      <div class="side-col">
        <!-- 学期 -->
        <section class="card">
          <div class="card-head">
            <h3>学期进度</h3>
            <span class="card-sub">{{ semesterStore.semester.name }}</span>
          </div>
          <template v-if="semesterProgress">
            <div class="bar">
              <div class="bar-fill" :style="{ width: semesterProgress.percent + '%' }"></div>
            </div>
            <div class="bar-meta">
              <span>第 {{ semesterProgress.week }} / {{ semesterProgress.total }} 周</span>
              <span>{{ semesterProgress.percent }}%</span>
            </div>
          </template>
          <div v-if="daysToExam !== null" class="exam-line">
            距期末考试还有 <b>{{ daysToExam }}</b> 天
          </div>
          <div class="growth">
            Lv.{{ gStore.level }} · {{ gStore.xp }} XP
          </div>
        </section>

        <!-- 本周 -->
        <section class="card">
          <div class="card-head">
            <h3>本周</h3>
            <span class="card-sub">约 {{ Math.round(weekHours) }} 小时</span>
          </div>
          <div class="week">
            <button
              v-for="d in weekDays"
              :key="d.date"
              class="wd"
              :class="{ today: d.isToday }"
              :style="{ background: d.color.chipBg, color: d.color.chipFg }"
              :title="`${d.date}　${d.color.tier}　${d.count} 项`"
              @click="emit('navigate', 'calendar')"
            >
              <span class="wd-label">{{ d.label }}</span>
              <span class="wd-num">{{ d.num }}</span>
              <span class="wd-tier">{{ d.color.tier }}</span>
            </button>
          </div>
        </section>

        <!-- 近期重要（有才显示） -->
        <section v-if="upcoming.length" class="card">
          <div class="card-head">
            <h3>近期重要</h3>
            <span class="card-sub">未来 14 天</span>
          </div>
          <div v-for="e in upcoming" :key="e.id" class="up-row">
            <span class="up-date">{{ e.date.slice(5) }}</span>
            <span class="up-title">{{ e.title }}</span>
            <span v-if="e.time" class="up-time">{{ e.time }}</span>
          </div>
        </section>
      </div>
    </div>

    <!-- 最近日记（只显示最近三天；这三天没写就给个入口，不留白块） -->
    <section class="card recent">
      <div class="card-head">
        <h3>最近日记</h3>
        <span class="card-sub">最近三天</span>
      </div>
      <div
        v-for="j in recentJournals"
        :key="j.date"
        class="jr"
        :class="{ today: j.date === today }"
        @click="emit('openJournal', j.date)"
      >
        <span class="jr-date">{{ j.date.slice(5) }}</span>
        <span class="jr-icons">
          <AppIcon v-if="j.weather" :name="j.weather" :size="13" />
          <AppIcon v-if="j.mood" :name="`mood-${j.mood}`" :size="13" />
        </span>
        <span class="jr-text">{{ j.preview || '（还没写内容）' }}</span>
        <span v-if="j.date === today" class="jr-flag">今天</span>
      </div>
      <div v-if="recentJournals.length === 0" class="jr-empty" @click="emit('openJournal', today)">
        最近三天还没写日记 —— 点这里写今天这篇
      </div>
    </section>

    <TaskEditModal v-if="editing" :task="editing" @close="editing = null" />
  </div>
</template>

<style scoped>
.small-tasks-head, .small-tasks-heading { display: flex; align-items: center; gap: .65rem; flex-wrap: wrap; }
.small-tasks-heading h3 { margin: 0; }
.small-tasks-list { list-style: none; margin: 0; padding: 0; }
.small-tasks-list.expanded { max-height: 240px; overflow-y: auto; }
.small-task-row { display: flex; align-items: center; gap: .6rem; min-height: 32px; padding: .25rem 0; border-top: 1px solid var(--border); }
.small-task-check { flex-shrink: 0; width: 19px; height: 19px; border: 1px solid var(--border); border-radius: 6px; background: var(--bg); color: var(--accent); cursor: pointer; padding: 0; font-size: .75rem; }
.small-task-check:hover { border-color: var(--accent); }
.small-task-check:disabled, .small-tasks-link:disabled { opacity: .5; cursor: wait; }
.small-task-time { width: 43px; flex-shrink: 0; color: var(--text-3); font: .76rem var(--font-num); }
.small-task-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; background: none; border: 0; text-align: left; padding: 0; color: var(--text); font-size: .84rem; cursor: pointer; }
.small-task-parent { max-width: 25%; white-space: nowrap; text-overflow: ellipsis; overflow: hidden; color: var(--text-3); font-size: .72rem; }
.small-tasks-link, .small-tasks-more { border: 0; background: none; color: var(--accent); padding: 0; font-size: .75rem; cursor: pointer; }
.small-tasks-more { display: block; margin-top: .5rem; }
.small-tasks-empty { font-size: .8rem; color: var(--text-3); margin: .4rem 0; }
.small-tasks-completed { margin-top: .4rem; }
.small-tasks-completed summary { color: var(--text-3); font-size: .74rem; padding: .25rem 0; cursor: pointer; }
.small-tasks-completed .small-tasks-list { max-height: 128px; overflow-y: auto; }
.small-task-row.completed .small-task-title { text-decoration: line-through; color: var(--text-3); }
.small-task-row.completed .small-task-check { color: white; background: var(--accent); border-color: var(--accent); }
.small-task-error { color: var(--danger); font-size: .78rem; margin: .4rem 0 0; }
.hero {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1.5rem;
  flex-wrap: wrap;
  margin-bottom: 1.5rem;
}
.hero h1 {
  font-size: 2.1rem;
  margin: 0;
  color: var(--accent);
}
.hero-date {
  color: var(--text-2);
  margin: 0.3rem 0 0.7rem;
}
.hero-tags {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
}
.tag {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  font-size: 0.8rem;
  border-radius: 8px;
  padding: 2px 9px;
  background: var(--surface-2);
  color: var(--text-2);
}
.tag.week {
  font-family: var(--font-num);
  font-weight: 700;
  background: var(--accent-soft);
  color: var(--accent-text);
}
.tag.busy {
  font-weight: 700;
}
.quick {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.q-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.5rem 0.9rem;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  border-radius: 10px;
  cursor: pointer;
  font-size: 0.86rem;
}
.q-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}
.cols {
  display: flex;
  gap: 1.1rem;
  align-items: flex-start;
}
.main-col {
  flex: 1.6;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
}
.side-col {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
  min-width: 280px;
}
.card-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 0.7rem;
}
/* 临近截止：横向排开，越紧迫越深 */
.ddl-card {
  margin-bottom: 1.1rem;
}
.ddl-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.ddl-row {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.35rem 0.7rem;
  border-radius: 999px;
  background: var(--surface-2);
  cursor: pointer;
  border: 1px solid transparent;
  transition: transform 0.14s ease, border-color 0.14s ease;
}
.ddl-row:hover {
  transform: translateY(-1px);
  border-color: var(--border);
}
.ddl-badge {
  font-size: 0.74rem;
  font-weight: 700;
  border-radius: 999px;
  padding: 1px 7px;
  background: rgba(150, 150, 160, 0.18);
  color: var(--text-2);
}
.ddl-title {
  font-weight: 600;
}
.ddl-when {
  font-size: 0.76rem;
  color: var(--text-3);
}
.ddl-row.t-soon .ddl-badge {
  background: rgba(217, 156, 43, 0.2);
  color: #9a6b10;
}
.ddl-row.t-today .ddl-badge {
  background: rgba(207, 74, 60, 0.2);
  color: var(--accent);
}
.ddl-row.t-today {
  background: var(--accent-soft);
}
.ddl-row.t-over .ddl-badge {
  background: var(--danger);
  color: #fff;
}
.ddl-row.t-over .ddl-when {
  color: var(--danger);
  font-weight: 600;
}
/* 重要提醒：金色星标 */
.ddl-row.star-row {
  border-color: rgba(217, 156, 43, 0.35);
}
.ddl-badge.star-badge {
  background: rgba(217, 156, 43, 0.2);
  color: #9a6b10;
}
.card-head h3 {
  font-size: 1.02rem;
}
.card-sub {
  font-size: 0.76rem;
  color: var(--text-3);
}
.bar {
  height: 10px;
  border-radius: 6px;
  background: var(--surface-2);
  overflow: hidden;
}
.bar-fill {
  height: 100%;
  background: var(--accent);
  border-radius: 6px;
  transition: width 0.4s ease;
}
.bar-meta {
  display: flex;
  justify-content: space-between;
  font-size: 0.78rem;
  color: var(--text-2);
  margin-top: 0.35rem;
  font-family: var(--font-num);
  font-weight: 600;
}
.exam-line {
  margin-top: 0.7rem;
  font-size: 0.86rem;
  color: var(--text-2);
}
.exam-line b {
  font-family: var(--font-num);
  font-size: 1.15rem;
  color: var(--accent);
}
.growth {
  margin-top: 0.5rem;
  font-family: var(--font-num);
  font-weight: 700;
  color: var(--accent);
}
.up-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.84rem;
  padding: 0.22rem 0;
  border-bottom: 1px dashed var(--border);
}
.week {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 0.3rem;
}
.wd {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  padding: 0.4rem 0 0.35rem;
  border: 2px solid transparent;
  border-radius: 10px;
  cursor: pointer;
  font-family: inherit;
  transition: transform 0.15s;
}
.wd:hover {
  transform: translateY(-2px);
}
.wd.today {
  border-color: var(--accent);
}
.wd-label {
  font-size: 0.7rem;
  opacity: 0.85;
}
.wd-num {
  font-family: var(--font-num);
  font-weight: 700;
  font-size: 1.02rem;
  line-height: 1.1;
}
.wd-tier {
  font-size: 0.6rem;
  opacity: 0.9;
  white-space: nowrap;
  transform: scale(0.92);
}
.up-row:last-child {
  border-bottom: none;
}
.up-date {
  font-family: var(--font-num);
  font-weight: 700;
  color: var(--text-3);
}
.up-title {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.up-time {
  font-family: var(--font-num);
  color: var(--text-3);
}
.none {
  color: var(--text-3);
  font-size: 0.86rem;
}
.recent {
  margin-top: 1.1rem;
}
.jr-empty {
  padding: 0.5rem;
  border-radius: 9px;
  color: var(--text-3);
  font-size: 0.88rem;
  cursor: pointer;
}
.jr-empty:hover {
  background: var(--surface-2);
  color: var(--accent);
}
.jr {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.42rem 0.5rem;
  border-radius: 9px;
  cursor: pointer;
  font-size: 0.86rem;
}
.jr:hover {
  background: var(--surface-2);
}
.jr-date {
  font-family: var(--font-num);
  font-weight: 700;
  color: var(--text-3);
  min-width: 3.1rem;
}
.jr-icons {
  display: inline-flex;
  gap: 0.2rem;
  color: var(--text-3);
}
.jr-text {
  flex: 1;
  color: var(--text-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.jr-flag {
  font-size: 0.7rem;
  color: var(--accent);
  border: 1px solid var(--accent);
  border-radius: 6px;
  padding: 0 5px;
}
</style>
