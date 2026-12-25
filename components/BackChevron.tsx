export default function BackChevron({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      aria-label={label}
      onClick={onClick}
      style={{ display: 'flex', alignItems: 'center', width: '44px', height: '44px', margin: '-12px 0 0 -4px', background: 'none', border: 'none', cursor: 'pointer', color: '#7d93b8' }}
    >
      <svg width="14" height="22" viewBox="0 0 14 22" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
        <path d="M12 2 3 11l9 9" />
      </svg>
    </button>
  )
}
