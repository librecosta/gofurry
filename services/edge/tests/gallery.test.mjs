import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import vector from './gallery-vector.json' with { type: 'json' }
import avatar from './vector.json' with { type: 'json' }

// Independent wire example only. No Worker endpoint or bucket is involved.
test('gallery grants match the three private PUT targets', () => {
  const { account_id, image_id, upload_id, environment, issued, expires, request, tokens } = vector
  assert.equal(expires - issued, 900)
  assert.equal(vector.confirm_before - issued, 1800)
  for (const variant of ['original', 'thumbnail', 'preview']) {
    const { mime, bytes, width, height, sha256 } = request[variant]
    const file = variant === 'original' ? 'original.jpg' : variant + '.webp'
    const path = Buffer.from(`gallery/${account_id}/${image_id}/${file}`).toString('base64url')
    const payload = [
      'v1', 'gallery-upload', environment, upload_id, image_id, account_id, variant,
      path, mime, bytes, width, height, sha256, issued, expires,
    ].join('.')
    const mac = createHmac('sha256', Buffer.from(vector.key, 'base64url')).update(payload).digest('base64url')
    const expected = payload + '.' + mac
    assert.equal(tokens[variant], expected)
    const receipt = payload.replace('gallery-upload','gallery-complete').replace(/\.\d+$/, '.'+vector.confirm_before)
    assert.equal(vector.receipts[variant],receipt+'.'+createHmac('sha256',Buffer.from(vector.key,'base64url')).update(receipt).digest('base64url'))
    assert.notEqual(avatar.upload, expected)
    assert.notEqual(avatar.receipt, expected)
  }
})
