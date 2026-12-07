# Japanese Garden

A pocket Japanese garden you plant by hand: drag trees and plants out of the tray and into
the soil, then watch them grow while the day turns to night, the year turns to seasons.
Mt. Fuji stands watch beyond the ridges, a pagoda keeps the far shore, and a vermilion
torii waits by the pond.

- **Eight plants** — cherry, maple, pine, plum, bamboo, azalea, reeds and lotus — each drawn
  in code from its own seed and grown at its own pace. Drag one into the garden, or click it
  and click the ground; right-click (or long-press) a plant to remove it. The lotus insists
  on the pond.
- **Time you control**: pause the clock or drag the slider from a slow morning to a rushing
  year. The sky, the light, the shadows and the weather all follow it.
- **Four seasons**: blossom and drifting petals in spring, lotus flower and deep green in
  summer, red maple and falling leaves in autumn, snow, bare branches and a withered lotus in
  winter.
- **Wildlife**: koi circle the pond, bird flocks cross the sky, a deer wanders the lawn and
  sometimes stops to graze, butterflies dance by day and fireflies blink by night.
- **Sound** is synthesised in the browser — wind, an occasional bell, birdsong — and the
  speaker button mutes it.
- **Your garden is saved** in the browser, so it is still standing when you come back.

## Sources

None. Every picture is drawn on a `<canvas>` from code and every sound is synthesised with
the Web Audio API, so the page loads no images, fonts or audio files at all.

## How it was made

- Model: Qwen4-35B-A3B, run through llama.cpp.
- Agent: omp (this session built the garden in one go, checking it in a headless browser as
  it went).
- Tokens: the harness does not expose the session's token spend to the agent, so none are
  recorded here.
- The rest is TypeScript on a single canvas — about 2,500 lines with no runtime
  dependencies; Vite and TypeScript are the only packages.

```sh
pnpm install
pnpm dev      # http://localhost:5173/
pnpm build
```
