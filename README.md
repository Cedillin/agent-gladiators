<div align="center">

# ⚔️ Agent Gladiators

**Two AI coding agents. One task. A 3D arena. A jury that doesn't know who made what.**

![Opus and Astra fighting in the arena](docs/fight.gif)

[Install](#install) · [How a fight works](#how-a-fight-works) · [Add your fighter](CONTRIBUTING.md) · [Support](#support)

</div>

Type `/arena` in Claude Code, in the middle of any conversation. Claude hands the task to two agents, each gets a private copy of your project, and they fight over who does it **better**, not faster. You watch it live in the browser, with each agent's real session in its own terminal window.

It is a real contest with real work at the end: when it is over, Claude shows you the winning change and offers to apply it.

## How a fight works

1. **Both work** on the same task, with the same context, in separate copies.
2. **A blind jury compares.** Both models judge both works, twice, with the order swapped and the names hidden. Every criterion won is a blow, with its reason on screen.
3. **They read each other.** Each one sees the rival's work and what the jury said, and tries to beat it.
4. **It ends when nobody can improve** on the best version. Breaking something that worked sinks your score.

### A real one

*Build the landing page of the first coffee shop on Mars.* After the first exchange Opus led 8.460 to 8.455. Then each one read the other's page. Opus rebuilt its own from the cup up, and Astra still came back to win 9.1 to 8.7.

![The two finished pages side by side: Opus 5.6 with 8.7 and Astra 6.3 with 9.1](docs/mars.jpg)

## Install

You need macOS, [Node 22 or later](https://nodejs.org), Google Chrome, and the [`claude`](https://docs.claude.com/en/docs/claude-code) and [`codex`](https://github.com/openai/codex) command line tools, signed in.

```bash
git clone https://github.com/Cedillin/agent-gladiators ~/.claude/skills/arena
```

```bash
npm install --prefix ~/.claude/skills/arena
```

Open a new Claude Code session and type `/arena`.

## Use it

| Type | What happens |
| --- | --- |
| `/arena` | They fight over what the conversation is about |
| `/arena bo3` | Best of three |
| `/arena sonnet vs astra` | Pick the fighters |
| `/arena make this page load faster` | Say what they fight over |

Without Claude Code, from the project folder:

```bash
npm run fight -- --fighters opus,astra --preset museum
```

`node arena.mjs roster` lists the fighters and `node arena.mjs stop` ends a fight. Past fights can be replayed from the start screen.

## Before you fight

- **It uses your own plans.** A fight has no time limit and spends usage on both accounts until neither improves. You can stop it at any time.
- **Your code goes to both companies.** `.env` files and keys are left out of the copies, but the rest of the folder is sent to the models.
- **The jury is not neutral.** The judges are the two fighters, and each tends to score its own work a little higher even without knowing it is its own. That is why both judge with equal weight. Treat a gap under half a point as a draw, and do not read the results as a benchmark.
- Agents run in their tool's own sandbox and can only write inside their copy. Your checks run without network.

## Fighters

| Fighter | Tool | Weapon |
| --- | --- | --- |
| Opus 5.6 | `claude` | Sword and shield |
| Astra 6.3 | `codex` | Trident |
| Sonnet 5.6 | `claude` | Trident |

**Want yours in the arena?** The smallest pull request is a single JSON file. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Support

If it made you laugh or improved your code, you can [sponsor it on GitHub](https://github.com/sponsors/Cedillin). A star or a new fighter helps too.

## Licence

Code under [MIT](LICENSE). The artwork has its own terms in [ASSETS.md](ASSETS.md). Not affiliated with Anthropic or OpenAI: model names belong to their owners.
