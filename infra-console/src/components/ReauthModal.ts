import { h, nextTick, ref } from 'vue'
import { Modal, Input, message } from 'ant-design-vue'
import { i18n } from '@/locales'
import { authApi } from '@/api/auth'
import { rsaEncrypt } from '@/utils/crypto'
import { authRealm } from '@/utils/runtime'
import { mountDingtalkQr } from '@/utils/dingtalk'
import { useUserStore } from '@/stores/user'

export interface ReauthProof {
  password?: string
  authCode?: string
}

/**
 * 敏感操作二次确认（查看密钥明文、切换数据模式）：
 * 应急账号 / 演示账号（没有后端时）输入登录密码（RSA 加密后交给后端）；钉钉账号用钉钉扫码确认是本人。取消返回 null。
 */
export function askReauth(): Promise<ReauthProof | null> {
  const user = useUserStore()
  if (authRealm() === 'demo' || user.user?.emergency !== false) {
    return askPassword().then((password) => (password ? { password } : null))
  }
  const t = i18n.global.t
  return new Promise((resolve) => {
    let settled = false
    const modal = Modal.info({
      title: t('common.reauthTitle'),
      content: () =>
        h('div', [
          h('p', { style: 'color: var(--color-text-2)' }, t('common.reauthDingtalk')),
          h('div', { id: 'dd-reauth', style: 'width: 300px; height: 300px; margin: 0 auto' }),
        ]),
      okText: t('common.cancel'),
      onOk() {
        if (!settled) resolve(null)
      },
    })
    nextTick(async () => {
      const ok = await mountDingtalkQr(
        'dd-reauth',
        (authCode) => {
          settled = true
          modal.destroy()
          resolve({ authCode })
        },
        (err) => message.error(err),
      ).catch(() => false)
      if (!ok) {
        modal.destroy()
        message.error(t('login.qr.notConfigured'))
        resolve(null)
      }
    })
  })
}

/** 弹窗要求输入登录密码，返回 RSA 加密后的密码，取消返回 null。 */
export function askPassword(): Promise<string | null> {
  const t = i18n.global.t
  const pwd = ref('')
  return new Promise((resolve) => {
    Modal.confirm({
      title: t('common.reauthTitle'),
      content: () =>
        h('div', [
          h('p', { style: 'color: var(--color-text-2)' }, t('common.reauthDesc')),
          h(Input.Password, {
            value: pwd.value,
            'onUpdate:value': (v: string) => (pwd.value = v),
            placeholder: t('login.password'),
            autofocus: true,
            'data-test': 'reauth-input',
          }),
        ]),
      okText: t('common.confirm'),
      cancelText: t('common.cancel'),
      async onOk() {
        if (!pwd.value) {
          message.warning(t('login.passwordRequired'))
          return Promise.reject()
        }
        const { publicKey } = await authApi.publicKey()
        resolve(await rsaEncrypt(pwd.value, publicKey))
      },
      onCancel() {
        resolve(null)
      },
    })
  })
}
