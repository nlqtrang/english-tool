---
name: planning-parallel-waves
description: Use when writing an implementation plan with three or more tasks, when about to execute a plan whose tasks are not yet grouped into parallel waves, or when a plan already in progress is too slow and the remaining tasks should run as concurrent subagents
---

# Planning Parallel Waves

## Overview

A plan finishes fastest as a sequence of **waves**. All tasks in a wave run at the same time, each in its own git worktree. Waves run in order, and a merge-and-verify gate sits between each pair. Two tasks may share a wave only when the conflict table below shows they are safe together: no dependency edge between them, and no structural file that both of them write. "These look independent" is not enough.

**Relation to superpowers:subagent-driven-development (SDD):** SDD forbids parallel implementers because nothing in it proves they won't conflict. The `## Execution Waves` section this skill produces is that proof. Inside one wave, parallel implementers are allowed. Every other SDD rule still applies: task briefs, per-task review, the ledger, and the final review.

## When to Use

| Moment | Input | Output |
|---|---|---|
| Writing a plan (alongside superpowers:writing-plans) | The tasks you just drafted | An `## Execution Waves` section appended to the plan |
| About to execute a plan that has no such section | The plan | The same section, written before Task 1 is dispatched |
| Mid-execution, partner wants it faster | The plan and the current git state | A checkpoint (below), then waves for the remaining tasks only |

**Not worth it when:**
- **No two tasks can run in parallel.** If, after Steps 1–2, every wave after Wave 0 would hold a single task, skip waves and run the plan sequentially with plain SDD. Do not write an `## Execution Waves` section.
- **Only part of the plan can run in parallel.** Use waves only where two or more tasks share a wave. Run the single-task stretches before and after them sequentially, in the main worktree, without opening a worktree for them.

## Step 1: Build the Conflict Table

For every task, record two lists.

- **Writes:** every file the task creates or modifies. This includes files its Files block forgets: `package.json` and the lockfile when it adds a dependency, barrel/index files, shared fixtures, config and manifest files, migrations and snapshots.
- **Needs:** every interface it consumes, plus every dependency stated only in prose ("used later by the popup", "after X is set up"). Prose dependencies are edges too.

Every file written by two or more tasks falls into one class:

| Class | Examples | Rule |
|---|---|---|
| Generated | `pnpm-lock.yaml`, `package-lock.json`, `Cargo.lock`, codegen output | Wave 0. The controller adds every dependency the plan needs in one commit. Tasks never touch these files. On a conflict, regenerate; never merge by hand. |
| Append-only | Barrel `export` lines, list-shaped fixtures, one-line route or registry entries | May share a wave. The brief says "append one line, do not reorder". The merge keeps both sides. |
| Structural | Config objects (`vite.config.ts`, `wxt.config.ts`), the same function or component, migration sequence numbers | Never in the same wave. Put the tasks in different waves, or give them to one implementer. |

Two tasks may share a wave only if no edge connects them, direct or transitive, and every file they both write is generated (already handled in Wave 0) or append-only.

## Step 2: Assign Waves

1. **Wave 0 is controller-only.** It holds dependency installs, missing scaffolding (workspace, build config, lint config), and anything every task needs to exist. It is committed before any dispatch, and every worktree branches from it.
   - **The plan has its own scaffold task** (for example Task 1 creates the workspace, `package.json` files and build config): that task *is* Wave 0. The controller runs it first, as written, in the main worktree. Then, in the same wave, the controller installs every remaining dependency the plan approves, even ones a later task's steps add, and commits `package.json` files and the lockfile together.
   - **Later tasks that add a dependency** (a `pnpm add` step, or a new package in their Files block): in their brief, replace that step with "`<package>` is already installed; do not touch `package.json` or the lockfile". If a task needs a dependency the plan never approved, stop and ask your partner. Do not let the implementer add it.
2. **Layer by longest path.** A task goes in the first wave after all of its Needs.
3. **Fuse tight pairs.** Two tasks joined by an edge that also share a structural file become one implementer, which runs them in order. Example: T2 produces a type that T3 consumes, and both edit `lookup/index.ts`.
4. **Float the leaves.** A task nothing depends on may move to any later wave. Move it to the thinnest one.
5. **Cap a wave at 4 implementers.** Split anything larger. Beyond 4, the controller's serial merge and review work becomes the bottleneck.

