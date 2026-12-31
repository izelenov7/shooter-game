import * as THREE from 'three';

import type { AssetManifest } from '../world/types.js';
import { assetUrl } from '../world/level.js';

export type DistanceLayer = 'close' | 'mid' | 'far';

export interface LayeredSound {
  close: string;
  mid: string;
  far: string;
}

export interface ListenerState {
  position: THREE.Vector3;
  forward: THREE.Vector3;
  right: THREE.Vector3;
}

/** Near/mid/far split matching how the sample sets were authored. */
export function pickDistanceLayer(
  distance: number,
  nearLimit = 14,
  midLimit = 45,
): DistanceLayer {
  if (distance <= nearLimit) return 'close';
  if (distance <= midLimit) return 'mid';
  return 'far';
}

/** Inverse-distance gain with a floor so distant fire stays audible but quiet. */
export function attenuation(distance: number, reference = 8, maxDistance = 160): number {
  const clamped = Math.min(Math.max(distance, 0.1), maxDistance);
  return Math.max(0.02, reference / (reference + clamped));
}

/** Stereo pan in [-1, 1] from the listener's right vector. */
export function panFor(offset: THREE.Vector3, right: THREE.Vector3): number {
  const length = offset.length();
  if (length < 1e-4) return 0;
  return Math.min(1, Math.max(-1, offset.dot(right) / length));
}

const toSource = new THREE.Vector3();

/**
 * Web Audio playback for the sample sets in the manifest.
 *
 * Samples are decoded once and reused. Positional sounds are panned and attenuated by
 * hand rather than through a PannerNode so the close/mid/far layer choice stays explicit
 * and deterministic.
 */
export class SoundBank {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private readonly groups = new Map<string, AudioBuffer[]>();
  private readonly lastIndex = new Map<string, number>();
  private readonly random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  get ready(): boolean {
    return this.context !== null && this.groups.size > 0;
  }

  /** Must be called from a user gesture, otherwise the context starts suspended. */
  ensureContext(): AudioContext | null {
    if (this.context) {
      if (this.context.state === 'suspended') void this.context.resume();
      return this.context;
    }
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) {
      console.warn('[audio] Web Audio is unavailable in this browser');
      return null;
    }
    this.context = new Ctor();
    this.master = this.context.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.context.destination);
    return this.context;
  }

  async load(manifest: AssetManifest, groupIds: readonly string[]): Promise<void> {
    const context = this.ensureContext();
    if (!context) return;

    await Promise.all(
      groupIds.map(async (groupId) => {
        const files = manifest.audio[groupId];
        if (!files || files.length === 0) {
          console.warn(`[audio] group "${groupId}" is empty in the manifest`);
          return;
        }
        const buffers = await Promise.all(
          files.map(async (file) => {
            const response = await fetch(assetUrl(file));
            const bytes = await response.arrayBuffer();
            return context.decodeAudioData(bytes);
          }),
        );
        this.groups.set(groupId, buffers);
      }),
    );
  }

  private pick(groupId: string): AudioBuffer | null {
    const buffers = this.groups.get(groupId);
    if (!buffers || buffers.length === 0) return null;
    if (buffers.length === 1) return buffers[0];
    // Avoid repeating the same variant twice in a row; machine guns make it obvious.
    const previous = this.lastIndex.get(groupId) ?? -1;
    let index = Math.floor(this.random() * buffers.length);
    if (index === previous) index = (index + 1) % buffers.length;
    this.lastIndex.set(groupId, index);
    return buffers[index];
  }

  private voice(
    groupId: string,
    gain: number,
    pan: number,
    delay = 0,
  ): void {
    const context = this.context;
    const master = this.master;
    if (!context || !master) return;
    const buffer = this.pick(groupId);
    if (!buffer) return;

    const source = context.createBufferSource();
    source.buffer = buffer;
    // Slight pitch variation keeps repeated fire from sounding like a loop.
    source.playbackRate.value = 0.97 + this.random() * 0.06;

    const gainNode = context.createGain();
    gainNode.gain.value = Math.max(0, gain);

    source.connect(gainNode);
    if (Math.abs(pan) > 0.01) {
      const panner = context.createStereoPanner();
      panner.pan.value = Math.min(1, Math.max(-1, pan));
      gainNode.connect(panner);
      panner.connect(master);
    } else {
      gainNode.connect(master);
    }
    source.start(context.currentTime + delay);
  }

  /** Non-positional playback, used for the player's own weapon and UI. */
  playLocal(groupId: string, gain = 1, delay = 0): void {
    this.voice(groupId, gain, 0, delay);
  }

  /** Positional playback with automatic distance layer and attenuation. */
  playLayered(
    layers: LayeredSound,
    position: THREE.Vector3,
    listener: ListenerState,
    gain = 1,
  ): void {
    const context = this.context;
    if (!context) return;
    toSource.subVectors(position, listener.position);
    const distance = toSource.length();
    const layer = pickDistanceLayer(distance);
    const volume = gain * attenuation(distance);
    if (volume < 0.01) return;
    this.voice(layers[layer], volume, panFor(toSource, listener.right));
  }

  /** Positional playback of a single (non-layered) group, e.g. shell casings. */
  playAt(groupId: string, position: THREE.Vector3, listener: ListenerState, gain = 1, delay = 0): void {
    const context = this.context;
    if (!context) return;
    toSource.subVectors(position, listener.position);
    const distance = toSource.length();
    const volume = gain * attenuation(distance, 4, 60);
    if (volume < 0.01) return;
    this.voice(groupId, volume, panFor(toSource, listener.right), delay);
  }
}
