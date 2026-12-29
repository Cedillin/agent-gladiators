---
name: arena
description: Opens a 3D gladiator arena in the browser where two AI coding agents (by default Opus 5.6 on the claude CLI and Astra 6.3 on the codex CLI) fight live over a task taken from the current conversation, each in its own terminal window. A blind jury decides who did it better. Single fight or best of 3. Use when the user types /arena, or asks to make the two models fight, duel or compete over a task ("que peleen", "make them fight over this").
argument-hint: "[bo3] [sonnet vs astra] [what they fight over]"
---

# Arena

Both models get the same task and the same context, each in a private copy. It works like a council that competes: the fight goes in exchanges. Both work, a blind jury compares the results on criteria you choose, and each criterion won is a blow. Then each one reads the other's work and the jury's reasons and tries to beat it. The fight ends when neither can improve on the best version. The one who does it **better** wins, not the fastest. You write the task from this conversation, start the fight and report the result.

`$ARGUMENTS`: `bo3` (or "best of 3", "mejor de 3") means three rounds, otherwise one. Two names with "vs" pick the fighters: put their ids in `"fighters"`, for example `["sonnet", "astra"]`. `node ~/.claude/skills/arena/arena.mjs roster` lists them; without names it is Opus against Astra. The rest says what to fight over. With nothing else, use what this conversation is about. If the conversation has no task to fight over, run a built-in one: `node ~/.claude/skills/arena/arena.mjs bo1` (or `bo3`).

## 1. Write the spec

Any task whose result fits in files works: optimising something that exists without losing functionality, a feature, a fix, a design, a page, a text, a plan. For best of 3, give up to three tasks, one per round: different parts of the same problem when there are any, otherwise a single task and it repeats.

Write `spec.json` in a temporary directory:

```json
{
  "bestOf": 1,
  "fighters": ["opus", "astra"],
  "tasks": [{
    "title": "Empty state",
    "prompt": "Redesign the empty state of the bookings screen.",
    "context": "Markdown, see below",
    "criteria": ["Tells you what to do next", "Visual design", "Fits the existing code", "Handles every state"],
    "dir": "/abs/path/to/project",
    "check": "/abs/path/to/check.mjs"
  }]
}
```

- `prompt`: the user's own words where possible.
- `context`: what someone new needs in order to start at once: the goal, relevant files, what was already tried and why it failed, constraints the user gave. The fighters see nothing else from this conversation. Leave out credentials, tokens, personal data and customer data: it goes to the companies behind both fighters (Anthropic and OpenAI by default), and so does the project copy.
- `criteria`: 3 to 5, at most 60 characters each. Say what "better" means for this task and this user, taken from what they care about in the conversation. Both fighters see them. Each weighs the same, so avoid two that measure the same thing. When something existing is improved, one of them is that everything keeps working. Include speed only if the user asked for it.
- `title`: at most 40 characters. It goes on screen.
- There is no time limit: it takes what the task takes. Add `"minutes"` only if the user sets a limit.
- `dir` (optional): the smallest folder that works on its own. The copy holds what git does not ignore plus `node_modules`; `.env` files and keys are left out. Without it they start from an empty folder.
- `page` (optional): the HTML file to photograph for the jury, if it is not `index.html`. It must open without a server or network.
- `check` (optional): a Node script for facts that must hold, such as the project's tests. Give one whenever functionality must be kept, and make it test the behaviour, not the files. It runs with the finished copy as its working directory, without network, and its last line is `{"ok": true, "note": "41 tests pass"}`. A work that fails it cannot beat one that passes. Try it once before the fight.

**Only when the user asks for a number** (fastest, smallest), use a measured fight instead: see the last section.

## 2. Fight

Run in the background, because it can last from minutes to hours:

```bash
node ~/.claude/skills/arena/arena.mjs --spec /tmp/xyz/spec.json
```

It opens the browser and two Terminal windows, then waits. Tell the user in one line what they are fighting over, by which criteria, and that it is on. It has no time limit and keeps using both subscriptions until neither improves, so tell the user they can stop it whenever they want. `node ~/.claude/skills/arena/arena.mjs stop` stops it. Do not take part, and do not start a second fight while one runs.

The jury is the same two models, each voting twice with the order swapped and the names hidden, and each weighs half.

## 3. Report

The command prints the winner, the scores of each exchange, the final reason for each criterion, what each judge gave, and the path of each work (`.patch` for a project, a folder otherwise). If a round carries a `warning`, a model's service did not respond: say so first and offer a rematch.

Read both works before you speak. Say who won, after how many exchanges, what made it better in concrete terms, what each took from the other, and what the loser did better. If the two judges picked different winners, or the totals are within 0.5, say it was close. Say so too if you disagree with the jury after reading. Name anything you would not accept in the winner.

For a project, end by asking whether to apply the winning change. Apply it only on a yes, with `git apply --3way`, then run the project's own tests.

If the command fails, it prints why, for example a CLI that is missing or not signed in.

## Measured fights

Each save is measured during the fight, every improvement is a hit, and the best number wins. Add `"goal": 10` to the spec to end the round at x10; otherwise `"minutes"` decides (5 if not given). Two kinds of task:

- **function**: give `code`, one module that exports `solve(input)` (the original, unchanged) and `gen(seed)` (returns an array of realistic JSON inputs that take the original roughly 100 to 1000 ms). The arena checks identical output and times it.
- **project**: give `dir`, `judge` (absolute path), `measures` (one sentence), `better` (`lower` or `higher`) and `timeoutSeconds`. The judge is a Node script that runs with the copy as its working directory, checks correctness first against values computed from the original, then measures several runs and prints as its last line `{"ok": true, "score": 41.7, "note": "41.7 ms"}` or `{"ok": false, "note": "case 12 differs"}`. The score is above 0. It runs on every save, so keep it under 20 seconds. Never start a fight with a judge you have not seen pass.