## Step 3: Write the Execution Waves Section

Append this exact shape to the plan, after the last task:

````markdown
## Execution Waves

| Wave | Tasks (parallel) | Starts after | Notes |
|---|---|---|---|
| 0 | controller: add `zod`, `idb-keyval`; one `pnpm install` | — | lockfile owned here |
| 1 | T1, T8 | Wave 0 | |
| 2 | T4, T5, T2→T3 (one implementer) | T1 merged | T4, T5 append to `core/src/index.ts` |
| 3 | T6, T7 | T6: T3 + T8 merged · T7: T4 + T5 merged | |
| 4 | T9 | all merged | |

**Shared files:** `core/src/index.ts`: append-only (T1, T4, T5). `wxt.config.ts`: structural, T8 (wave 1) before T6 (wave 3). `pnpm-lock.yaml`: wave 0 only.
**Hidden edges:** T6 needs `getSettings()` from T8 (stated in T8's prose, missing from T6's Interfaces).
**Critical path:** 0 → T1 → T2→T3 → T6 → T9: 5 serial steps instead of 9.
````

"Starts after" names merged tasks, not "the previous wave". A task may start as soon as its own Needs are merged.

## Step 4: Execute a Wave

- **The main worktree is for integration only.** It holds the plan branch. No implementer works in it while a wave is running, and no in-progress task is left dirty in it.
- **One worktree per implementer**, branched from the integration HEAD after the previous gate. Use `isolation: "worktree"` on the Agent tool, or superpowers:using-git-worktrees.
- **Dispatch the whole wave in one message.** Start from the SDD implementer brief and add: the worktree path; a whitelist (the task's Writes); for each append-only file, "append one line, do not reorder"; and "do not touch `package.json` or the lockfile".
- **Review before merging.** Each branch gets its SDD task review. The reviews within one wave run in parallel.
- **Merge one branch at a time**, in task-number order. Before each merge, check that `git diff --stat <base>..<branch>` lists only whitelisted files. After each merge, run `pnpm -r typecheck && pnpm -r lint && pnpm -r build` on integration, so any break points at one branch. This repo has no automated tests (CLAUDE.md); these commands are the whole check.
- **Gate:** every branch of the wave is merged, typecheck, lint and build pass on integration, and if any task in the wave changed UI, a `pnpm look` screenshot taken on integration has been opened and checked against that task's Verify step. Then remove the wave's worktrees. Then dispatch the next ready tasks.

## Mid-Execution: Checkpoint First

Do this before the first parallel dispatch:

1. **In-progress task:** resume its implementer to finish and commit it. Or move it off the integration tree: commit its files, by explicit path, to a `task-N-wip` branch, and treat that branch as one more implementer in the first wave.
2. **Unrelated dirty files** (part of no task): leave them alone. Never stage them or stash them. Tell your partner they exist.
3. **Completed tasks are fixed.** Their Produces count as satisfied Needs. Build the conflict table for the remaining tasks only.
4. Run Steps 1–4. Record the switch in the SDD ledger: `Ruling: switched to waves from Task N — partner asked for speed — <critical path>`.

## Common Mistakes

| Mistake | Fix |
|---|---|
| Merging wave results into the tree where a task is still in progress | The main worktree is for integration only. Checkpoint first. |
| Each parallel task runs its own `pnpm add` | Install every dependency in Wave 0. Lockfiles are generated files. |
| Two tasks edit the same config object in one wave, "resolve at merge" | Structural files never share a wave |
| Taking the Interfaces block as the full dependency list | Read the task prose for hidden edges |
| Trusting each implementer's "typecheck/build passes" or its screenshot | Run typecheck, lint and build on integration after every merge. Take UI screenshots again on integration at the gate |
| Writing tests to make the gate stronger | This repo has no automated tests (CLAUDE.md). Use typecheck, lint, build and screenshots |
| Waiting for the whole wave before starting a task whose Needs are already merged | Use the "Starts after" column, not wave numbers |
