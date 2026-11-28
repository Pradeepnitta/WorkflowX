const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/

export function getTodayDateString(referenceDate = new Date()) {
    const year = referenceDate.getFullYear()
    const month = String(referenceDate.getMonth() + 1).padStart(2, '0')
    const day = String(referenceDate.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
}

export function extractDateOnlyString(value) {
    if (value === undefined || value === null || value === '') return null
    if (typeof value === 'string') {
        const trimmed = value.trim()
        if (DATE_ONLY_REGEX.test(trimmed)) return trimmed
        if (/^\d{4}-\d{2}-\d{2}T/i.test(trimmed)) {
            const parsed = new Date(trimmed)
            if (Number.isNaN(parsed.getTime())) return null
            return trimmed.slice(0, 10)
        }
    }
    const parsed = value instanceof Date ? value : new Date(value)
    if (Number.isNaN(parsed.getTime())) return null
    return parsed.toISOString().slice(0, 10)
}

export function parseDateInput(value, label, serviceError) {
    if (value === undefined || value === null || value === '') return null
    if (typeof value === 'string' && DATE_ONLY_REGEX.test(value.trim())) {
        const [y, m, d] = value.trim().split('-').map(Number)
        const check = new Date(Date.UTC(y, m - 1, d))
        if (
            Number.isNaN(check.getTime())
            || check.getUTCFullYear() !== y
            || check.getUTCMonth() !== m - 1
            || check.getUTCDate() !== d
        ) {
            throw serviceError(`${label} must be valid`, 400)
        }
        return check
    }
    const parsed = value instanceof Date ? value : new Date(value)
    if (Number.isNaN(parsed.getTime())) {
        throw serviceError(`${label} must be valid`, 400)
    }
    return parsed
}

export function assertValidCreationDates(startDate, dueDate, serviceError) {
    const today = getTodayDateString()
    const startStr = extractDateOnlyString(startDate)
    const dueStr = extractDateOnlyString(dueDate)

    if (startStr && startStr < today) {
        throw serviceError('Start date cannot be in the past', 400)
    }
    if (dueStr && dueStr < today) {
        throw serviceError('Due date cannot be in the past', 400)
    }
    if (startStr && dueStr && dueStr < startStr) {
        throw serviceError('Due date cannot be earlier than start date', 400)
    }
}

export function assertValidUpdateDates({
    nextStartDate,
    nextDueDate,
    previousStartDate,
    previousDueDate,
    startProvided,
    dueProvided,
    serviceError,
}) {
    const today = getTodayDateString()
    const nextStartStr = extractDateOnlyString(nextStartDate)
    const nextDueStr = extractDateOnlyString(nextDueDate)
    const prevStartStr = extractDateOnlyString(previousStartDate)
    const prevDueStr = extractDateOnlyString(previousDueDate)

    if (startProvided && nextStartStr && nextStartStr !== prevStartStr && nextStartStr < today) {
        throw serviceError('Start date cannot be in the past', 400)
    }
    if (dueProvided && nextDueStr && nextDueStr !== prevDueStr && nextDueStr < today) {
        throw serviceError('Due date cannot be in the past', 400)
    }
    if (nextStartStr && nextDueStr && nextDueStr < nextStartStr) {
        throw serviceError('Due date cannot be earlier than start date', 400)
    }
}
