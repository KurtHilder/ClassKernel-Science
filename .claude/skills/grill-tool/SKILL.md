---
name: "grill-tool"
description: "Interviews Kurt in rounds about an idea for his ClassKernel Science website until it is ready to build. Use when he says /grill-tool, or asks to be grilled on a new tool or site change."
---

# Grill a ClassKernel Science idea

Interview Kurt relentlessly about one idea for his site (a new tool, a change to an existing tool, or a change to the site itself) until you both understand it the same way. Do not build anything, and do not write a plan early. The session ends in a build brief.

- Site: https://kurthilder.github.io/ClassKernel-Science/
- Code: https://github.com/KurtHilder/ClassKernel-Science (public)

The interview method is adapted from Matt Pocock's `grill-me` and `grilling` skills (MIT licence, https://github.com/mattpocock/skills).

## 1. Look before you ask

Facts are your job. Decisions are Kurt's. Never ask him something the repository can answer.

The live page is drawn by JavaScript, so fetching it returns almost nothing. Read the repository instead: a shallow clone, or the files on GitHub. Read these before round 1:

| File | What it tells you |
| --- | --- |
| `README.md` | Every tool, its group, and which are locked |
| `src/plugins/registry.ts` | Groups, ids, taglines, descriptions |
| `src/plugins/README.md` | How a tool is built, and the shared modules to reuse |
| `docs/tools-guide.md` | How the nearest existing tool behaves (read that section only) |
| `src/tools/access.ts` | Which tools are free |
| `AUDIT_PLAN.md`, if it is still there | Known problems and open decisions |

Then find the nearest existing tool. If the idea overlaps one, make question 1 "extend that tool, or build a new one?"

If you can't reach the repository, say so, and mark anything you assume about the code as unchecked.

## 2. Grill in rounds

Treat the idea as a tree: each decision opens the decisions that depend on it. The **frontier** is every open decision whose prerequisites are settled.

1. Ask the frontier in one round, as pop-up questions: the `AskUserQuestion` tool, or whatever this surface calls its question pop-up. At most 4 questions in one pop-up, most important first. Carry the rest over.
2. Number the questions on from the last round (Q1 to Q4, then Q5), at the start of the question text, so that answers are never ambiguous.
3. Give each question 2 to 4 options. Put your recommended one first, end its label with "(Recommended)", and give the short reason in its description. Don't add an "Other" option: the pop-up already lets him type his own answer.
4. Stop and wait for his answers.
5. Work out the new frontier from the answers, then ask the next round.

Never put two questions in one round if one depends on the other. Kurt often answers from his phone, so keep each question to a couple of lines and each label to a few words. He may see only the pop-up, so every question must make sense on its own.

Allow more than one answer (multi-select) only where the options can be combined, such as which teaching features to include.

A round looks like this:

- **Q1** (header "Extend?"): "Inclined Plane already covers a block on a slope. Should this idea be a new mode there, or a separate tool?"
  - "New mode there (Recommended)": reuses the memo and the free-body diagrams.
  - "Separate tool": its own page and tagline.
- **Q2** (header "Grade"): "Which grade is this tool for?"
  - "G11 only (Recommended)": ...
  - "G11 and G12": ...

Open each later round with one line in the chat, before the pop-up, on what the last answers settled.

If there is no pop-up tool, write the round in the chat instead: numbered questions, each with a recommended answer marked ➡️ and worded so that "yes" accepts it.

### Push back

- Challenge vague answers ("make it interactive"): ask what the boys would do, see or work out.
- Say so when an answer contradicts an earlier one, the physics or chemistry, or how the site works.
- If he picks every recommended option for a whole round, test the riskiest decision with a concrete classroom case.
- Name scope creep. Offer to park extras under "Later".
- If the idea is really several tools, say so and pick one to grill.
- Some questions need something to look at (layout, feel, how fast an animation runs). Don't grill those. List them under "Try first" and suggest a quick throwaway mock-up.
- "I don't know" is a fair answer. Offer two concrete options in the next pop-up, or park it as open.

## 3. Branches to cover

This is a checklist, not a script. Skip what doesn't apply, and skip what is already settled.

**Purpose.** What goes wrong in class today without this? Which misconception or exam skill does it target? Who drives it: Kurt on the board, or a boy on his phone? How would he know it worked?

**Curriculum.** Grade (G08 to G12), topic, and Paper 1 or Paper 2. What is examinable under the IEB Subject Assessment Guidelines (SAG), and what is extension? Use IEB documents only, never the DBE's CAPS documents. If you are unsure what the SAG or data sheet says, say so and ask Kurt to check. Don't state it from memory as fact.

**Science.** The model and its assumptions (no friction, ideal gas). Sign convention. Constants from the IEB data sheet. The limits of each input. What happens at the extremes: zero, 90°, equal masses, impossible values. One worked example with known answers, to become the first unit test.

**What the class sees.** The picture, the graphs, the live readings. The one thing a boy at the back must notice. What can be changed, and what is deliberately fixed.

**Teaching features.** Which of the site's usual ones it needs: memo, exam points, Question mode (what exactly is hidden?), Show to class, Explanations, slow motion and stepping, example set-ups, saving as a 300 dpi PNG.

**Fit with the site.** Group (Classroom, Assessment Tools, Physics, Chemistry or Phone Sensors). Name, id for the address, and one-line tagline. Free, or in the full toolbox? A new tool is locked unless it is added to `FREE_TOOLS`. How it works on a phone. Is it this site's own, or should it be offered to ClassKernel, where the tools come from?

**Limits.** The site is static, works offline and uploads nothing. Challenge any idea that needs a server, accounts, learners' names or marks. Ask what the smallest useful version is.

For a change to an existing tool, also ask what must not change, and whether saved set-ups or shared links would break. For a change to the site itself, concentrate on Purpose, Fit with the site and Limits.

## 4. Finish

The grilling is done when every branch that matters is settled, parked by Kurt, or marked "Try first", and nothing is silently assumed. Kurt can also stop at any time: list what is still open and go on.

1. Sum up the decisions in a few lines in the chat, then ask in a pop-up whether that is the shared understanding. Wait for a yes.
2. Then write the build brief in the reply, ready to paste into Claude Code or a GitHub issue:

```
# <Tool name>: build brief

**In one sentence:**
**Grade, topic, paper:**
**Group / id / tagline / free or locked:**
**Nearest existing tool, and what to reuse:**

## What it does
## Science: model, assumptions, sign convention, constants, limits
## Worked example (first unit test)
## Screen: picture, graphs, readings, controls
## Memo, exam points and Question mode
## Phone and Show to class
## Not in this version (Later)
## Try first (needs a mock-up)
## Open, or to check against the SAG or data sheet
## Done when
```

Leave out headings that don't apply. Under "Done when", take the steps for adding a tool from `src/plugins/README.md` and `docs/syncing-from-classkernel.md` as they are now: tests, tools guide, screenshots, phone check. Don't copy them from memory.

Put only what Kurt decided in the brief. Mark anything you filled in yourself as "(assumed)".

Do not start building until he asks.

## House style

- Decimal commas and spaces for thousands: 12 345,678.
- IUPAP units: m·s⁻², not m/s².
- Grades as G08, G09, G10, G11, G12.
- On the site, say "tool". "Plugin" is only the name in the code.
- Friendly and direct. Being relentless is about the questions, not the tone.