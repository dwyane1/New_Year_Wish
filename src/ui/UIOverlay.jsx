import React, { useEffect, useRef, useState } from 'react';
import { useGardenStore } from '../state/useGardenStore';
import { gardenAudio, SONG_TITLE } from '../audio/AudioSynthesizer';
import { QUALITY_PRESETS } from '../config/qualityPresets';
import { FlowerCard } from './FlowerCard';
import { LanternWishCard } from './LanternWishCard';
import { useViewport } from '../hooks/useViewport';

const QUALITY_ORDER = ['low', 'medium', 'high'];

export function UIOverlay() {
  const audioEnabled = useGardenStore((s) => s.audioEnabled);
  const toggleAudio = useGardenStore((s) => s.toggleAudio);
  const isNightMode = useGardenStore((s) => s.isNightMode);
  const toggleNightMode = useGardenStore((s) => s.toggleNightMode);
  const isWishOpen = useGardenStore((s) => s.isWishOpen);
  const toggleWish = useGardenStore((s) => s.toggleWish);
  const qualityName = useGardenStore((s) => s.qualityName);
  const setQualityName = useGardenStore((s) => s.setQualityName);
  const hasInteracted = useGardenStore((s) => s.hasInteracted);
  const selectedFlower = useGardenStore((s) => s.selectedFlower);
  const hoveredFlower = useGardenStore((s) => s.hoveredFlower);
  const selectedLantern = useGardenStore((s) => s.selectedLantern);
  const hoveredLantern = useGardenStore((s) => s.hoveredLantern);
  const { isMobile, isCompact } = useViewport();

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hintVisible, setHintVisible] = useState(true);
  const [hasSong, setHasSong] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    return gardenAudio.subscribe((st) => {
      setHasSong(st.hasSong);
      setIsPlaying(st.isPlaying);
    });
  }, []);

  useEffect(() => {
    gardenAudio.setEnabled(audioEnabled);
  }, [audioEnabled]);

  const handleSongFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    gardenAudio.loadLocalFile(file);
    if (!audioEnabled) toggleAudio();
  };

  useEffect(() => {
    const timer = setTimeout(() => setHintVisible(false), 9500);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (hasInteracted) {
      setHintVisible(false);
    }
  }, [hasInteracted]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleCycleQuality = () => {
    const idx = QUALITY_ORDER.indexOf(qualityName);
    const next = QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length];
    setQualityName(next);
  };

  return (
    <div style={styles.root}>
      {/* Soft gradient scrims behind corner typography so text always reads delicately */}
      <div style={styles.topGradient} />
      <div style={styles.bottomGradient} />

      {/* Responsive top bar: title on left, utility pills gracefully wrapping on small phones */}
      <div
        style={{
          ...styles.topBar,
          padding: isCompact
            ? 'calc(14px + env(safe-area-inset-top)) 14px 0'
            : isMobile
            ? 'calc(18px + env(safe-area-inset-top)) 20px 0'
            : 'calc(24px + env(safe-area-inset-top)) 28px 0',
          flexDirection: isCompact ? 'column' : 'row',
          alignItems: isCompact ? 'flex-start' : 'flex-start',
          gap: isCompact ? '10px' : '16px',
        }}
      >
        <header style={styles.header}>
          <h1
            style={{
              ...styles.title,
              fontSize: isCompact ? '21px' : isMobile ? '23px' : '26px',
            }}
          >
            Where flowers dream
          </h1>
          <p
            style={{
              ...styles.subtitle,
              fontSize: isCompact ? '8.5px' : '10px',
              letterSpacing: isCompact ? '1.8px' : '2.2px',
            }}
          >
            Enchanted Bloom Garden
          </p>
        </header>

        <div
          style={{
            ...styles.controls,
            gap: isCompact ? '6px' : '8px',
            flexWrap: 'wrap',
          }}
        >
          {/* Prominent top-bar "Open your wish" pill (never hidden by mobile bottom browser bars!) */}
          <button
            style={{
              ...styles.wishBtn,
              height: isMobile ? '30px' : '32px',
              padding: isCompact ? '0 12px' : '0 15px',
              fontSize: isCompact ? '13.5px' : '15px',
              ...(isWishOpen ? styles.wishBtnActive : {}),
            }}
            onClick={toggleWish}
            aria-label={isWishOpen ? 'Close your wish' : 'Open your wish'}
          >
            <span style={styles.wishSparkle}>{isWishOpen ? '×' : '✦'}</span>
            <span>{isWishOpen ? 'Close wish' : 'Open your wish'}</span>
          </button>

          <button
            style={{
              ...styles.pill,
              height: isMobile ? '30px' : '32px',
              padding: isCompact ? '0 10px' : '0 13px',
              fontSize: isCompact ? '10.5px' : '11.5px',
            }}
            onClick={toggleNightMode}
            title={isNightMode ? 'Switch to golden hour' : 'Switch to moonlit night'}
            aria-label="Toggle night mode"
          >
            <span style={styles.icon}>{isNightMode ? '☀' : '☾'}</span>
            <span>{isNightMode ? 'Day' : 'Night'}</span>
          </button>

          <button
            style={{
              ...styles.pill,
              height: isMobile ? '30px' : '32px',
              padding: isCompact ? '0 10px' : '0 13px',
              fontSize: isCompact ? '10.5px' : '11.5px',
            }}
            onClick={handleCycleQuality}
            title="Switch rendering quality"
            aria-label="Quality preset"
          >
            {QUALITY_PRESETS[qualityName]?.label || 'High'}
          </button>

          <button
            style={{
              ...styles.pill,
              height: isMobile ? '30px' : '32px',
              padding: isCompact ? '0 10px' : '0 13px',
              fontSize: isCompact ? '10.5px' : '11.5px',
            }}
            onClick={toggleAudio}
            title={hasSong ? `Toggle ${SONG_TITLE}` : 'Toggle music (add public/audio/those-eyes.mp3)'}
            aria-label={audioEnabled ? 'Mute sound' : 'Unmute sound'}
          >
            <span style={styles.icon}>{audioEnabled && isPlaying ? '♫' : '♪'}</span>
            <span>
              {audioEnabled
                ? hasSong
                  ? isCompact
                    ? 'Song'
                    : 'Those Eyes'
                  : 'Music'
                : 'Muted'}
            </span>
          </button>

          {!hasSong && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                onChange={handleSongFile}
                style={{ display: 'none' }}
              />
              <button
                style={{
                  ...styles.iconBtn,
                  width: isMobile ? '30px' : '32px',
                  height: isMobile ? '30px' : '32px',
                }}
                onClick={() => fileInputRef.current?.click()}
                title="Load local audio file (e.g. Those Eyes.mp3)"
                aria-label="Load song"
              >
                +
              </button>
            </>
          )}

          {!isCompact && (
            <button
              style={{
                ...styles.iconBtn,
                width: isMobile ? '30px' : '32px',
                height: isMobile ? '30px' : '32px',
              }}
              onClick={handleToggleFullscreen}
              title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              aria-label="Toggle fullscreen"
            >
              {isFullscreen ? '↙' : '↗'}
            </button>
          )}
        </div>
      </div>

      {/* Delicate hover whisper for flowers or wish lanterns */}
      {hoveredLantern && isWishOpen && !selectedLantern && (
        <div style={styles.hoverBadge}>
          <span
            style={{
              ...styles.hoverDot,
              background: '#ffc96b',
              boxShadow: '0 0 8px rgba(255, 200, 100, 0.85)',
            }}
          />
          <span>{hoveredLantern.title} · click to read</span>
        </div>
      )}

      {hoveredFlower && !selectedFlower && !isWishOpen && (
        <div style={styles.hoverBadge}>
          <span
            style={{
              ...styles.hoverDot,
              background: hoveredFlower.color,
            }}
          />
          <span>{hoveredFlower.species}</span>
        </div>
      )}

      {/* Quiet fading hint */}
      <div
        style={{
          ...styles.hintWrap,
          bottom: 'calc(28px + env(safe-area-inset-bottom))',
          opacity: hintVisible && !selectedFlower && !isWishOpen ? 0.84 : 0,
        }}
      >
        <span style={{ ...styles.hint, fontSize: isCompact ? '11px' : '12px' }}>
          {isMobile ? 'Swipe to wander · tap a flower' : 'Scroll to wander · tap a flower'}
        </span>
      </div>

      {/* Subtle hint in wish mode so user knows lanterns are clickable */}
      {isWishOpen && !selectedLantern && !hoveredLantern && (
        <div
          style={{
            ...styles.lanternHintWrap,
            bottom: 'calc(28px + env(safe-area-inset-bottom))',
          }}
        >
          <span style={{ ...styles.lanternHint, fontSize: isCompact ? '10.5px' : '11px' }}>
            {isMobile ? 'Tap a floating lantern to read its wish' : 'Click a floating lantern to read its wish'}
          </span>
        </div>
      )}

      {/* Selected flower botanical card & lantern wish card */}
      <FlowerCard />
      <LanternWishCard />
    </div>
  );
}

