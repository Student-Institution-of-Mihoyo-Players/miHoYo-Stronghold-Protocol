# Standing placeholder models

The third anniversary Spine set draws every character sitting. One `<roster id>.json` here says how that character stands. `../build-stand.mjs` reads it, plays the source rig, adds the combat motion and writes the board model. No game art is stored here.

```sh
node local-art/currency-roster-art/build-stand.mjs <三周年spine dir>          # all of them, into the plugin
node local-art/currency-roster-art/build-stand.mjs <三周年spine dir> --out <dir> 014
node local-art/currency-roster-art/preview-stand.mjs <dir> 014 <picture prefix>
```

`PYTHON` picks the Python that has Pillow, `CHROME_PATH` the browser for the preview. Add `--sit` to both commands to see the untouched sitting pose.

All positions are source units with y up, read off the grid of the preview. Angles are degrees, counter-clockwise. The model is drawn at 0.2 of these units.

| Field    | Meaning                                                                                                                                                    |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `source` | Folder of the character in the source set                                                                                                                  |
| `ground` | Height of the soles. This line becomes the floor                                                                                                           |
| `center` | Position between the feet. This becomes the middle of the tile                                                                                             |
| `hips`   | `[front, back]` pivots of the two legs. The front leg steps to the right on attacks                                                                        |
| `hide`   | Source slots to drop: the sitting legs, and cloth that only makes sense on a lap                                                                           |
| `pose`   | Lasting bone offsets: `{ "bone": { "rotation", "x", "y", "scaleX", "scaleY" } }`, in the bone's own space                                                  |
| `adjust` | Move whole slots: `{ "slot": { "pivot": [x, y], "x", "y", "rotation", "scaleX", "scaleY", "leg" } }`. `leg` (`front` or `back`) hangs the slot on that leg |
| `parts`  | New pictures, drawn in list order `before` or `after` a source slot. `leg` hangs a part on a leg, otherwise it follows the body tween only                 |
| `bones`  | `torso` and `head` bones that lean during combat clips                                                                                                     |
| `attack` | More bones to turn on attacks: five angles for rest, wind-up, strike, recoil, rest                                                                         |
| `skill`  | More bones to turn while the skill clip holds: one angle each                                                                                              |
| `mirror` | Flip the whole model                                                                                                                                       |

A part is either a source picture or a painted shape:

- `from` names a source picture, with its middle at `x`, `y`, and `rotation`, `scale` or `scaleX` and `scaleY`. Only what the source mesh covers is drawn. `clip` keeps one polygon and `erase` removes a list of polygons, in fractions of the picture from its top left corner. `tint` multiplies red, green and blue.
- `paint` is a list of points. `fill`, `stroke` and `width` style it. The outline is a smooth curve unless `smooth` is `false`.
