import { authenticatedRequest } from './authService.js'

export async function uploadAttachment(taskId, fileData) {
    return authenticatedRequest(`/api/projects/tasks/${taskId}/attachments`, {
        method: 'POST',
        body: JSON.stringify(fileData),
    })
}

export async function getTaskAttachments(taskId) {
    return authenticatedRequest(`/api/projects/tasks/${taskId}/attachments`)
}

export async function deleteAttachment(attachmentId) {
    return authenticatedRequest(`/api/attachments/${attachmentId}`, {
        method: 'DELETE',
    })
}
