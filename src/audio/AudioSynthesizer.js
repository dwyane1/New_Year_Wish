// Audio manager: plays "Those Eyes (feat. Zeph)" from /audio/those-eyes.mp3 (or a user-selected
// local audio file) with smooth fade-in/out. Falls back seamlessly to synthesized WebAudio breeze,
// foliage rustle & birdsong if the MP3 file has not been placed in public/audio/ yet.
export const SONG_URL = '/audio/those-eyes.mp3';
export const SONG_TITLE = 'Those Eyes (feat. Zeph) — New West, Zeph';

class GardenAudioSynthesizer {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.isSetup = false;
    this.enabled = false;
    this.birdTimer = null;

    this.songEl = null;
    this.songAvailable = null; // null = unchecked, true/false after probe
    this.songLoadedFromFile = false;
    this.songVolumeTarget = 0.55;
    this.fadeInterval = null;
    this.listeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    const state = {
      hasSong: this.songAvailable === true || this.songLoadedFromFile,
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
    audio.addEventListener('canplaythrough', () => {
      this.songAvailable = true;
      this.notify();
    });
    audio.addEventListener('error', () => {
      if (!this.songLoadedFromFile) {
        this.songAvailable = false;
        this.notify();
      }
    });
    audio.src = SONG_URL;
    this.songEl = audio;
    return audio;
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
    if (this.enabled) {
      this.fadeSongTo(this.songVolumeTarget);
      audio.play().catch(() => {});
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0.14, this.ctx.currentTime, 0.35);
      }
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
      if (Math.abs(diff) < 0.02) {
        this.songEl.volume = Math.max(0, Math.min(1, targetVol));
        clearInterval(this.fadeInterval);
        if (targetVol === 0) {
          this.songEl.pause();
        }
      } else {
        this.songEl.volume = Math.max(0, Math.min(1, cur + diff * 0.16));
      }
    }, 50);
  }

  init() {
    if (this.isSetup) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0;
    this.masterGain.connect(this.ctx.destination);

    // 1) Warm rolling breeze
    const bufferSize = this.ctx.sampleRate * 3;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const out = noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      out[i] = (b0 + b1 + b2 + white * 0.015) * 0.65;
    }

    const breezeSrc = this.ctx.createBufferSource();
    breezeSrc.buffer = noiseBuffer;
    breezeSrc.loop = true;

    const breezeFilter = this.ctx.createBiquadFilter();
    breezeFilter.type = 'lowpass';
    breezeFilter.frequency.value = 340;
    breezeFilter.Q.value = 0.7;

    const breezeLfo = this.ctx.createOscillator();
    breezeLfo.frequency.value = 0.11;
    const breezeLfoGain = this.ctx.createGain();
    breezeLfoGain.gain.value = 140;
    breezeLfo.connect(breezeLfoGain);
    breezeLfoGain.connect(breezeFilter.frequency);

    const breezeGain = this.ctx.createGain();
    breezeGain.gain.value = 0.55;

    breezeSrc.connect(breezeFilter);
    breezeFilter.connect(breezeGain);
    breezeGain.connect(this.masterGain);

    // 2) Soft high-frequency leaf & petal rustle
    const rustleSrc = this.ctx.createBufferSource();
    rustleSrc.buffer = noiseBuffer;
    rustleSrc.loop = true;

    const rustleFilter = this.ctx.createBiquadFilter();
    rustleFilter.type = 'bandpass';
    rustleFilter.frequency.value = 2600;
    rustleFilter.Q.value = 0.9;

    const rustleLfo = this.ctx.createOscillator();
    rustleLfo.frequency.value = 0.19;
    const rustleLfoGain = this.ctx.createGain();
    rustleLfoGain.gain.value = 0.05;
    const rustleGain = this.ctx.createGain();
    rustleGain.gain.value = 0.06;
    rustleLfo.connect(rustleLfoGain);
    rustleLfoGain.connect(rustleGain.gain);

    rustleSrc.connect(rustleFilter);
    rustleFilter.connect(rustleGain);
    rustleGain.connect(this.masterGain);

    breezeSrc.start();
    breezeLfo.start();
    rustleSrc.start();
    rustleLfo.start();

    this.isSetup = true;
    this.scheduleChirp();
  }

  playChirp() {
    if (!this.ctx || !this.enabled || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const notes = 2 + Math.floor(Math.random() * 2);
    const baseFreq = 2400 + Math.random() * 1400;

    for (let i = 0; i < notes; i++) {
      const start = now + i * (0.11 + Math.random() * 0.06);
      const dur = 0.08 + Math.random() * 0.05;

      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * (0.95 + i * 0.08), start);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * (1.2 + Math.random() * 0.15), start + dur * 0.6);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.05, start + dur);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.025 + Math.random() * 0.015, start + dur * 0.25);
      env.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(env);
      env.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    }
  }

  scheduleChirp() {
    if (this.birdTimer) clearTimeout(this.birdTimer);
    const delay = 3800 + Math.random() * 5200;
    this.birdTimer = setTimeout(() => {
      // Quiet birdsong when the actual music track is playing
      if (!this.songAvailable) this.playChirp();
      this.scheduleChirp();
    }, delay);
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    const song = this.ensureSongElement();

    if (enabled) {
      this.init();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }

      // Attempt to play the song; fall back softly to full garden ambience if missing
      song
        .play()
        .then(() => {
          this.songAvailable = true;
          this.notify();
          this.fadeSongTo(this.songVolumeTarget);
          if (this.masterGain && this.ctx) {
            // Subtle gentle breeze underneath the music
            this.masterGain.gain.setTargetAtTime(0.14, this.ctx.currentTime, 0.35);
          }
        })
        .catch(() => {
          if (this.masterGain && this.ctx) {
            this.masterGain.gain.setTargetAtTime(0.45, this.ctx.currentTime, 0.35);
          }
        });
    } else {
      this.fadeSongTo(0);
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.25);
      }
    }
  }
}

export const gardenAudio = new GardenAudioSynthesizer();
