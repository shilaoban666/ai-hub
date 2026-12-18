export default {
  login: {
    title: '登录管理后台', slogan: '让公司知识，一问即得', sloganDesc: '统一管理钉钉知识库机器人：模型、知识库、聊天记录与使用分析。',
    modeQr: '钉钉扫码', modePassword: '账号密码',
    account: '账号', password: '密码', captcha: '验证码', captchaRefresh: '看不清？点击刷新', remember: '7 天内自动登录', submit: '登 录',
    accountRequired: '请输入账号', passwordRequired: '请输入密码', captchaRequired: '请输入验证码',
    locked: '登录失败次数过多，账号已锁定 15 分钟', lockedRemain: '账号已锁定，{t} 后重试', expired: '登录已过期，请重新登录',
    welcome: '欢迎回来，{name}',
    demoAccounts: "演示账号：admin / Admin{'@'}123（超级管理员）· kb / Kb{'@'}123 · audit / Audit{'@'}123",
    emergencyTip: '应急账号仅在钉钉不可用时使用，日常请用钉钉扫码登录',
    qr: {
      notConfigured: '未配置钉钉扫码登录，请切换到「账号密码」使用应急账号',
      tip: '请使用钉钉 App 扫码登录', remain: '二维码 {s} 秒后失效', expired: '二维码已失效', loadFailed: '二维码加载失败',
      refresh: '点击刷新', scanned: '扫码成功，请在手机上确认', failed: '钉钉登录失败', mockScan: '模拟手机扫码（演示）',
      redirect: '前往钉钉登录', redirectTip: '电脑上已登录钉钉时可直接点击头像授权，无需扫码',
      stateInvalid: '钉钉登录校验失败或已超时，请重新登录',
    },
  },
}
