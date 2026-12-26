// Ground shaders. Each look samples array textures (see LOOKS at the end) by layer number.
const PARS = /* glsl */`
  uniform sampler2D uMasks;
  uniform highp sampler2DArray uLayers;
  uniform highp sampler2DArray uLayersNR;
  uniform sampler2D uNoise;
  uniform vec2 uCanopy;
  uniform vec3 uGrid;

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

`;

// --- Upper Mustang: layered cliffs, dust road, river pebbles -------------------------------------
const STRATA = /* glsl */`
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

const CANYON_ALBEDO = /* glsl */`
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

// --- BP Highway: forest floor, asphalt, meadows, cut banks -------------------------------------
const HIGHWAY_LIFT = /* glsl */`
            float forestHere = texelFetch( uMasks, texel, 0 ).g;
            transformed.y += forestHere * 9.0 * smoothstep( uCanopy.x, uCanopy.y, distance( vec3( gridPos.x, transformed.y, gridPos.y ), cameraPosition ) );`;

const HIGHWAY_ALBEDO = /* glsl */`
  vec3 groundNormal;
  float groundRoughness;
  {
    vec3 p = vWorld;
    float dist = distance( p, cameraPosition );
    vec2 at = ( p.xz - uTerrainRect.xy ) * uTerrainRect.zw;
    vec4 baked = texture2D( uTerrainLight, at );
    vec4 mask = texture2D( uMasks, at );
    vec3 n = vec3( baked.b * 2.0 - 1.0, 0.0, baked.a * 2.0 - 1.0 );
    n.y = sqrt( max( 1.0 - dot( n, n ), 0.0025 ) );
    vec4 nBig = texture2D( uNoise, p.xz * 0.0017 );
    vec4 nMid = texture2D( uNoise, p.xz * 0.0137 );
    vec4 nFine = texture2D( uNoise, p.xz * 0.11 );
    float far = smoothstep( 20.0, 110.0, dist );
    float canopy = mask.g * smoothstep( uCanopy.x, uCanopy.y, dist );

    Ground g = Ground( vec3( 0.03, 0.05, 0.015 ), vec3( 0.5, 0.5, 0.9 ) );
    vec3 bump = vec3( 0.0 );
    if ( canopy < 0.99 ) {
      // Meadow and verge: green after the monsoon, straw where it is thin.
      g = softened( groundLayer( 2.0, p.xz * 0.37 ), vec3( 0.16 ), far );
      vec3 meadow = mix( vec3( 0.135, 0.17, 0.045 ), vec3( 0.30, 0.255, 0.10 ), smoothstep( 0.42, 0.68, nMid.r * 0.6 + nBig.g * 0.4 ) );
      g.color = meadow * ( 0.3 + 4.2 * luma( g.color ) );
      // Leaf litter under the trees.
      float litter = smoothstep( 0.25, 0.7, mask.g + ( nFine.r - 0.5 ) * 0.5 );
      if ( litter > 0.01 ) {
        Ground f = softened( groundLayer( 0.0, p.zx * 0.30 ), vec3( 0.12 ), far );
        f.color = mix( vec3( 0.20, 0.125, 0.06 ), vec3( 0.12, 0.135, 0.04 ), smoothstep( 0.35, 0.65, nMid.g ) ) * ( 0.25 + 4.6 * luma( f.color ) );
        g = mixGround( g, f, litter );
      }
      // Terraced plots: millet, mustard, bare earth.
      vec2 plotUv = vec2( ( p.x + p.z * 0.4 + ( nBig.r - 0.5 ) * 60.0 ) / 31.0, ( p.y + ( nMid.a - 0.5 ) * 2.0 ) / 4.8 ); // plots follow the contour
      float plot = fract( sin( dot( floor( plotUv ), vec2( 12.99, 78.23 ) ) ) * 43758.5 );
      vec3 crop = plot > 0.66 ? vec3( 0.30, 0.225, 0.09 ) : plot > 0.3 ? vec3( 0.13, 0.17, 0.05 ) : vec3( 0.21, 0.135, 0.075 );
      g.color = mix( g.color, crop * ( 0.5 + 1.0 * nFine.g ) * ( 0.7 + 0.6 * nMid.b ), mask.a * 0.85 );
      // Cut banks and landslips: earth with stones, rock where it is steepest.
      float steep = smoothstep( 0.16, 0.34, 1.0 - n.y + ( nFine.b - 0.5 ) * 0.14 );
      float earth = max( smoothstep( 0.2, 0.6, mask.b + ( nFine.a - 0.5 ) * 0.5 ), steep * ( 1.0 - 0.75 * mask.g ) );
      if ( earth > 0.01 ) {
        vec2 w = pow( abs( n.xz ) + 0.02, vec2( 3.0 ) );
        w /= w.x + w.y;
        vec2 side = w.x > w.y ? vec2( p.z, - p.y ) : vec2( p.x, - p.y );
        Ground e = softened( groundLayer( 5.0, mix( p.xz, side, step( 0.12, 1.0 - n.y ) ) * 0.33 ), vec3( 0.17 ), far );
        Ground r = groundLayer( 3.0, side * 0.12 );
        float rock = smoothstep( 0.45, 0.62, nMid.a + steep * 0.12 );
        vec3 soil = mix( vec3( 0.235, 0.175, 0.115 ), vec3( 0.31, 0.255, 0.175 ), nBig.b );
        vec3 c = mix( soil * ( 0.3 + 4.0 * luma( e.color ) ), vec3( 0.30, 0.27, 0.215 ) * ( 0.25 + 3.2 * luma( r.color ) ), rock );
        // Moss and ferns cling to it.
        c = mix( c, vec3( 0.085, 0.12, 0.03 ) * ( 0.5 + nFine.g ), smoothstep( 0.5, 0.75, nMid.r + ( nFine.b - 0.5 ) * 0.6 ) * 0.75 );
        vec2 b = mix( e.nr.rg, r.nr.rg, rock ) * 2.0 - 1.0;
        bump = ( w.x > w.y ? vec3( 0.0, b.y, b.x ) : vec3( b.x, b.y, 0.0 ) ) * earth * steep;
        g = mixGround( g, Ground( c, vec3( e.nr.rg, 0.85 ) ), earth );
      }
      // Road: old asphalt, broken at the edge, on a gravel shoulder.
      float d = mask.r * 16.0;
      if ( d < 5.2 ) {
        float edge = d + ( nFine.r - 0.5 ) * 0.55 + ( nMid.b - 0.5 ) * 0.35;
        Ground s = groundLayer( 5.0, p.xz * 0.41 );
        s.color = vec3( 0.34, 0.285, 0.21 ) * ( 0.35 + 3.4 * luma( s.color ) );
        g = mixGround( g, s, 1.0 - smoothstep( 3.5, 4.7, edge ) );
        Ground a = groundLayer( 1.0, p.xz * 0.29 );
        float patched = smoothstep( 0.56, 0.6, nMid.g );
        // Dust gathers in the middle and at the sides, tyres keep two lanes clean.
        float lane = exp( - pow( ( d - 1.35 ) / 0.55, 2.0 ) );
        vec3 tar = mix( vec3( 0.115, 0.113, 0.11 ), vec3( 0.075, 0.075, 0.078 ), patched ) * ( 0.45 + 5.5 * luma( a.color ) );
        a.color = mix( tar, vec3( 0.27, 0.225, 0.165 ), ( 1.0 - lane ) * ( 0.10 + 0.35 * smoothstep( 0.4, 0.75, nFine.a ) ) );
        a.nr.b = mix( a.nr.b, 0.62, lane * 0.5 );
        a.nr.rg = mix( a.nr.rg, vec2( 0.5 ), 0.35 );
        float aa = max( fwidth( d ), 0.01 );
        float line = 1.0 - smoothstep( 0.05, 0.05 + aa, abs( d - 2.38 ) );
        line *= min( 1.0, 0.1 / aa ) * smoothstep( 0.30, 0.46, nFine.b + ( nMid.r - 0.5 ) * 0.3 );
        a.color = mix( a.color, vec3( 0.62, 0.61, 0.57 ), line * 0.8 );
        g = mixGround( g, a, 1.0 - smoothstep( 2.72, 2.72 + max( 0.12, aa ), edge ) );
        bump *= smoothstep( 2.6, 4.0, d );
      }
    }
    vec2 b = ( g.nr.rg * 2.0 - 1.0 ) * mix( 1.0, 0.3, far );
    n = normalize( n + vec3( b.x, 0.0, - b.y ) + bump );
    groundRoughness = clamp( 0.3 + g.nr.b * 0.7, 0.5, 1.0 );
    if ( canopy > 0.0 ) {
      // Crowns seen from far away: lit tops, dark gaps, sal and pine in different greens.
      vec4 c1 = texture2D( uNoise, p.xz * 0.019 ), c2 = texture2D( uNoise, p.zx * 0.071 + 0.3 );
      float crown = c1.r * 0.6 + c2.g * 0.4;
      vec3 green = mix( vec3( 0.045, 0.085, 0.022 ), vec3( 0.10, 0.125, 0.032 ), smoothstep( 0.35, 0.65, nMid.r * 0.5 + nBig.r * 0.5 ) );
      g.color = mix( g.color, green * ( 0.2 + 1.9 * smoothstep( 0.32, 0.68, crown ) ), canopy );
      n = normalize( n + vec3( c1.g - 0.5 + c2.b - 0.5, 0.0, c1.b - 0.5 + c2.a - 0.5 ) * 1.5 * canopy );
      groundRoughness = mix( groundRoughness, 0.95, canopy );
    }
    diffuseColor.rgb = g.color;
    groundNormal = n;
  }
`;

