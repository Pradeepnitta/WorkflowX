export function PageHeader({ title, subtitle, actions }) {
    return (
        <header className="psa-page-header">
            <div>
                <h1>{title}</h1>
                {subtitle && <p>{subtitle}</p>}
            </div>
            {actions && <div className="psa-actions-row">{actions}</div>}
        </header>
    )
}

export function StatCard({ label, value, icon, hint }) {
    return (
        <article className="psa-stat-card">
            <div className="psa-stat-top">
                <span className="psa-stat-label">{label}</span>
                {icon && <span className="psa-stat-icon" aria-hidden="true">{icon}</span>}
            </div>
            <div className="psa-stat-value">{value}</div>
            {hint && <div style={{ fontSize: 12, color: 'var(--psa-muted)' }}>{hint}</div>}
        </article>
    )
}

export function StatusBadge({ status }) {
    const normalized = String(status || 'UNKNOWN').toUpperCase()
    const variant =
        ['ACTIVE', 'APPROVED', 'ACTIVATED', 'SENT', 'SUCCESS', 'VERIFIED'].includes(normalized)
            ? 'success'
            : ['PENDING', 'INFO_REQUESTED'].includes(normalized)
                ? 'warning'
                : ['SUSPENDED', 'REJECTED', 'FAILED', 'EXPIRED', 'REVOKED', 'INACTIVE', 'DISABLED'].includes(normalized)
                    ? 'danger'
                    : 'neutral'

    return <span className={`psa-badge ${variant}`}>{normalized}</span>
}

export function ConfirmationModal({
    open,
    title,
    message,
    confirmLabel = 'Confirm',
    danger = false,
    busy = false,
    onConfirm,
    onCancel,
}) {
    if (!open) return null
    return (
        <div className="psa-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="psa-confirm-title">
            <div className="psa-modal">
                <h3 id="psa-confirm-title">{title}</h3>
                <p>{message}</p>
                <div className="psa-actions-row" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
                    <button type="button" className="psa-btn psa-btn-secondary" onClick={onCancel} disabled={busy}>
                        Cancel
                    </button>
                    <button
                        type="button"
                        className={`psa-btn ${danger ? 'psa-btn-danger' : 'psa-btn-primary'}`}
                        onClick={onConfirm}
                        disabled={busy}
                    >
                        {busy ? 'Processing...' : confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    )
}

export function Pagination({ total, limit, offset, onPageChange }) {
    if (!total || total <= limit) return null
    const currentPage = Math.floor(offset / limit) + 1
    const totalPages = Math.max(1, Math.ceil(total / limit))
    return (
        <div className="psa-pagination">
            <span>Showing {offset + 1}–{Math.min(offset + limit, total)} of {total}</span>
            <div className="psa-actions-row">
                <button
                    type="button"
                    className="psa-btn psa-btn-secondary"
                    disabled={offset === 0}
                    onClick={() => onPageChange(Math.max(0, offset - limit))}
                >
                    Previous
                </button>
                <span>Page {currentPage} of {totalPages}</span>
                <button
                    type="button"
                    className="psa-btn psa-btn-secondary"
                    disabled={offset + limit >= total}
                    onClick={() => onPageChange(offset + limit)}
                >
                    Next
                </button>
            </div>
        </div>
    )
}

export function EmptyState({ title, description, action }) {
    return (
        <div style={{ textAlign: 'center', padding: '36px 16px' }}>
            <strong style={{ display: 'block', fontSize: 15, marginBottom: 6 }}>{title}</strong>
            {description && <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--psa-muted)' }}>{description}</p>}
            {action}
        </div>
    )
}

export function LoadingSkeleton({ rows = 4 }) {
    return (
        <div className="psa-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {Array.from({ length: rows }).map((_, i) => (
                <div key={i} className="psa-skeleton" style={{ width: `${92 - (i % 3) * 10}%` }} />
            ))}
        </div>
    )
}

export function SimpleBarChart({ title, subtitle, items = [], color = '#6255e7' }) {
    const max = Math.max(1, ...items.map((item) => Number(item.value || 0)))
    return (
        <section className="psa-card">
            <div style={{ marginBottom: 14 }}>
                <strong style={{ display: 'block', fontSize: 15 }}>{title}</strong>
                {subtitle && <span style={{ fontSize: 12.5, color: 'var(--psa-muted)' }}>{subtitle}</span>}
            </div>
            {items.length === 0 ? (
                <EmptyState title="No data available" description="Data will appear here once records exist." />
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {items.map((item) => {
                        const val = Number(item.value || 0)
                        const pct = Math.round((val / max) * 100)
                        return (
                            <div key={item.label} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                                    <span style={{ fontWeight: 600 }}>{item.label}</span>
                                    <span style={{ color: 'var(--psa-muted)' }}>{val.toLocaleString()}</span>
                                </div>
                                <div style={{ height: 8, borderRadius: 999, background: '#eef0f7', overflow: 'hidden' }}>
                                    <div style={{ width: `${pct}%`, height: '100%', background: item.color || color, borderRadius: 999, transition: 'width 0.3s ease' }} />
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}
        </section>
    )
}
