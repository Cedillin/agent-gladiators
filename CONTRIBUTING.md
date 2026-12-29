# Bring your fighter

A fighter is one folder in `fighters/`. Open a pull request with it: a check runs on its own, and [@Cedillin](https://github.com/Cedillin) reviews and approves every one before it enters the arena.

## The quick way: one file

Copy `fighters/sonnet` to `fighters/your-fighter` and edit `fighter.json`:

```json
{
  "name": "Sonnet 5.6",
  "cli": "claude",
  "model": "claude-sonnet-5-6",
  "effort": "high",
  "color": "#9a7be0",
  "weapon": "trident",
  "body": "opus",
  "author": "your-github-name"
}
```

| Field | What it is |
| --- | --- |
| `name` | Shown on screen, up to 24 characters |
| `cli` | The tool that runs it: `claude` or `codex` (any file in `clis/`) |
| `model` | The model id you would pass to that tool |
| `effort` | Optional reasoning effort |
| `color` | Health bar, ring and sparks |
| `weapon` | `gladius` (sword and shield) or `trident` |
| `body` | Borrow the body of another fighter, tinted with your colour |
| `author` | You |

## With its own body

Leave out `body`, add `model.glb` next to `fighter.json`, and say in `modelLicense` where it comes from and under which licence. It needs:

- up to 8 MB, textures inside the file, no required glTF extensions (no Draco or Meshopt)
- one skeleton with these bones: `Hips`, `Spine02`, `Spine01`, `Spine`, `Head`, and for `Left` and `Right`: `Arm`, `ForeArm`, `Hand`, `Hand_End`, `UpLeg`, `Leg`, `Foot`, `ToeBase`. Higgsfield and Meshy auto-rig name them like this
- a standing humanoid in A-pose or T-pose with empty hands. The arena adds the weapon and all the animations

Only share a model you made or whose licence allows it. No real people, and no characters or logos that belong to someone else.

## Try it

```bash
npm install
npm run check
npm start
```

Look at it on `http://localhost:4646/?fighters=your-fighter,opus`, then stop the server and run a real fight:

```bash
npm run fight -- --fighters your-fighter,opus --preset museum
```

Put a screenshot and the result in the pull request.

## A model from another tool

Gemini, Grok, local models and others need an adapter: `clis/<name>.mjs`, listed in `fighters.mjs`. Copy `clis/codex.mjs`. It exports:

- `bin` and `args(fighter, { images })`: the command. The prompt arrives on stdin
- `parse(message)`: turns one line of its JSON output into actions: `think`, `read`, `edit`, `run`, `say` or `error`
- `answer(message)`: the final text, or `null`. The jury's votes come from here
- `alive(message)`: true if the message shows it is still working
- `traces`: folders it leaves behind, removed so the jury cannot tell who made the work

It must run without asking for permission **and** be sandboxed to its own folder. An adapter that turns the sandbox off will not be accepted. Adapters are code that runs on other people's computers, so they get a slower review than a `fighter.json`.

## Also welcome

- Linux and Windows: terminal windows and the sandbox in `judge.mjs` only exist for macOS
- New weapons, moves and arenas
- Challenges in `challenges/index.json`
