import test from 'node:test'
import assert from 'node:assert/strict'
import { createSystemAdminService } from '../src/services/systemAdminService.js'
import { createProjectService } from '../src/services/projectService.js'
import { createTeamService } from '../src/services/teamService.js'
import { isOrganizationSuspended, markOrganizationStatus } from '../src/middleware/authenticate.js'

test('systemAdminService creates organizations, toggles suspension, and updates platform settings', async () => {
    const orgId = '11111111-1111-4111-8111-111111111111'
    const adminId = '22222222-2222-4222-8222-222222222222'
    const repo = {
        async assertSystemAdmin() {},
        async createOrganization(input) {
            return {
                organization: { id: orgId, name: input.name, slug: input.slug, status: input.status },
                initialAdmin: { id: '33333333-3333-4333-8333-333333333333', email: input.initialAdminEmail, systemRole: 'USER' },
            }
        },
        async updateOrganization({ organizationId, changes }) {
            return { id: organizationId, ...changes }
        },
        async updatePlatformSettings({ changes }) {
            return { id: 'default', ...changes }
        },
    }

    const service = createSystemAdminService(repo)
    const created = await service.createOrganization(adminId, {
        name: 'Acme Org',
        slug: 'Acme Org!',
        initialAdminEmail: 'orgadmin@acme.test',
        initialAdminName: 'Org Admin',
    })
    assert.equal(created.organization.slug, 'acme-org')
    assert.equal(created.initialAdmin.systemRole, 'USER')

    await service.updateOrganization(adminId, orgId, { status: 'SUSPENDED' })
    assert.equal(isOrganizationSuspended(orgId), true)

    const projectService = createProjectService({})
    await assert.rejects(
        projectService.create({ name: 'Blocked', organizationId: orgId }, adminId),
        (err) => err.statusCode === 403 && /suspended/i.test(err.message),
    )

    const teamService = createTeamService({})
    await assert.rejects(
        teamService.create({ name: 'Blocked Team', organizationId: orgId }, adminId),
        (err) => err.statusCode === 403 && /suspended/i.test(err.message),
    )

    await service.updateOrganization(adminId, orgId, { status: 'ACTIVE' })
    assert.equal(isOrganizationSuspended(orgId), false)
    markOrganizationStatus(orgId, 'ACTIVE')

    const settings = await service.updatePlatformSettings(adminId, {
        platformName: 'WorkFlowX Enterprise',
        sessionTimeoutMinutes: 120,
    })
    assert.equal(settings.platformName, 'WorkFlowX Enterprise')
})
