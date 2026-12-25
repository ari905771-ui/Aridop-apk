export type VideoAspectRatio = '16:9' | '9:16' | '1:1';
export type VideoMotionStyle = 'zoom-in' | 'pan-right' | 'action-pulse';

export interface RenderAnimeVideoOptions {
  imageDataUrl?: string | null;
  title: string;
  subtitleLines: string[];
  modelName: string;
  dubbingVoice?: string;
  aspectRatio?: VideoAspectRatio;
  durationSec?: number;
  motionStyle?: VideoMotionStyle;
  onProgress?: (percent: number) => void;
}

export interface RenderedAnimeVideo {
  blob: Blob;
  url: string;
  mimeType: string;
  ext: 'webm' | 'mp4';
  durationSec: number;
  width: number;
  height: number;
  hasAudio: boolean;
  posterDataUrl: string;
}

function getDimensions(aspectRatio: VideoAspectRatio): { width: number; height: number } {
  switch (aspectRatio) {
    case '9:16':
      return { width: 540, height: 960 };
    case '1:1':
      return { width: 720, height: 720 };
    case '16:9':
    default:
      return { width: 854, height: 480 };
  }
}

function pickSupportedMimeType(withAudio: boolean): { mimeType: string; ext: 'webm' | 'mp4' } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates: { mimeType: string; ext: 'webm' | 'mp4' }[] = withAudio
    ? [
        { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', ext: 'mp4' },
        { mimeType: 'video/mp4', ext: 'mp4' },
        { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
        { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
        { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
        { mimeType: 'video/webm', ext: 'webm' },
      ]
    : [
        { mimeType: 'video/mp4', ext: 'mp4' },
        { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
        { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
        { mimeType: 'video/webm', ext: 'webm' },
      ];

  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mimeType)) {
        return c;
      }
    } catch {
      // Ignore unsupported mime probe error
    }
  }
  return { mimeType: '', ext: 'webm' };
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar untuk render video.'));
    img.src = src;
  });
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines.slice(0, 3);
}

