// Graphics presets. Everything that trades looks for speed is decided here.
export const QUALITY = {
  phone: { pixelRatio: 1.4, cascades: 1, shadowMap: 1024, shadowFar: 45, ao: false, bloom: false, scatter: 0.2, viewScale: 0.45, smaa: 'LOW' },
  low: { pixelRatio: 1, cascades: 2, shadowMap: 1024, shadowFar: 90, ao: false, bloom: false, scatter: 0.35, viewScale: 0.6, smaa: 'LOW' },
  medium: { pixelRatio: 1.25, cascades: 2, shadowMap: 2048, shadowFar: 130, ao: 'half', bloom: true, scatter: 0.55, viewScale: 0.72, smaa: 'MEDIUM' },
  high: { pixelRatio: 1.75, cascades: 3, shadowMap: 2048, shadowFar: 240, ao: 'full', bloom: true, scatter: 1, viewScale: 1, smaa: 'HIGH' },
};

/** Guesses a preset from the graphics chip. Laptops with two chips often give the browser the slow one. */
export function suggestQuality() {
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1)) return 'phone';
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return 'low';
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  if (/RTX|Radeon RX [6-9]\d{3}|Apple M\d/i.test(name)) return 'high';
  if (/NVIDIA|GeForce|Radeon RX|Radeon Pro|Arc/i.test(name)) return 'medium';
  return 'low';
}
