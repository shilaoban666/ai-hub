/** 用后端下发的 RSA 公钥加密密码（jsencrypt 按需加载，不进首屏包） */
export async function rsaEncrypt(plain: string, publicKey: string): Promise<string> {
  const { JSEncrypt } = await import('jsencrypt')
  const enc = new JSEncrypt()
  enc.setPublicKey(publicKey)
  const out = enc.encrypt(plain)
  if (!out) throw new Error('RSA encrypt failed')
  return out
}
