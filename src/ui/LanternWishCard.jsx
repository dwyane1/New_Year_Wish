import React from 'react';
import { useGardenStore } from '../state/useGardenStore';

export function LanternWishCard() {
  const selectedLantern = useGardenStore((s) => s.selectedLantern);
  const setSelectedLantern = useGardenStore((s) => s.setSelectedLantern);

  if (!selectedLantern) return null;

  return (
    <div
      style={styles.backdrop}
      onPointerDown={() => setSelectedLantern(null)}
      role="dialog"
      aria-label={selectedLantern.title}
    >
      <div
        style={styles.card}
        onPointerDown={(e) => {
          e.stopPropagation();
          setSelectedLantern(null);
        }}
      >
        <div style={styles.kickerRow}>
          <span style={styles.flameDot} />
          <span style={styles.kicker}>Lantern Wish · 2027</span>
        </div>
        <h2 style={styles.title}>{selectedLantern.title}</h2>
        <p style={styles.message}>{selectedLantern.message}</p>
        <span style={styles.dismiss}>Tap anywhere to release</span>
      </div>
    </div>
  );
}

const styles = {
  backdrop: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'center',
    padding: '0 16px calc(24px + env(safe-area-inset-bottom))',
    background: 'rgba(10, 12, 26, 0.14)',
    pointerEvents: 'auto',
    cursor: 'pointer',
    zIndex: 20,
  },
  card: {
    width: 'min(92vw, 390px)',
    padding: '22px 24px 18px',
    borderRadius: '22px',
    background: 'linear-gradient(180deg, rgba(44, 24, 18, 0.80) 0%, rgba(24, 18, 32, 0.84) 100%)',
    backdropFilter: 'blur(10px)',
    WebkitBackdropFilter: 'blur(10px)',
    border: '1px solid rgba(255, 206, 134, 0.42)',
    boxShadow: '0 20px 56px rgba(10, 6, 18, 0.55), 0 0 38px rgba(255, 178, 92, 0.16)',
    color: '#fff6e8',
    textAlign: 'center',
    animation: 'fadeInUp 0.2s cubic-bezier(0.22, 1, 0.36, 1) forwards',
  },
  kickerRow: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '8px',
    marginBottom: '8px',
  },
  flameDot: {
    width: '9px',
    height: '9px',
    borderRadius: '50%',
    background: 'radial-gradient(circle, #fff3c2 0%, #ffb347 65%, #e86f2c 100%)',
    boxShadow: '0 0 12px rgba(255, 194, 96, 0.9)',
  },
  kicker: {
    fontFamily: '"Plus Jakarta Sans", sans-serif',
    fontSize: '10px',
    letterSpacing: '2.2px',
    textTransform: 'uppercase',
    color: '#ffd99e',
    opacity: 0.85,
  },
  title: {
    fontFamily: '"Cormorant Garamond", Georgia, serif',
    fontSize: '34px',
    fontWeight: 500,
    fontStyle: 'italic',
    lineHeight: 1.08,
    color: '#fffaf0',
  },
  message: {
    fontFamily: '"Plus Jakarta Sans", sans-serif',
    fontSize: '14px',
    lineHeight: 1.65,
    fontWeight: 300,
    color: 'rgba(255, 245, 232, 0.92)',
    marginTop: '14px',
  },
  dismiss: {
    display: 'inline-block',
    marginTop: '18px',
    fontFamily: '"Plus Jakarta Sans", sans-serif',
    fontSize: '10.5px',
    letterSpacing: '1.4px',
    textTransform: 'uppercase',
    color: '#ffd8a0',
    opacity: 0.72,
  },
};
