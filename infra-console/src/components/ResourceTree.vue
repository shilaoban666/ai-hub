<script setup lang="ts">
/**
 * 资源树（参考 Argo CD）：根节点是圆形图标，子资源是白色卡片，从左到右按父子关系排列，父节点居中对齐到自己的子节点。
 * 卡片：左边图标 + 名称，左下健康 / 同步状态，右下标签（最右是资源类型），右上 ⋮ 看详情。
 * 连线是带箭头的灰色虚线；标了 hidden 的资源默认收起成「显示 N 个隐藏资源」，点击展开。
 * 卡片用 HTML（方便放图标和弹出层），连线用一层 SVG；宽度超出时横向滚动。
 */
import { computed, reactive, useId } from 'vue'
import {
  CheckCircleFilled,
  ExclamationCircleFilled,
  FilterFilled,
  HeartFilled,
  MoreOutlined,
  PauseCircleFilled,
  QuestionCircleFilled,
  SyncOutlined,
  WarningFilled,
} from '@ant-design/icons-vue'
import type { Component } from 'vue'
import { useI18n } from 'vue-i18n'
import type { TreeHealth, TreeNode, TreeSync, TreeTag } from '@/types/tree'

const props = withDefaults(
  defineProps<{
    nodes: TreeNode[]
    label?: string
    /** 最大高度（px），超出时在框内滚动；不传则按内容撑开 */
    maxHeight?: number
  }>(),
  { label: '', maxHeight: undefined },
)
const { t } = useI18n()

const CARD_W = 248
const CARD_H = 56
const COL_GAP = 88
const ROW_GAP = 14
/** 四周留白；左边要放下根节点圆形图标（向左探出 30px） */
const PAD = 40

const HEALTH: Record<TreeHealth, { icon: Component; cls: string; spin?: boolean }> = {
  healthy: { icon: HeartFilled, cls: 'ok' },
  progressing: { icon: SyncOutlined, cls: 'info', spin: true },
  degraded: { icon: WarningFilled, cls: 'bad' },
  suspended: { icon: PauseCircleFilled, cls: 'muted' },
  missing: { icon: ExclamationCircleFilled, cls: 'warn' },
  unknown: { icon: QuestionCircleFilled, cls: 'muted' },
}
const SYNC: Record<TreeSync, { icon: Component; cls: string }> = {
  synced: { icon: CheckCircleFilled, cls: 'ok' },
  outOfSync: { icon: ExclamationCircleFilled, cls: 'warn' },
}

/** 展开了隐藏资源的父节点 */
const expanded = reactive(new Set<string>())
const uid = useId()

interface Placed {
  node: TreeNode
  /** 「显示隐藏资源」占位卡片，对应的父节点 id */
  filterOf?: string
  hiddenCount?: number
  x: number
  y: number
  depth: number
}

const layout = computed(() => {
  const ids = new Set(props.nodes.map((n) => n.id))
  const children = new Map<string, TreeNode[]>()
  const roots: TreeNode[] = []
  for (const n of props.nodes) {
    if (n.parent && ids.has(n.parent)) {
      const list = children.get(n.parent) ?? []
      list.push(n)
      children.set(n.parent, list)
    } else roots.push(n)
  }

  const placed: Placed[] = []
  let cursor = PAD
  let maxDepth = 0
  /** 先排子节点（叶子依次往下），父节点放在子节点的中间；返回卡片顶部 y */
  const place = (node: TreeNode, depth: number, filterOf?: string, hiddenCount?: number): number => {
    maxDepth = Math.max(maxDepth, depth)
    const all = filterOf ? [] : (children.get(node.id) ?? [])
    const hidden = all.filter((c) => c.hidden)
    const showHidden = expanded.has(node.id)
    const kids = all.filter((c) => !c.hidden || showHidden)
    const ys = kids.map((c) => place(c, depth + 1))
    if (hidden.length) {
      const filterNode: TreeNode = { id: `__hidden:${node.id}`, title: '', icon: FilterFilled, kind: '' }
      ys.push(place(filterNode, depth + 1, node.id, hidden.length))
    }
    let y: number
    if (ys.length) y = (Math.min(...ys) + Math.max(...ys)) / 2
    else {
      y = cursor
      cursor += CARD_H + ROW_GAP
    }
    placed.push({ node, filterOf, hiddenCount, x: PAD + depth * (CARD_W + COL_GAP), y, depth })
    return y
  }
  roots.forEach((r, i) => {
    if (i) cursor += ROW_GAP * 2 // 多棵树之间多留一点
    place(r, 0)
  })

  const pos = new Map(placed.map((p) => [p.node.id, p]))
  const edges = placed.flatMap((p) => {
    const parentId = p.filterOf ?? p.node.parent
    const parent = parentId ? pos.get(parentId) : undefined
    if (!parent) return []
    return [{ key: `${parent.node.id}>${p.node.id}`, x1: parent.x + CARD_W, y1: parent.y + CARD_H / 2, x2: p.x - 4, y2: p.y + CARD_H / 2 }]
  })
  return {
    placed,
    edges,
    width: PAD * 2 + (maxDepth + 1) * CARD_W + maxDepth * COL_GAP,
    height: Math.max(cursor - ROW_GAP + PAD, CARD_H + PAD * 2),
  }
})

