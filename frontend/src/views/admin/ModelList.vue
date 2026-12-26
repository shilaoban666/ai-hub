<template>
  <div class="model-list">
    <div class="header">
      <div>
        <h2>模型管理</h2>
        <p class="header-subtitle">统一管理平台共享模型与个人专用模型，保存前可先「测试连接」验证模型名与地址。</p>
      </div>
      <div class="header-actions">
        <el-input
          v-if="activeScope === 'user'"
          v-model="searchKeyword"
          placeholder="搜索名称、服务商或备注"
          clearable
          @input="handleSearch"
          style="width: 240px;"
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
        </el-input>
        <el-button
          type="primary"
          :disabled="prerequisites && !prerequisites.credential_key_ready"
          @click="activeScope === 'platform' ? handleCreatePlatform() : handleCreate()"
        >
          <el-icon><Plus /></el-icon>
          {{ activeScope === 'platform' ? '添加平台模型' : '添加个人模型' }}
        </el-button>
      </div>
    </div>

    <el-alert
      v-if="prerequisites && !prerequisites.credential_key_ready"
      :title="prerequisites.credential_key_message"
      type="error"
      :closable="false"
      show-icon
      style="margin-bottom: 16px;"
    />

    <el-tabs v-if="isSuperuser" v-model="activeScope" class="model-tabs">
      <el-tab-pane label="平台模型（全员与默认助手可用）" name="platform" />
      <el-tab-pane label="我的模型（个人专用）" name="user" />
    </el-tabs>

    <template v-if="activeScope === 'platform' && isSuperuser">
      <el-table :data="platformModels" v-loading="platformLoading" stripe>
        <el-table-column label="模型名称" min-width="180">
          <template #default="{ row }">{{ row.name?.trim() || '无' }}</template>
        </el-table-column>
        <el-table-column label="服务商" width="130">
          <template #default="{ row }"><el-tag size="small" type="primary">{{ row.provider?.trim() || '无' }}</el-tag></template>
        </el-table-column>
        <el-table-column label="API 协议" width="170">
          <template #default="{ row }"><el-tag size="small" type="info">{{ getModelProtocolLabel(row.api_protocol, true) }}</el-tag></template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag size="small" :type="row.is_enabled ? 'success' : 'info'">{{ row.is_enabled ? '已启用' : '已停用' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="API Base URL" min-width="240" show-overflow-tooltip>
          <template #default="{ row }">{{ row.api_proxy_url?.trim() || '无' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="150" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" :icon="Edit" link size="small" @click.stop="handleEditPlatform(row)">编辑</el-button>
            <el-button type="danger" :icon="Delete" link size="small" @click.stop="handleDeletePlatform(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-empty v-if="!platformLoading && platformModels.length === 0" description="还没有平台模型：先连接 DeepSeek、Anthropic 等模型并测试连通性，随后即可设为默认助手模型">
        <el-button type="primary" :disabled="prerequisites && !prerequisites.credential_key_ready" @click="handleCreatePlatform">
          添加第一个平台模型
        </el-button>
      </el-empty>
    </template>

    <template v-else>
    <el-table
      :data="models"
      v-loading="loading"
      stripe
      @row-click="handleSelect"
      style="cursor: pointer;"
    >
      <el-table-column prop="name" label="模型名称" min-width="160" />
      <el-table-column prop="provider" label="服务商" width="120">
        <template #default="{ row }">
          <el-tag size="small" type="primary">{{ row.provider }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="api_protocol" label="API 协议" width="150">
        <template #default="{ row }">
          <el-tag size="small" type="info">{{ getModelProtocolLabel(row.api_protocol, true) }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="api_key" label="API Key" width="160">
        <template #default="{ row }">
          {{ row.has_api_key ? '已配置' : '无' }}
        </template>
      </el-table-column>
      <el-table-column prop="api_proxy_url" label="API Base URL" min-width="260" show-overflow-tooltip>
        <template #default="{ row }">{{ row.api_proxy_url?.trim() || '无' }}</template>
      </el-table-column>
      <el-table-column prop="remarks" label="备注" width="140" show-overflow-tooltip>
        <template #default="{ row }">
          {{ row.remarks?.trim() || '无' }}
        </template>
      </el-table-column>
      <el-table-column label="操作" min-width="130">
        <template #default="{ row }">
          <el-button type="primary" :icon="Edit" link size="small" @click.stop="handleEdit(row)">编辑</el-button>
          <el-button type="danger" :icon="Delete" link size="small" @click.stop="handleDelete(row)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-empty v-if="!loading && models.length === 0" description="还没有个人模型：添加你自己的 API Key 后，可在自定义智能体中选用">
      <el-button type="primary" :disabled="prerequisites && !prerequisites.credential_key_ready" @click="handleCreate">
        添加个人模型
      </el-button>
    </el-empty>

    <div class="pagination-container" v-if="!loading && total > 0">
      <el-pagination
        v-model:current-page="currentPage"
        :page-size="pageSize"
        :total="total"
        layout="total, prev, pager, next, jumper"
        @current-change="handlePageChange"
      />
    </div>
    </template>

    <!-- 创建/编辑对话框（同时支持平台模型与个人模型，含预设与测试连接） -->
    <el-dialog
      v-model="dialogVisible"
      :title="dialogTitle"
      width="640px"
      :close-on-click-modal="false"
    >
      <div v-if="modelPresets.length" class="preset-bar">
        <span class="preset-label">提供商预设：</span>
        <el-button v-for="preset in modelPresets" :key="preset.id" size="small" plain @click="applyPreset(preset)">
          {{ preset.label }}
        </el-button>
      </div>
      <div v-if="activePreset?.models?.length" class="preset-models">
        <span class="preset-label">常用模型名：</span>
        <el-tag v-for="m in activePreset.models" :key="m" size="small" class="preset-model-tag" @click="form.name = m">
          {{ m }}
        </el-tag>
      </div>
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-width="120px"
      >
        <el-form-item label="模型名称" prop="name">
          <el-input v-model="form.name" placeholder="例如 deepseek-chat 或 claude-sonnet-4" />
        </el-form-item>
        <el-form-item label="服务商" prop="provider">
          <el-select
            v-model="form.provider"
            placeholder="请选择服务商"
            style="width: 100%"
            filterable
            allow-create
            @change="handleProviderChange"
          >
            <el-option
              v-for="p in providerOptions"
              :key="p.value"
              :label="p.label"
              :value="p.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="API Key" prop="api_key">
          <el-input
            v-model="form.api_key"
            :placeholder="isEditing && editingHasApiKey ? '已配置，留空保留；输入新密钥可替换' : '请输入 API Key'"
            type="password"
            show-password
          />
        </el-form-item>
        <el-form-item label="API Base URL" prop="api_proxy_url">
          <el-input v-model="form.api_proxy_url" placeholder="例如 https://api.deepseek.com/anthropic" />
        </el-form-item>
        <el-form-item label="API 协议" prop="api_protocol">
          <el-select v-model="form.api_protocol" style="width: 100%">
            <el-option
              v-for="option in apiProtocolOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item v-if="dialogScope === 'platform'" label="启用状态">
          <el-switch v-model="form.is_enabled" />
        </el-form-item>
        <el-form-item label="推理能力" prop="reasoning_support">
          <el-select v-model="form.reasoning_support" style="width: 100%">
            <el-option
              v-for="option in reasoningSupportOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="备注" prop="remarks">
          <el-input
            v-model="form.remarks"
            placeholder="用于区分同名模型（可选），如：官方 / 私有部署"
          />
        </el-form-item>
      </el-form>
      <el-alert
        v-if="testResult"
        :type="testResult.ok ? 'success' : 'error'"
        :title="testResult.message"
        :description="[
          testResult.resolved_ips?.length ? `解析 IP：${testResult.resolved_ips.join(', ')}` : '',
          testResult.latency_ms != null ? `延迟：${testResult.latency_ms} ms` : '',
          testResult.hint || '',
        ].filter(Boolean).join(' · ')"
        show-icon
        :closable="false"
        style="margin-top: 8px;"
      />
      <template #footer>
        <el-button :loading="testing" @click="runConnectionTest">测试连接</el-button>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleConfirm" :loading="submitting" :disabled="prerequisites && !prerequisites.credential_key_ready">
          保存
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { modelsApi } from '@/api/models'
import { enterpriseApi } from '@/api/enterprise'
import { useAuthStore } from '@/stores/auth'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Edit, Delete, Search, Plus } from '@element-plus/icons-vue'
import { showError } from '@/utils/error'
import {
  MODEL_PROTOCOL_OPTIONS,
  getModelProtocolLabel,
} from '@/config/models'