// --- Kathmandu: dusty asphalt, brick lanes, pavements, parks, brown rivers ---------------------------
const CITY_ALBEDO = /* glsl */`
  vec3 groundNormal;
  float groundRoughness;
  {
    vec3 p = vWorld;
    float dist = distance( p, cameraPosition );
    vec2 at = ( p.xz - uTerrainRect.xy ) * uTerrainRect.zw;
    vec4 baked = texture2D( uTerrainLight, at );
    vec4 mask = texture2D( uMasks, at );
    vec3 n = vec3( baked.b * 2.0 - 1.0, 0.0, baked.a * 2.0 - 1.0 );
    n.y = sqrt( max( 1.0 - dot( n, n ), 0.0025 ) );
    vec4 nBig = texture2D( uNoise, p.xz * 0.0031 );
    vec4 nMid = texture2D( uNoise, p.xz * 0.0237 );
    vec4 nFine = texture2D( uNoise, p.xz * 0.13 );
    float far = smoothstep( 20.0, 110.0, dist );
    float kerb = mask.r * 16.0 - 8.0; // metres to the edge of the street, negative on it

    // Yards and open ground: trodden earth, dust and rubble.
    Ground g = softened( groundLayer( 5.0, p.xz * 0.37 ), vec3( 0.17 ), far );
    g.color = mix( vec3( 0.27, 0.215, 0.15 ), vec3( 0.34, 0.30, 0.24 ), nBig.b ) * ( 0.35 + 3.4 * luma( g.color ) ) * ( 0.75 + 0.5 * nMid.r );
    // Grass, worn thin in the middle of the parks.
    float grass = smoothstep( 0.25, 0.6, mask.b + ( nFine.r - 0.5 ) * 0.5 ) * smoothstep( 0.80, 0.60, nMid.g * 0.7 + nBig.r * 0.3 );
    if ( grass > 0.01 ) {
      Ground t = softened( groundLayer( 2.0, p.xz * 0.37 ), vec3( 0.16 ), far );
      t.color = mix( vec3( 0.115, 0.15, 0.045 ), vec3( 0.25, 0.225, 0.095 ), smoothstep( 0.4, 0.68, nMid.r * 0.6 + nBig.g * 0.4 ) ) * ( 0.3 + 4.2 * luma( t.color ) );
      g = mixGround( g, t, grass );
    }
    // Pavement slabs beside the asphalt streets.
    float asphalt = smoothstep( 0.2, 0.32, mask.a ), aa = max( fwidth( kerb ), 0.02 );
    if ( kerb < 4.0 ) {
      float side = ( 1.0 - smoothstep( 1.7, 2.1 + aa, kerb + ( nFine.g - 0.5 ) * 0.4 ) ) * asphalt * ( 1.0 - mask.b * 0.6 );
      Ground s = groundLayer( 7.0, p.xz * 0.5 );
      vec2 tile = abs( fract( p.xz / 0.6 ) - 0.5 );
      s.color = vec3( 0.33, 0.315, 0.285 ) * ( 0.6 + 0.8 * luma( s.color ) / 0.55 ) * ( 1.0 - 0.45 * smoothstep( 0.465, 0.49, max( tile.x, tile.y ) ) * ( 1.0 - far ) ) * ( 0.8 + 0.4 * nMid.b );
      g = mixGround( g, s, side );
      // Kerb stones: pale edge, dark gutter.
      float stone = smoothstep( 0.0, aa, kerb ) * ( 1.0 - smoothstep( 0.22, 0.22 + aa, kerb ) ) * step( 0.55, mask.a );
      g.color = mix( g.color, vec3( 0.42, 0.41, 0.38 ), stone * 0.7 );
    }
    if ( kerb < 0.8 ) {
      float street = 1.0 - smoothstep( 0.0, max( 0.12, aa ), kerb + ( nFine.r - 0.5 ) * 0.25 );
      Ground a = groundLayer( 1.0, p.xz * 0.29 );
      float patched = smoothstep( 0.58, 0.62, nMid.g );
      a.color = mix( vec3( 0.125, 0.12, 0.114 ), vec3( 0.075, 0.075, 0.077 ), patched ) * ( 0.45 + 5.5 * luma( a.color ) );
      a.color *= 0.86 + 0.28 * nBig.r;
      // Where the wheels run the surface is polished and darker, with a paler strip between them.
      float lane = kerb + ( nMid.b - 0.5 ) * 0.5, tracks = exp( - pow( ( lane + 1.25 ) / 0.34, 2.0 ) ) + exp( - pow( ( lane + 2.75 ) / 0.34, 2.0 ) );
      a.color *= 1.0 - 0.20 * tracks;
      a.nr.b = mix( a.nr.b, 0.42, 0.5 * tracks );
      // Dust collects along the edge.
      a.color = mix( a.color, vec3( 0.29, 0.24, 0.175 ), 0.04 + 0.42 * smoothstep( -1.1, 0.3, kerb + ( nFine.a - 0.5 ) * 1.6 ) );
      a.nr.rg = mix( a.nr.rg, vec2( 0.5 ), 0.35 );
      float line = smoothstep( 0.0, aa, kerb + 0.52 ) * ( 1.0 - smoothstep( 0.0, aa, kerb + 0.38 ) ) * smoothstep( 0.8, 0.95, mask.a );
      a.color = mix( a.color, vec3( 0.58, 0.57, 0.53 ), line * 0.75 * smoothstep( 0.3, 0.46, nFine.b ) * min( 1.0, 0.14 / aa ) );
      Ground b = softened( groundLayer( 8.0, p.xz * 0.42 ), vec3( 0.21, 0.13, 0.095 ), far * 0.7 );
      b.color *= vec3( 0.92, 0.78, 0.68 ) * ( 0.65 + 0.6 * nMid.r );
      g = mixGround( g, mixGround( b, a, asphalt ), street );
    }
    vec2 b = ( g.nr.rg * 2.0 - 1.0 ) * mix( 1.0, 0.3, far );
    n = normalize( n + vec3( b.x, 0.0, - b.y ) );
    groundRoughness = clamp( 0.3 + g.nr.b * 0.7, 0.5, 1.0 );
    float water = smoothstep( 0.35, 0.6, mask.g + ( nFine.g - 0.5 ) * 0.15 );
    if ( water > 0.0 ) {
      vec2 flow = vec2( 0.6, 1.0 ) * uTime * 0.02;
      vec2 r1 = texture2D( uNoise, p.xz * 0.09 + flow ).rg - 0.5, r2 = texture2D( uNoise, p.zx * 0.23 - flow.yx * 1.7 ).ba - 0.5;
      n = normalize( mix( n, vec3( ( r1 + r2 ).x * 0.16, 1.0, ( r1 + r2 ).y * 0.16 ), water ) );
      g.color = mix( g.color, vec3( 0.105, 0.10, 0.075 ), water );
      groundRoughness = mix( groundRoughness, 0.1, water );
    }
    diffuseColor.rgb = g.color;
    groundNormal = n;
  }
`;

