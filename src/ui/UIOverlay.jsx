import React, { useEffect, useRef, useState } from 'react';
import { useGardenStore } from '../state/useGardenStore';
import { gardenAudio, SONG_TITLE } from '../audio/AudioSynthesizer';
import { QUALITY_PRESETS } from '../config/qualityPresets';
import { FlowerCard } from './FlowerCard';
import { LanternWishCard } from './LanternWishCard';
import { useViewport } from '../hooks/useViewport';

const QUALITY_ORDER = ['low', 'medium', 'high'];

const SCENE_META = {
  garden: { title: 'Where flowers dream', subtitle: 'Enchanted Bloom Garden' },
  valley: { title: 'Where flowers dream', subtitle: 'Mountain Valley' },
  cliff: { title: 'Where flowers dream', subtitle: 'Above the Clouds · 2027' },
};

export function UIOverlay() {
  const activeScene = useGardenStore((s) => s.activeScene);
  const goToScene = useGardenStore((s) => s.goToScene);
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

  useEffect(() => {
    const timer = setTimeout(() => setHintVisible(false), 9500);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (hasInteracted) setHintVisible(false);
  }, [hasInteracted]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const handleSongFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    gardenAudio.loadLocalFile(file);
    if (!audioEnabled) toggleAudio();
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleCycleQuality = () => {
    const idx = QUALITY_ORDER.indexOf(qualityName);
    setQualityName(QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length]);
  };

  const meta = SCENE_META[activeScene] || SCENE_META.garden;
  const pillH = isMobile ? '29px' : '32px';
  const pillPad = isCompact ? '0 9px' : '0 12px';
  const pillFs = isCompact ? '10.5px' : '11.5px';

  return (
    <div style={styles.root}>
      {/* Soft edge scrims */}
      <div style={styles.topGradient} />
      <div style={styles.bottomGradient} />

      {/* Top bar: title left, chapter nav + Open your wish + controls right */}
      <div
        style={{
          ...styles.topBar,
          padding: isCompact
            ? 'calc(12px + env(safe-area-inset-top)) 12px 0'
            : isMobile
            ? 'calc(16px + env(safe-area-inset-top)) 18px 0'
            : 'calc(22px + env(safe-area-inset-top)) 26px 0',
          flexDirection: isCompact ? 'column' : 'row',
          gap: isCompact ? '8px' : '14px',
        }}
      >
        <header style={styles.header}>
          <h1 style={{ ...styles.title, fontSize: isCompact ? '20px' : isMobile ? '22px' : '26px' }}>
            {meta.title}
          </h1>
          <p
            style={{
              ...styles.subtitle,
              fontSize: isCompact ? '8.5px' : '10px',
              letterSpacing: isCompact ? '1.7px' : '2.2px',
            }}
          >
            {meta.subtitle}
          </p>
        </header>

        <div style={{ ...styles.controls, gap: isCompact ? '5px' : '7px', flexWrap: 'wrap' }}>
          {/* Compact 3-act journey switcher */}
          <div style={styles.stepGroup}>
            {[
              { id: 'garden', label: isCompact ? '1' : 'Garden' },
              { id: 'valley', label: isCompact ? '2' : 'Valley' },
              { id: 'cliff', label: isCompact ? '3' : 'Cliff' },
            ].map((step) => {
              const active = activeScene === step.id;
              return (
                <button
                  key={step.id}
                  onClick={() => goToScene(step.id, step.id === 'cliff' ? { openWish: false } : {})}
                  style={{
                    ...styles.stepBtn,
                    height: pillH,
                    padding: isCompact ? '0 9px' : '0 11px',
                    fontSize: pillFs,
                    ...(active ? styles.stepBtnActive : {}),
                  }}
                >
                  {step.label}
                </button>
              );
            })}
          </div>

          {/* Always-visible top-bar Wish button (goes to Cliffside Bench & opens the wish!) */}
          <button
            style={{
              ...styles.wishBtn,
              height: pillH,
              padding: isCompact ? '0 11px' : '0 14px',
              fontSize: isCompact ? '13px' : '14.5px',
              ...(activeScene === 'cliff' && isWishOpen ? styles.wishBtnActive : {}),
            }}
            onClick={toggleWish}
            aria-label={activeScene === 'cliff' && isWishOpen ? 'Close wish' : 'Open your wish'}
          >
            <span style={styles.wishSparkle}>{activeScene === 'cliff' && isWishOpen ? '×' : '✦'}</span>
            <span>{activeScene === 'cliff' && isWishOpen ? 'Close wish' : 'Open your wish'}</span>
          </button>

          {activeScene === 'garden' && (
            <button
              style={{ ...styles.pill, height: pillH, padding: pillPad, fontSize: pillFs }}
              onClick={toggleNightMode}
              title={isNightMode ? 'Switch to golden hour' : 'Switch to moonlit night'}
            >
              <span style={styles.icon}>{isNightMode ? '☀' : '☾'}</span>
              <span>{isNightMode ? 'Day' : 'Night'}</span>
            </button>
          )}

          <button
            style={{ ...styles.pill, height: pillH, padding: pillPad, fontSize: pillFs }}
            onClick={handleCycleQuality}
            title="Switch rendering quality"
          >
            {QUALITY_PRESETS[qualityName]?.label || 'High'}
          </button>

          <button
            style={{ ...styles.pill, height: pillH, padding: pillPad, fontSize: pillFs }}
            onClick={toggleAudio}
            title={hasSong ? `Toggle ${SONG_TITLE}` : 'Toggle music'}
          >
            <span style={styles.icon}>{audioEnabled && isPlaying ? '♫' : '♪'}</span>
            <span>
              {audioEnabled ? (hasSong ? (isCompact ? 'Song' : 'Those Eyes') : 'Music') : 'Muted'}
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
                style={{ ...styles.iconBtn, width: pillH, height: pillH }}
                onClick={() => fileInputRef.current?.click()}
                title="Load local audio file"
              >
                +
              </button>
            </>
          )}

          {!isCompact && (
            <button
              style={{ ...styles.iconBtn, width: pillH, height: pillH }}
              onClick={handleToggleFullscreen}
              title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            >
              {isFullscreen ? '↙' : '↗'}
            </button>
          )}
        </div>
      </div>

      {/* Gentle contextual hint — NO transition curtains, NO loading spinners, ONE continuous path! */}
      {activeScene === 'garden' && !selectedFlower && (
        <div
          style={{
            ...styles.hintWrap,
            bottom: 'calc(24px + env(safe-area-inset-bottom))',
            opacity: hintVisible ? 0.84 : 0,
          }}
        >
          <span style={{ ...styles.hint, fontSize: isCompact ? '11px' : '12px' }}>
            {isMobile ? 'Swipe forward along the path · tap a flower' : 'Scroll forward along the path · tap a flower'}
          </span>
        </div>
      )}

      {activeScene === 'valley' && (
        <div
          style={{
            ...styles.hintWrap,
            bottom: 'calc(24px + env(safe-area-inset-bottom))',
            opacity: 0.84,
          }}
        >
          <span style={{ ...styles.hint, fontSize: isCompact ? '11px' : '12px' }}>
            {isMobile ? 'Keep swiping to reach the cliff' : 'Keep scrolling to reach the cliff'}
          </span>
        </div>
      )}

      {activeScene === 'cliff' && !selectedLantern && !hoveredLantern && (
        <div
          style={{
            ...styles.hintWrap,
            bottom: 'calc(22px + env(safe-area-inset-bottom))',
            opacity: 0.82,
          }}
        >
          <span style={{ ...styles.hint, fontSize: isCompact ? '10.5px' : '11.5px' }}>
            {isWishOpen
              ? isMobile
                ? 'Tap a floating lantern to read its wish'
                : 'Click a floating lantern to read its wish'
              : 'Tap "Open your wish" above to light the sky'}
          </span>
        </div>
      )}

      {/* Subtle hover badges on desktop */}
      {hoveredLantern && !selectedLantern && activeScene === 'cliff' && (
        <div style={styles.hoverBadge}>
          <span style={{ ...styles.hoverDot, background: '#ffd278' }} />
          <span>{hoveredLantern.title} · click to read wish</span>
        </div>
      )}

      {hoveredFlower && !selectedFlower && activeScene === 'garden' && (
        <div style={styles.hoverBadge}>
          <span style={{ ...styles.hoverDot, background: hoveredFlower.color }} />
          <span>{hoveredFlower.species}</span>
        </div>
      )}

      {/* Cards */}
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
    background: 'linear-gradient(180deg, rgba(20, 14, 24, 0.42) 0%, rgba(20, 14, 24, 0) 100%)',
    pointerEvents: 'none',
  },
  bottomGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '120px',
    background: 'linear-gradient(0deg, rgba(16, 12, 24, 0.42) 0%, rgba(16, 12, 24, 0) 100%)',
    pointerEvents: 'none',
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    pointerEvents: 'none',
  },
  header: {
    color: '#fff8ee',
    textShadow: '0 2px 16px rgba(24, 14, 18, 0.45)',
    flexShrink: 0,
  },
  title: {
    fontFamily: '"Cormorant Garamond", Georgia, serif',
    fontWeight: 500,
    fontStyle: 'italic',
    letterSpacing: '0.4px',
    lineHeight: 1.05,
    margin: 0,
  },
  subtitle: {
    fontFamily: '"Plus Jakarta Sans", sans-serif',
    fontWeight: 400,
    textTransform: 'uppercase',
    opacity: 0.74,
    marginTop: '4px',
  },
  controls: {
    display: 'flex',
    alignItems: 'center',
    pointerEvents: 'auto',
  },
  stepGroup: {
    display: 'inline-flex',
    borderRadius: '999px',
    border: '1px solid rgba(255, 240, 220, 0.28)',
    background: 'rgba(24, 18, 28, 0.34)',
    backdropFilter: 'blur(8px)',
    WebkitBackdropFilter: 'blur(8px)',
    overflow: 'hidden',
  },
  stepBtn: {
    border: 'none',
    background: 'transparent',
    color: 'rgba(255, 247, 235, 0.76)',
    fontFamily: '"Plus Jakarta Sans", sans-serif',
    letterSpacing: '0.3px',
    cursor: 'pointer',
    transition: 'background 0.2s ease, color 0.2s ease',
  },
  stepBtnActive: {
    background: 'rgba(255, 214, 162, 0.24)',
    color: '#fff8ec',
    fontWeight: 500,
  },
  pill: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '5px',
    borderRadius: '999px',
    border: '1px solid rgba(255, 240, 220, 0.3)',
    background: 'rgba(24, 18, 28, 0.34)',
    backdropFilter: 'blur(8px)',
    WebkitBackdropFilter: 'blur(8px)',
    color: '#fff7eb',
    fontFamily: '"Plus Jakarta Sans", sans-serif',
    letterSpacing: '0.3px',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  iconBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: '999px',
    border: '1px solid rgba(255, 240, 220, 0.3)',
    background: 'rgba(24, 18, 28, 0.34)',
    backdropFilter: 'blur(8px)',
    WebkitBackdropFilter: 'blur(8px)',
    color: '#fff7eb',
    fontSize: '13px',
    cursor: 'pointer',
  },
  wishBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    borderRadius: '999px',
    border: '1px solid rgba(255, 224, 178, 0.58)',
    background: 'rgba(34, 22, 18, 0.44)',
    backdropFilter: 'blur(10px)',
    WebkitBackdropFilter: 'blur(10px)',
    color: '#fff6e8',
    fontFamily: '"Cormorant Garamond", Georgia, serif',
    fontStyle: 'italic',
    letterSpacing: '0.4px',
    cursor: 'pointer',
    boxShadow: '0 4px 18px rgba(255, 198, 128, 0.22)',
    whiteSpace: 'nowrap',
  },
  wishBtnActive: {
    border: '1px solid rgba(255, 196, 214, 0.48)',
    background: 'rgba(24, 18, 36, 0.52)',
  },
  wishSparkle: {
    fontStyle: 'normal',
    fontSize: '12px',
    color: '#ffd984',
  },
  icon: {
    fontSize: '11.5px',
    opacity: 0.9,
  },
  nextWrap: {
    position: 'absolute',
    left: '50%',
    transform: 'translateX(-50%)',
    pointerEvents: 'auto',
  },
  nextBtn: {
    height: '34px',
    padding: '0 16px',
    borderRadius: '999px',
    border: '1px solid rgba(255, 224, 178, 0.46)',
    background: 'rgba(26, 18, 32, 0.46)',
    backdropFilter: 'blur(10px)',
    WebkitBackdropFilter: 'blur(10px)',
    color: '#fff7eb',
    fontFamily: '"Cormorant Garamond", Georgia, serif',
    fontStyle: 'italic',
    letterSpacing: '0.4px',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  valleyBar: {
    position: 'absolute',
    left: '50%',
    transform: 'translateX(-50%)',
    borderRadius: '18px',
    border: '1px solid rgba(255, 228, 196, 0.25)',
    background: 'rgba(20, 14, 28, 0.46)',
    backdropFilter: 'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)',
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    pointerEvents: 'auto',
  },
  valleyRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
  },
  miniBtn: {
    borderRadius: '50%',
    border: '1px solid rgba(255, 232, 200, 0.35)',
    background: 'rgba(255, 255, 255, 0.12)',
    color: '#fff7ec',
    fontSize: '10px',
    cursor: 'pointer',
    flexShrink: 0,
  },
  scrubber: {
    flex: 1,
    accentColor: '#ffbe7d',
    cursor: 'pointer',
    height: '4px',
  },
  chapterRow: {
    display: 'flex',
    justifyContent: 'center',
    gap: '8px',
    flexWrap: 'wrap',
  },
  chapterChip: {
    border: '1px solid rgba(255, 232, 200, 0.2)',
    background: 'rgba(255, 255, 255, 0.06)',
    color: 'rgba(255, 245, 232, 0.85)',
    borderRadius: '999px',
    padding: '3px 10px',
    fontSize: '11px',
    fontFamily: '"Plus Jakarta Sans", sans-serif',
    cursor: 'pointer',
  },
  centerStatus: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '12px',
    pointerEvents: 'auto',
  },
  spinner: {
    width: '28px',
    height: '28px',
    borderRadius: '50%',
    border: '2px solid rgba(255, 224, 178, 0.25)',
    borderTopColor: '#ffd18b',
    animation: 'valleySpin 0.9s linear infinite',
  },
  statusText: {
    fontFamily: '"Cormorant Garamond", Georgia, serif',
    fontStyle: 'italic',
    fontSize: '19px',
    color: '#fff4e4',
  },
  hintWrap: {
    position: 'absolute',
    left: '50%',
    transform: 'translateX(-50%)',
    transition: 'opacity 1.1s ease',
    pointerEvents: 'none',
    whiteSpace: 'nowrap',
  },
  hint: {
    fontFamily: '"Plus Jakarta Sans", sans-serif',
    fontWeight: 300,
    letterSpacing: '0.9px',
    color: '#fff8ef',
    textShadow: '0 2px 10px rgba(18, 10, 14, 0.6)',
  },
  hoverBadge: {
    position: 'absolute',
    bottom: 'calc(56px + env(safe-area-inset-bottom))',
    left: '24px',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '8px',
    padding: '6px 12px',
    borderRadius: '999px',
    background: 'rgba(28, 19, 13, 0.42)',
    backdropFilter: 'blur(6px)',
    border: '1px solid rgba(255, 236, 212, 0.24)',
    color: '#fff7ec',
    fontFamily: '"Cormorant Garamond", Georgia, serif',
    fontSize: '16px',
    fontStyle: 'italic',
  },
  hoverDot: {
    width: '7px',
    height: '7px',
    borderRadius: '50%',
  },
};
