# Architect: the app after patch 1.4

**Feature:** `patch-1-4-update` · **Date:** 1 Jan 2027 · **Design:** `.10x/specs/2027-01-01-patch-1-4-update.md` · **ADR:** ADR-004

## The one structural decision

A map in the app no longer has to be one of the wiki's interactive maps. A location without one can get a plan made by hand from a picture of its wiki page (`scripts/data/hand-maps.json`), with the quests' places set by hand in that picture's pixels. ADR-004 has the reasons and what was weighed.

## Boundaries

- **Data, not code.** Which location, which picture, which upload of it and which places are all in the file. `scripts/data/hand-maps.ts` decides whether the file's map fits what the wiki has tonight; `buildMapData` asks it once per location that has no plan from the wiki.
- **The places live with their picture.** They are in the map's own entry, not in `objective-places.json`, and are handed to `applyPlaces` only while the plan is in use. No path puts them on another picture.
- **The app learns one thing:** `MapPlan.hand`. Everything else about such a plan is what the map view already does with a plan that has no markers and no position transform.
- **The deploy's warnings** (`scripts/data/checks.ts`) say when a map made by hand has stopped being used and why; they never stop a deploy.

## Failure modes

| What happens on the wiki | What the app shows the night after | Who has to act |
| --- | --- | --- |
| It gets an interactive map of the location | The wiki's map with its markers; the places made by hand are gone | Whoever keeps the data: place the quests on the wiki's map, remove the entry |
| The picture is uploaded anew, or the page drops it | The page's first picture in the map view, without places | Look at the new picture, measure again or change the stamp |
| A quest's objective is reworded | The place for it is left out, with the warning the approved places already have | Fix the text in the file |

## What stays as it was

The rest of the update (the story, the guide places) uses what was there: `src/data/story.ts`, and `scripts/guide-places/` with one new flag for a run on only the new pictures.