// --- Thorong La: wind-packed snow, moraine, dark rock, frozen ponds, a trodden trail ------------------------
const SNOW_ALBEDO = /* glsl */`
  vec3 groundNormal;
  float groundRoughness;
  {
    vec3 p = vWorld;
    float dist = distance( p, cameraPosition );
    vec2 at = ( p.xz - uTerrainRect.xy ) * uTerrainRect.zw;
    vec4 baked = texture2D( uTerrainLight, at );
    vec4 mask = texture2D( uMasks, at );
    vec3 n = vec3( baked.b * 2.0 - 1.0, 0.0, baked.a * 2.0 - 1.0 );
    n.y = sqrt( max( 1.0 - dot( n, n ), 0.0025 ) );
    vec4 nBig = texture2D( uNoise, p.xz * 0.0019 );
    vec4 nMid = texture2D( uNoise, p.xz * 0.0137 );
    vec4 nFine = texture2D( uNoise, p.xz * 0.11 );
    float far = smoothstep( 20.0, 140.0, dist );
    float d = mask.r * 16.0;

    // Scree and moraine under the snow.
    Ground g = softened( mixGround( groundLayer( 0.0, p.xz * 0.27 ), groundLayer( 2.0, p.zx * 0.19 ), smoothstep( 0.3, 0.7, mask.a ) ), vec3( 0.15 ), far * 0.7 );
    vec3 stone = mix( vec3( 0.19, 0.17, 0.15 ), vec3( 0.25, 0.20, 0.155 ), nBig.b );
    g.color = stone * ( 0.25 + 3.6 * luma( g.color ) ) * ( 0.75 + 0.5 * nMid.r );

    // Rock faces, projected from the side, with bedding.
    float steep = smoothstep( 0.20, 0.42, 1.0 - n.y + ( nFine.b - 0.5 ) * 0.12 );
    vec3 bump = vec3( 0.0 );
    if ( steep > 0.01 ) {
      vec2 w = pow( abs( n.xz ), vec2( 3.0 ) );
      w /= max( w.x + w.y, 1e-4 );
      Ground rx = mixGround( groundLayer( 3.0, vec2( p.z, - p.y ) * 0.12 ), groundLayer( 3.0, vec2( p.z, - p.y ) * 0.021 ), 0.35 + 0.4 * far );
      Ground rz = mixGround( groundLayer( 3.0, vec2( p.x, - p.y ) * 0.12 ), groundLayer( 3.0, vec2( p.x, - p.y ) * 0.021 ), 0.35 + 0.4 * far );
      vec3 c = rx.color * w.x + rz.color * w.y, nr = rx.nr * w.x + rz.nr * w.y;
      float bed = texture2D( uNoise, vec2( p.y * 0.012 + nBig.r * 0.7, 0.4 ) ).r;
      c = mix( vec3( 0.17, 0.155, 0.145 ), vec3( 0.27, 0.215, 0.165 ), smoothstep( 0.42, 0.62, bed ) ) * ( 0.2 + 3.4 * luma( c ) );
      vec2 b = nr.rg * 2.0 - 1.0;
      bump = vec3( b.x * w.y, b.y, b.x * w.x ) * steep;
      g = mixGround( g, Ground( c, vec3( 0.5, 0.5, nr.b ) ), steep );
    }

    // Snow fills the gaps between stones first, and does not hold on steep rock.
    float lying = mask.g + ( nFine.r - 0.5 ) * 0.42 + ( nMid.g - 0.5 ) * 0.5 - 0.25 * luma( g.color ) - 0.5 * steep * smoothstep( 0.3, 0.6, 1.0 - n.y );
    float snow = smoothstep( 0.34, 0.50, lying );
    // Low ridges that the wind cuts, across the west wind.
    vec2 u = vec2( p.x * 0.94 + p.z * 0.34, p.z * 0.94 - p.x * 0.34 );
    vec4 r1 = texture2D( uNoise, vec2( u.x * 0.11, u.y * 0.022 ) ), r2 = texture2D( uNoise, vec2( u.x * 0.37, u.y * 0.09 ) + 0.4 );
    vec2 ripple = ( ( r1.rg - 0.5 ) * 0.55 + ( r2.gb - 0.5 ) * 0.4 * ( 1.0 - far ) ) * vec2( 1.0, 0.45 );
    vec3 white = mix( vec3( 0.70, 0.755, 0.83 ), vec3( 0.84, 0.865, 0.89 ), smoothstep( 0.3, 0.7, r1.b * 0.6 + nMid.b * 0.4 ) );
    float slack = 1.0 - smoothstep( 0.42, 0.62, lying ); // thin at the edges: the ground shows through
    white = mix( white, white * 0.72 + g.color * 0.25, slack );

    // Trail: trodden and frozen, with stones and two darker tracks.
    float trail = 1.0 - smoothstep( 2.0, 3.9, d + ( nMid.a - 0.5 ) * 1.5 + ( nFine.g - 0.5 ) * 0.8 );
    if ( trail > 0.01 ) {
      Ground t = softened( groundLayer( 5.0, p.xz * 0.31 ), vec3( 0.2 ), far );
      float track = exp( - pow( ( d - 1.1 + ( nMid.r - 0.5 ) * 0.5 ) / 0.5, 2.0 ) );
      vec3 ground = vec3( 0.31, 0.27, 0.225 ) * ( 0.35 + 2.4 * luma( t.color ) );
      float bare = smoothstep( 0.55, 0.71, nMid.g * 0.6 + nFine.a * 0.25 + 0.17 * track );
      vec3 trodden = mix( vec3( 0.60, 0.635, 0.68 ) * ( 0.8 + 0.8 * luma( t.color ) ), ground, bare * 0.85 );
      white = mix( white, trodden, trail );
      g.color = mix( g.color, trodden, trail );
      snow = max( snow, trail );
      ripple *= 1.0 - 0.75 * trail;
      g.nr = mix( g.nr, t.nr, trail );
    }

    g.color = mix( g.color, white, snow );
    vec2 b = ( g.nr.rg * 2.0 - 1.0 ) * mix( 1.1, 0.35, far ) * ( 1.0 - 0.8 * snow * ( 1.0 - trail * 0.8 ) );
    n = normalize( n + vec3( b.x, 0.0, - b.y ) * ( 1.0 - steep ) + bump * ( 1.0 - snow ) + vec3( ripple.x, 0.0, ripple.y ) * snow );
    groundRoughness = mix( clamp( 0.35 + g.nr.b * 0.68, 0.5, 1.0 ), 0.72, snow );

    // Ice: clear and dark where the wind has swept it.
    if ( mask.b > 0.1 ) {
      float ice = smoothstep( 0.3, 0.6, mask.b ), swept = smoothstep( 0.40, 0.58, nMid.b * 0.6 + r1.r * 0.4 );
      float crack = 1.0 - smoothstep( 0.0, 0.018, abs( texture2D( uNoise, p.xz * 0.021 ).g - 0.5 ) );
      vec3 c = mix( vec3( 0.13, 0.25, 0.31 ), vec3( 0.30, 0.46, 0.52 ), nFine.b ) + crack * 0.25;
      g.color = mix( g.color, mix( white, c, swept ), ice );
      n = normalize( mix( n, vec3( 0.0, 1.0, 0.0 ), ice * swept * 0.9 ) );
      groundRoughness = mix( groundRoughness, 0.16, ice * swept );
    }
    diffuseColor.rgb = g.color;
    groundNormal = n;
  }
`;

