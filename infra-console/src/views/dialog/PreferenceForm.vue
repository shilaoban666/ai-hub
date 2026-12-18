<script setup lang="ts">
/**
 * 聊天设置的表单：同一份配置（/robot/preference）按 part 分两页显示——
 * attrs 聊天属性设置（人设、欢迎语与推荐问题、未命中处理、钉钉卡片、生效范围）；
 * language 聊天言语偏好（语气、长度、引用 / Markdown / 流式、敏感词与拒答话题）。
 * 保存时提交整份配置；右侧钉钉预览两页都显示。
 */
import { computed, inject, onMounted, ref } from 'vue'
import { message } from 'ant-design-vue'
import { HolderOutlined, DeleteOutlined, PlusOutlined, ImportOutlined, RobotOutlined, QuestionCircleOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import dayjs, { type Dayjs } from 'dayjs'
import { robotApi } from '@/api/robot'
import type { PreferenceConfig } from '@/types/models'
import FooterToolbar from '@/components/FooterToolbar.vue'
import DeptTreeSelect from '@/components/DeptTreeSelect.vue'
import UserSelect from '@/components/UserSelect.vue'
import { useDirtyGuard } from '@/composables/useDirtyGuard'
import { usePermission } from '@/composables/usePermission'
import { useOrgStore } from '@/stores/org'
import { renderMarkdown } from '@/utils/markdown'

defineOptions({ name: 'PreferenceForm' })
const props = defineProps<{ part: 'attrs' | 'language' }>()
const attrs = computed(() => props.part === 'attrs')
const { t } = useI18n()
const { has } = usePermission()
const canEdit = computed(() => has('dialog:edit'))
const org = useOrgStore()
const refreshOverview = inject<() => void>('refreshRobotOverview', () => undefined)

const pref = ref<PreferenceConfig | null>(null)
const snapshot = ref('')
const saving = ref(false)
const { dirty } = useDirtyGuard(pref, snapshot)
onMounted(async () => {
  const p = await robotApi.preference()
  p.card = { templateId: '', contentKey: 'content', feedback: true, suggestions: true, ratingPush: false, ...(p.card ?? {}) }
  pref.value = p
  snapshot.value = JSON.stringify(p)
  org.ensure()
})

const VARS = ['{机器人名称}', '{员工姓名}', '{部门}', '{职位}', '{当前日期}']
const promptRef = ref<any>()
function insertVar(v: string) {
  if (!pref.value) return
  const el: HTMLTextAreaElement | undefined = promptRef.value?.$el?.querySelector?.('textarea') ?? promptRef.value?.resizableTextArea?.textArea
  const text = pref.value.persona.systemPrompt
  const pos = el?.selectionStart ?? text.length
  pref.value.persona.systemPrompt = text.slice(0, pos) + v + text.slice(el?.selectionEnd ?? pos)
}

// 推荐问题：最多 6 条，拖拽排序
const newQuestion = ref('')
function addQuestion() {
  const q = newQuestion.value.trim()
  if (!q || !pref.value) return
  if (pref.value.welcome.questions.length >= 6) {
    message.warning(t('robot.pref.maxQuestions'))
    return
  }
  pref.value.welcome.questions.push(q)
  newQuestion.value = ''
}
const dragIdx = ref<number | null>(null)
function onDrop(to: number) {
  if (dragIdx.value == null || !pref.value) return
  const list = pref.value.welcome.questions
  const [q] = list.splice(dragIdx.value, 1)
  list.splice(to, 0, q)
  dragIdx.value = null
}

// 敏感词批量导入
const importOpen = ref(false)
const importText = ref('')
function doImport() {
  if (!pref.value) return
  const words = importText.value.split(/[\n,，;；\s]+/).map((w) => w.trim()).filter(Boolean)
  const set = new Set([...pref.value.safety.sensitiveWords, ...words])
  const added = set.size - pref.value.safety.sensitiveWords.length
  pref.value.safety.sensitiveWords = [...set]
  importOpen.value = false
  importText.value = ''
  message.success(t('robot.pref.imported', { n: added }))
}

const activeHours = computed<[Dayjs, Dayjs] | undefined>({
  get: () => (pref.value?.scope.activeHours ? (pref.value.scope.activeHours.map((h) => dayjs(h, 'HH:mm')) as [Dayjs, Dayjs]) : undefined),
  set: (v) => {
    if (pref.value) pref.value.scope.activeHours = v ? [v[0].format('HH:mm'), v[1].format('HH:mm')] : null
  },
})

// 钉钉消息预览
const sample = computed(() => {
  const p = pref.value
  if (!p) return ''
  const base = '年假申请流程：\n\n1. 钉钉 → **工作台** → **假勤**\n2. 选择「年假」并填写日期\n3. 主管审批通过即可'
  const byTone = { formal: '您好，', friendly: '你好呀～', concise: '' }[p.style.tone]
  let body = byTone + (p.style.length === 'short' ? '钉钉「假勤」中提交年假申请，主管审批即可。' : base)
  if (p.style.length === 'long') body += '\n\n> 入职满 1 年享 5 天年假，当年未休可顺延至次年 3 月 31 日。'
  if (p.style.cite) body += '\n\n引用文档：\n1、《员工手册》 · 目录：人事制度 · 版本：2026版 · 更新：2026-09-01'
  return p.style.markdown ? renderMarkdown(body) : renderMarkdown(body.replace(/[*>#]/g, ''))
})
const welcomeHtml = computed(() => renderMarkdown(pref.value?.welcome.text ?? ''))

async function save() {
  if (!pref.value) return
  saving.value = true
  try {
    const res = await robotApi.savePreference(pref.value)
    pref.value = res
    snapshot.value = JSON.stringify(res)
    message.success(t('common.saved'))
    refreshOverview()
  } finally {
    saving.value = false
  }
}
function reset() {
  pref.value = JSON.parse(snapshot.value)
}
</script>

<template>
  <div class="pref-page" :data-test="attrs ? 'robot-preference' : 'robot-language'">
    <a-skeleton v-if="!pref" active :paragraph="{ rows: 12 }" class="card" />
    <div v-else class="layout">
      <a-form layout="vertical" class="form" :disabled="!canEdit">
        <section v-if="attrs" class="card">
          <h3 class="card-title">{{ $t('robot.pref.persona') }}</h3>
          <a-form-item :label="$t('robot.pref.botName')">
            <a-input v-model:value="pref.persona.name" :maxlength="20" show-count data-test="pref-name" />
          </a-form-item>
          <a-form-item :label="$t('robot.pref.systemPrompt')">
            <div class="vars">
              <span class="text-3">{{ $t('robot.pref.insertVar') }}</span>
              <a-tag v-for="v in VARS" :key="v" class="var" @click="canEdit && insertVar(v)">{{ v }}</a-tag>
            </div>
            <a-textarea ref="promptRef" v-model:value="pref.persona.systemPrompt" :auto-size="{ minRows: 6, maxRows: 14 }" class="prompt mono" data-test="pref-prompt" />
          </a-form-item>
        </section>

        <section v-if="!attrs" class="card">
          <h3 class="card-title">{{ $t('robot.pref.style') }}</h3>
          <a-form-item :label="$t('robot.pref.tone')">
            <a-radio-group v-model:value="pref.style.tone" button-style="solid" data-test="pref-tone">
              <a-radio-button value="formal">{{ $t('robot.pref.tones.formal') }}</a-radio-button>
              <a-radio-button value="friendly">{{ $t('robot.pref.tones.friendly') }}</a-radio-button>
              <a-radio-button value="concise">{{ $t('robot.pref.tones.concise') }}</a-radio-button>
            </a-radio-group>
          </a-form-item>
          <a-form-item :label="$t('robot.pref.length')">
            <a-radio-group v-model:value="pref.style.length">
              <a-radio value="short">{{ $t('robot.pref.lengths.short') }}</a-radio>
              <a-radio value="medium">{{ $t('robot.pref.lengths.medium') }}</a-radio>
              <a-radio value="long">{{ $t('robot.pref.lengths.long') }}</a-radio>
            </a-radio-group>
          </a-form-item>
          <div class="switches">
            <label>
              <a-switch :checked="pref.style.lengthAdaptive !== false" size="small" data-test="pref-length-adaptive" @change="(v: any) => (pref!.style.lengthAdaptive = !!v)" />
              {{ $t('robot.pref.lengthAdaptive') }}
              <a-tooltip :title="$t('robot.pref.lengthAdaptiveHint')"><QuestionCircleOutlined class="text-3" /></a-tooltip>
            </label>
            <label>
              <a-switch :checked="pref.style.expression !== false" size="small" data-test="pref-expression" @change="(v: any) => (pref!.style.expression = !!v)" />
              {{ $t('robot.pref.expression') }}
              <a-tooltip :title="$t('robot.pref.expressionHint')"><QuestionCircleOutlined class="text-3" /></a-tooltip>
            </label>
          </div>
          <template v-if="pref.style.expression !== false">
            <a-form-item :label="$t('robot.pref.voice')">
              <a-textarea v-model:value="pref.style.voice" :auto-size="{ minRows: 2, maxRows: 8 }" :maxlength="600" :placeholder="$t('robot.pref.voicePh')" data-test="pref-voice" />
            </a-form-item>
            <a-form-item :label="$t('robot.pref.bannedPhrases')">
              <a-select v-model:value="pref.style.bannedPhrases" mode="tags" :open="false" :placeholder="$t('robot.pref.bannedPhrasesPh')" data-test="pref-banned" />
            </a-form-item>
          </template>
          <div class="switches">
            <label><a-switch v-model:checked="pref.style.cite" size="small" /> {{ $t('robot.pref.cite') }}</label>
            <label><a-switch v-model:checked="pref.style.markdown" size="small" /> {{ $t('robot.pref.markdown') }}</label>
            <label>
              <a-switch v-model:checked="pref.style.stream" size="small" data-test="pref-stream" /> {{ $t('robot.pref.stream') }}
              <a-tooltip :title="$t('robot.pref.streamHint')"><QuestionCircleOutlined class="text-3" /></a-tooltip>
            </label>
          </div>
        </section>

        <section v-if="attrs" class="card">
          <h3 class="card-title">{{ $t('robot.pref.welcome') }}</h3>
          <a-form-item :label="$t('robot.pref.welcomeText')">
            <a-textarea v-model:value="pref.welcome.text" :auto-size="{ minRows: 2, maxRows: 4 }" :maxlength="200" show-count />
          </a-form-item>
          <a-form-item :label="$t('robot.pref.questions', { n: pref.welcome.questions.length })">
            <TransitionGroup name="list" tag="ul" class="q-list">
              <li
                v-for="(q, i) in pref.welcome.questions"
                :key="q"
                :draggable="canEdit"
                data-test="pref-question"
                @dragstart="dragIdx = i"
                @dragover.prevent
                @drop.prevent="onDrop(i)"
              >
                <HolderOutlined class="handle" />
                <span class="q">{{ q }}</span>
                <a-button v-if="canEdit" type="text" size="small" danger @click="pref.welcome.questions.splice(i, 1)"><DeleteOutlined /></a-button>
              </li>
            </TransitionGroup>
            <div v-if="canEdit" class="add-q">
              <a-input v-model:value="newQuestion" :placeholder="$t('robot.pref.addQuestionPh')" :maxlength="40" data-test="pref-new-question" @press-enter="addQuestion" />
              <a-button :disabled="pref.welcome.questions.length >= 6" data-test="pref-add-question" @click="addQuestion"><PlusOutlined /></a-button>
            </div>
          </a-form-item>
        </section>

        <section v-if="attrs" class="card">
          <h3 class="card-title">{{ $t('robot.pref.fallback') }}</h3>
          <a-form-item :label="$t('robot.pref.fallbackText')">
            <a-textarea v-model:value="pref.fallback.text" :auto-size="{ minRows: 2, maxRows: 4 }" />
          </a-form-item>
          <a-form-item>
            <label class="flex"><a-switch v-model:checked="pref.fallback.transfer" size="small" /> {{ $t('robot.pref.transfer') }}</label>
          </a-form-item>
          <a-form-item v-if="pref.fallback.transfer" :label="$t('robot.pref.contacts')">
            <UserSelect v-model="pref.fallback.contactUserIds" />
          </a-form-item>
        </section>

        <section v-if="attrs && pref.card" class="card" data-test="pref-card">
          <h3 class="card-title">{{ $t('robot.pref.card') }}</h3>
          <a-form-item :label="$t('robot.pref.templateId')" :extra="$t('robot.pref.templateHint')">
            <a-input v-model:value="pref.card.templateId" :placeholder="$t('robot.pref.templateIdPh')" class="mono" allow-clear data-test="pref-template" />
          </a-form-item>
          <a-form-item v-if="pref.card.templateId" :label="$t('robot.pref.contentKey')" :extra="$t('robot.pref.contentKeyHint')">
            <a-input v-model:value="pref.card.contentKey" placeholder="content" class="mono" data-test="pref-content-key" />
          </a-form-item>
          <div class="switches col">
            <label><a-switch v-model:checked="pref.card.feedback" size="small" /> {{ $t('robot.pref.feedback') }}</label>
            <label><a-switch v-model:checked="pref.card.suggestions" size="small" /> {{ $t('robot.pref.suggestions') }}</label>
            <label><a-switch v-model:checked="pref.card.ratingPush" size="small" data-test="pref-rating-push" /> {{ $t('robot.pref.ratingPush') }}</label>
          </div>
        </section>

        <section v-if="!attrs" class="card">
          <h3 class="card-title">{{ $t('robot.pref.safety') }}</h3>
          <a-form-item :label="$t('robot.pref.sensitive')">
            <div class="flex" style="align-items: flex-start">
              <a-select v-model:value="pref.safety.sensitiveWords" mode="tags" :token-separators="[',', '，']" style="flex: 1" data-test="pref-sensitive" />
              <a-button v-if="canEdit" @click="importOpen = true"><ImportOutlined /> {{ $t('robot.pref.batchImport') }}</a-button>
            </div>
          </a-form-item>
          <a-form-item :label="$t('robot.pref.refuse')">
            <a-select v-model:value="pref.safety.refuseTopics" mode="tags" />
          </a-form-item>
          <a-form-item :label="$t('robot.pref.contextRounds')">
            <a-input-number v-model:value="pref.safety.contextRounds" :min="0" :max="20" />
          </a-form-item>
        </section>

        <section v-if="attrs" class="card">
          <h3 class="card-title">{{ $t('robot.pref.scope') }}</h3>
          <a-form-item :label="$t('robot.pref.depts')">
            <DeptTreeSelect v-model="pref.scope.deptIds" />
          </a-form-item>
          <a-form-item :label="$t('robot.pref.groups')">
            <a-select v-model:value="pref.scope.groupIds" mode="multiple" :options="org.groups.map((g) => ({ label: g.name, value: g.id }))" />
          </a-form-item>
          <a-form-item :label="$t('robot.pref.activeHours')" :extra="$t('robot.pref.activeHoursExtra')">
            <a-time-range-picker v-model:value="activeHours" format="HH:mm" allow-clear />
          </a-form-item>
        </section>
      </a-form>

      <aside class="preview-wrap">
        <div class="preview card" data-test="ding-preview">
          <div class="pv-head">
            <span class="pv-avatar"><RobotOutlined /></span>
            <div>
              <div class="pv-name">{{ pref.persona.name || '-' }}</div>
              <div class="text-3 small">{{ $t('robot.pref.previewTitle') }}</div>
            </div>
          </div>
          <div class="pv-body">
            <div class="pv-msg bot">
              <div class="md" v-html="welcomeHtml" />
              <div v-if="pref.welcome.questions.length" class="pv-qs">
                <span v-for="q in pref.welcome.questions" :key="q" class="pv-q">{{ q }}</span>
              </div>
            </div>
            <div class="pv-msg me">年假怎么申请？</div>
            <Transition name="fade" mode="out-in">
              <div :key="sample" class="pv-msg bot md" v-html="sample" />
            </Transition>
          </div>
        </div>
      </aside>
    </div>

    <a-modal v-model:open="importOpen" :title="$t('robot.pref.batchImport')" @ok="doImport">
      <p class="text-3">{{ $t('robot.pref.importTip') }}</p>
      <a-textarea v-model:value="importText" :rows="8" data-test="pref-import-text" />
    </a-modal>
    <FooterToolbar :visible="dirty && canEdit" :saving="saving" @save="save" @reset="reset" />
  </div>
</template>

<style scoped lang="less">
.pref-page {
  padding-bottom: 72px;
}
.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 360px;
  gap: var(--space-4);
  align-items: start;
}
@media (max-width: 1200px) {
  .layout {
    grid-template-columns: 1fr;
  }
}
.form .card + .card {
  margin-top: var(--space-4);
}
.vars {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
  font-size: 12px;
}
.var {
  cursor: pointer;
}
.prompt {
  font-size: 13px;
  background: var(--color-bg-sunken);
}
.switches {
  display: flex;
  gap: var(--space-6);
  &.col {
    flex-direction: column;
    gap: var(--space-2);
  }
  label {
    display: flex;
    align-items: center;
    gap: 6px;
  }
}
.q-list {
  list-style: none;
  padding: 0;
  margin: 0 0 var(--space-2);
  li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: 6px 8px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    margin-bottom: 6px;
    background: var(--color-bg-card);
  }
}
.handle {
  cursor: grab;
  color: var(--color-text-3);
}
.q {
  flex: 1;
}
.add-q {
  display: flex;
  gap: var(--space-2);
}
.preview-wrap {
  position: sticky;
  top: 0;
}
.preview {
  padding: 0;
  overflow: hidden;
}
.pv-head {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 12px 16px;
  border-bottom: 1px solid var(--color-border);
}
.pv-avatar {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: var(--color-primary);
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
}
.pv-name {
  font-weight: 600;
}
.small {
  font-size: 12px;
}
.pv-body {
  background: var(--color-bg-sunken);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 420px;
}
.pv-msg {
  max-width: 88%;
  padding: 10px 12px;
  border-radius: 2px 12px 12px 12px;
  background: var(--color-bubble-bot);
  border: 1px solid var(--color-border-light);
  font-size: 13px;
  &.me {
    align-self: flex-end;
    background: var(--color-bubble-self);
    color: #fff;
    border-radius: 12px 2px 12px 12px;
    border: none;
  }
}
.pv-qs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.pv-q {
  font-size: 12px;
  padding: 2px 10px;
  border-radius: 12px;
  border: 1px solid var(--color-primary);
  color: var(--color-primary);
}
.md {
  :deep(p) {
    margin: 0 0 6px;
  }
  :deep(p:last-child) {
    margin: 0;
  }
  :deep(ol) {
    padding-left: 18px;
    margin: 4px 0;
  }
  :deep(blockquote) {
    margin: 6px 0;
    padding-left: 8px;
    border-left: 3px solid var(--color-primary);
    color: var(--color-text-2);
  }
}
</style>
