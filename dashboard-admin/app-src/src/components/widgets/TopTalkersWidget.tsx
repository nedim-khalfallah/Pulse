'use client';

export default function TopTalkersWidget() {
    const talkers = [
        { ip: '192.168.1.45', name: 'WORKSTATION-001', volume: '2.4 GB', pct: 80 },
        { ip: '192.168.1.112', name: 'WORKSTATION-012', volume: '1.1 GB', pct: 45 },
        { ip: '10.0.0.5', name: 'DB-SERVER-01', volume: '850 MB', pct: 30 },
        { ip: '172.16.254.1', name: 'GATEWAY-EXT', volume: '420 MB', pct: 15 },
        { ip: '192.168.1.88', name: 'WORKSTATION-008', volume: '120 MB', pct: 5 },
    ];

    return (
        <div style={{ height: '100%', padding: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--text-secondary)', paddingBottom: '0.5rem', borderBottom: '1px solid var(--border-subtle)' }}>
                <span>Source</span>
                <span>Volume</span>
            </div>

            {talkers.map((t, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                    <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                            <span style={{ fontFamily: 'var(--font-data)', fontSize: '13px' }}>{t.ip}</span>
                            <span style={{ fontFamily: 'var(--font-display)', fontSize: '20px', fontWeight: 400 }}>{t.volume}</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--text-tertiary)', marginBottom: '4px' }}>
                            <span>{t.name}</span>
                        </div>
                        <div style={{ width: '100%', height: '4px', background: 'var(--bg-tertiary)', borderRadius: '2px', overflow: 'hidden' }}>
                            <div style={{ width: `${t.pct}%`, height: '100%', background: '#67C090', borderRadius: '2px' }} />
                        </div>
                    </div>
                </div>
            ))}
        </div>
    );
}