const canyonSurface = (m) => (m.road < 3.4 ? 'road' : m.water > 0.3 ? 'water' : m.river > 0.4 ? 'gravel' : 'dirt');

/**
 * What the ground of a place looks like. Layers 0 (soil), 3 (rock) and 4 (stone wall) are also
 * used by the props, so every look keeps those slots.
 */
export const LOOKS = {
  canyon: {
    key: 'canyon', layers: ['rocky_trail', 'gravelly_sand', 'ganges_river_pebbles', 'cliff_side', 'rustic_stone_wall'],
    masks: ['river', 'water', 'farm'], pars: PARS + STRATA, albedo: CANYON_ALBEDO, surface: canyonSurface,
  },
  highway: {
    key: 'highway', layers: ['forest_leaves_02', 'asphalt_02', 'leafy_grass', 'cliff_side', 'rustic_stone_wall', 'brown_mud_rocks_01'],
    masks: ['forest', 'bank', 'farm'], pars: PARS, albedo: HIGHWAY_ALBEDO, lift: HIGHWAY_LIFT,
    surface: (m) => (m.road < 2.8 ? 'paved' : m.road < 4.4 ? 'gravel' : 'dirt'),
  },
  snow: {
    key: 'snow', snowline: [4000, 4900], layers: ['rocky_trail', 'asphalt_02', 'ganges_river_pebbles', 'cliff_side', 'rustic_stone_wall', 'gravelly_sand'],
    masks: ['snow', 'ice', 'moraine'], pars: PARS, albedo: SNOW_ALBEDO,
    surface: (m) => (m.road < 3.4 ? 'packed' : m.ice > 0.5 ? 'ice' : m.snow > 0.42 ? 'snow' : 'gravel'),
  },
  city: {
    key: 'city', layers: ['forest_leaves_02', 'asphalt_02', 'leafy_grass', 'cliff_side', 'rustic_stone_wall', 'brown_mud_rocks_01', 'red_brick_03', 'plastered_wall', 'brick_pavement_02'],
    masks: ['water', 'green', 'paving'], pars: PARS, albedo: CITY_ALBEDO,
    // `road` counts from 8 m inside the street, see scripts/levels/kathmandu.mjs.
    surface: (m) => (m.water > 0.5 ? 'water' : m.road < 10 && m.paving > 0.25 ? 'paved' : m.road < 8.3 ? 'road' : m.green > 0.4 ? 'dirt' : 'road'),
  },
};
