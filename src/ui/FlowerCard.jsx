import React from 'react';
import { useGardenStore } from '../state/useGardenStore';

export function FlowerCard() {
  const selectedFlower = useGardenStore((s) => s.selectedFlower);
  const setSelectedFlower = useGardenStore((s) => s.setSelectedFlower);

  if (!selectedFlower) return null;

  return (
    <div
      style={styles.backdrop}
      onPointerDown={() => setSelectedFlower(null)}
      role="dialog"
      aria-label={selectedFlower.species}
    >
      <div
        style={styles.card}
        onPointerDown={(e) => {
          e.stopPropagation();
          setSelectedFlower(null);
        }}
      >
        <div style={styles.swatchRow}>
          <span
            style={{
              ...styles.swatch,
              background: selectedFlower.color || '#f2a6c2',
              boxShadow: `0 0 18px ${selectedFlower.color || '#f2a6c2'}88`,
            }}
          />
          <span style={styles.kicker}>Wildflower</span>
        </div>
        <h2 style={styles.name}>{selectedFlower.species}</h2>
        <p style={styles.latin}>{selectedFlower.latin}</p>
        <p style={styles.note}>{selectedFlower.note}</p>
        <span style={styles.dismiss}>Tap anywhere to return</span>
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
    padding: '0 16px calc(38px + env(safe-area-inset-bottom))',
    pointerEvents: 'auto',
    cursor: 'pointer',
  },
  card: {
    width: 'min(90vw, 340px)',
    padding: '18px 22px 16px',
    borderRadius: '18px',
    background: 'rgba(28, 20, 14, 0.56)',
    backdropFilter: 'blur(10px)',
    WebkitBackdropFilter: 'blur(10px)',
    border: '1px solid rgba(255, 232, 202, 0.28)',
    boxShadow: '0 16px 42px rgba(24, 14, 8, 0.32)',
    color: '#fff8ef',
    textAlign: 'center',
    animation: 'fadeInUp 0.2s cubic-bezier(0.22, 1, 0.36, 1) forwards',
  },
  swatchRow: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '8px',
    marginBottom: '6px',
  },
  swatch: {
    width: '10px',
    height: '10px',
    borderRadius: '50%',
  },
  kicker: {
    fontFamily: '"Plus Jakarta Sans", sans-serif',
    fontSize: '10px',
    letterSpacing: '2px',
    textTransform: 'uppercase',
    opacity: 0.72,
  },
  name: {
    fontFamily: '"Cormorant Garamond", Georgia, serif',
    fontSize: '30px',
    fontWeight: 500,
    lineHeight: 1.08,
    letterSpacing: '0.4px',
    color: '#fffaf3',
  },
  latin: {
    fontFamily: '"Cormorant Garamond", Georgia, serif',
    fontStyle: 'italic',
    fontSize: '15px',
    opacity: 0.78,
    marginTop: '2px',
  },
  note: {
    fontFamily: '"Plus Jakarta Sans", sans-serif',
    fontSize: '12.5px',
    lineHeight: 1.5,
    fontWeight: 300,
    opacity: 0.88,
    marginTop: '10px',
  },
  dismiss: {
    display: 'inline-block',
    marginTop: '12px',
    fontFamily: '"Plus Jakarta Sans", sans-serif',
    fontSize: '10.5px',
    letterSpacing: '1.2px',
    textTransform: 'uppercase',
    color: '#ffdcb0',
    opacity: 0.72,
  },
};
