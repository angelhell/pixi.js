import { DialogueEmotion, NpcRole } from '../entities/components';

export const DIALOGUE_EMOTION_OPTIONS: Array<{ id: DialogueEmotion; label: string }> = [
  { id: 'neutral', label: 'Neutral' },
  { id: 'warm', label: 'Warm' },
  { id: 'curious', label: 'Curious' },
  { id: 'concerned', label: 'Concerned' },
  { id: 'alert', label: 'Alert' },
  { id: 'mystic', label: 'Mystic' },
];

export function getEmotionDisplayLabel(emotion: DialogueEmotion | undefined): string {
  switch (emotion) {
    case 'warm':
      return 'Warm';
    case 'curious':
      return 'Curious';
    case 'concerned':
      return 'Concerned';
    case 'alert':
      return 'Alert';
    case 'mystic':
      return 'Mystic';
    default:
      return 'Neutral';
  }
}

export interface TypewriterState {
  fullText: string;
  visibleCount: number;
  elapsed: number;
  speedCps: number;
  completed: boolean;
}

export function createTypewriterState(text: string, speedCps = 42, instant = false): TypewriterState {
  const safeText = text ?? '';
  const safeSpeed = Math.max(12, Math.min(140, Number.isFinite(speedCps) ? speedCps : 42));
  const len = safeText.length;
  const done = instant || len === 0;
  return {
    fullText: safeText,
    visibleCount: done ? len : 0,
    elapsed: 0,
    speedCps: safeSpeed,
    completed: done,
  };
}

export function advanceTypewriter(
  state: TypewriterState,
  dt: number
): { visibleText: string; changed: boolean; completedNow: boolean; isSpeaking: boolean } {
  if (state.completed) {
    return {
      visibleText: state.fullText,
      changed: false,
      completedNow: false,
      isSpeaking: false,
    };
  }

  const clampedDt = Math.max(0, Math.min(dt, 0.1));
  state.elapsed += clampedDt;
  const nextCount = Math.min(state.fullText.length, Math.floor(state.elapsed * state.speedCps));
  const changed = nextCount !== state.visibleCount;
  state.visibleCount = nextCount;

  let completedNow = false;
  if (state.visibleCount >= state.fullText.length) {
    state.completed = true;
    completedNow = true;
  }

  const currentChar = state.fullText[Math.max(0, state.visibleCount - 1)] ?? '';
  const mouthPulse = Math.floor(state.elapsed * 12) % 2 === 0;
  const isSpeaking = !state.completed && currentChar.trim().length > 0 && mouthPulse;

  return {
    visibleText: state.fullText.slice(0, state.visibleCount),
    changed,
    completedNow,
    isSpeaking,
  };
}

export function completeTypewriter(state: TypewriterState): string {
  state.visibleCount = state.fullText.length;
  state.completed = true;
  return state.fullText;
}

export interface PortraitBlinkState {
  timer: number;
  nextBlinkAt: number;
  blinkDuration: number;
  blinking: boolean;
  blinkProgress: number;
  eyeScaleY: number;
  doubleBlinkPending: boolean;
}

export function createPortraitBlinkState(initialDelay = 1.4): PortraitBlinkState {
  return {
    timer: 0,
    nextBlinkAt: Math.max(0.25, initialDelay),
    blinkDuration: 0.15,
    blinking: false,
    blinkProgress: 0,
    eyeScaleY: 1,
    doubleBlinkPending: false,
  };
}

export function advancePortraitBlink(
  state: PortraitBlinkState,
  dt: number,
  nextCycleDelay = 2.8
): { blinking: boolean; eyeScaleY: number; changed: boolean } {
  const clampedDt = Math.max(0, Math.min(dt, 0.1));
  const prevScale = state.eyeScaleY;
  const prevBlinking = state.blinking;

  if (!state.blinking) {
    state.timer += clampedDt;
    if (state.timer >= state.nextBlinkAt) {
      state.timer = 0;
      state.blinking = true;
      state.blinkProgress = 0;
    }
  }

  if (state.blinking) {
    state.blinkProgress += clampedDt / Math.max(0.08, state.blinkDuration);
    if (state.blinkProgress >= 1) {
      state.blinking = false;
      state.blinkProgress = 0;
      state.eyeScaleY = 1;
      if (state.doubleBlinkPending) {
        state.doubleBlinkPending = false;
        state.nextBlinkAt = 0.14;
      } else {
        state.nextBlinkAt = Math.max(1.4, nextCycleDelay);
      }
    } else {
      // Smooth triangle eyelid close (1 -> 0.08 -> 1)
      const tri = state.blinkProgress < 0.5 ? state.blinkProgress * 2 : (1 - state.blinkProgress) * 2;
      state.eyeScaleY = Number(Math.max(0.08, 1 - tri * 0.92).toFixed(3));
    }
  }

  return {
    blinking: state.blinking,
    eyeScaleY: state.eyeScaleY,
    changed: state.blinking !== prevBlinking || Math.abs(state.eyeScaleY - prevScale) > 0.02,
  };
}

