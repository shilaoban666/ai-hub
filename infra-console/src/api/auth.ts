import { http } from '@/utils/request'
import type { LoginResult, PasswordLoginParams, UserInfo } from '@/types/models'

export const authApi = {
  publicKey: () => http.get<{ publicKey: string }>('/auth/public-key', undefined, { silent: true }),
  captcha: () => http.get<{ captchaId: string; image: string; answer?: string }>('/auth/captcha'),
  login: (p: PasswordLoginParams) => http.post<LoginResult>('/auth/login', p, { silent: true }),
  qrcode: () => http.post<{ qrId: string; expiresIn: number; content: string }>('/auth/qrcode', undefined, { silent: true }),
  qrcodeStatus: (qrId: string) =>
    http.get<{ status: 'waiting' | 'scanned' | 'confirmed' | 'expired'; result?: LoginResult }>(`/auth/qrcode/${qrId}`, undefined, {
      silent: true,
    }),
  mockScan: (qrId: string, account = 'admin') => http.post(`/auth/qrcode/${qrId}/mock-scan`, { account }),
  dingtalk: (authCode: string, kind: 'qr' | 'h5' = 'qr') =>
    http.post<LoginResult>('/auth/dingtalk', { authCode, kind }, { silent: true }),
  refresh: () => http.post<LoginResult>('/auth/refresh', undefined, { silent: true, keepOnRouteChange: true }),
  logout: () => http.post('/auth/logout', undefined, { silent: true, keepOnRouteChange: true }),
  me: () => http.get<UserInfo>('/auth/me'),
  verifyPassword: (password: string) => http.post<{ ok: boolean }>('/auth/verify-password', { password }, { silent: true }),
  changePassword: (oldPassword: string, newPassword: string) =>
    http.post<{ ok: boolean }>('/auth/change-password', { oldPassword, newPassword }),
}
