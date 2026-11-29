import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createApp } from '../src/app.js'
import { createAccessToken } from '../src/utils/token.js'
import { createAuthService } from '../src/services/authService.js'
import { createSystemAdminService } from '../src/services/systemAdminService.js'

async function withServer(app, fn) {
    const server = createServer(app)
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    const baseUrl = `http://127.0.0.1:${port}`
    try {
        return await fn(baseUrl)
    } finally {
        await new Promise((resolve) => server.close(resolve))
    }
}

test('authService.submitOrgAdminAccessRequest requires verified email and valid fields', async () => {
    const auth = createAuthService(
        {
            async findByEmail() { return null },
            async create() { assert.fail('Request must not create an active user account') },
        },
        null,
        {
            isEmailVerified() { return false },
            consumeVerification() {},
        },
    )

    await assert.rejects(
        auth.submitOrgAdminAccessRequest({
            applicantName: 'Jane Applicant',
            email: 'jane@acme.com',
            organizationName: 'Acme Corp',
            reason: 'I lead engineering at Acme Corp.',
            verificationToken: 'unverified',
        }),
        (err) => err.statusCode === 400 && /verify your email/i.test(err.message),
    )

    await assert.rejects(
        auth.submitOrgAdminAccessRequest({
            applicantName: 'J',
            email: 'jane@acme.com',
            organizationName: 'Acme Corp',
            reason: 'I lead engineering at Acme Corp.',
        }),
        (err) => err.statusCode === 400,
    )
})

test('only Platform Super Admin can list, approve, reject, or request info on Org Admin requests', async () => {
    process.env.AUTH_ACCESS_TOKEN_SECRET = 'test-access-token-secret'
    const nonSuperAdminId = '44444444-4444-4444-8444-444444444444'
    const requestId = '55555555-5555-4555-8555-555555555555'

    const systemAdminService = createSystemAdminService({
        async assertSystemAdmin(actorId) {
            if (actorId === nonSuperAdminId) {
                const err = new Error('System administrator permission required')
                err.statusCode = 403
                throw err
            }
        },
    })

    for (const call of [
        () => systemAdminService.listOrgAdminRequests(nonSuperAdminId),
        () => systemAdminService.approveOrgAdminRequest(nonSuperAdminId, requestId, { organizationId: '11111111-1111-4111-8111-111111111111' }),
        () => systemAdminService.rejectOrgAdminRequest(nonSuperAdminId, requestId, { reason: 'Not authorized' }),
        () => systemAdminService.requestMoreInfoOrgAdminRequest(nonSuperAdminId, requestId, { note: 'Provide company domain' }),
    ]) {
        await assert.rejects(call, (err) => err.statusCode === 403)
    }

    const app = createApp({ systemAdminService })
    const orgAdminToken = createAccessToken({
        id: nonSuperAdminId,
        email: 'orgadmin@acme.com',
        systemRole: 'USER',
        accountStatus: 'ACTIVE',
    })

    await withServer(app, async (baseUrl) => {
        const unauthRes = await fetch(`${baseUrl}/api/platform/organization-admin-requests`)
        assert.equal(unauthRes.status, 401)

        const forbiddenRes = await fetch(`${baseUrl}/api/platform/organization-admin-requests/${requestId}/approve`, {
            method: 'POST',
            headers: {
                authorization: `Bearer ${orgAdminToken}`,
                'content-type': 'application/json',
            },
            body: JSON.stringify({ organizationId: '11111111-1111-4111-8111-111111111111' }),
        })
        assert.equal(forbiddenRes.status, 403)
    })
})

test('public request-access and request-status endpoints delegate to authService', async () => {
    const app = createApp({
        authService: {
            async submitOrgAdminAccessRequest(input) {
                return {
                    id: '66666666-6666-4666-8666-666666666666',
                    applicantName: input.applicantName,
                    email: input.email,
                    organizationName: input.organizationName,
                    status: 'PENDING',
                    emailVerified: true,
                }
            },
            async getOrgAdminAccessRequestStatus({ email }) {
                return {
                    id: '66666666-6666-4666-8666-666666666666',
                    email,
                    organizationName: 'Acme Corp',
                    status: 'PENDING',
                    emailVerified: true,
                }
            },
        },
    })

    await withServer(app, async (baseUrl) => {
        const createRes = await fetch(`${baseUrl}/api/auth/organization-admin/request-access`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                applicantName: 'Jane Doe',
                email: 'jane@acme.com',
                organizationName: 'Acme Corp',
                reason: 'Managing engineering workspace.',
                verificationToken: 'verified',
            }),
        })
        assert.equal(createRes.status, 201)
        const createJson = await createRes.json()
        assert.equal(createJson.data.status, 'PENDING')

        const statusRes = await fetch(`${baseUrl}/api/auth/organization-admin/request-status?email=jane%40acme.com`)
        assert.equal(statusRes.status, 200)
        const statusJson = await statusRes.json()
        assert.equal(statusJson.data.status, 'PENDING')
    })
})
