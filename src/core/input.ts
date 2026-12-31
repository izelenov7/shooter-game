export type Action =
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'jump'
  | 'crouch'
  | 'sprint'
  | 'reload';

const KEY_BINDINGS: Record<string, Action> = {
  KeyW: 'forward',
  ArrowUp: 'forward',
  KeyS: 'back',
  ArrowDown: 'back',
  KeyA: 'left',
  KeyD: 'right',
  Space: 'jump',
  ControlLeft: 'crouch',
  KeyC: 'crouch',
  ShiftLeft: 'sprint',
  KeyR: 'reload',
};

/**
 * Keyboard and mouse state for the local player.
 * Mouse look deltas accumulate between frames and are drained once per frame so that
 * a frame with several mousemove events still rotates exactly once.
 */
export class Input {
  private readonly held = new Set<Action>();
  private readonly tapped = new Set<Action>();
  private yawDelta = 0;
  private pitchDelta = 0;
  private triggerDown = false;
  private triggerPressed = false;

  locked = false;
  /** Set by the game when the pointer lock request is rejected or the user escapes. */
  onLockChange: (locked: boolean) => void = () => {};

  private readonly target: HTMLElement;

  constructor(target: HTMLElement) {
    this.target = target;
  }

  attach(): () => void {
    const onKeyDown = (e: KeyboardEvent) => {
      const action = KEY_BINDINGS[e.code];
      if (!action) return;
      e.preventDefault();
      if (!e.repeat) this.tapped.add(action);
      this.held.add(action);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const action = KEY_BINDINGS[e.code];
      if (!action) return;
      this.held.delete(action);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (!this.locked) return;
      if (e.button === 0) {
        this.triggerDown = true;
        this.triggerPressed = true;
      }
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) this.triggerDown = false;
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!this.locked) return;
      this.yawDelta -= e.movementX;
      this.pitchDelta -= e.movementY;
    };
    const onContextMenu = (e: Event) => e.preventDefault();
    const onLockChange = () => {
      this.locked = document.pointerLockElement === this.target;
      if (!this.locked) {
        this.held.clear();
        this.triggerDown = false;
        this.yawDelta = 0;
        this.pitchDelta = 0;
      }
      this.onLockChange(this.locked);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('pointerlockchange', onLockChange);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('pointerlockchange', onLockChange);
    };
  }

  requestLock(): void {
    // Chrome rejects the promise when a lock is requested right after the user exited
    // one with Esc, so the rejection is swallowed and the button can be clicked again.
    const result = this.target.requestPointerLock() as unknown;
    if (result instanceof Promise) {
      result.catch(() => {});
    }
  }

  isDown(action: Action): boolean {
    return this.held.has(action);
  }

  /** True once per press; cleared by endFrame. */
  wasPressed(action: Action): boolean {
    return this.tapped.has(action);
  }

  isFiring(): boolean {
    return this.triggerDown;
  }

  /** True only on the frame the trigger went down. */
  firePressed(): boolean {
    return this.triggerPressed;
  }

  /** Drains accumulated mouse look. Returns [yaw, pitch] in raw pixels. */
  drainLook(): [number, number] {
    const out: [number, number] = [this.yawDelta, this.pitchDelta];
    this.yawDelta = 0;
    this.pitchDelta = 0;
    return out;
  }

  endFrame(): void {
    this.tapped.clear();
    this.triggerPressed = false;
  }
}
