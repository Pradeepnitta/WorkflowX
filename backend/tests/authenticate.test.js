import test from 'node:test'
import assert from 'node:assert/strict'
import { authenticateRequest, markUserAccountStatus } from '../src/middleware/authenticate.js'
import { createAccessToken } from '../src/utils/token.js'

test('authenticateRequest blocks deactivated user tokens immediately and restores when active', () => {
    process.env.AUTH_ACCESS_TOKEN_SECRET = process.env.AUTH_ACCESS_TOKEN_SECRET || 'test-jwt-secret-for-unit-tests'
    const token = createAccessToken({ id: 'user-deactivated-1', email: 'dev@workflowx.test' })
    const req = { headers: { authorization: `Bearer ${token}` } }

    const payload = authenticateRequest(req)
    assert.equal(payload.sub, 'user-deactivated-1')

    markUserAccountStatus('user-deactivated-1', 'INACTIVE')
    assert.throws(
        () => authenticateRequest(req),
        (err) => err.statusCode === 403 && /not active/i.test(err.message),
    )

    markUserAccountStatus('user-deactivated-1', 'ACTIVE')
    const restored = authenticateRequest(req)
    assert.equal(restored.sub, 'user-deactivated-1')
})
