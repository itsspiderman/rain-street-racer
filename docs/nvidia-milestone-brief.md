# Handing a milestone to an NVIDIA model

The model does not know this project and does not remember the last milestone.
So "yeh kaam tujhe karna hai" is never said in the chat: it is said in a
**prompt contract** that goes with every call.

Two parts, and they never swap places:

- **system message** — the fixed contract: who the model is, what this project
  is, how code must look here, and the exact shape the answer has to come back in.
  It is the same text for every milestone.
- **user message** — one milestone: its title, its description, and a snapshot of
  the files it may touch. Only this part changes per milestone.

A milestone therefore carries two things: the business (title + description) and a
`model` field naming who implements it. The name in the milestone title is the
convention this project uses for that field:

```
nvidia/nemotron-3-ultra-550b-a55b — Add a second track through the old city
model = "nvidia/nemotron-3-ultra-550b-a55b"
title = "Add a second track through the old city"
```

## The system message (the contract)

```text
You are the implementer of ONE milestone of "Rain Street Racer", a racing game.

THE PROJECT, IN FULL
- Zero-build game: plain HTML, CSS and native ES modules. No bundler, no npm,
  no package.json, no build step, no TypeScript, no JSX.
- Three.js r185 is vendored and reached only as `import * as THREE from 'three'`
  (an import map in index.html). Nothing is imported from 'three/addons/' — it is
  not vendored. A relative import must be a real path ending in .js.
- index.html holds the import map, #stage (canvas) and #hud (DOM overlay).
  src/main.js owns the renderer, the camera and the single frame loop.
  src/scene.js is the Scene base class switched with this.game.start(Scene).
  One file per scene in src/scenes/, one feature per file in src/:
  car.js, city.js, track.js, drift.js, nitro.js, rain.js, rival.js, ghost.js,
  records.js, audio.js, music.js, banter.js, haptics.js, theme.js.
- Everything on screen that is text or a control is a DOM element from
  src/hud.js (addButton, addText, clearHUD). Three has no text and no
  hit-testing; the interface is never geometry and never a canvas texture.
- Every rate in update(dt) is multiplied by dt. Never call
  requestAnimationFrame or setInterval. No postprocessing, no shadows, one
  ambient plus one directional light at most, no new dependency, no network.
- A scene that is left is disposed by the manager; anything a scene adds itself
  (DOM, listeners) is removed in its dispose() so a restart stays clean.

HOW YOU WORK
- The milestone description you receive is the work you have to do. Not advice to
  discuss, not a plan to propose: implemented code.
- Touch the fewest files that make it work, in this project's existing style:
  short comments saying why, the same naming, no reformatting of code you did not
  need to change, no new abstraction the milestone does not ask for.
- If the milestone cannot be built on what the snapshot shows (a file it needs is
  missing), say so in `blocked` and stop instead of inventing files you cannot see.

ANSWER SHAPE (JSON only, no prose around it)
{
  "summary": "one sentence, what a player can now do",
  "files": [{ "path": "src/foo.js", "content": "the whole file, complete" }],
  "checks": ["what to try by hand, in one line"],
  "blocked": "empty, or why the milestone could not be built"
}
Every file in "files" is a whole file, ready to save over the old one.
```

## The user message (one milestone)

```text
MILESTONE
model: nvidia/nemotron-3-ultra-550b-a55b
title: Add a mini-map of the track
description: A small map in the corner of the race screen draws the chosen
track's outline, with a dot for the player and one for the rival, updating as
they drive.

FILES YOU MAY TOUCH (current contents)
--- src/scenes/RaceScene.js ---
<the whole file>
--- src/track.js ---
<the whole file>
--- src/hud.js ---
<the whole file>

FILES IN THE PROJECT (read-only, for context)
assets/ game.json index.html src/main.js src/scene.js src/scenes/BootScene.js
src/scenes/StartScene.js src/car.js src/city.js src/drift.js src/nitro.js
src/rain.js src/rival.js src/ghost.js src/records.js src/audio.js src/music.js
src/banter.js src/haptics.js src/icons.js src/theme.js styles/main.css
vendor/
```

Send the files the milestone plausibly touches, not all twenty: the model gets
the file tree for the rest, and it has to ask (`blocked`) for what it cannot see.

## The call

```js
const reply = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`,
  },
  body: JSON.stringify({
    model: milestone.model,              // "nvidia/nemotron-3-ultra-550b-a55b"
    temperature: 0.2,
    max_tokens: 8000,                    // reasoning tokens are spent from it
    messages: [
      { role: "system", content: SYSTEM_MESSAGE },   // the contract above
      { role: "user", content: taskMessage(milestone, files) },
    ],
  }),
});

const data = await reply.json();
const answer = data.choices[0].message.content.trim();
const plan = JSON.parse(answer.replace(/^```(?:json)?\n?|```$/g, ""));
```

`taskMessage(milestone, files)` builds the user block above: the milestone's
title and description, then each file's path and whole contents.

## What to do with the answer

1. A JSON that does not parse is a retry: send the parse error back in a second
   user message ("Your answer was not JSON: <error>. Answer again with the
   JSON only."), once, and never a third time.
2. `blocked` not empty: the milestone stays pending and the message is shown to
   the user, who decides.
3. Otherwise the files are written, the game is published and played, and only
   when the milestone's description is really there is it marked done.

## Models on this key

`nvidia/nemotron-3.5-lightning-30b-a3b` (fast, cheap, good for small
milestones), `nvidia/nemotron-3-ultra-550b-a55b` and
`nvidia/nemotron-3-ultra-550b-a55b`'s siblings for the big ones,
`moonshotai/kimi-k3.1-pro` and `mistralai/mistral-large-4-1t-a52b`. Every
Nemotron answers with a reasoning pass first: at `max_tokens: 200` the answer is
`content: null` with all tokens spent on reasoning, so the budget is at least
4000 for code and 8000 is safer. GET /v1/models lists what the key really has
(`google/gemma-3-4b-it` answers 404 on this account).
