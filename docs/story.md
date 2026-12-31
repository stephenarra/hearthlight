# Unfaded Wood · Story

*Unfaded Wood* is a quiet woodland folktale. No lore walls or cutscenes: the story lives in the contrast between ink and watercolor, the animals who move back into the clearing, and a short line at dawn from one of your neighbors.

## The Premise

Once, a great tree gave the valley its warmth and color. Then it fell, and a cold, colorless hush swept in through the trees. Everything outside firelight drained back to black-and-white ink.

The **last Fire** burns in its hollow stump, in the middle of your clearing. Wherever its light reaches, green grass, blue creeks, and color come back. Hold the Fire for nine nights until morning breaks and the color stays for good.

## The Neighbors

Badger, Hare, Otter and Squirrel share the clearing. None of them leads, and none is chosen: they are neighbors who came back with the color. They stroll the lit ground, stop for a while, and wander on.

- **Badger**: Steady and practical. Stays close to the Fire.
- **Hare**: Restless lantern-runner. Likes to be by a lit Lantern and hurries over when one lights.
- **Otter**: Watches the water. Lingers by Creeks and Bridges.
- **Squirrel**: Keeps an eye out. Likes to be near Acorn Towers.

They duck when the Fire is hurt and keep off the raiders' path at night. On Victory, all four gather around the Fire as watercolor washes across the whole valley.

## Relics

Two pieces of the great tree still lie in the dark. Light wakes one of them, and only one.

- **Ember Heart**: a knot of its wood that never stopped glowing.
- **Glowroot**: a living root that shines through the brambles.

## Raiders

Raiders are creatures of ink in the dark. In the light they are ordinary woodland animals. See [style.md](style.md).

- **Weasel Runner**: Quick and weak.
- **Raccoon Raider**: Takes more hits. (Internal ID `stoat`.)
- **Boar** and **Mole**: Each run has one of the two.
- **The Pale Stag**: Boss on the middle night.
- **Rootbound Brute**: Boss on the last night.

What each one does in play is written in [`src/game/weave.ts`](../src/game/weave.ts).

## Copy Guidelines

- Keep lines **plain English, short, and concrete**: one sentence per beat.
- Never hardcode balance numbers in story copy; rules and numbers stay in `src/game/weave.ts`.