export function renderNpcPortraitSvg(params: {
  role: NpcRole;
  emotion: DialogueEmotion;
  accentColor: number;
  eyeScaleY: number;
  isSpeaking: boolean;
  blinking: boolean;
}): string {
  const { role, emotion, accentColor, eyeScaleY, isSpeaking, blinking } = params;
  const accentHex = `#${(accentColor >>> 0).toString(16).padStart(6, '0').slice(-6)}`;

  const emotionColors: Record<DialogueEmotion, { iris: string; aura: string; cheek: string }> = {
    neutral: { iris: '#e2e8f0', aura: accentHex, cheek: 'transparent' },
    warm: { iris: '#fef08a', aura: '#fbbf24', cheek: 'rgba(251, 146, 60, 0.28)' },
    curious: { iris: '#7dd3fc', aura: '#38bdf8', cheek: 'transparent' },
    concerned: { iris: '#fca5a5', aura: '#f59e0b', cheek: 'transparent' },
    alert: { iris: '#fb7185', aura: '#ef4444', cheek: 'transparent' },
    mystic: { iris: '#c4b5fd', aura: '#a855f7', cheek: 'rgba(168, 85, 247, 0.22)' },
  };
  const pal = emotionColors[emotion] ?? emotionColors.neutral;

  const isHooded = role === 'quest_giver' || role === 'merchant';
  const isArmored = role === 'guard' || role === 'enemy';
  const eyeScale = Math.max(0.08, Math.min(1.1, eyeScaleY));
  const eyeRy = Number((3.1 * eyeScale).toFixed(2));
  const eyeOpen = !blinking && eyeScale > 0.35;

  // Eyebrow paths tuned per emotion
  let leftBrow = 'M 18 22.5 L 25 22.5';
  let rightBrow = 'M 31 22.5 L 38 22.5';
  if (emotion === 'warm') {
    leftBrow = 'M 18 22.5 Q 21.5 20.5 25 22';
    rightBrow = 'M 31 22 Q 34.5 20.5 38 22.5';
  } else if (emotion === 'curious') {
    leftBrow = 'M 18 22.5 Q 21.5 21 25 22';
    rightBrow = 'M 31 20.5 Q 34.5 18.8 38 21';
  } else if (emotion === 'concerned') {
    leftBrow = 'M 18 23 Q 21.5 22 25 20.8';
    rightBrow = 'M 31 20.8 Q 34.5 22 38 23';
  } else if (emotion === 'alert') {
    leftBrow = 'M 18 20.5 L 25.5 23.2';
    rightBrow = 'M 30.5 23.2 L 38 20.5';
  } else if (emotion === 'mystic') {
    leftBrow = 'M 18 21.5 Q 21.5 19.5 25 21.5';
    rightBrow = 'M 31 21.5 Q 34.5 19.5 38 21.5';
  }

  // Mouth shape: animated speaking pulse vs calm emotion expression
  let mouthMarkup = '';
  if (isSpeaking) {
    mouthMarkup = `<ellipse cx="28" cy="36.2" rx="3.1" ry="1.9" fill="#0f172a" stroke="#f8fafc" stroke-opacity="0.45" stroke-width="0.9" />`;
  } else if (emotion === 'warm') {
    mouthMarkup = `<path d="M 23.5 35.2 Q 28 38.4 32.5 35.2" fill="none" stroke="#e2e8f0" stroke-width="1.4" stroke-linecap="round" />`;
  } else if (emotion === 'curious') {
    mouthMarkup = `<circle cx="28.5" cy="36" r="1.4" fill="#0f172a" stroke="#cbd5e1" stroke-width="1.1" />`;
  } else if (emotion === 'concerned') {
    mouthMarkup = `<path d="M 24 36.8 Q 28 34.8 32 36.8" fill="none" stroke="#cbd5e1" stroke-width="1.3" stroke-linecap="round" />`;
  } else if (emotion === 'alert') {
    mouthMarkup = `<path d="M 23.5 36.5 L 28 35.2 L 32.5 36.5" fill="none" stroke="#fca5a5" stroke-width="1.4" stroke-linecap="round" />`;
  } else if (emotion === 'mystic') {
    mouthMarkup = `<path d="M 24.5 35.8 Q 28 37.3 31.5 35.8" fill="none" stroke="#e9d5ff" stroke-width="1.3" stroke-linecap="round" />`;
  } else {
    mouthMarkup = `<path d="M 24.5 36 L 31.5 36" fill="none" stroke="#cbd5e1" stroke-width="1.3" stroke-linecap="round" />`;
  }

  return `
    <svg viewBox="0 0 56 56" width="56" height="56" class="block shrink-0" aria-hidden="true">
      <defs>
        <radialGradient id="pf-port-bg-${emotion}" cx="50%" cy="40%" r="65%">
          <stop offset="0%" stop-color="${pal.aura}" stop-opacity="0.28" />
          <stop offset="100%" stop-color="#0b0f17" stop-opacity="1" />
        </radialGradient>
      </defs>
      <rect x="1" y="1" width="54" height="54" rx="6" fill="url(#pf-port-bg-${emotion})" stroke="${accentHex}" stroke-opacity="0.58" stroke-width="1.2" />

      <!-- Shoulders / Cloak -->
      <path d="M 8 54 C 9 43, 17 39, 28 39 C 39 39, 47 43, 48 54 Z" fill="${isArmored ? '#334155' : '#1e293b'}" stroke="${accentHex}" stroke-opacity="0.5" stroke-width="1.1" />
      <path d="M 21 40 L 28 48 L 35 40" fill="none" stroke="${pal.aura}" stroke-opacity="0.65" stroke-width="1.2" />

      <!-- Back Hood / Helm -->
      ${
        isHooded
          ? `<path d="M 13 31 C 12 14, 19 8, 28 8 C 37 8, 44 14, 43 31 L 40 37 L 16 37 Z" fill="#172033" stroke="${accentHex}" stroke-opacity="0.65" stroke-width="1.2" />`
          : isArmored
          ? `<path d="M 14 27 C 14 14, 20 9, 28 9 C 36 9, 42 14, 42 27 L 39 33 L 17 33 Z" fill="#1e2533" stroke="${pal.aura}" stroke-opacity="0.7" stroke-width="1.2" />
             ${role === 'enemy' ? `<path d="M 15 17 L 10 9 L 19 13 M 41 17 L 46 9 L 37 13" fill="#475569" stroke="${pal.aura}" stroke-width="1.1" />` : ''}`
          : `<path d="M 15 26 C 15 14, 20 10, 28 10 C 36 10, 41 14, 41 26 Z" fill="#273244" stroke="${accentHex}" stroke-opacity="0.55" stroke-width="1.1" />`
      }

      <!-- Face -->
      <ellipse cx="28" cy="27.5" rx="11.2" ry="12.2" fill="#e2cbb8" stroke="#1e293b" stroke-width="1" />

      <!-- Emotion cheeks / mystic forehead sigil -->
      ${pal.cheek !== 'transparent' ? `<circle cx="19.8" cy="30.5" r="2.2" fill="${pal.cheek}" /><circle cx="36.2" cy="30.5" r="2.2" fill="${pal.cheek}" />` : ''}
      ${
        emotion === 'mystic'
          ? `<polygon points="28,17.2 30,20 28,22.8 26,20" fill="${pal.aura}" opacity="0.9" />`
          : role === 'quest_giver'
          ? `<path d="M 19 18.5 Q 28 15 37 18.5" fill="none" stroke="${accentHex}" stroke-width="1.4" />`
          : ''
      }

      <!-- Brows -->
      <path d="${leftBrow}" fill="none" stroke="#1e293b" stroke-width="1.5" stroke-linecap="round" />
      <path d="${rightBrow}" fill="none" stroke="#1e293b" stroke-width="1.5" stroke-linecap="round" />

      <!-- Eyes with dynamic vertical blink scaling -->
      <g transform="translate(21.8, 26.8)">
        <ellipse cx="0" cy="0" rx="2.9" ry="${eyeRy}" fill="${eyeOpen ? '#ffffff' : '#1e293b'}" />
        ${
          eyeOpen
            ? `<circle cx="0.2" cy="0" r="1.55" fill="#0f172a" />
               <circle cx="0.8" cy="-0.6" r="0.6" fill="${pal.iris}" />`
            : `<line x1="-2.8" y1="0" x2="2.8" y2="0" stroke="#0f172a" stroke-width="1.4" stroke-linecap="round" />`
        }
      </g>
      <g transform="translate(34.2, 26.8)">
        <ellipse cx="0" cy="0" rx="2.9" ry="${eyeRy}" fill="${eyeOpen ? '#ffffff' : '#1e293b'}" />
        ${
          eyeOpen
            ? `<circle cx="-0.2" cy="0" r="1.55" fill="#0f172a" />
               <circle cx="0.4" cy="-0.6" r="0.6" fill="${pal.iris}" />`
            : `<line x1="-2.8" y1="0" x2="2.8" y2="0" stroke="#0f172a" stroke-width="1.4" stroke-linecap="round" />`
        }
      </g>

      <!-- Mouth -->
      ${mouthMarkup}
    </svg>
  `;
}
