<script setup lang="ts">
import { ref } from 'vue'
import type { TaskAttachment } from '../../../shared/types'
import { dataApi } from '../services/data'

const props = defineProps<{ modelValue: TaskAttachment[] }>()
const emit = defineEmits<{ 'update:modelValue': [value: TaskAttachment[]]; busy: [value: boolean] }>()
const busy = ref(false)
const error = ref('')
async function add(): Promise<void> {
  if (busy.value) return
  busy.value = true
  emit('busy', true)
  error.value = ''
  try {
    const result = await dataApi.attachFile()
    if (!result.canceled && result.file) {
      emit('update:modelValue', [...props.modelValue, { name: result.name || result.file, file: result.file }])
    }
  } catch (e) { error.value = e instanceof Error ? e.message : '添加附件失败' }
  finally { busy.value = false; emit('busy', false) }
}
async function open(file: string): Promise<void> {
  error.value = ''
  try {
    if (!(await dataApi.openAttachment(file))) throw new Error('无法打开附件，请检查文件是否仍在数据目录中。')
  } catch (e) { error.value = e instanceof Error ? e.message : '打开附件失败' }
}
</script>

<template>
  <section class="task-attachments">
    <div class="attachment-head"><strong>附件</strong><button type="button" :disabled="busy" @click="add">{{ busy ? '正在添加…' : '＋ 添加文件' }}</button></div>
    <div v-for="(a, index) in modelValue" :key="a.file" class="attachment-row">
      <button class="attachment-name" type="button" @click="open(a.file)">{{ a.name }}</button>
      <button type="button" :aria-label="`移除附件关联：${a.name}`" @click="emit('update:modelValue', modelValue.filter((_, i) => i !== index))">移除</button>
    </div>
    <small>保存任务后生效。移除只解除关联，原文件与磁盘附件都会保留。</small>
    <p v-if="error" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
.task-attachments { padding: .8rem; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
.attachment-head, .attachment-row { display: flex; align-items: center; gap: .7rem; justify-content: space-between; margin-bottom: .45rem; }
strong { font-size: .84rem; }
button { border: 1px solid var(--border); border-radius: 8px; padding: .3rem .6rem; background: var(--bg); color: var(--text-2); cursor: pointer; }
.attachment-name { color: var(--accent); text-align: left; overflow-wrap: anywhere; }
small { color: var(--text-3); font-size: .72rem; }
p { color: var(--danger); }
</style>
