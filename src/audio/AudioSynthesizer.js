// Audio manager: plays ONLY the music track ("Those Eyes (feat. Zeph)" from /audio/those-eyes.mp3
// or a user-selected local audio file) with zero synthesized wind/woosh/rustle noise.
// Attempts immediate autoplay on page open; if the browser blocks unmuted autoplay, starts
// automatically on the very first tap, click, scroll, or keypress anywhere on the page.
export const SONG_URL = '/audio/those-eyes.mp3';
export const SONG_TITLE = 'Those Eyes (feat. Zeph) — New West, Zeph';

class GardenAudioPlayer {
  constructor() {
    this.songEl = null;
    this.songAvailable = null; // null = unchecked, true/false after probe
    this.songLoadedFromFile = false;
    this.songVolumeTarget = 0.65;
    this.fadeInterval = null;
    this.desiredEnabled = true;
    this.isPlaying = false;
    this.unlockBound = false;
    this.listeners = new Set();

    this.handleUnlock = this.handleUnlock.bind(this);
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    const state = {
      hasSong: this.songAvailable === true || this.songLoadedFromFile,
      isPlaying: this.isPlaying,
      songTitle: SONG_TITLE,
    };
    this.listeners.forEach((fn) => fn(state));
  }

  ensureSongElement() {
    if (this.songEl) return this.songEl;
    const audio = new Audio();
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = 0;
    audio.playsInline = true;

    audio.addEventListener('canplaythrough', () => {
      this.songAvailable = true;
      this.notify();
    });
    audio.addEventListener('play', () => {
      this.isPlaying = true;
      this.notify();
    });
    audio.addEventListener('pause', () => {
      this.isPlaying = false;
      this.notify();
    });
    audio.addEventListener('error', () => {
      if (!this.songLoadedFromFile) {
        this.songAvailable = false;
        this.isPlaying = false;
        this.notify();
      }
    });

    audio.src = SONG_URL;
    this.songEl = audio;
    return audio;
  }

  attachUnlockListeners() {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const opts = { passive: true, capture: true };
    window.addEventListener('pointerdown', this.handleUnlock, opts);
    window.addEventListener('touchstart', this.handleUnlock, opts);
    window.addEventListener('click', this.handleUnlock, opts);
    window.addEventListener('keydown', this.handleUnlock, opts);
    window.addEventListener('wheel', this.handleUnlock, opts);
  }

  detachUnlockListeners() {
    if (!this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = false;
    const opts = { capture: true };
    window.removeEventListener('pointerdown', this.handleUnlock, opts);
    window.removeEventListener('touchstart', this.handleUnlock, opts);
    window.removeEventListener('click', this.handleUnlock, opts);
    window.removeEventListener('keydown', this.handleUnlock, opts);
    window.removeEventListener('wheel', this.handleUnlock, opts);
  }

  handleUnlock() {
    if (!this.desiredEnabled) {
      this.detachUnlockListeners();
      return;
    }
    this.tryPlay();
  }

  tryPlay() {
    if (!this.desiredEnabled) return;
    const song = this.ensureSongElement();
    song
      .play()
      .then(() => {
        this.songAvailable = true;
        this.isPlaying = true;
        this.detachUnlockListeners();
        this.fadeSongTo(this.songVolumeTarget);
        this.notify();
      })
      .catch(() => {
        // Browser blocked autoplay until first user gesture; keep listener active
        this.attachUnlockListeners();
      });
  }

  loadLocalFile(file) {
    if (!file) return;
    const audio = this.ensureSongElement();
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
    }
    this.objectUrl = URL.createObjectURL(file);
    this.songLoadedFromFile = true;
    this.songAvailable = true;
    audio.src = this.objectUrl;
    audio.load();
    this.notify();
    if (this.desiredEnabled) {
      this.tryPlay();
    }
  }

  fadeSongTo(targetVol) {
    if (!this.songEl) return;
    if (this.fadeInterval) clearInterval(this.fadeInterval);
    this.fadeInterval = setInterval(() => {
      if (!this.songEl) {
        clearInterval(this.fadeInterval);
        return;
      }
      const cur = this.songEl.volume;
      const diff = targetVol - cur;
      if (Math.abs(diff) < 0.025) {
        this.songEl.volume = Math.max(0, Math.min(1, targetVol));
        clearInterval(this.fadeInterval);
        if (targetVol === 0) {
          this.songEl.pause();
        }
      } else {
        this.songEl.volume = Math.max(0, Math.min(1, cur + diff * 0.2));
      }
    }, 45);
  }

  setEnabled(enabled) {
    this.desiredEnabled = enabled;
    if (enabled) {
      this.tryPlay();
    } else {
      this.detachUnlockListeners();
      this.fadeSongTo(0);
    }
  }
}

export const gardenAudio = new GardenAudioPlayer();
