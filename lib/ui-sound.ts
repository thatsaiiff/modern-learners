"use client";

let sharedAudioCtx: AudioContext | null = null;
let unlocked = false;
let ambientActive = false;
let fluteTimer: ReturnType<typeof setTimeout> | null = null;
let fluteStep = 0;
let fluteBreathBuffer: AudioBuffer | null = null;
let ambientMasterGain: GainNode | null = null;

function ensureAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  sharedAudioCtx ??= new Ctx();
  if (sharedAudioCtx.state === "suspended") {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * Unlocks Web Audio cleanly on iOS Safari / WKWebView inside the very first
 * synchronous touchstart / pointerdown / click user gesture.
 */
export function unlockIosAudio(): void {
  try {
    const ctx = ensureAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    if (!unlocked) {
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
      unlocked = true;
    }
  } catch {
    // Ignore audio context block
  }
}

// Peaceful original copyright-free Bansuri / pentatonic flute phrase (Hz & duration in sec)
const FLUTE_MELODY: Array<{ freq: number | null; dur: number }> = [
  { freq: 523.25, dur: 1.15 }, // C5 (Sa)
  { freq: 659.25, dur: 0.95 }, // E5 (Ga)
  { freq: 783.99, dur: 1.35 }, // G5 (Pa)
  { freq: 880.0, dur: 1.05 },  // A5 (Dha)
  { freq: 783.99, dur: 1.4 },  // G5 (Pa)
  { freq: null, dur: 0.45 },   // gentle breath pause
  { freq: 659.25, dur: 0.9 },  // E5 (Ga)
  { freq: 587.33, dur: 1.05 }, // D5 (Re)
  { freq: 523.25, dur: 1.55 }, // C5 (Sa)
  { freq: null, dur: 0.55 },   // gentle pause
  { freq: 587.33, dur: 0.85 }, // D5 (Re)
  { freq: 659.25, dur: 1.05 }, // E5 (Ga)
  { freq: 783.99, dur: 1.25 }, // G5 (Pa)
  { freq: 659.25, dur: 0.95 }, // E5 (Ga)
  { freq: 587.33, dur: 1.05 }, // D5 (Re)
  { freq: 523.25, dur: 1.8 },  // C5 (Sa)
  { freq: null, dur: 0.9 },    // quiet phrase rest
];

function getBreathBuffer(ctx: AudioContext): AudioBuffer {
  if (fluteBreathBuffer && fluteBreathBuffer.sampleRate === ctx.sampleRate) {
    return fluteBreathBuffer;
  }
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    // Soft pink-ish smoothing
    last = (last + 0.08 * white) / 1.08;
    data[i] = last * 1.8;
  }
  fluteBreathBuffer = buf;
  return buf;
}

function playFluteNote(ctx: AudioContext, dest: AudioNode, freq: number, dur: number): void {
  const now = ctx.currentTime;
  const noteGain = ctx.createGain();
  noteGain.gain.setValueAtTime(0.0001, now);
  // Slow breathy flute attack -> gentle sustain -> soft fade out
  noteGain.gain.linearRampToValueAtTime(1.0, now + Math.min(0.24, dur * 0.26));
  noteGain.gain.setValueAtTime(0.88, now + Math.max(0.26, dur * 0.62));
  noteGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

  // Expressive warm vibrato (delayed slightly like real bansuri breath)
  const vib = ctx.createOscillator();
  const vibGain = ctx.createGain();
  vib.frequency.value = 4.8;
  vibGain.gain.setValueAtTime(0.5, now);
  vibGain.gain.linearRampToValueAtTime(3.6, now + 0.35);
  vib.connect(vibGain);

  // Fundamental flute tone (lowpassed triangle/sine warmth)
  const osc1 = ctx.createOscillator();
  osc1.type = "sine";
  // Gentle subtle glide into the note (meend feel)
  osc1.frequency.setValueAtTime(freq * 0.985, now);
  osc1.frequency.exponentialRampToValueAtTime(freq, now + 0.11);
  vibGain.connect(osc1.frequency);

  // Soft 2nd harmonic overtone at 14%
  const osc2 = ctx.createOscillator();
  osc2.type = "sine";
  osc2.frequency.setValueAtTime(freq * 2, now);
  const overtoneGain = ctx.createGain();
  overtoneGain.gain.value = 0.14;

  // Airy bamboo flute breath noise (bandpass centered near 2x pitch)
  const breath = ctx.createBufferSource();
  breath.buffer = getBreathBuffer(ctx);
  breath.loop = true;
  const breathFilter = ctx.createBiquadFilter();
  breathFilter.type = "bandpass";
  breathFilter.frequency.value = Math.min(2600, freq * 2.4);
  breathFilter.Q.value = 2.2;
  const breathGain = ctx.createGain();
  breathGain.gain.value = 0.16;

  // Gentle low-pass to keep the flute velvety and never harsh
  const toneFilter = ctx.createBiquadFilter();
  toneFilter.type = "lowpass";
  toneFilter.frequency.value = 2200;

  osc1.connect(toneFilter);
  osc2.connect(overtoneGain);
  overtoneGain.connect(toneFilter);
  breath.connect(breathFilter);
  breathFilter.connect(breathGain);
  breathGain.connect(toneFilter);

  toneFilter.connect(noteGain);
  noteGain.connect(dest);

  vib.start(now);
  osc1.start(now);
  osc2.start(now);
  breath.start(now);

  const stopAt = now + dur + 0.05;
  vib.stop(stopAt);
  osc1.stop(stopAt);
  osc2.stop(stopAt);
  breath.stop(stopAt);
}

