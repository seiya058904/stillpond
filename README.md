<p align="center">
  <a href="https://seiya058904.github.io/stillpond/">
    <img src="docs/readme-cover.svg" width="100%" alt="STILLPOND — illustrated project cover" />
  </a>
</p>

<!-- project:start -->
# Stillpond

A calm digital pond with procedural koi, full-viewport scenery, and English / Simplified Chinese controls.

**V1.4.1** · [Open the pond](https://seiya058904.github.io/stillpond/) · [Source](https://github.com/seiya058904/stillpond)
<!-- project:end -->

<div align="center">

<h2>🌿 A Little World That Asks Nothing of You</h2>

<p><strong>Watch the light move. Follow a fish. Let the water settle.</strong></p>

<p>A full-screen, procedural pond where koi, platinum butterfly koi, Wakin goldfish, and Medaka<br>
move through water, weather, lotus leaves, and the occasional butterfly, with ten more fish you can invite in.</p>

<p>
  <a href="https://seiya058904.github.io/stillpond/"><strong>▶ Enter the Pond</strong></a>
  &nbsp;·&nbsp;
  <a href="#life-in-the-pond">🐟 Pond Life</a>
  &nbsp;·&nbsp;
  <a href="#a-gentle-touch">🫧 Interact</a>
  &nbsp;·&nbsp;
  <a href="#make-it-yours">⚙️ Settings</a>
  &nbsp;·&nbsp;
  <a href="#behind-the-water">🛠️ How It Works</a>
</p>

<p><sub>PROCEDURAL FISH &nbsp;·&nbsp; LIVING WATER &nbsp;·&nbsp; DESKTOP + TOUCH &nbsp;·&nbsp; ENGLISH / SIMPLIFIED CHINESE</sub></p>

<a href="docs/promo/stillpond-loop.mp4"><img src="docs/promo/stillpond-loop.gif" width="860" alt="A 10-second loop of Stillpond: two taps on the water and the koi swim to each ripple, then the view drifts to a lotus leaf" /></a>

<p><sub>Real pond frames captured with a fixed simulation clock. The fingertip marker and labels are overlays. <a href="docs/promo/stillpond-loop.mp4">MP4</a></sub></p>

</div>

---

> **No levels to clear. No score to improve. No reason to hurry.**
>
> Stillpond is a quiet, interactive scene. You can call the fish toward you, change the atmosphere, or simply leave everything undisturbed. The pond carries on either way.

<a id="life-in-the-pond"></a>
## 🐟 Life in the Pond

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🎏 Koi — A Body in Motion</h3>
      <p><sub>GLIDE · COAST · TURN · FOLLOW</sub></p>
      <p>Procedural koi travel with gentle inertia and a flexible spine. Their heads steer; the rest of each body follows, with fins and tails responding to motion rather than playing a fixed animation.</p>
    </td>
    <td width="50%" valign="top">
      <h3>🐠 Wakin — A Different Silhouette</h3>
      <p><sub>GOLDFISH · SPLIT TAIL · SHARED SWIMMING RULES</sub></p>
      <p>Wakin goldfish share the mature movement system while retaining their own smaller body proportions and expressive, split-tail appearance. Three are present by default in V1.4.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🌊 Medaka — Small Movements</h3>
      <p><sub>SCHOOLING · DISTURBANCE · DEPTH</sub></p>
      <p>Small fish move in coordinated schools. A tap that draws the larger fish closer may send the tiny ones away, making the same ripple mean different things beneath the surface.</p>
    </td>
    <td width="50%" valign="top">
      <h3>🪷 A Living Environment</h3>
      <p><sub>LOTUS · BUTTERFLIES · LIGHT · WEATHER</sub></p>
      <p>Layered lotus flowers, floating leaves, butterflies, water tint, and changing atmospheric conditions give the pond a sense of time and place without creating a task list.</p>
    </td>
  </tr>
</table>

### ✦ What's New in V1.4

A visual ecology pass brings **three Wakin goldfish**, more distinct butterfly wing families, refined lotus geometry, and a subtler pond surface. The additions strengthen the shared scene without turning it into a collection game.

The pond also includes **two platinum butterfly koi** by default: a real silver-white,
long-finned koi variety with broad pectoral fins and a flowing forked tail. Their
population (0–6) and size (70–130%) are independent of the six koi color families;
swimming, depth, calls and scattering use the same behavior system. Wakin keep
their shorter double tails with fuller membranes and quieter fin rays.

### ✦ Fish You Can Invite

None of these are in the default pond. Add them under **Settings → All fish species**, where each row shows a small portrait of the fish it adds. What you add stays until you change it.

<p align="center">
  <img src="docs/promo/optional-species.png" width="100%" alt="Live in-game frames of all ten optional species in Stillpond: Sterlet, High-fin banded shark, American paddlefish, Shubunkin, Ranchu, Panda butterfly tail, Bubble eye, Golden orfe, White Cloud minnow, and Paradise fish" />
</p>
<p align="center"><sub>Live pond frames of all ten optional species in sunlit water (default pond stays unchanged until you invite them).</sub></p>

| Size | Fish | Look for |
| --- | --- | --- |
| Large | **Sterlet** | A near-black back ruled by pale scute rows, a pointed rostrum, a shark tail |
| Large | **High-fin banded shark** | A cream head, dark slanting bands, a dorsal sail that leans with each stroke |
| Large | **American paddlefish** | A third of the fish is a pale spoon-ended rostrum, with long mottled gill flaps |
| Medium | **Shubunkin** | A slate-blue calico coat and a broad, heart-shaped Bristol tail |
| Medium | **Ranchu** | A broad back with no dorsal fin, a raspberry hood, a short tucked tail |
| Medium | **Panda butterfly tail** | Black and white blocks, bulging eyes, a tail spread flat like wings |
| Medium | **Bubble eye** | Two soft fluid sacs that jiggle as it swims, and a long, soft fan |
| Medium | **Golden orfe** | A slim orange dart with pale flanks and a clean fork |
| Small | **White Cloud minnow** | A Medaka in olive gold, with a red tail |
| Small | **Paradise fish** | A Medaka in coral, with a blue-green stripe and fins |

Every one swims on the same systems as the fish already here. Large and medium fish are koi agents with their own proportions, pace, silhouettes, fins and colors. Small fish are Medaka in every way but color.

<a id="a-gentle-touch"></a>
## 🫧 A Gentle Touch

<p align="center"><code>WATCH &nbsp;→&nbsp; TAP THE WATER &nbsp;→&nbsp; LET THE POND RESPOND</code></p>

| Action | Control |
| --- | --- |
| **Invite nearby fish** | Click or tap the water |
| **Scatter the fish** | `Space` |
| **Change koi population** | `[` / `]` |
| **Toggle fullscreen** | `F` (where supported) |
| **Hide or restore the interface** | `H` (tap the scene to restore on touch devices) |
| **Restart the simulation** | `R` |
| **Show procedural-spine diagnostics** | `D` |

When you click or tap, a ripple appears and individual koi and Wakin respond with different delays. They approach, turn, and circle naturally rather than snapping to a cursor. You can also do nothing; the scene remains alive without input.

<a id="make-it-yours"></a>
## ⚙️ Make It Yours

The everyday settings are deliberately small. More detailed controls live in a separately loaded **Advanced** editor.

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🐟 Pond</h3>
      <p>Set the koi population, switch Medaka on or off, or open the full fish list, grouped into large, medium and small, in an iOS-style panel that follows your system's light or dark appearance. Switching Medaka off remembers their previous shoal count.</p>
    </td>
    <td width="50%" valign="top">
      <h3>🌤️ Atmosphere</h3>
      <p>Explore weather and lighting presets while keeping the same living pond beneath them.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🔉 Sound</h3>
      <p>Enable optional river sound. Loading and playback states are visible; if sound cannot load, retry directly from the sound button.</p>
    </td>
    <td width="50%" valign="top">
      <h3>🖥️ Display & Language</h3>
      <p>Choose Smooth (60 fps), Balanced (30), Save energy (20), or Native display modes; switch between English and Simplified Chinese.</p>
    </td>
  </tr>
</table>

**First visits follow the browser**: Chinese browsers start in Simplified Chinese and all others in English. Language changes update the interface and accessibility labels. Preferences are stored locally when browser storage permits; a storage-denied session should still be usable with defaults.

**Reset pond** restores fish, plants, water and weather. Language, sound and
display preferences stay as you chose them. Advanced Undo/Redo includes fish
counts and the remembered Medaka count, including older saves with 13–32 shoals.

On phones, **View pond** folds the settings into a small bar so you can see the
result. **Continue editing** returns to the same page, scroll position and search;
you can also swipe the handle to fold or expand it. Undo and Redo are available
in every settings page. Reset confirmation keeps keyboard focus inside its two
actions and blocks the pond until you confirm or cancel.

> [!NOTE]
> **A procedural illustration, not a scientific tank simulator.** Fish steering and water rendering are informed by natural references, but their speeds, proportions, and behavior are tuned for an artistic, low-resolution pond. Physical devices and browsers can differ in WebGL performance and visual detail.

<a id="behind-the-water"></a>
## 🛠️ Behind the Water

The pond is built with **React, TypeScript, Vite, and Three.js**. Fish movement is simulated independently from rendering: a school decides where fish travel, their spines create a pose, and the renderer composites the pond bed, depth, fish, water, plants, and weather.

<details>
<summary><strong>⚙️ Expand source map, local development &amp; preservation notes</strong></summary>

### Run locally

Use **Node.js 22.12+** and the committed lockfile. From the repository root:

```bash
npm ci
npm run dev
```

Open the address Vite prints (normally **http://localhost:5173/**). The development server keeps running; stop it with `Ctrl+C` before the following checks, or use another terminal.

```bash
npm run verify
npm run preview
```

`verify` checks generated project metadata, runs Vitest tests, type-checks, and builds the production app. The production preview uses the project's **`/stillpond/`** path (normally **http://localhost:4173/stillpond/**). Browser-based checks of real WebGL recovery, visibility changes, pointer alignment, and touch interactions are separate from unit-test coverage.

The locked Playwright version runs browser acceptance against the production build:

```bash
npx playwright install chromium
npm run build
npm run test:browser
```

`test:browser` starts and closes its own production preview on an available local
port. It checks GPU recovery and storage, responsive settings and reset focus,
complete slider/keyboard gestures, and audio failure, retry and cancellation.
Evidence goes to a unique temporary directory printed by the runner; set
`QA_SCREENSHOT_DIR` to choose another directory outside this repository.
CI installs Chromium with `npx playwright install --with-deps chromium`, runs
the same command in a separate job, and uploads evidence on failure.
Pages deployment waits for both verification and browser acceptance.

The individual `scripts/browser-*.mjs` suites still support `QA_FISH_URL` for
an existing preview and `QA_PLAYWRIGHT_PACKAGE` for an external installation.
Set `QA_BROWSER_CHANNEL=chrome` to use an installed Chrome for hardware checks;
inspect the recorded renderer to confirm hardware acceleration is active.
CI uses software WebGL; hardware GPU recovery and physical iOS/Android checks
remain separate from Chromium emulation.

### Source map

| Path | Responsibility |
| --- | --- |
| [`src/pond-runtime.ts`](src/pond-runtime.ts) | Simulation lifetime, resize, visibility, and WebGL recovery |
| [`src/school.ts`](src/school.ts) · [`src/koi.ts`](src/koi.ts) | Steering, group behavior, and procedural koi motion |
| [`src/goldfish.ts`](src/goldfish.ts) | Wakin silhouette and motion integration |
| [`src/butterfly-koi.ts`](src/butterfly-koi.ts) · [`src/butterfly-koi-renderer.ts`](src/butterfly-koi-renderer.ts) | Platinum longfin population and procedural membranes |
| [`src/shubunkin.ts`](src/shubunkin.ts) · [`src/shubunkin-renderer.ts`](src/shubunkin-renderer.ts) | Shubunkin population, calico coats, and render-only fin strokes |
| [`src/species-art.ts`](src/species-art.ts) · [`src/species.ts`](src/species.ts) · [`src/species-renderer.ts`](src/species-renderer.ts) | The optional species: outlines and colors, populations, and one shared renderer |
| [`src/fish-settings.tsx`](src/fish-settings.tsx) · [`src/fish-glyphs.ts`](src/fish-glyphs.ts) | The fish list and its portraits, drawn from the same outlines |
| [`src/fish-renderer.ts`](src/fish-renderer.ts) | Layered fish and pond rendering |
| [`src/settings/`](src/settings/) | Settings, persistence, runtime effects, and panel navigation |
| [`src/settings-panel.tsx`](src/settings-panel.tsx) · [`src/settings-ui.tsx`](src/settings-ui.tsx) | iOS-style settings panel and its controls |
| [`src/i18n/`](src/i18n/) | English and Chinese interface text |
| [`docs/how-it-works.md`](docs/how-it-works.md) | Accessible explanation of procedural movement and rendering |
| [`docs/natural-pond.md`](docs/natural-pond.md) | Natural references and visual-ecology design boundaries |

### Preserve the project identity

[`project.config.json`](project.config.json) defines the name, version, homepage, and stable storage namespace. The **machine-managed block at the top of this README** is synchronized with that file. After an intentional metadata change, run `npm run sync:project`, review the diff, and keep the `storagePrefix` stable for existing preferences.

The [Pages workflow](.github/workflows/pages.yml) verifies the app and deploys `dist/` from `main`; a successful source push alone does not prove that a particular browser received the new build. Preserve the original upstream attribution and distributed notices.

</details>

## 📜 Origin, Attribution & License

Stillpond is a derivative of **[Nagomi by Mayank Kadam](https://github.com/msk1039/nagomi)**, based on upstream commit `01e93a410c0a317ee0a2b81e84a71e54a6db81d0`. Its procedural fish, water, artwork, and core scene are inherited foundations, extended here with new interaction, presentation, accessibility, and ecology work.

The project retains the **[PolyForm Noncommercial License 1.0.0](LICENSE)** and its [required NOTICE](NOTICE). **This is not an MIT-licensed project and does not grant general commercial reuse permission.** Review the license terms and keep the required notice with distributed copies.

> Required Notice: Copyright 2026 Mayank Kadam (https://github.com/msk1039)

---

<p align="center">
  <sub>NOTHING TO WIN. NOTHING TO RUSH. JUST A POND THAT KEEPS MOVING.</sub><br>
  <sub>Stillpond · A little place to stay.</sub>
</p>

## Website analytics

The public website uses Cloudflare Web Analytics for aggregate page visits and performance. The beacon loads only on `seiya058904.github.io`; local previews and offline copies do not load it. No game saves, journal entries, map contents, or form values are passed to the analytics integration. Statistics start after deployment and do not recover earlier traffic. See [Cloudflare's privacy policy](https://www.cloudflare.com/privacypolicy/).