const router = useRouter()
const authStore = useAuthStore()
const isSuperuser = computed(() => authStore.user?.is_superuser === true)
const activeScope = ref(authStore.user?.is_superuser === true ? 'platform' : 'user')
const dialogScope = ref('user')
const loading = ref(false)
const platformLoading = ref(false)
const models = ref([])
const platformModels = ref([])
const modelPresets = ref([])
const activePreset = ref(null)
const prerequisites = ref(null)
const testing = ref(false)
const testResult = ref(null)
const currentPage = ref(1)
const pageSize = ref(20)
const total = ref(0)
const searchKeyword = ref('')
let searchTimer = null
const dialogVisible = ref(false)
const isEditing = ref(false)
const editingId = ref(null)
const editingHasApiKey = ref(false)
const submitting = ref(false)
const formRef = ref(null)
const dialogTitle = computed(() => {
  const kind = dialogScope.value === 'platform' ? '平台模型' : '个人模型'
  return isEditing.value ? `编辑${kind}` : `添加${kind}`
})

const providerOptions = [
  { label: '自定义', value: '自定义' },
  { label: 'Qwen（通义千问）', value: 'Qwen' },
  { label: 'MiniMax', value: 'MiniMax' },
  { label: 'OPENAI', value: 'OPENAI' },
  { label: 'GLM（智谱）', value: 'GLM' },
  { label: 'Kimi（月之暗面）', value: 'Kimi' },
  { label: 'DeepSeek', value: 'DeepSeek' },
  { label: 'Claude（Anthropic）', value: 'Claude' },
  { label: 'Gemini（Google）', value: 'Gemini' }
]

