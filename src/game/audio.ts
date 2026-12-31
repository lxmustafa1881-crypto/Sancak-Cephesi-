import { assetUrl } from './api.ts';

export type VoiceKey =
  | 'sal_hq_attack'
  | 'sal_entering_sector'
  | 'sal_sector_captured'
  | 'sav_hq_defense'
  | 'sav_enemy_entered'
  | 'sav_sector_lost'
  | 'morale_tanks'
  | 'morale_push';

export type AudioScene = 'menu' | 'battle' | 'silent';
export type ShotSoundKey = 'infantry' | 'tank' | 'air' | 'bullet' | 'shell' | 'at4' | 'stinger' | 'jet_missile';

export interface ActiveVoiceSubtitle {
  key: VoiceKey;
  text: string;
}

export function getVoiceText(key: VoiceKey, sectorName?: string): string {
  const sec = sectorName?.trim() || 'Sektör';
  switch (key) {
    case 'sal_hq_attack':
      return 'Düşman karargâhımıza saldırıyor! Derhal tüm personel karargâhı korusun ve taarruza geçsin!';
    case 'sal_entering_sector':
      return `${sec} alanını ele geçirmeye başladık! Tüm personel desteğe gelsin!`;
    case 'sal_sector_captured':
      return `${sec} alanı ele geçirildi! Düşman bir sonraki alana konuşlandı, tüm personel yeniden çatışma için hazırlansın!`;
    case 'sav_hq_defense':
      return 'Düşmana karargâhlarımızı teslim edemeyiz! Sonuna kadar savunun!';
    case 'sav_enemy_entered':
      return `Düşman ${sec} alanına girdi! Acilen düşmanı geri püskürtün!`;
    case 'sav_sector_lost':
      return `${sec} alanı düştü! Tüm personel geriye çekilsin!`;
    case 'morale_tanks':
      return 'Tanklar! Son gaz ileri!';
    case 'morale_push':
      return 'Hadi askerlerim! Düşmanı bozguna uğratmadan dönmek yok!';
  }
}

interface VoiceQueueItem {
  key: VoiceKey;
  sectorName: string;
  text: string;
  priority: 'high' | 'normal';
}

const MENU_MUSIC_PATH = '/assets/aistudio/call_to_the_gates_d0689919.mp3';
const SFX_PATHS = {
  infantry: '/assets/aistudio/A__r_Makineli_T_fek_Ses_Efekti_1__RA_hxkjHvLs___a50681c3.m4a',
  tank: '/assets/aistudio/Tank_At___Sesi__________q_BT1KJAHCI___3773c6e0.m4a',
  air: '/assets/aistudio/U_ak_Bombas__Ses_Efekti__4k9R_cdE45A___81dda4e1.m4a',
} as const;

type SfxGroup = keyof typeof SFX_PATHS;

function resolveSfxGroup(kind: string): SfxGroup | null {
  if (kind === 'infantry' || kind === 'bullet' || kind === 'at4' || kind === 'stinger') return 'infantry';
  if (kind === 'tank' || kind === 'shell') return 'tank';
  if (kind === 'air' || kind === 'jet_missile') return 'air';
  return null;
}

class TacticalAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private musicVolume = 0.5;
  private sfxVolume = 0.75;
  private scene: AudioScene = 'menu';

  private menuMusicEl: HTMLAudioElement | null = null;
  private sfxBuffers = new Map<SfxGroup, AudioBuffer>();
  private sfxLoading = new Set<SfxGroup>();
  private sfxLastPlayed = new Map<SfxGroup, number>();
  private sfxActiveCount = new Map<SfxGroup, number>();

  // Commander Turkish text-only radio callout queue (no spoken audio)
  private voiceQueue: VoiceQueueItem[] = [];
  private voicePlaying = false;
  private subtitleTimer: number | null = null;
  private voiceCooldowns = new Map<string, number>();
  private subtitleListeners = new Set<(sub: ActiveVoiceSubtitle | null) => void>();
  private currentSubtitle: ActiveVoiceSubtitle | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (!this.noiseBuffer && this.ctx) {
        const sr = this.ctx.sampleRate;
        const len = Math.floor(sr * 1.2);
        const buf = this.ctx.createBuffer(1, len, sr);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuffer = buf;
      }
      this.preloadSfxBuffers();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private ensureMenuMusicEl(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.menuMusicEl) {
      const el = new Audio(assetUrl(MENU_MUSIC_PATH));
      el.loop = true;
      el.preload = 'auto';
      el.crossOrigin = 'anonymous';
      this.menuMusicEl = el;
    }
    return this.menuMusicEl;
  }

  private preloadSfxBuffers(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    (Object.keys(SFX_PATHS) as SfxGroup[]).forEach((group) => {
      if (this.sfxBuffers.has(group) || this.sfxLoading.has(group)) return;
      this.sfxLoading.add(group);
      fetch(assetUrl(SFX_PATHS[group]))
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.arrayBuffer();
        })
        .then((arr) => ctx.decodeAudioData(arr))
        .then((decoded) => {
          this.sfxBuffers.set(group, decoded);
        })
        .catch(() => {
          // Leave unloaded; fallback playback handles gracefully
        })
        .finally(() => {
          this.sfxLoading.delete(group);
        });
    });
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setScene(scene: AudioScene): void {
    this.scene = scene;
    if (scene === 'menu') {
      if (!this.muted && this.musicVolume > 0.01) {
        this.startMusic();
      }
    } else {
      this.stopMusic();
    }
    if (scene === 'battle') {
      this.ensureContext();
    } else {
      this.clearVoiceQueue();
    }
  }

  public setVolumes(musicPct: number, sfxPct: number, muted: boolean): void {
    this.musicVolume = Math.max(0, Math.min(1, musicPct / 100));
    this.sfxVolume = Math.max(0, Math.min(1, sfxPct / 100));
    this.muted = muted;
    if (this.menuMusicEl) {
      this.menuMusicEl.volume = this.muted ? 0 : Math.min(1, this.musicVolume * 0.72);
    }
    if (muted || this.musicVolume <= 0.01 || this.scene !== 'menu') {
      this.stopMusic();
    } else {
      this.startMusic();
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.menuMusicEl) {
      this.menuMusicEl.volume = this.muted ? 0 : Math.min(1, this.musicVolume * 0.72);
    }
    if (this.muted) {
      this.stopMusic();
    } else if (this.scene === 'menu' && this.musicVolume > 0.01) {
      this.startMusic();
    }
    return this.muted;
  }

  public unlock(): void {
    this.ensureContext();
    if (!this.muted && this.scene === 'menu' && this.musicVolume > 0.01) {
      this.startMusic();
    }
  }

  public subscribeVoiceSubtitle(cb: (sub: ActiveVoiceSubtitle | null) => void): () => void {
    this.subtitleListeners.add(cb);
    cb(this.currentSubtitle);
    return () => {
      this.subtitleListeners.delete(cb);
    };
  }

  private emitSubtitle(sub: ActiveVoiceSubtitle | null): void {
    this.currentSubtitle = sub;
    this.subtitleListeners.forEach((cb) => cb(sub));
  }

  public clearVoiceQueue(): void {
    this.voiceQueue = [];
    if (this.subtitleTimer !== null) {
      window.clearTimeout(this.subtitleTimer);
      this.subtitleTimer = null;
    }
    this.voicePlaying = false;
    this.emitSubtitle(null);
  }

  public queueVoice(
    key: VoiceKey,
    sectorName?: string,
    opts?: { priority?: 'high' | 'normal'; cooldownMs?: number }
  ): void {
    if (typeof window === 'undefined' || this.scene !== 'battle') return;

    const cleanSector = sectorName?.trim() || '';
    const cooldownKey = `${key}:${cleanSector}`;
    const cooldownMs = opts?.cooldownMs ?? (key.startsWith('morale_') ? 18000 : 12000);
    const nowMs = Date.now();
    const lastPlayed = this.voiceCooldowns.get(cooldownKey) ?? 0;
    if (nowMs - lastPlayed < cooldownMs) return;
    this.voiceCooldowns.set(cooldownKey, nowMs);

    const priority = opts?.priority ?? (key.startsWith('morale_') ? 'normal' : 'high');
    const text = getVoiceText(key, cleanSector);

    if (this.voiceQueue.some((item) => item.key === key && item.sectorName === cleanSector)) {
      return;
    }

    if (priority === 'high') {
      this.voiceQueue = this.voiceQueue.filter((item) => item.priority === 'high');
      this.voiceQueue.unshift({ key, sectorName: cleanSector, text, priority });
    } else {
      if (this.voiceQueue.length >= 2) return;
      this.voiceQueue.push({ key, sectorName: cleanSector, text, priority });
    }

    this.pumpTextQueue();
  }

  private pumpTextQueue(): void {
    if (this.voicePlaying || this.voiceQueue.length === 0 || this.scene !== 'battle') return;
    const next = this.voiceQueue.shift();
    if (!next) return;

    this.voicePlaying = true;
    this.emitSubtitle({ key: next.key, text: next.text });

    const displayMs = Math.max(3800, Math.min(7200, next.text.length * 68));
    if (this.subtitleTimer !== null) {
      window.clearTimeout(this.subtitleTimer);
    }
    this.subtitleTimer = window.setTimeout(() => {
      this.subtitleTimer = null;
      this.voicePlaying = false;
      if (this.voiceQueue.length > 0 && this.scene === 'battle') {
        this.pumpTextQueue();
      } else {
        this.emitSubtitle(null);
      }
    }, displayMs);
  }

  public startMusic(): void {
    if (this.muted || this.scene !== 'menu' || this.musicVolume <= 0.01 || typeof window === 'undefined') {
      return;
    }
    const el = this.ensureMenuMusicEl();
    if (!el) return;
    el.volume = Math.min(1, this.musicVolume * 0.72);
    if (el.paused) {
      el.play().catch(() => {
        // Browser blocked autoplay until first user interaction; unlock() will retry
      });
    }
  }

  public stopMusic(): void {
    if (this.menuMusicEl && !this.menuMusicEl.paused) {
      this.menuMusicEl.pause();
    }
  }

  public playClick(): void {
    if (this.muted || this.sfxVolume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(270, now + 0.05);
    gain.gain.setValueAtTime(0.06 * this.sfxVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  private playDecodedSample(group: SfxGroup): boolean {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return false;
    const buffer = this.sfxBuffers.get(group);
    if (!buffer) {
      this.preloadSfxBuffers();
      return false;
    }

    const nowMs = Date.now();
    const minGap = group === 'infantry' ? 950 : group === 'tank' ? 620 : 900;
    const maxVoices = group === 'infantry' ? 2 : 2;
    const last = this.sfxLastPlayed.get(group) ?? 0;
    const active = this.sfxActiveCount.get(group) ?? 0;
    if (nowMs - last < minGap || active >= maxVoices) return true;

    this.sfxLastPlayed.set(group, nowMs);
    this.sfxActiveCount.set(group, active + 1);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    const targetVol =
      group === 'infantry'
        ? this.sfxVolume * 0.42
        : group === 'tank'
          ? this.sfxVolume * 0.65
          : this.sfxVolume * 0.72;

    const maxDur =
      group === 'infantry'
        ? Math.min(buffer.duration, 1.45)
        : group === 'tank'
          ? Math.min(buffer.duration, 2.5)
          : Math.min(buffer.duration, 4.2);

    const now = ctx.currentTime;
    gain.gain.setValueAtTime(Math.max(0.001, targetVol), now);
    if (maxDur > 0.35) {
      gain.gain.setValueAtTime(Math.max(0.001, targetVol), now + maxDur - 0.28);
      gain.gain.exponentialRampToValueAtTime(0.001, now + maxDur);
    }

    src.connect(gain);
    gain.connect(ctx.destination);
    src.onended = () => {
      const cur = this.sfxActiveCount.get(group) ?? 1;
      this.sfxActiveCount.set(group, Math.max(0, cur - 1));
    };
    src.start(now, 0, maxDur);
    return true;
  }

  public playShot(kind: string): void {
    if (this.muted || this.sfxVolume <= 0.01) return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;

    const group = resolveSfxGroup(kind);
    if (group && this.playDecodedSample(group)) {
      return;
    }

    // Lightweight synthesized fallback while audio buffers finish loading
    const now = ctx.currentTime;
    const vol = this.sfxVolume;
    if (kind === 'bullet' || kind === 'infantry') {
      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1650 + Math.random() * 450, now);
        bp.Q.setValueAtTime(1.1, now);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.035 * vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
        src.connect(bp);
        bp.connect(gain);
        gain.connect(ctx.destination);
        src.start(now);
        src.stop(now + 0.06);
      }
      return;
    }
    if (kind === 'shell' || kind === 'tank') {
      const sub = ctx.createOscillator();
      const sGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(135, now);
      sub.frequency.exponentialRampToValueAtTime(30, now + 0.25);
      sGain.gain.setValueAtTime(0.11 * vol, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      sub.connect(sGain);
      sGain.connect(ctx.destination);
      sub.start(now);
      sub.stop(now + 0.3);
    }
  }

  public playExplosion(scale = 1): void {
    if (this.muted || this.sfxVolume <= 0.01) return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const vol = this.sfxVolume * Math.min(1.1, scale * 0.72);
    const dur = 0.44 * Math.min(1.4, Math.max(0.75, scale));

    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(105, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + dur);
    oGain.gain.setValueAtTime(0.12 * vol, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(oGain);
    oGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.04);

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1100, now);
      lp.frequency.exponentialRampToValueAtTime(120, now + dur * 1.1);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.085 * vol, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 1.1);
      src.connect(lp);
      lp.connect(nGain);
      nGain.connect(ctx.destination);
      src.start(now);
      src.stop(now + dur * 1.15);
    }
  }

  public playCapture(friendly: boolean): void {
    if (this.muted || this.sfxVolume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = friendly ? [330, 440, 554.37] : [261.63, 220, 196];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.09);
      gain.gain.setValueAtTime(0.001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.07 * this.sfxVolume, now + idx * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.3);
    });
  }

  public playJetFlyby(): void {
    if (this.muted || this.sfxVolume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = this.sfxVolume;

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(280, now);
      bp.frequency.exponentialRampToValueAtTime(1600, now + 0.75);
      bp.frequency.exponentialRampToValueAtTime(210, now + 2.0);
      bp.Q.setValueAtTime(1.4, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.1 * vol, now + 0.7);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 2.05);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
      src.stop(now + 2.1);
    }
  }
}

export const audio = new TacticalAudio();
