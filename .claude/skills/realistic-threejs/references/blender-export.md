# Models from Blender

Scripts: `scripts/blender/common.py` (toolkit), `vehicles.py`, `props.py`. Run headless:

```bash
blender --background --factory-startup --python scripts/blender/vehicles.py -- "$PWD"
node scripts/optimize-models.mjs
```

- Work in game axes (x left, y up, z forward) through `P()`; the glTF export with `export_yup=True` returns the same numbers.
- Metres, transforms applied, origin on the ground.
- Lofts with superellipse cross-sections (`loft`) make tanks, seats, bodywork and limbs. Exponent 2 is round, 2.5–3.5 is moulded plastic. A little noise along the normal (6–9 mm) turns a tube into cloth.
- Bevel hard edges. Edges without a highlight are the main reason a model looks fake.
- Moving parts are empties with a mesh child: `Steering` (tilted by the rake), `WheelFront`, `WheelRear`, `ArmL`... Compression rewrites transforms of nodes that hold a mesh, so never animate those directly.
- Join everything else per moving part. Each material in a joined mesh is one draw call, times the shadow cascades.
- Materials are Principled BSDF with plain values. Useful ones: paint roughness 0.32 with clear coat 1, tyre 0.92, vinyl 0.62, cloth 0.86–0.95, brushed alloy 0.45 with metalness 1.
- Compression: `dedup`, `prune({ keepLeaves: true })` (the empties matter), `weld`, `meshopt`. A 65 k triangle bike becomes 550 KB. Load with `MeshoptDecoder`.
- Textures ship as WebP (colour) and 4:4:4 JPEG (normals with roughness in blue). KTX2 needs an encoder that was not installed; it is the next step if GPU memory runs short.
- No real brands on vehicles or signs. Record every outside asset in `CREDITS.md`.