const providerProxyMap = {
  'Qwen': 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  'MiniMax': 'https://api.minimax.chat/v1',
  'OPENAI': 'https://api.openai.com/v1',
  'GLM': 'https://open.bigmodel.cn/api/paas/v4',
  'Kimi': 'https://api.moonshot.cn/v1',
  'DeepSeek': 'https://api.deepseek.com/v1',
  'Claude': 'https://api.anthropic.com/v1',
  'Gemini': 'https://generativelanguage.googleapis.com/v1beta/openai'
}

const apiProtocolOptions = MODEL_PROTOCOL_OPTIONS

const providerProtocolMap = {
  Claude: 'anthropic-messages',
  Qwen: 'openai-completions',
  MiniMax: 'openai-completions',
  OPENAI: 'openai-completions',
  GLM: 'openai-completions',
  Kimi: 'openai-completions',
  DeepSeek: 'openai-completions',
  Gemini: 'openai-completions',
}

const reasoningSupportOptions = [
  { label: '自动识别', value: 'auto' },
  { label: '支持推理', value: 'enabled' },
  { label: '不支持推理', value: 'disabled' },
]

const form = ref({
  name: '',
  provider: '自定义',
  api_key: '',
  api_proxy_url: '',
  api_protocol: '',
  reasoning_support: 'auto',
  remarks: ''
})

const rules = {
  name: [
    { required: true, message: '请输入模型名称', trigger: 'blur' }
  ],
  provider: [
    { required: true, message: '请选择服务商', trigger: 'change' }
  ],
  api_key: [
    {
      validator: (_rule, value, callback) => {
        if (!isEditing.value && !String(value || '').trim()) {
          callback(new Error('请输入 API Key'))
          return
        }
        callback()
      },
      trigger: 'blur',
    }
  ],
  api_proxy_url: [
    { required: true, message: '请输入 API 代理地址', trigger: 'blur' }
  ],
  api_protocol: [
    { required: true, message: '请选择 API 协议', trigger: 'change' }
  ]
}