function scheduleNextFluteStep(): void {
  if (!ambientActive) return;
  const ctx = ensureAudioContext();
  if (!ctx || !ambientMasterGain) return;

  if (ctx.state === "running") {
    const step = FLUTE_MELODY[fluteStep % FLUTE_MELODY.length];
    fluteStep = (fluteStep + 1) % FLUTE_MELODY.length;
    if (step.freq !== null) {
      playFluteNote(ctx, ambientMasterGain, step.freq, step.dur);
    }
    fluteTimer = setTimeout(scheduleNextFluteStep, Math.max(350, step.dur * 880));
  } else {
    // Context suspended until user gesture; check again shortly
    fluteTimer = setTimeout(scheduleNextFluteStep, 600);
  }
}

const AMBIENT_YT_VIDEO_ID = "sjkrrmBnpGE";
const AMBIENT_MAX_SECONDS = 1800; // First 30 minutes only

interface YouTubePlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  setVolume: (vol: number) => void;
  unMute: () => void;
  seekTo: (sec: number, allowSeekAhead?: boolean) => void;
  getCurrentTime?: () => number;
}

interface WindowWithYT extends Window {
  YT?: {
    Player: new (
      el: HTMLElement | string,
      opts: Record<string, unknown>
    ) => YouTubePlayerInstance;
    PlayerState?: { ENDED: number; PLAYING: number };
  };
  onYouTubeIframeAPIReady?: () => void;
}

let ytPlayer: YouTubePlayerInstance | null = null;
let ytInitStarted = false;
let ytBoundaryTimer: ReturnType<typeof setInterval> | null = null;

