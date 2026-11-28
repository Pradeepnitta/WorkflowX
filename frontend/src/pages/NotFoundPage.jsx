import { useNavigate } from 'react-router-dom'
import '../App.css'

export default function NotFoundPage() {
    const navigate = useNavigate()

    return (
        <main
            style={{
                minHeight: '100vh',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '24px',
                background: 'var(--canvas)',
                color: 'var(--ink)',
            }}
        >
            <section
                style={{
                    maxWidth: 460,
                    width: '100%',
                    background: '#fff',
                    border: '1px solid var(--line)',
                    borderRadius: 16,
                    padding: '36px 28px',
                    textAlign: 'center',
                    boxShadow: '0 12px 32px rgba(15, 23, 42, 0.06)',
                }}
            >
                <div
                    style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '4px 12px',
                        borderRadius: 999,
                        background: '#eef2ff',
                        color: '#4f46e5',
                        fontSize: 12,
                        fontWeight: 700,
                        letterSpacing: '0.06em',
                        marginBottom: 14,
                    }}
                >
                    404 · NOT FOUND
                </div>
                <h1 style={{ margin: '0 0 8px', fontSize: 24, fontFamily: "'Space Grotesk', sans-serif" }}>
                    Page not found
                </h1>
                <p style={{ margin: '0 0 24px', fontSize: 14, color: 'var(--muted)', lineHeight: 1.5 }}>
                    The workspace route you requested does not exist or may have been moved.
                </p>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <button type="button" className="secondary-button" onClick={() => navigate(-1)}>
                        Go Back
                    </button>
                    <button type="button" className="primary-button" onClick={() => navigate('/')}>
                        Back to Workspace
                    </button>
                </div>
            </section>
        </main>
    )
}
