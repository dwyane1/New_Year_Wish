# Enchanted Bloom Garden — *Where flowers dream*

An interactive 3D golden-hour flower garden built with React 18, Vite 5, Three.js, React Three Fiber, and `@react-three/postprocessing`.

## Getting Started

```bash
npm start
```

Or run manually:

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

## URL Parameters

- **Quality preset**: `?q=low` | `?q=medium` | `?q=high` (default: `high`)
  - Controls pixel ratio, grass blade count, foliage sprays, 3D/atlas/sprite flower density, shadows, light shafts, MSAA, bloom, and Depth of Field.
- **Lighting mode**: `?mode=day` | `?mode=night` (default: `day` golden hour)
  - Opens directly in moonlit night mode with a full moon, twinkling stars, fireflies, and cool silver-blue lighting.
- **Wish mode**: `?wish`
  - Opens directly into the New Year wish scene: a girl watching the sky, fireworks, floating hearts, and fireflies writing *"Happy New Year 2027"* in cursive script.
- **Direct path jump**: `?p=0.0` to `?p=1.0` (e.g. `?p=0.3`)
  - Skips the 8-second intro glide and jumps straight to a point along the winding walk path.

## Controls

- **Move cursor**: gently steer the view around you
- **Scroll / touch drag**: wander forward or backward along the winding garden path
- **Click / tap a flower**: glide closer and reveal its botanical name card (click again or press `Esc` to return)
- **Top-right buttons**: cycle quality preset (`Low` / `Medium` / `High`), toggle ambient WebAudio sound (off by default), and toggle fullscreen

## Project Structure

```
src/
  config/qualityPresets.js      # URL & runtime quality tiers
  state/useGardenStore.js       # Shared Zustand state
  shaders/windGLSL.js           # Shared GLSL + JS wind sway & NaN guards
  world/
    GardenCanvas.jsx            # R3F Canvas, lighting rig, post-processing
    PathCurve.js                # Winding CatmullRom path, terrain height & sun direction
    GoldenSky.jsx               # Custom shader sky dome with sun glow & clouds
    Terrain.jsx                 # Gentle undulating meadow plane with vertex colors
    InstancedGrass.jsx          # Tens of thousands of wind-swayed backlit grass blades
    FoliageLeaves.jsx           # Instanced botanical foliage leaf sprays
    AtmosphereParticles.jsx     # Floating pollen motes, drifting petals & light shafts
    mathUtils.js                # Seeded RNG, value/fBM noise & normal sanitizer
  flowers/
    FlowerGeometries.js         # Procedural 3D geometries for all 8 species
    InstancedFlowers3D.jsx      # LOD-A: Near-field instanced 3D flowers (clickable)
    FlowerAtlasCards.jsx        # LOD-B: Mid-field cylindrical billboard atlas cards
    HorizonFlowerSprites.jsx    # LOD-C: Far-field petal-shaped point sprites
    flowerRegistry.js           # Shared flower anchor positions for butterflies
  creatures/
    Butterflies.jsx             # 6 painted species with fly->approach->rest->takeoff AI
    Rabbits.jsx                 # Procedural rabbits with idle/sniff/hop/hide AI
  camera/CameraController.jsx   # 8s GSAP intro, cursor look, scroll wander, tap inspect
  audio/AudioSynthesizer.js     # WebAudio breeze, foliage rustle & distant birdsong
  ui/
    UIOverlay.jsx               # Minimal editorial corner title, controls & hint
    FlowerCard.jsx              # Botanical inspect card
```