function ensureYouTubeAmbientPlayer(): void {
  if (typeof window === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
  const win = window as WindowWithYT;

  const mountPlayer = () => {
    if (ytPlayer || !win.YT?.Player) return;
    let host = document.getElementById("ml-yt-ambient-host");
    if (!host) {
      host = document.createElement("div");
      host.id = "ml-yt-ambient-host";
      host.setAttribute("aria-hidden", "true");
      host.style.cssText =
        "position:fixed;bottom:0;right:0;width:1px;height:1px;opacity:0.001;pointer-events:none;overflow:hidden;z-index:-1;";
      document.body.appendChild(host);
    }
    const inner = document.createElement("div");
    inner.id = "ml-yt-ambient-iframe";
    host.appendChild(inner);

    ytPlayer = new win.YT.Player(inner, {
      height: "1",
      width: "1",
      videoId: AMBIENT_YT_VIDEO_ID,
      playerVars: {
        autoplay: 0,
        controls: 0,
        disablekb: 1,
        fs: 0,
        modestbranding: 1,
        playsinline: 1,
        rel: 0,
        start: 0,
        end: AMBIENT_MAX_SECONDS,
        loop: 1,
        playlist: AMBIENT_YT_VIDEO_ID,
      },
      events: {
        onReady: () => {
          try {
            ytPlayer?.setVolume(5);
            if (ambientActive) {
              ytPlayer?.unMute();
              ytPlayer?.playVideo();
            }
          } catch {
            // Ignore autoplay guard until user gesture
          }
        },
        onStateChange: (ev: { data: number }) => {
          // Loop strictly within the first 30 minutes (0..1800s)
          if (ev.data === (win.YT?.PlayerState?.ENDED ?? 0) && ambientActive) {
            try {
              ytPlayer?.seekTo(0, true);
              ytPlayer?.playVideo();
            } catch {
              // Ignore seek errors
            }
          }
        },
      },
    });
  };

  if (win.YT?.Player) {
    mountPlayer();
    return;
  }

  if (!ytInitStarted) {
    ytInitStarted = true;
    const prevReady = win.onYouTubeIframeAPIReady;
    win.onYouTubeIframeAPIReady = () => {
      try {
        prevReady?.();
      } catch {
        // Ignore prior callback error
      }
      mountPlayer();
    };
    const scriptId = "ml-yt-iframe-api";
    if (!document.getElementById(scriptId)) {
      const tag = document.createElement("script");
      tag.id = scriptId;
      tag.src = "https://www.youtube.com/iframe_api";
      tag.async = true;
      document.head.appendChild(tag);
    }
  }
}

/**
 * Starts or stops copyright-free background study music using the first 30 minutes
 * of YouTube video `sjkrrmBnpGE` at a soft 5% ambient volume.
 */
export function setAmbientSoundEnabled(enable: boolean): void {
  try {
    if (!enable) {
      ambientActive = false;
      if (fluteTimer) {
        clearTimeout(fluteTimer);
        fluteTimer = null;
      }
      if (ytBoundaryTimer) {
        clearInterval(ytBoundaryTimer);
        ytBoundaryTimer = null;
      }
      if (ytPlayer) {
        try {
          ytPlayer.pauseVideo();
        } catch {
          // Ignore pause error
        }
      }
      if (ambientMasterGain && sharedAudioCtx) {
        const now = sharedAudioCtx.currentTime;
        ambientMasterGain.gain.cancelScheduledValues(now);
        ambientMasterGain.gain.linearRampToValueAtTime(0.0001, now + 0.3);
        const old = ambientMasterGain;
        ambientMasterGain = null;
        setTimeout(() => {
          try {
            old.disconnect();
          } catch {
            // Already disconnected
          }
        }, 350);
      }
      return;
    }

    ambientActive = true;
    unlockIosAudio();
    ensureYouTubeAmbientPlayer();
    if (ytPlayer) {
      try {
        ytPlayer.setVolume(5);
        ytPlayer.unMute();
        ytPlayer.playVideo();
      } catch {
        // Will play cleanly when ready
      }
    }
    if (!ytBoundaryTimer && typeof window !== "undefined") {
      ytBoundaryTimer = setInterval(() => {
        if (!ambientActive || !ytPlayer?.getCurrentTime) return;
        try {
          if (ytPlayer.getCurrentTime() >= AMBIENT_MAX_SECONDS) {
            ytPlayer.seekTo(0, true);
          }
        } catch {
          // Ignore timing read failure
        }
      }, 4000);
    }
  } catch {
    // Ignore browser audio restrictions cleanly
  }
}

/**
 * Plays a soothing micro-chime synced to clicks, sheet gusts, checkboxes, or switches.
 */
export function playSoothingChime(
  kind: "tap" | "toggle" | "gust" | "success" = "tap",
  noteIndex?: number
) {
  try {
    unlockIosAudio();
    const ctx = ensureAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    const pentatonic = [329.63, 392.0, 440.0, 523.25, 587.33, 659.25];
    if (kind === "gust") {
      const freq = pentatonic[(noteIndex ?? 0) % pentatonic.length];
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.1, now + 0.16);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.04, now + 0.016);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.38);
      return;
    }

    if (kind === "toggle") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(587.33, now + 0.08);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.032, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
      return;
    }

    if (kind === "success") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.08);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.038, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
      return;
    }

    osc.type = "sine";
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.045);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.025, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  } catch {
    // Ignore audio errors cleanly
  }
}
