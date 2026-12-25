// Graphics presets. Everything that trades looks for speed is decided here.
export const QUALITY = {
  low: { pixelRatio: 1, cascades: 2, shadowMap: 1024, shadowFar: 90, ao: false, bloom: false, scatter: 0.35, viewScale: 0.6 },
  medium: { pixelRatio: 1.25, cascades: 3, shadowMap: 2048, shadowFar: 160, ao: 'half', bloom: true, scatter: 0.7, viewScale: 0.85 },
  high: { pixelRatio: 1.75, cascades: 3, shadowMap: 2048, shadowFar: 240, ao: 'full', bloom: true, scatter: 1, viewScale: 1 },
};