const handleProviderChange = (value) => {
  if (value && value !== '自定义' && providerProxyMap[value]) {
    form.value.api_proxy_url = providerProxyMap[value]
  }
  if (providerProtocolMap[value]) {
    form.value.api_protocol = providerProtocolMap[value]
  }
}

const fetchModels = async () => {
  loading.value = true
  try {
    const skip = (currentPage.value - 1) * pageSize.value
    const params = { skip, limit: pageSize.value, scope: 'user' }
    if (searchKeyword.value?.trim()) {
      params.search = searchKeyword.value.trim()
    }
    const response = await modelsApi.getList(params)
    models.value = response?.items || []
    total.value = response?.total || 0
  } catch (error) {
    showError(error, '获取列表失败')
    models.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

const handlePageChange = (page) => {
  currentPage.value = page
  fetchModels()
}

const handleSearch = () => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    currentPage.value = 1
    fetchModels()
  }, 500)
}

const handleSelect = (row) => {
  handleEdit(row)
}

const handleEdit = (row) => {
  dialogScope.value = 'user'
  isEditing.value = true
  editingId.value = row.id
  editingHasApiKey.value = Boolean(row.has_api_key)
  activePreset.value = null
  testResult.value = null
  form.value = {
    name: row.name,
    provider: row.provider,
    api_key: '',
    api_proxy_url: row.api_proxy_url || '',
    api_protocol: row.api_protocol === 'auto' ? '' : (row.api_protocol || ''),
    reasoning_support: row.reasoning_support || 'auto',
    remarks: row.remarks || ''
  }
  dialogVisible.value = true
}

const handleDelete = async (row) => {
  try {
    await ElMessageBox.confirm(
      `确定要删除"${row.name}"吗？此操作不可恢复。`,
      '删除确认',
      {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning',
      }
    )
    await modelsApi.delete(row.id)
    ElMessage.success('删除成功')
    await fetchModels()
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') {
      showError(error, '删除失败')
    }
  }
}

const fetchPlatformModels = async () => {
  if (!isSuperuser.value) return
  platformLoading.value = true
  try {
    const res = await enterpriseApi.getPlatformModels()
    platformModels.value = res?.items || []
  } catch (error) {
    showError(error, '获取平台模型失败')
  } finally {
    platformLoading.value = false
  }
}

const applyPreset = preset => {
  activePreset.value = preset
  form.value.provider = preset.provider
  form.value.api_protocol = preset.api_protocol
  form.value.api_proxy_url = preset.api_proxy_url
  if (!form.value.name && preset.models?.length) {
    form.value.name = preset.models[0]
  }
  testResult.value = null
}

const runConnectionTest = async () => {
  testing.value = true
  testResult.value = null
  const payload = {
    model_id: isEditing.value ? editingId.value : null,
    name: form.value.name,
    provider: form.value.provider,
    api_proxy_url: form.value.api_proxy_url,
    api_protocol: form.value.api_protocol,
    api_key: form.value.api_key,
  }
  try {
    testResult.value = dialogScope.value === 'platform'
      ? await enterpriseApi.testPlatformModel(payload)
      : await enterpriseApi.testPersonalModel(payload)
  } catch (error) {
    testResult.value = { ok: false, message: error?.response?.data?.message || '测试连接失败', hint: '', resolved_ips: [] }
  } finally {
    testing.value = false
  }
}

const handleCreatePlatform = () => {
  dialogScope.value = 'platform'
  isEditing.value = false
  editingId.value = null
  editingHasApiKey.value = false
  activePreset.value = null
  testResult.value = null
  form.value = {
    name: '',
    provider: 'DeepSeek',
    api_key: '',
    api_proxy_url: 'https://api.deepseek.com/anthropic',
    api_protocol: 'anthropic-messages',
    reasoning_support: 'auto',
    is_enabled: true,
    remarks: '',
  }
  dialogVisible.value = true
}