function toggle(parent: string) {
  if (expanded.has(parent)) expanded.delete(parent)
  else expanded.add(parent)
}
const tagText = (tag: TreeTag) => (typeof tag === 'string' ? tag : tag.text)
const tagTone = (tag: TreeTag) => (typeof tag === 'string' ? '' : (tag.tone ?? ''))
const healthText = (h: TreeHealth) => t(`tree.health.${h}`)
</script>

<template>
  <div class="tree-wrap" :aria-label="label" :style="maxHeight ? { maxHeight: `${maxHeight}px` } : undefined">
    <div class="tree" :style="{ width: `${layout.width}px`, height: `${layout.height}px` }">
      <svg class="edges" :width="layout.width" :height="layout.height" aria-hidden="true">
        <defs>
          <marker :id="`${uid}-arrow`" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0,1 L9,5 L0,9" class="arrow" />
          </marker>
        </defs>
        <line v-for="e in layout.edges" :key="e.key" :x1="e.x1" :y1="e.y1" :x2="e.x2" :y2="e.y2" :marker-end="`url(#${uid}-arrow)`" />
      </svg>

      <template v-for="p in layout.placed" :key="p.node.id">
        <!-- 收起的隐藏资源 -->
        <button
          v-if="p.filterOf"
          type="button"
          class="card filter"
          :style="{ left: `${p.x}px`, top: `${p.y}px` }"
          data-test="tree-hidden"
          @click="toggle(p.filterOf)"
        >
          <FilterFilled class="icon" />
          <span class="title link">{{ $t('tree.showHidden', { n: p.hiddenCount }) }}</span>
        </button>

        <div v-else class="card" :class="{ root: !p.node.parent }" :style="{ left: `${p.x}px`, top: `${p.y}px` }" :data-test="p.node.testId">
          <span v-if="!p.node.parent" class="root-icon"><component :is="p.node.icon" /></span>
          <component :is="p.node.icon" v-else class="icon" />
          <div class="body">
            <div class="head">
              <a-tooltip :title="p.node.title" placement="topLeft">
                <span class="title">{{ p.node.title }}</span>
              </a-tooltip>
              <a-popover v-if="p.node.details?.length" trigger="click" placement="rightTop">
                <template #content>
                  <dl class="details">
                    <template v-for="d in p.node.details" :key="d.label">
                      <dt>{{ d.label }}</dt>
                      <dd>{{ d.value }}</dd>
                    </template>
                  </dl>
                </template>
                <button type="button" class="more" :aria-label="$t('common.detail')"><MoreOutlined /></button>
              </a-popover>
            </div>
            <div class="foot">
              <span class="status">
                <a-tooltip v-if="p.node.health" :title="healthText(p.node.health)">
                  <component :is="HEALTH[p.node.health].icon" :class="HEALTH[p.node.health].cls" :spin="HEALTH[p.node.health].spin" />
                </a-tooltip>
                <a-tooltip v-if="p.node.sync" :title="$t(`tree.sync.${p.node.sync}`)">
                  <component :is="SYNC[p.node.sync].icon" :class="SYNC[p.node.sync].cls" />
                </a-tooltip>
              </span>
              <span class="tags">
                <span v-for="(tag, i) in p.node.tags ?? []" :key="i" class="tag" :class="tagTone(tag)">{{ tagText(tag) }}</span>
                <span v-if="p.node.kind" class="tag kind">{{ p.node.kind }}</span>
              </span>
            </div>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped lang="less">
