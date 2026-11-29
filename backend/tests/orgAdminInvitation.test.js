import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import {
    createOrgAdminInvitationToken,
    hashInvitationToken,
    parseDurationMs,
    verifyOrgAdminInvitationToken,
} from '../src/utils/orgAdminInvite.js'

test('orgAdminInvite signs, hashes, and validates expiration format', () => {
    process.env.ORG_ADMIN_INVITATION_SECRET = 'test-invitation-secret-for-unit-tests'
    process.env.ORG_ADMIN_INVITATION_EXPIRES_IN = '24h'

    assert.equal(parseDurationMs('24h'), 24 * 60 * 60 * 1000)
    assert.equal(parseDurationMs('30m'), 30 * 60 * 1000)
    assert.throws(() => parseDurationMs('invalid-duration'), /valid duration/i)

    const created = createOrgAdminInvitationToken({
        invitationId: '22222222-2222-4222-8222-222222222222',
        organizationId: '11111111-1111-4111-8111-111111111111',
        organizationName: 'Acme Corp',
        email: 'Alice@Acme.com',
        name: 'Alice Admin',
    })

    assert.ok(created.token.includes('.'))
    assert.notEqual(created.tokenHash, created.token)
    assert.equal(created.tokenHash, hashInvitationToken(created.token))

    const verified = verifyOrgAdminInvitationToken(created.token)
    assert.equal(verified.organizationId, '11111111-1111-4111-8111-111111111111')
    assert.equal(verified.email, 'alice@acme.com')
    assert.equal(verified.role, 'ORGANIZATION_ADMIN')
    assert.equal(verified.invitationId, '22222222-2222-4222-8222-222222222222')
})

test('orgAdminInvite rejects tampered and malformed tokens', () => {
    process.env.ORG_ADMIN_INVITATION_SECRET = 'test-invitation-secret-for-unit-tests'
    const created = createOrgAdminInvitationToken({
        invitationId: '22222222-2222-4222-8222-222222222222',
        organizationId: '11111111-1111-4111-8111-111111111111',
        organizationName: 'Acme Corp',
        email: 'alice@acme.com',
        name: 'Alice Admin',
    })

    const tampered = `${created.token}tamper`
    assert.throws(() => verifyOrgAdminInvitationToken(tampered), (err) => err.statusCode === 401)
    assert.throws(() => verifyOrgAdminInvitationToken('not-a-token'), (err) => err.statusCode === 400)
})

test('orgAdminInvite rejects expired tokens', () => {
    process.env.ORG_ADMIN_INVITATION_SECRET = 'test-invitation-secret-for-unit-tests'
    const expiredPayload = Buffer.from(JSON.stringify({
        type: 'ORG_ADMIN_INVITE',
        invitationId: '22222222-2222-4222-8222-222222222222',
        jti: 'jti-expired',
        organizationId: '11111111-1111-4111-8111-111111111111',
        organizationName: 'Acme Corp',
        email: 'alice@acme.com',
        name: 'Alice Admin',
        role: 'ORGANIZATION_ADMIN',
        iat: Math.floor(Date.now() / 1000) - 7200,
        exp: Math.floor(Date.now() / 1000) - 3600,
    }), 'utf8').toString('base64url')

    const sig = createHmac('sha256', process.env.ORG_ADMIN_INVITATION_SECRET).update(expiredPayload).digest('base64url')
    assert.throws(
        () => verifyOrgAdminInvitationToken(`${expiredPayload}.${sig}`),
        (err) => err.statusCode === 401 && /expired/i.test(err.message),
    )
})