const handleEditPlatform = row => {
  dialogScope.value = 'platform'
  isEditing.value = true
  editingId.value = row.id
  editingHasApiKey.value = Boolean(row.has_api_key)
  activePreset.value = null
  testResult.value = null
  form.value = {
    name: row.name,
    provider: row.provider,
    api_key: '',
    api_proxy_url: row.api_proxy_url || '',
    api_protocol: row.api_protocol || 'anthropic-messages',
    reasoning_support: row.reasoning_support || 'auto',
    is_enabled: Boolean(row.is_enabled),
    remarks: row.remarks || '',
  }
  dialogVisible.value = true
}

const handleDeletePlatform = async row => {
  try {
    await ElMessageBox.confirm(`确定删除平台模型「${row.name}」吗？删除后将无法恢复。`, '删除平台模型', {
      confirmButtonText: '删除',
      cancelButtonText: '取消',
      type: 'warning',
    })
    await enterpriseApi.deletePlatformModel(row.id)
    ElMessage.success('删除成功')
    await fetchPlatformModels()
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') showError(error, '删除平台模型失败')
  }
}

const handleCreate = () => {
  dialogScope.value = 'user'
  isEditing.value = false
  editingId.value = null
  editingHasApiKey.value = false
  activePreset.value = null
  testResult.value = null
  form.value = {
    name: '',
    provider: '自定义',
    api_key: '',
    api_proxy_url: '',
    api_protocol: '',
    reasoning_support: 'auto',
    is_enabled: true,
    remarks: ''
  }
  dialogVisible.value = true
}

const handleConfirm = async () => {
  if (!formRef.value) return
  try {
    await formRef.value.validate()
  } catch {
    return
  }

  submitting.value = true
  try {
    if (dialogScope.value === 'platform') {
      const payload = {
        ...form.value,
        is_enabled: form.value.is_enabled ?? true,
        input_rate: 0,
        output_rate: 0,
        cache_read_rate: 0,
        cache_creation_rate: 0,
        rate_scale: 1000000,
      }
      if (isEditing.value) {
        await enterpriseApi.updatePlatformModel(editingId.value, payload)
        ElMessage.success('平台模型已更新')
      } else {
        await enterpriseApi.createPlatformModel(payload)
        ElMessage.success('平台模型已添加')
      }
      dialogVisible.value = false
      await fetchPlatformModels()
      return
    }
    if (isEditing.value) {
      const payload = { ...form.value }
      if (!String(payload.api_key || '').trim()) delete payload.api_key
      await modelsApi.update(editingId.value, payload)
      ElMessage.success('更新成功')
      dialogVisible.value = false
      await fetchModels()
    } else {
      await modelsApi.create(form.value)
      ElMessage.success('创建成功')
      dialogVisible.value = false
      await fetchModels()
    }
  } catch (error) {
    showError(error, isEditing.value ? '更新失败' : '创建失败')
  } finally {
    submitting.value = false
  }
}

onMounted(async () => {
  fetchModels()
  if (isSuperuser.value) {
    fetchPlatformModels()
    enterpriseApi.getFormPrerequisites().then(r => { prerequisites.value = r }).catch(() => {})
  }
  enterpriseApi.getModelPresets().then(r => { modelPresets.value = r?.items || [] }).catch(() => {})
})
</script>

<style scoped>
.model-list {
  max-width: 1400px;
  margin: 0 auto;
}

.header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 18px;
}

.header-subtitle {
  margin: 6px 0 0;
  font-size: 13px;
  color: #667085;
}

.header-actions {
  display: flex;
  gap: 12px;
  align-items: center;
}

.header h2 {
  margin: 0;
  font-size: 24px;
  color: #333;
}

.model-tabs {
  margin-bottom: 12px;
}

.preset-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
}

.preset-models {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 14px;
}

.preset-label {
  font-size: 12px;
  color: #667085;
}

.preset-model-tag {
  cursor: pointer;
}

.pagination-container {
  display: flex;
  justify-content: center;
  margin-top: 20px;
}
</style>
