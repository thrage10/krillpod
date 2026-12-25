import type { Award } from '@/lib/awards'

export default function PodAwards({ awards, myUserId }: { awards: Award[]; myUserId: string | undefined }) {
  if (awards.length === 0) return null
  return (
    <div className="mb-6">
      <p className="kp-drift uppercase tracking-widest text-base mb-3">POD AWARDS</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '6px', textTransform: 'uppercase', overflowWrap: 'anywhere', lineHeight: 1.2 }}>
        {awards.map(({ title, winners, detail }) => (
          <div key={title} style={{ background: '#101d33', boxShadow: '0 0 0 1px #1b3050', padding: '10px 12px' }}>
            <div style={{ fontSize: '14px', color: '#7d93b8', letterSpacing: '0.08em' }}>{title}</div>
            <div style={{ fontSize: '20px', letterSpacing: '0.04em', margin: '2px 0' }}>
              {winners.map((w, i) => (
                <span key={w.userId} style={{ color: w.userId === myUserId ? '#4de3ff' : '#e8f1ff' }}>{i > 0 && ' & '}{w.nickname}</span>
              ))}
            </div>
            <div style={{ fontSize: '14px', color: '#7d93b8' }}>{detail}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
