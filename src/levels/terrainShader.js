// GLSL for the terrain material. Layers: 0 stony soil, 1 packed road dirt,
// 2 river pebbles, 3 layered cliff rock.
export const TERRAIN_FRAGMENT_PARS = /* glsl */`
  uniform sampler2D uMasks;
  uniform highp sampler2DArray uLayers;
  uniform highp sampler2DArray uLayersNR;
  uniform sampler2D uNoise;
  uniform vec3 uGrid;
  uniform float uPalette;

  struct Ground { vec3 color; vec3 nr; };

  Ground groundLayer( float i, vec2 uv ) {
    return Ground( texture( uLayers, vec3( uv, i ) ).rgb, texture( uLayersNR, vec3( uv, i ) ).rgb );
  }
  Ground mixGround( Ground a, Ground b, float t ) {
    return Ground( mix( a.color, b.color, t ), mix( a.nr, b.nr, t ) );
  }
  // Far away the texture turns into its average, so the tiling cannot be seen.
  Ground softened( Ground g, vec3 mean, float t ) {
    return Ground( mix( g.color, mean, t ), mix( g.nr, vec3( 0.5, 0.5, 0.85 ), t ) );
  }
  float luma( vec3 c ) { return dot( c, vec3( 0.3, 0.59, 0.11 ) ); }

  // Bands of sediment: ochre, rust red, pale cream and grey, warped so they are never level.
  vec3 strataTint( vec3 p, float warp ) {
    float h = p.y * 0.021 + warp * 2.6 + p.x * 0.0009 - p.z * 0.0006;
    float band = texture2D( uNoise, vec2( h * 0.11, 0.37 ) ).r;
    float fine = texture2D( uNoise, vec2( h * 0.9, 0.71 ) ).g;
    vec3 c = mix( vec3( 0.46, 0.325, 0.20 ), vec3( 0.40, 0.205, 0.115 ), smoothstep( 0.46, 0.6, band ) );
    c = mix( c, vec3( 0.55, 0.455, 0.325 ), smoothstep( 0.5, 0.36, band ) * 0.8 );
    c = mix( c, vec3( 0.36, 0.33, 0.30 ), smoothstep( 0.62, 0.72, band ) * 0.8 );
    return c * ( 0.78 + 0.44 * fine );
  }
`;

