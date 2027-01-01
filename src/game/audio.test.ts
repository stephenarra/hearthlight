import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine } from './audio';

function audioParam(value = 0) {
  return {
    value,
    setTargetAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  };
}

function audioNode() {
  return { connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
}

function gainNode() {
  return { ...audioNode(), gain: audioParam(1) };
}

class TestAudioContext {
  static latest: TestAudioContext | undefined;
  state = 'running';
  currentTime = 2;
  sampleRate = 48000;
  destination = audioNode();
  gains: ReturnType<typeof gainNode>[] = [];

  constructor() {
    TestAudioContext.latest = this;
  }

  createGain() {
    const node = gainNode();
    this.gains.push(node);
    return node;
  }

  createBiquadFilter() {
    return { ...audioNode(), frequency: audioParam(), Q: audioParam() };
  }

  createDynamicsCompressor() {
    return {
      ...audioNode(),
      threshold: audioParam(),
      knee: audioParam(),
      ratio: audioParam(),
      attack: audioParam(),
      release: audioParam(),
    };
  }

  createBuffer(_channels: number, length: number, sampleRate: number) {
    return { sampleRate, duration: length / sampleRate, getChannelData: () => new Float32Array(length) };
  }

  createBufferSource = audioNode;
  createOscillator = () => ({ ...audioNode(), frequency: audioParam() });
  close = async () => {};
}

describe('AudioEngine', () => {
  let audio: AudioEngine;

  beforeEach(() => {
    TestAudioContext.latest = undefined;
    vi.stubGlobal('window', {
      AudioContext: TestAudioContext,
      setInterval: vi.fn(),
      clearInterval: vi.fn(),
    });
    audio = new AudioEngine();
  });

  afterEach(() => {
    audio.dispose();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('retains volume settings before unlock and keeps mute independent', () => {
    audio.setState({ phase: 'NIGHT_PHASE', isSlowMo: false, isPaused: false, lit: 0.1, fireLow: false, bossNight: false });
    audio.setVolumes(0.5, 0.25);
    audio.setMuted(true);
    audio.unlock();
    expect(TestAudioContext.latest).toBeUndefined();

    audio.setMuted(false);
    audio.unlock();
    const [master, effects, combat, , ambience] = TestAudioContext.latest!.gains;
    expect(effects.gain.value).toBe(0.5);
    expect(combat.gain.value).toBe(0.5);
    expect(ambience.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.42 * 0.25, 2, 0.28);

    audio.setMuted(true);
    audio.setVolumes(-1, 2);
    expect(master.gain.setTargetAtTime).toHaveBeenLastCalledWith(0, 2, 0.025);
    expect(ambience.gain.setTargetAtTime).toHaveBeenLastCalledWith(0, 2, 0.28);
    audio.setMuted(false);
    expect(master.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.3, 2, 0.025);
    expect(effects.gain.setTargetAtTime).toHaveBeenLastCalledWith(0, 2, 0.025);
    expect(ambience.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.42, 2, 0.28);
  });

  it('ducks hit sounds already playing while the Fire is hit', () => {
    audio.unlock();
    const { gains } = TestAudioContext.latest!;
    const [, effects, combat, duck] = gains;
    expect(duck.connect).toHaveBeenCalledWith(combat);
    expect(combat.connect).toHaveBeenCalledWith(effects);

    const firstHitGain = gains.length;
    audio.playEvent({ type: 'ENEMY_HIT', pos: { x: 0, y: 0 }, damage: 1, killed: false });
    expect(gains.slice(firstHitGain)).toHaveLength(2);
    for (const voice of gains.slice(firstHitGain)) expect(voice.connect).toHaveBeenCalledWith(duck);

    const firstWarningGain = gains.length;
    audio.playEvent({ type: 'FIRE_DAMAGED', amount: 1, pos: { x: 0, y: 0 } } as never);
    expect(duck.gain.cancelScheduledValues).toHaveBeenCalledWith(2);
    expect(duck.gain.setTargetAtTime).toHaveBeenNthCalledWith(1, 0.18, 2, 0.008);
    expect(duck.gain.setTargetAtTime).toHaveBeenNthCalledWith(2, 1, 2.55, 0.12);
    expect(gains.length).toBeGreaterThan(firstWarningGain);
    for (const voice of gains.slice(firstWarningGain)) expect(voice.connect).toHaveBeenCalledWith(effects);
  });
});