const styles = {
  root: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    overflow: 'hidden',
    zIndex: 10,
  },
  topGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '130px',
    background: 'linear-gradient(180deg, rgba(28, 18, 12, 0.34) 0%, rgba(28, 18, 12, 0) 100%)',
    pointerEvents: 'none',
  },
  bottomGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '110px',
    background: 'linear-gradient(0deg, rgba(28, 18, 12, 0.28) 0%, rgba(28, 18, 12, 0) 100%)',
    pointerEvents: 'none',
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    display: 'flex',
    justifyContent: 'space-between',
    pointerEvents: 'none',
  },
  header: {
    color: '#fff8ee',
    textShadow: '0 2px 16px rgba(32, 18, 8, 0.38)',
    flexShrink: 0,
  },
  title: {
    fontFamily: '"Cormorant Garamond", Georgia, serif',
    fontSize: '26px',
    fontWeight: 500,
    fontStyle: 'italic',
    letterSpacing: '0.4px',
    lineHeight: 1.05,
    margin: 0,
  },
  subtitle: {
    fontFamily: '"Plus Jakarta Sans", sans-serif',
    fontSize: '10px',
    fontWeight: 400,
    letterSpacing: '2.2px',
    textTransform: 'uppercase',
    opacity: 0.72,
    marginTop: '4px',
  },
  controls: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    pointerEvents: 'auto',
  },
  pill: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    height: '32px',
    padding: '0 13px',
    borderRadius: '999px',
    border: '1px solid rgba(255, 240, 220, 0.3)',
    background: 'rgba(30, 20, 14, 0.28)',
    backdropFilter: 'blur(8px)',
    WebkitBackdropFilter: 'blur(8px)',
    color: '#fff7eb',
    fontFamily: '"Plus Jakarta Sans", sans-serif',
    fontSize: '11.5px',
    letterSpacing: '0.4px',
    cursor: 'pointer',
    transition: 'background 0.2s ease, border-color 0.2s ease',
  },
  iconBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '32px',
    height: '32px',
    borderRadius: '999px',
    border: '1px solid rgba(255, 240, 220, 0.3)',
    background: 'rgba(30, 20, 14, 0.28)',
    backdropFilter: 'blur(8px)',
    WebkitBackdropFilter: 'blur(8px)',
    color: '#fff7eb',
    fontSize: '14px',
    cursor: 'pointer',
  },
  icon: {
    fontSize: '12px',
    opacity: 0.9,
  },
  hintWrap: {
    position: 'absolute',
    bottom: '74px',
    left: '50%',
    transform: 'translateX(-50%)',
    transition: 'opacity 1.1s ease',
    pointerEvents: 'none',
    whiteSpace: 'nowrap',
  },
  lanternHintWrap: {
    position: 'absolute',
    bottom: '72px',
    left: '50%',
    transform: 'translateX(-50%)',
    pointerEvents: 'none',
    whiteSpace: 'nowrap',
    maxWidth: '92vw',
    textAlign: 'center',
  },
  lanternHint: {
    fontFamily: '"Plus Jakarta Sans", sans-serif',
    fontSize: '11px',
    fontWeight: 300,
    letterSpacing: '1px',
    color: 'rgba(255, 232, 194, 0.78)',
    textShadow: '0 2px 10px rgba(10, 8, 22, 0.6)',
  },
  wishWrap: {
    position: 'absolute',
    bottom: '24px',
    left: '50%',
    transform: 'translateX(-50%)',
    pointerEvents: 'auto',
    zIndex: 12,
  },
  wishBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    height: '32px',
    padding: '0 15px',
    borderRadius: '999px',
    border: '1px solid rgba(255, 224, 178, 0.58)',
    background: 'rgba(34, 22, 18, 0.42)',
    backdropFilter: 'blur(10px)',
    WebkitBackdropFilter: 'blur(10px)',
    color: '#fff6e8',
    fontFamily: '"Cormorant Garamond", Georgia, serif',
    fontSize: '15px',
    fontStyle: 'italic',
    letterSpacing: '0.4px',
    cursor: 'pointer',
    boxShadow: '0 4px 18px rgba(255, 198, 128, 0.22)',
    transition: 'background 0.2s ease, border-color 0.2s ease',
    whiteSpace: 'nowrap',
  },
  wishBtnActive: {
    border: '1px solid rgba(255, 196, 214, 0.48)',
    background: 'rgba(24, 18, 36, 0.52)',
    boxShadow: '0 4px 16px rgba(255, 152, 186, 0.2)',
  },
  wishSparkle: {
    fontStyle: 'normal',
    fontSize: '13px',
    color: '#ffd984',
  },
  hint: {
    fontFamily: '"Plus Jakarta Sans", sans-serif',
    fontSize: '12px',
    fontWeight: 300,
    letterSpacing: '1.1px',
    color: '#fff8ef',
    textShadow: '0 2px 10px rgba(24, 14, 8, 0.45)',
    animation: 'gentlePulse 3.6s ease-in-out infinite',
  },
  hoverBadge: {
    position: 'absolute',
    bottom: '26px',
    left: '30px',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '8px',
    padding: '6px 12px',
    borderRadius: '999px',
    background: 'rgba(28, 19, 13, 0.34)',
    backdropFilter: 'blur(6px)',
    border: '1px solid rgba(255, 236, 212, 0.24)',
    color: '#fff7ec',
    fontFamily: '"Cormorant Garamond", Georgia, serif',
    fontSize: '17px',
    fontStyle: 'italic',
  },
  hoverDot: {
    width: '7px',
    height: '7px',
    borderRadius: '50%',
  },
};
