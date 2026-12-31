export interface HudSnapshot {
  health: number;
  maxHealth: number;
  mag: number;
  reserve: number;
  weaponName: string;
  kills: number;
  deaths: number;
  /** 0 when not reloading, otherwise 0..1 progress. */
  reloadProgress: number;
  message: string;
}

function need<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`HUD element #${id} is missing`);
  return element as T;
}

/** DOM overlay on top of the canvas. Deliberately framework-free: it is a handful of nodes. */
export class Hud {
  private readonly hud = need<HTMLDivElement>('hud');
  private readonly damage = need<HTMLDivElement>('hud-damage');
  private readonly hitmarker = need<HTMLDivElement>('hud-hitmarker');
  private readonly score = need<HTMLDivElement>('hud-score');
  private readonly message = need<HTMLDivElement>('hud-message');
  private readonly health = need<HTMLDivElement>('hud-health');
  private readonly ammo = need<HTMLDivElement>('hud-ammo');
  private readonly weaponName = need<HTMLDivElement>('hud-weapon-name');
  private readonly reload = need<HTMLDivElement>('hud-reload');
  private readonly reloadBar = need<HTMLDivElement>('hud-reload-bar');

  private readonly overlay = need<HTMLDivElement>('overlay');
  private readonly overlayText = need<HTMLParagraphElement>('overlay-text');
  private readonly overlayButton = need<HTMLButtonElement>('overlay-button');

  private damageLevel = 0;
  private hitmarkTimer: number | null = null;
  private lastHealth = Number.NaN;
  private lastAmmo = -1;
  private lastMag = -1;
  private lastScore = '';
  private lastMessage = '';
  private lastWeapon = '';

  setOverlay(visible: boolean, text?: string, buttonText?: string, enabled = true): void {
    this.overlay.hidden = !visible;
    if (text !== undefined) this.overlayText.textContent = text;
    if (buttonText !== undefined) this.overlayButton.textContent = buttonText;
    this.overlayButton.disabled = !enabled;
  }

  onOverlayButton(handler: () => void): void {
    this.overlayButton.addEventListener('click', handler);
  }

  setVisible(visible: boolean): void {
    this.hud.hidden = !visible;
  }

  /** Adds a red vignette pulse; `amount` roughly maps damage to opacity. */
  flashDamage(amount: number): void {
    this.damageLevel = Math.min(1, this.damageLevel + amount);
  }

  hitmark(kill: boolean): void {
    this.hitmarker.classList.toggle('is-kill', kill);
    this.hitmarker.classList.add('is-on');
    if (this.hitmarkTimer !== null) window.clearTimeout(this.hitmarkTimer);
    this.hitmarkTimer = window.setTimeout(() => {
      this.hitmarker.classList.remove('is-on');
      this.hitmarkTimer = null;
    }, 95);
  }

  /** Called once per rendered frame; only touches the DOM when a value actually changed. */
  update(dt: number, snapshot: HudSnapshot): void {
    if (snapshot.health !== this.lastHealth) {
      this.lastHealth = snapshot.health;
      this.health.textContent = String(Math.ceil(snapshot.health));
      this.health.classList.toggle('is-low', snapshot.health <= 35);
    }

    if (snapshot.mag !== this.lastMag || snapshot.reserve !== this.lastAmmo) {
      this.lastMag = snapshot.mag;
      this.lastAmmo = snapshot.reserve;
      this.ammo.textContent = `${snapshot.mag} / ${snapshot.reserve}`;
      this.ammo.classList.toggle('is-empty', snapshot.mag === 0);
    }

    if (snapshot.weaponName !== this.lastWeapon) {
      this.lastWeapon = snapshot.weaponName;
      this.weaponName.textContent = snapshot.weaponName;
    }

    const score = `${snapshot.kills} : ${snapshot.deaths}`;
    if (score !== this.lastScore) {
      this.lastScore = score;
      this.score.textContent = score;
    }

    if (snapshot.message !== this.lastMessage) {
      this.lastMessage = snapshot.message;
      this.message.textContent = snapshot.message;
    }

    const reloading = snapshot.reloadProgress > 0;
    this.reload.hidden = !reloading;
    if (reloading) {
      this.reloadBar.style.width = `${Math.round(snapshot.reloadProgress * 100)}%`;
    }

    const lowHealth =
      snapshot.health < snapshot.maxHealth * 0.35
        ? ((snapshot.maxHealth * 0.35 - snapshot.health) / (snapshot.maxHealth * 0.35)) * 0.45
        : 0;
    this.damageLevel = Math.max(lowHealth, this.damageLevel - dt * 1.7);
    const opacity = this.damageLevel.toFixed(3);
    if (this.damage.style.opacity !== opacity) this.damage.style.opacity = opacity;
  }
}