export const TERRAIN_ALBEDO = /* glsl */`
  vec3 groundNormal;
  float groundRoughness;
  {
    vec3 p = vWorld;
    float dist = distance( p, cameraPosition );
    vec4 baked = texture2D( uTerrainLight, ( p.xz - uTerrainRect.xy ) * uTerrainRect.zw );
    vec4 mask = texture2D( uMasks, ( p.xz - uTerrainRect.xy ) * uTerrainRect.zw );
    vec3 n = vec3( baked.b * 2.0 - 1.0, 0.0, baked.a * 2.0 - 1.0 );
    n.y = sqrt( max( 1.0 - dot( n, n ), 0.0025 ) );
    vec4 nBig = texture2D( uNoise, p.xz * 0.0011 );
    vec4 nMid = texture2D( uNoise, p.xz * 0.0137 );
    vec4 nFine = texture2D( uNoise, p.xz * 0.11 );
    float far = smoothstep( 25.0, 160.0, dist );

    // Soil. A second, larger sample takes over far away and hides the tiling.
    Ground g = groundLayer( 0.0, p.xz * 0.31 );
    Ground gFar = groundLayer( 0.0, p.zx * 0.047 );
    g = softened( mixGround( g, gFar, 0.3 + 0.55 * far ), vec3( 0.17 ), far * 0.55 );
    vec3 strata = strataTint( p, nBig.r );
    vec3 soilTint = mix( strata, vec3( 0.43, 0.335, 0.225 ), 0.55 + 0.3 * nMid.b );
    g.color = soilTint * ( 0.22 + 1.7 * luma( g.color ) ) * ( 0.7 + 0.45 * nMid.r );

    // Farm terraces: tilled earth and stubble.
    float farm = mask.a * smoothstep( 0.35, 0.6, mask.a + nFine.r * 0.25 );
    // Plots alternate between buckwheat stubble, young barley and bare soil.
    vec2 plotUv = vec2( p.x + p.z * 0.3, p.z - p.x * 0.3 ) / vec2( 34.0, 26.0 );
    float plot = fract( sin( dot( floor( plotUv ), vec2( 12.99, 78.23 ) ) ) * 43758.5 );
    vec3 crop = plot > 0.62 ? vec3( 0.145, 0.16, 0.062 ) : plot > 0.3 ? vec3( 0.36, 0.265, 0.125 ) : vec3( 0.25, 0.175, 0.105 );
    float rows = 0.5 + 0.5 * sin( plotUv.x * 34.0 * 9.0 );
    crop *= mix( 0.8 + 0.4 * rows, 1.0, smoothstep( 15.0, 60.0, dist ) );
    g.color = mix( g.color, crop * ( 0.55 + 0.9 * nFine.g ) * ( 0.7 + 0.6 * nMid.g ), farm * 0.9 );

    // River pebbles, greyer and finer towards the water.
    float river = smoothstep( 0.3, 0.7, mask.g + ( nMid.g - 0.5 ) * 0.4 );
    if ( river > 0.01 ) {
      Ground r = mixGround( groundLayer( 2.0, p.xz * 0.24 ), groundLayer( 2.0, p.zx * 0.051 ), 0.25 + 0.5 * far );
      r = softened( r, vec3( 0.15, 0.145, 0.135 ), far * 0.8 );
      r.color = mix( vec3( luma( r.color ) ), r.color, 0.45 ) * vec3( 1.10, 1.02, 0.92 ) * ( 0.5 + 0.9 * nMid.a + 0.8 * nBig.g );
      g = mixGround( g, r, river );
    }

    // Cliffs: the rock layers run level, so project from the side.
    float steep = smoothstep( 0.20, 0.42, 1.0 - n.y + ( nFine.b - 0.5 ) * 0.10 );
    float detail = 1.0;
    vec3 bump = vec3( 0.0 );
    if ( steep > 0.01 ) {
      vec2 w = pow( abs( n.xz ), vec2( 3.0 ) );
      w /= max( w.x + w.y, 1e-4 );
      float s = 0.13;
      Ground rx = mixGround( groundLayer( 3.0, vec2( p.z, - p.y ) * s ), groundLayer( 3.0, vec2( p.z, - p.y ) * s * 0.17 ), 0.35 + 0.4 * far );
      Ground rz = mixGround( groundLayer( 3.0, vec2( p.x, - p.y ) * s ), groundLayer( 3.0, vec2( p.x, - p.y ) * s * 0.17 ), 0.35 + 0.4 * far );
      vec3 rockColor = rx.color * w.x + rz.color * w.y;
      vec3 rockNr = rx.nr * w.x + rz.nr * w.y;
      rockColor = strata * ( 0.2 + 3.4 * luma( rockColor ) ) * ( 0.75 + 0.5 * nMid.r );
      vec2 b = rockNr.rg * 2.0 - 1.0;
      bump = vec3( b.x * w.y, b.y, b.x * w.x ) * steep * 1.1;
      g.color = mix( g.color, rockColor, steep );
      g.nr = mix( g.nr, vec3( 0.5, 0.5, rockNr.b ), steep );
    }

    // Road: packed dirt with two wheel tracks and loose stones on the crown.
    float d = mask.r * 16.0 + ( nMid.a - 0.5 ) * 1.4 + ( nFine.r - 0.5 ) * 0.7;
    float road = 1.0 - smoothstep( 2.6, 4.2, d );
    if ( road > 0.01 ) {
      Ground r = mixGround( groundLayer( 1.0, p.xz * 0.27 ), groundLayer( 1.0, p.zx * 0.071 + nMid.rg * 0.3 ), 0.45 + 0.3 * far );
      r = softened( r, vec3( 0.22, 0.17, 0.12 ), 0.25 + 0.5 * far );
      float raw = mask.r * 16.0;
      float track = exp( - pow( ( raw - 1.15 + ( nMid.a - 0.5 ) * 0.5 ) / 0.42, 2.0 ) );
      vec3 dust = mix( vec3( 0.55, 0.445, 0.315 ), strata, 0.15 );
      r.color = dust * ( 0.42 + 1.9 * luma( r.color ) ) * ( 0.88 + 0.3 * nMid.r );
      r.color *= mix( 0.86, 1.2, track );
      r.nr.rg = mix( r.nr.rg, vec2( 0.5 ), track * 0.6 );
      r.nr.b = mix( r.nr.b, 0.82, track );
      // Outside the tracks the stony soil shows through.
      g = mixGround( g, r, road * mix( 0.62, 1.0, track ) );
    }

    vec2 b = ( g.nr.rg * 2.0 - 1.0 ) * mix( 1.15, 0.35, far );
    n = normalize( n + vec3( b.x, 0.0, - b.y ) * ( 1.0 - steep ) + bump );
    groundRoughness = clamp( 0.35 + g.nr.b * 0.68, 0.5, 1.0 );

    // Shallow, silty snow melt.
    float water = smoothstep( 0.1, 0.3, mask.b + ( nFine.g - 0.5 ) * 0.1 );
    if ( water > 0.0 ) {
      vec2 flow = vec2( 0.3, 1.0 ) * uTime * 0.05;
      vec2 r1 = texture2D( uNoise, p.xz * 0.09 + flow ).rg - 0.5;
      vec2 r2 = texture2D( uNoise, p.zx * 0.23 - flow.yx * 1.7 ).ba - 0.5;
      vec3 wn = normalize( vec3( ( r1 + r2 ).x * 0.22, 1.0, ( r1 + r2 ).y * 0.22 ) );
      vec3 silt = mix( g.color * 0.5, vec3( 0.20, 0.22, 0.20 ), smoothstep( 0.15, 0.75, mask.b ) );
      g.color = mix( g.color * 0.72, silt, water );
      n = normalize( mix( n, wn, water ) );
      groundRoughness = mix( groundRoughness, 0.09, water );
    }
    diffuseColor.rgb = g.color;
    groundNormal = n;
  }
`;
