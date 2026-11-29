# Known limits

## The engine's edit fold and the finding link (B8, DEC-141)
When Selvam edits an item that he accepted from a finding, the engine builds the new item version without the `finding_id` link. Greenlight's view layer (`server/views.ts`, `findingsFor`) therefore also treats every finding named in a recorded `ITEM_PROPOSED` entry as accepted. This view-level fix stays. The engine was **not** changed (its diff against B7 and B8 is empty). Changing the fold itself would be an engine change and needs the maintainer's decision.