function createParticles(count: number) {
  return Array.from({ length: count }, (_, idx) => ({
    x: ((idx * 73) % 100) / 100,
    y: ((idx * 41) % 100) / 100,
    size: 1.8 + ((idx * 17) % 6),
    speed: 0.08 + ((idx * 13) % 10) * 0.018,
    alpha: 0.3 + ((idx * 29) % 10) * 0.06,
    hue: idx % 3 === 0 ? 205 : idx % 3 === 1 ? 280 : 35,
  }));
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  width: number,
  height: number,
  scale: number,
  offsetX: number,
  offsetY: number,
  rotation = 0
) {
  const imgRatio = img.width / Math.max(1, img.height);
  const canvasRatio = width / Math.max(1, height);

  let drawW = width;
  let drawH = height;
  if (imgRatio > canvasRatio) {
    drawH = height;
    drawW = height * imgRatio;
  } else {
    drawW = width;
    drawH = width / imgRatio;
  }

  drawW *= scale;
  drawH *= scale;

  ctx.save();
  ctx.translate(width / 2 + offsetX, height / 2 + offsetY);
  if (rotation !== 0) ctx.rotate(rotation);
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

export function extractSubtitleLines(text: string, fallback: string): string[] {
  const raw = text
    .split(/\n+/)
    .map((line) => line.replace(/^[#*\-\d.)\s]+/, '').trim())
    .filter((line) => line.length >= 6);
  if (raw.length === 0) return [fallback.slice(0, 110)];
  return raw.slice(0, 6).map((line) => (line.length > 105 ? `${line.slice(0, 102)}...` : line));
}

interface ActionFxFlags {
  hasFight: boolean;
  hasRun: boolean;
  hasFire: boolean;
  hasRain: boolean;
  hasMagic: boolean;
}

export function detectActionFlags(prompt: string): ActionFxFlags {
  const lower = prompt.toLowerCase();
  return {
    hasFight: /tarung|duel|serang|pukul|tendang|pedang|tembak|ledak|battle|fight|clash|lompat|aksi|lawan|kabur/.test(lower),
    hasRun: /lari|kejar|kabur|cepat|terbang|melompat|run|chase|dash/.test(lower),
    hasFire: /api|panas|goreng|ledak|bakar|merah|fire|flame|sunset|senja/.test(lower),
    hasRain: /hujan|malam|gelap|badai|petir|kabut|rain|night|storm/.test(lower),
    hasMagic: /sihir|aura|energi|neon|cyberpunk|cahaya|bintang|magic|glow|power/.test(lower),
  };
}

/**
 * Generates an anime-style soundtrack (cinematic synth pad + beat + whoosh/impact SFX)
 * into a MediaStreamAudioTrack so rendered video files contain REAL playable audio.
 */
function createAnimeAudioTrack(
  durationSec: number,
  voiceProfile: string,
  fx: ActionFxFlags
): {
  track: MediaStreamTrack | null;
  cleanup: () => void;
} {
  const AudioCtx =
    typeof window !== 'undefined'
      ? window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;
  if (!AudioCtx) {
    return { track: null, cleanup: () => {} };
  }

  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const dest = ctx.createMediaStreamDestination();
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.32, ctx.currentTime);
    masterGain.connect(dest);

    const start = ctx.currentTime + 0.05;
    const isEpic = /berat|epic|misterius/i.test(voiceProfile) || fx.hasFight;
    const isCeria = /ceria|imut/i.test(voiceProfile);

    // Chord progression suited for anime mood
    const chords = isEpic
      ? [
          [110, 164.81, 220], // Am
          [87.31, 130.81, 174.61], // F
          [130.81, 196, 261.63], // C
          [98, 146.83, 196], // G
        ]
      : isCeria
      ? [
          [261.63, 329.63, 392], // C
          [220, 261.63, 329.63], // Am
          [174.61, 220, 261.63], // F
          [196, 246.94, 293.66], // G
        ]
      : [
          [146.83, 220, 261.63], // Dm7
          [174.61, 220, 293.66], // F6
          [130.81, 196, 246.94], // Cmaj7
          [110, 164.81, 220], // Am
        ];

    const chordLen = Math.max(1.2, durationSec / 4);
    chords.forEach((notes, chordIdx) => {
      const cStart = start + chordIdx * chordLen;
      if (cStart > start + durationSec) return;
      notes.forEach((freq) => {
        if (!ctx) return;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        osc.type = isEpic ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(freq, cStart);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(isEpic ? 750 : 1200, cStart);
        g.gain.setValueAtTime(0.001, cStart);
        g.gain.linearRampToValueAtTime(0.11, cStart + 0.18);
        g.gain.linearRampToValueAtTime(0.07, cStart + chordLen * 0.85);
        g.gain.exponentialRampToValueAtTime(0.001, Math.min(start + durationSec, cStart + chordLen));
        osc.connect(filter);
        filter.connect(g);
        g.connect(masterGain);
        osc.start(cStart);
        osc.stop(Math.min(start + durationSec + 0.1, cStart + chordLen + 0.05));
      });
    });

    // Driving anime bass pulse & scene cut SFX
    const bpm = fx.hasFight || fx.hasRun ? 132 : 104;
    const beatSec = 60 / bpm;
    for (let t = 0; t < durationSec - 0.1; t += beatSec) {
      const bt = start + t;
      const kick = ctx.createOscillator();
      const kg = ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(fx.hasFight ? 145 : 115, bt);
      kick.frequency.exponentialRampToValueAtTime(42, bt + 0.14);
      kg.gain.setValueAtTime(0.32, bt);
      kg.gain.exponentialRampToValueAtTime(0.001, bt + 0.18);
      kick.connect(kg);
      kg.connect(masterGain);
      kick.start(bt);
      kick.stop(bt + 0.2);
    }

    // Dramatic noise whoosh/impact on scene cuts (0%, 33%, 66%)
    const bufferSize = Math.floor(ctx.sampleRate * 0.45);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    [0.05, durationSec * 0.34, durationSec * 0.67].forEach((cutSec) => {
      if (!ctx || cutSec >= durationSec) return;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(320, start + cutSec);
      filter.frequency.exponentialRampToValueAtTime(2200, start + cutSec + 0.25);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, start + cutSec);
      ng.gain.linearRampToValueAtTime(0.28, start + cutSec + 0.08);
      ng.gain.exponentialRampToValueAtTime(0.001, start + cutSec + 0.42);
      src.connect(filter);
      filter.connect(ng);
      ng.connect(masterGain);
      src.start(start + cutSec);
      src.stop(start + cutSec + 0.45);
    });

    // Simple lead anime melody motif
    const melody = isCeria
      ? [523.25, 587.33, 659.25, 783.99, 659.25, 587.33]
      : [440, 523.25, 587.33, 659.25, 587.33, 523.25, 493.88, 440];
    const noteStep = Math.max(0.32, durationSec / Math.max(8, melody.length * 2));
    for (let i = 0; i * noteStep < durationSec - 0.15; i++) {
      const nt = start + i * noteStep;
      const osc = ctx.createOscillator();
      const ng = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(melody[i % melody.length], nt);
      ng.gain.setValueAtTime(0.001, nt);
      ng.gain.linearRampToValueAtTime(0.14, nt + 0.04);
      ng.gain.exponentialRampToValueAtTime(0.001, nt + noteStep * 0.9);
      osc.connect(ng);
      ng.connect(masterGain);
      osc.start(nt);
      osc.stop(nt + noteStep);
    }

    // Fade master out cleanly
    const fadeStart = Math.max(start, start + durationSec - 0.45);
    masterGain.gain.setValueAtTime(0.32, fadeStart);
    masterGain.gain.exponentialRampToValueAtTime(0.001, start + durationSec);

    const track = dest.stream.getAudioTracks()[0] ?? null;
    return {
      track,
      cleanup: () => {
        try {
          track?.stop();
          void ctx?.close();
        } catch {
          // Ignore close error
        }
      },
    };
  } catch {
    try {
      void ctx?.close();
    } catch {
      // Ignore close error
    }
    return { track: null, cleanup: () => {} };
  }
}

export async function renderPhotoToAnimeVideo(
  options: RenderAnimeVideoOptions
): Promise<RenderedAnimeVideo> {
  const {
    imageDataUrl,
    title,
    subtitleLines,
    modelName,
    dubbingVoice = 'Animenya Arie',
    aspectRatio = '16:9',
    durationSec = 6,
    motionStyle = 'zoom-in',
    onProgress,
  } = options;

  const { width, height } = getDimensions(aspectRatio);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D tidak tersedia untuk render video.');
  }

  const canvasStream =
    typeof canvas.captureStream === 'function' ? canvas.captureStream(30) : null;
  if (!canvasStream) {
    throw new Error('Browser ini belum mendukung canvas.captureStream untuk ekspor video.');
  }

  const fx = detectActionFlags(title);
  const audio = createAnimeAudioTrack(durationSec, dubbingVoice, fx);
  const combinedStream = new MediaStream();
  canvasStream.getVideoTracks().forEach((t) => combinedStream.addTrack(t));
  if (audio.track) {
    combinedStream.addTrack(audio.track);
  }

  const format = pickSupportedMimeType(Boolean(audio.track));
  if (!format) {
    audio.cleanup();
    canvasStream.getTracks().forEach((t) => t.stop());
    throw new Error('Browser/WebView ini belum mendukung perekaman video MediaRecorder.');
  }

  let img: HTMLImageElement | null = null;
  if (imageDataUrl) {
    img = await loadImageElement(imageDataUrl);
  }

  const particles = createParticles(44);
  const subtitles = subtitleLines.length > 0 ? subtitleLines : [title || 'Arie X.X Anime Studio'];

  const drawFrame = (progress: number) => {
    const t = Math.min(1, Math.max(0, progress));
    ctx.clearRect(0, 0, width, height);

    // 3-scene storyboard cuts for real dynamic pacing instead of a single static shake
    const sceneIdx = t < 0.34 ? 0 : t < 0.67 ? 1 : 2;
    const sceneT =
      sceneIdx === 0 ? t / 0.34 : sceneIdx === 1 ? (t - 0.34) / 0.33 : (t - 0.67) / 0.33;

    // Base anime gradient backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    if (sceneIdx === 0) {
      bgGrad.addColorStop(0, '#0c1445');
      bgGrad.addColorStop(0.55, '#1e1b4b');
      bgGrad.addColorStop(1, '#312e81');
    } else if (sceneIdx === 1) {
      bgGrad.addColorStop(0, '#3b0764');
      bgGrad.addColorStop(0.55, '#581c87');
      bgGrad.addColorStop(1, '#1e3a8a');
    } else {
      bgGrad.addColorStop(0, '#450a0a');
      bgGrad.addColorStop(0.5, '#1e1b4b');
      bgGrad.addColorStop(1, '#09090b');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Multi-angle camera choreography across scenes
    let scale = 1.05;
    let offsetX = 0;
    let offsetY = 0;
    let rotation = 0;

    if (sceneIdx === 0) {
      // Establishing shot: slow push-in from wide angle
      scale = 1.03 + sceneT * 0.14;
      offsetX = (sceneT - 0.5) * width * (motionStyle === 'pan-right' ? 0.12 : 0.04);
      offsetY = Math.sin(sceneT * Math.PI) * -height * 0.02;
    } else if (sceneIdx === 1) {
      // Dramatic close-up & dutch tilt
      scale = 1.26 + sceneT * 0.14;
      offsetX = (0.5 - sceneT) * width * 0.08;
      offsetY = -height * 0.06 + sceneT * height * 0.04;
      rotation = fx.hasFight || motionStyle === 'action-pulse' ? -0.04 + sceneT * 0.07 : 0;
    } else {
      // Climax pull-back / impact shake
      scale = fx.hasFight ? 1.38 - sceneT * 0.28 : 1.18 + sceneT * 0.12;
      const shakeDecay = Math.max(0, 1 - sceneT * 1.8);
      if (fx.hasFight || motionStyle === 'action-pulse') {
        offsetX = Math.sin(sceneT * 55) * 14 * shakeDecay;
        offsetY = Math.cos(sceneT * 48) * 10 * shakeDecay;
      }
    }

    if (img) {
      drawCoverImage(ctx, img, width, height, scale, offsetX, offsetY, rotation);
      // Scene lighting grade
      const grade = ctx.createLinearGradient(0, 0, width, height);
      if (sceneIdx === 0) {
        grade.addColorStop(0, 'rgba(37, 99, 235, 0.22)');
        grade.addColorStop(1, 'rgba(15, 23, 42, 0.18)');
      } else if (sceneIdx === 1) {
        grade.addColorStop(0, 'rgba(168, 85, 247, 0.28)');
        grade.addColorStop(1, 'rgba(14, 165, 233, 0.16)');
      } else {
        grade.addColorStop(0, fx.hasFire ? 'rgba(249, 115, 22, 0.30)' : 'rgba(239, 68, 68, 0.22)');
        grade.addColorStop(1, 'rgba(88, 28, 135, 0.28)');
      }
      ctx.fillStyle = grade;
      ctx.fillRect(0, 0, width, height);
    } else {
      // Animated anime horizon & energy rings for text-only renders
      const cx = width * 0.5;
      const cy = height * 0.44;
      const pulse = 1 + Math.sin(t * Math.PI * 6) * 0.08;
      const glow = ctx.createRadialGradient(cx, cy, 12, cx, cy, width * 0.46 * pulse);
      glow.addColorStop(0, 'rgba(96, 165, 250, 0.72)');
      glow.addColorStop(0.42, 'rgba(168, 85, 247, 0.32)');
      glow.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      ctx.save();
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.42)';
      ctx.lineWidth = 3;
      const ringR = Math.min(width, height) * (0.12 + sceneT * 0.28);
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      const titleFontSize = Math.max(18, Math.round(Math.min(width, height) * 0.05));
      ctx.font = `700 ${titleFontSize}px system-ui, -apple-system, sans-serif`;
      const wrappedTitle = wrapText(ctx, title || 'Arie X.X Anime Video', width * 0.78);
      const startY = height * 0.42 - ((wrappedTitle.length - 1) * titleFontSize * 1.25) / 2;
      wrappedTitle.forEach((line, idx) => {
        ctx.shadowColor = 'rgba(59, 130, 246, 0.75)';
        ctx.shadowBlur = 16;
        ctx.fillText(line, width / 2, startY + idx * titleFontSize * 1.25);
      });
      ctx.restore();
    }

    // Rain overlay if night/rain detected
    if (fx.hasRain) {
      ctx.save();
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.42)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 42; i++) {
        const rx = ((i * 53 + t * 240) % (width + 60)) - 30;
        const ry = ((i * 89 + t * 1450) % (height + 80)) - 40;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 8, ry + 26);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Anime slash arc on scene 2 & 3 when action/fight keywords are present
    if ((fx.hasFight || fx.hasMagic) && (sceneIdx === 1 || sceneIdx === 2) && sceneT < 0.75) {
      ctx.save();
      const slashP = sceneT / 0.75;
      ctx.strokeStyle = fx.hasFire ? 'rgba(251, 146, 60, 0.85)' : 'rgba(125, 211, 252, 0.9)';
      ctx.lineWidth = Math.max(2, (1 - slashP) * 14);
      ctx.shadowColor = fx.hasFire ? '#f97316' : '#38bdf8';
      ctx.shadowBlur = 24;
      ctx.beginPath();
      const x1 = sceneIdx === 1 ? width * 0.08 : width * 0.92;
      const y1 = height * 0.78;
      const x2 = sceneIdx === 1 ? width * (0.08 + 0.84 * slashP) : width * (0.92 - 0.84 * slashP);
      const y2 = height * (0.78 - 0.62 * slashP);
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.restore();
    }

    // Anime radial speed lines (stronger on action scenes)
    ctx.save();
    ctx.strokeStyle =
      sceneIdx >= 1 || fx.hasRun || fx.hasFight
        ? 'rgba(255, 255, 255, 0.24)'
        : 'rgba(255, 255, 255, 0.09)';
    ctx.lineWidth = sceneIdx === 2 ? 2.5 : 1.5;
    const cx = width / 2;
    const cy = height / 2;
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2 + t * (fx.hasFight ? 1.4 : 0.45);
      const r1 = Math.min(width, height) * (0.30 + ((i * 7) % 10) * 0.015);
      const r2 = Math.max(width, height) * 0.8;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
      ctx.lineTo(cx + Math.cos(angle) * r2, cy + Math.sin(angle) * r2);
      ctx.stroke();
    }
    ctx.restore();

    // Glowing anime particles / embers
    for (const p of particles) {
      const px = ((p.x + t * p.speed * 2.4) % 1) * width;
      const py = ((p.y - t * p.speed * 3.8 + 1) % 1) * height;
      ctx.beginPath();
      const hue = fx.hasFire ? 24 : p.hue;
      ctx.fillStyle = `hsla(${hue}, 95%, 72%, ${p.alpha})`;
      ctx.arc(px, py, p.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // White flash impact on scene cuts
    const cutDist = Math.min(Math.abs(t - 0.34), Math.abs(t - 0.67));
    if (cutDist < 0.035) {
      const flashAlpha = (1 - cutDist / 0.035) * 0.72;
      ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha})`;
      ctx.fillRect(0, 0, width, height);
    }

    // Letterbox bars
    const barH = Math.round(height * 0.085);
    ctx.fillStyle = 'rgba(5, 5, 10, 0.82)';
    ctx.fillRect(0, 0, width, barH);
    ctx.fillRect(0, height - barH * 2.2, width, barH * 2.2);

    // Top-left studio badge + Scene label
    const badgeFont = Math.max(11, Math.round(height * 0.028));
    ctx.font = `700 ${badgeFont}px ui-monospace, SFMono-Regular, monospace`;
    ctx.fillStyle = '#93c5fd';
    ctx.textAlign = 'left';
    ctx.fillText(
      `ARIE X.X  ·  SCENE ${sceneIdx + 1}/3  ·  ${modelName.toUpperCase()}`,
      Math.round(width * 0.04),
      Math.round(barH * 0.64)
    );

    // Timestamp
    const curSec = (t * durationSec).toFixed(1);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#e4e4e7';
    ctx.fillText(
      `${curSec}s / ${durationSec.toFixed(1)}s`,
      Math.round(width * 0.96),
      Math.round(barH * 0.64)
    );

    // Bottom synchronized subtitles
    const subIdx = Math.min(subtitles.length - 1, Math.floor(t * subtitles.length));
    const subText = subtitles[subIdx];
    const subFont = Math.max(13, Math.round(Math.min(width, height) * 0.036));
    ctx.font = `600 ${subFont}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    const subLines = wrapText(ctx, subText, width * 0.86);
    const subBaseY = height - Math.round(barH * 1.12) - ((subLines.length - 1) * subFont * 1.2) / 2;
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.95)';
    ctx.shadowBlur = 10;
    subLines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, subBaseY + idx * subFont * 1.22);
    });
    ctx.shadowBlur = 0;

    // Fade in / out
    let fade = 0;
    if (t < 0.06) fade = 1 - t / 0.06;
    else if (t > 0.92) fade = (t - 0.92) / 0.08;
    if (fade > 0) {
      ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(1, fade)})`;
      ctx.fillRect(0, 0, width, height);
    }
  };

  // Initial poster frame
  drawFrame(0.45);
  const posterDataUrl = canvas.toDataURL('image/jpeg', 0.84);
  drawFrame(0);

  const recorderOptions: MediaRecorderOptions = format.mimeType
    ? {
        mimeType: format.mimeType,
        videoBitsPerSecond: 2_500_000,
        ...(audio.track ? { audioBitsPerSecond: 128_000 } : {}),
      }
    : { videoBitsPerSecond: 2_500_000 };

  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(combinedStream, recorderOptions);
  } catch {
    recorder = new MediaRecorder(combinedStream);
  }

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      const resolvedMime = recorder.mimeType || format.mimeType || 'video/webm';
      const blob = new Blob(chunks, { type: resolvedMime });
      if (blob.size === 0) {
        reject(new Error('Hasil render video kosong. Coba ulangi di browser Chrome/Edge terbaru.'));
        return;
      }
      resolve(blob);
    };
    recorder.onerror = () => {
      reject(new Error('Terjadi kesalahan saat merekam stream video & audio.'));
    };
  });

  recorder.start(250);

  // Real-time wall-clock recording loop so video duration and audio match accurately
  const totalMs = Math.max(2500, durationSec * 1000);
  const startTime = performance.now();

  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsed = performance.now() - startTime;
      const progress = Math.min(1, elapsed / totalMs);
      drawFrame(progress);
      onProgress?.(Math.round(progress * 100));
      if (elapsed >= totalMs) {
        resolve();
        return;
      }
      window.setTimeout(tick, 33);
    };
    tick();
  });

  drawFrame(1);
  onProgress?.(100);
  await new Promise((resolve) => window.setTimeout(resolve, 180));

  let blob: Blob;
  try {
    if (recorder.state === 'recording' && typeof recorder.requestData === 'function') {
      try {
        recorder.requestData();
      } catch {
        // Ignore if requestData is unsupported in this browser
      }
    }
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    blob = await stopPromise;
  } finally {
    canvasStream.getTracks().forEach((track) => track.stop());
    audio.cleanup();
  }

  const actualMime = blob.type || format.mimeType || 'video/webm';
  const ext: 'webm' | 'mp4' = actualMime.includes('mp4') ? 'mp4' : 'webm';
  const url = URL.createObjectURL(blob);

  return {
    blob,
    url,
    mimeType: actualMime,
    ext,
    durationSec,
    width,
    height,
    hasAudio: Boolean(audio.track),
    posterDataUrl,
  };
}