.tree-wrap {
  overflow: auto;
  border-radius: var(--radius-md);
  background: #dee6eb;
}
.tree {
  position: relative;
  margin: 0 auto;
}
.edges {
  position: absolute;
  inset: 0;
  line {
    stroke: #8fa4b1;
    stroke-width: 1.2;
    stroke-dasharray: 4 3;
  }
  .arrow {
    fill: none;
    stroke: #8fa4b1;
    stroke-width: 1.4;
  }
}
.card {
  position: absolute;
  width: 248px;
  height: 56px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 4px 6px 12px;
  border: 0;
  border-radius: 4px;
  background: var(--color-bg-card);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
  text-align: left;
  font: inherit;
  color: var(--color-text-1);
  &.root {
    padding-left: 40px;
  }
  &.filter {
    cursor: pointer;
    &:hover .link {
      text-decoration: underline;
    }
  }
}
.icon {
  flex: none;
  font-size: 26px;
  color: #8fa4b1;
}
.root-icon {
  position: absolute;
  left: -30px;
  top: 50%;
  width: 60px;
  height: 60px;
  margin-top: -30px;
  border-radius: 50%;
  border: 3px solid var(--color-bg-card);
  background: #8fa4b1;
  color: #fff;
  font-size: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
}
.body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  height: 100%;
}
.head {
  display: flex;
  align-items: center;
  gap: 4px;
}
.title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  &.link {
    color: #0dadea;
  }
}
.more {
  flex: none;
  border: 0;
  background: none;
  padding: 0 4px;
  cursor: pointer;
  color: #0dadea;
  font-size: 16px;
  line-height: 1;
}
.foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding-right: 6px;
}
.status {
  display: inline-flex;
  gap: 3px;
  font-size: 12px;
}
.ok {
  color: #18be94;
}
.info {
  color: #0dadea;
}
.warn {
  color: #f4c030;
}
.bad {
  color: #e96d76;
}
.muted {
  color: #8fa4b1;
}
.tags {
  display: inline-flex;
  gap: 3px;
  min-width: 0;
  overflow: hidden;
}
.tag {
  flex: none;
  max-width: 110px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 0 5px;
  border: 1px solid #8fa4b1;
  border-radius: 3px;
  background: #e8edf0;
  color: #495763;
  font-size: 10px;
  line-height: 15px;
  &.success {
    border-color: #18be94;
    color: #0f8a6a;
    background: #e6f8f2;
  }
  &.warning {
    border-color: #f4c030;
    color: #9a7400;
    background: #fdf6e0;
  }
  &.danger {
    border-color: #e96d76;
    color: #c0313d;
    background: #fdecee;
  }
  &.primary {
    border-color: #0dadea;
    color: #0a7fae;
    background: #e3f5fc;
  }
}
.details {
  display: grid;
  grid-template-columns: auto auto;
  gap: 4px 12px;
  margin: 0;
  max-width: 320px;
  font-size: 12px;
  dt {
    color: var(--color-text-3);
  }
  dd {
    margin: 0;
    word-break: break-all;
  }
}
/* 暗色模式：底色、标签跟随主题（选择器最后一段仍带 scoped 属性，不影响别的组件） */
[data-theme='dark'] .tree-wrap {
  background: var(--color-bg-sunken);
}
[data-theme='dark'] .tag:not(.success):not(.warning):not(.danger):not(.primary) {
  background: transparent;
  color: var(--color-text-2);
}
</style>
