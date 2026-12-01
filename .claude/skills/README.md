# Claude Code skills for this repo

Copied from [mattpocock/skills](https://github.com/mattpocock/skills) (MIT, see `LICENSE-mattpocock-skills`) at commit `fe3b143`.

| Skill | Use |
|---|---|
| `/grill-me` | Claude interviews you, round by round, until a plan has no open questions (runs `grilling`). |
| `/to-spec` | Turns the conversation into a spec (problem, solution, user stories, decisions). |
| `/to-tickets` | Splits a plan/spec into small vertical-slice tickets with "blocked by" edges. |
| `/setup-matt-pocock-skills` | Run once first: tells `to-spec`/`to-tickets` where tickets go (GitHub issues or local files in `.scratch/`). |

Typical flow: `/grill-me` → `/to-spec` → `/to-tickets`.

To update: copy the same folders again from the upstream repo's `skills/` directory.
