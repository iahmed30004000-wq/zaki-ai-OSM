---
name: session-map-first
description: Start every session, and every session after a compaction or an interruption, by reading docs/STATE.md and continuing from the step marked current — never redo a finished step. Also the rules for cheap reads (Serena first, partial file reads, Explore subagent for broad searches) and for updating STATE.md at the end of each step. Use at the start of any work in this repository.
---

# Session map first

## First thing, every session and after every compaction
1. Read `docs/STATE.md` (35–60 lines). It is the reference, not memory.
2. Continue from the step marked **current**. Never redo a finished step (see «اللي انعمل»). Do not re-read long documents each time.
3. One task per session.

## Light checks
- Ask GitHub through REST before opening anything: `gh api repos/iahmed30004000-wq/zaki-ai-OSM/pulls/N` (`--jq` to keep only what you need). `gh pr …` (GraphQL) is refused.
- Read code at symbol level first: Serena's `get_symbols_overview`, then `find_symbol` with the body of the one symbol you need. Then partial reads (`offset`/`limit`) — never a whole large file.
- A search across several files or the whole repo goes to an `Explore` subagent; the main session takes only its summary.
- Long command output: `tail` or `grep`, never the whole of it.
- Local tests: only the suites touching the files you changed (plus their direct importers). The full run is CI's job; check CI about once every 10 minutes, no monitors.

## Last thing, every step
Update `docs/STATE.md`: the current step, the next one, the decisions taken, and what waits for Ahmad or Claude. Keep it ≤ 60 lines.
