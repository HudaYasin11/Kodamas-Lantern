# Game artwork

Replace a file at the path below, or add it if missing, then reload the page. Paths are relative to this directory and case-sensitive. To use a different filename, edit its entry in manifest.json. No Python rebuild is needed.

Backgrounds fill a 1600 x 1000 composition. Use tightly cropped transparent PNGs for sprites, bottom-centred feet and matching framing for all four right-facing walk poses. Tiles are 100 x 100. Effects should be small transparent PNGs. Sound effects and forest ambience are synthesized by the browser.

| Asset | Exact path | Initial artwork |
|---|---|---|
| level1 | `backgrounds/bg_level1.jpg` | Supplied |
| level2 | `backgrounds/bg_level2.jpg` | Supplied |
| level3 | `backgrounds/bg_level3.jpg` | Supplied |
| kael | `sprites/kael.png` | Supplied |
| pip | `sprites/pip.png` | Supplied |
| glow_lantern_lit | `sprites/glow_lantern_lit.png` | Supplied |
| frost_bell_lit | `sprites/frost_bell_lit.png` | Supplied |
| ember_brazier_lit | `sprites/ember_brazier_lit.png` | Supplied |
| blight_golem_1 | `sprites/blight_golem_1.png` | Supplied |
| wisp_phantom_1 | `sprites/wisp_phantom_1.png` | Supplied |
| soot_skitterer_1 | `sprites/soot_skitterer_1.png` | Supplied |
| shrine | `sprites/shrine.png` | Procedural fallback |
| gate | `sprites/gate.png` | Procedural fallback |
| glow_lantern_unlit | `sprites/glow_lantern_unlit.png` | Procedural fallback |
| frost_bell_unlit | `sprites/frost_bell_unlit.png` | Procedural fallback |
| ember_brazier_unlit | `sprites/ember_brazier_unlit.png` | Procedural fallback |
| soot_skitterer_2 | `sprites/soot_skitterer_2.png` | Procedural fallback |
| soot_skitterer_3 | `sprites/soot_skitterer_3.png` | Procedural fallback |
| soot_skitterer_4 | `sprites/soot_skitterer_4.png` | Procedural fallback |
| wisp_phantom_2 | `sprites/wisp_phantom_2.png` | Procedural fallback |
| wisp_phantom_3 | `sprites/wisp_phantom_3.png` | Procedural fallback |
| wisp_phantom_4 | `sprites/wisp_phantom_4.png` | Procedural fallback |
| blight_golem_2 | `sprites/blight_golem_2.png` | Procedural fallback |
| blight_golem_3 | `sprites/blight_golem_3.png` | Procedural fallback |
| blight_golem_4 | `sprites/blight_golem_4.png` | Procedural fallback |
| grass | `tiles/grass.png` | Procedural fallback |
| swamp | `tiles/swamp.png` | Procedural fallback |
| tree | `tiles/tree.png` | Procedural fallback |
| rock | `tiles/rock.png` | Procedural fallback |
| glow | `fx/glow.png` | Procedural fallback |
| spark | `fx/spark.png` | Procedural fallback |
| smoke | `fx/smoke.png` | Procedural fallback |
| shard | `fx/shard.png` | Procedural fallback |
| ember | `fx/ember.png` | Procedural fallback |

Incomplete walk cycles use the first available pose with squash and bob. The game lights towers once combat begins. F3 toggles frame rate and particle count.

## Optional music loops

Supply seamless Ogg Vorbis loops at `audio/music/planning.ogg`, `audio/music/combat.ogg`, and `audio/music/boss.ogg`. Each state has its own synthesized fallback. Reload after adding files. Visit `/web/audio-test.html` on the running game server to audition the mixer and all cues.

## Cinematic layers

Optional transparent 16:9 paintings go in `backgrounds/intro/layer_0.png` through `layer_6.png`, numbered from distant trees to foreground leaves. Leave the centre open. Missing layers are painted procedurally over the clearing. Edit `TIMING` in `web/js/intro.js` to retime the sequence.
