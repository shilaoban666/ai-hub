export default {
  login: {
    title: 'Sign in', slogan: 'Company knowledge, one question away', sloganDesc: 'Manage the DingTalk knowledge bot: models, knowledge bases, chat records and usage analytics.',
    modeQr: 'DingTalk QR', modePassword: 'Password',
    account: 'Account', password: 'Password', captcha: 'Captcha', captchaRefresh: 'Click to refresh', remember: 'Keep me signed in for 7 days', submit: 'Sign in',
    accountRequired: 'Enter your account', passwordRequired: 'Enter your password', captchaRequired: 'Enter the captcha',
    locked: 'Too many failed attempts. Account locked for 15 minutes.', lockedRemain: 'Locked. Try again in {t}', expired: 'Session expired. Please sign in again.',
    welcome: 'Welcome back, {name}',
    demoAccounts: "Demo: admin / Admin{'@'}123 (super admin) · kb / Kb{'@'}123 · audit / Audit{'@'}123",
    emergencyTip: 'Emergency account: only when DingTalk is unavailable',
    qr: {
      notConfigured: 'DingTalk login is not configured; use the emergency account',
      tip: 'Scan with the DingTalk app to sign in', remain: 'QR code expires in {s}s', expired: 'QR code expired', loadFailed: 'Failed to load QR code',
      refresh: 'Click to refresh', scanned: 'Scanned. Confirm on your phone.', failed: 'DingTalk sign-in failed', mockScan: 'Simulate phone scan (demo)',
      redirect: 'Sign in on DingTalk', redirectTip: 'If DingTalk is open on this computer, just click your avatar — no scan needed',
      stateInvalid: 'DingTalk sign-in check failed or timed out. Please try again.',
    },
  },
}
