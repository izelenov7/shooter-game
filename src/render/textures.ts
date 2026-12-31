import * as THREE from 'three';

/** Soft radial dot used for impact puffs and the muzzle flash. */
export function radialTexture(size = 64, inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, inner);
    gradient.addColorStop(0.45, inner.replace(/[\d.]+\)$/, '0.55)'));
    gradient.addColorStop(1, outer);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Four-point star burst for the muzzle flash. */
export function flashTexture(size = 128): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    const gradient = ctx.createRadialGradient(c, c, 0, c, c, c);
    gradient.addColorStop(0, 'rgba(255,255,240,1)');
    gradient.addColorStop(0.25, 'rgba(255,214,120,0.85)');
    gradient.addColorStop(0.6, 'rgba(255,150,40,0.25)');
    gradient.addColorStop(1, 'rgba(255,120,20,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(255,240,200,0.9)';
    ctx.lineCap = 'round';
    for (const [dx, dy, len] of [
      [1, 0, c * 0.95],
      [0, 1, c * 0.95],
      [-1, 0, c * 0.7],
      [0, -1, c * 0.7],
    ] as const) {
      ctx.lineWidth = Math.max(2, size * 0.045);
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.lineTo(c + dx * len, c + dy * len);
      ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
