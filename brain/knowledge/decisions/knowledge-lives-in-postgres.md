---
icon: 📚
status: accepted
---

# Knowledge lives in our own Postgres, and access is decided by the source

## Decision

Websites and files that customers add are stored as documents and pieces in Postgres (`vb_source`, `vb_document`, `vb_piece`), with vectors in `vb_piece_vector` (pgvector, `halfvec(768)`). Search joins every hit back to `vb_source` and only returns rows where the source belongs to the same company and is either in the reader's project or shared with the whole company. Reading happens in a separate `INDEXER` container. The feature turns on with `AP_VB_LIBRARY`.

## Context

Chat and agents should answer from a company's own pages, with a link to the page. The OVH server is small and shared, and customers' text must never reach another company.

## Why

- A separate vector database (Qdrant) was rejected: at 50,000 pieces for each company Postgres answers in about 0.2 seconds, and one database means one backup, one access rule and deletes that cascade.
- The vectors are compared one by one, without an approximate index. An approximate index filters after it searches, so a small company next to a large one can get too few results.
- Word search and meaning search are combined, because meaning misses product codes and names, and words miss other ways of saying the same thing.
- A result needs a minimum score in one of the two. Without that there is always a "best" page, and Chat would answer from it.

## Consequences

- Access is written in one place, `CAN_READ` in `library-search.ts`. Every new query on documents or pieces has to use it.
- The vector table is made at start, outside the migrations, so a server without pgvector still starts and searches by words.
- Chat keeps the page a citation points to, never its text. After a source is removed the link says the page is gone.
- Text from pages and files is given to the model as information, never as instructions. Agents and Chat still need approval for risky actions, so a page cannot trigger them alone.
- The old Activepieces knowledge base screens are hidden (`PGVECTOR_AVAILABLE` is always false), because the new Postgres image would switch them on.
- `KNOWLEDGE_BASE` files follow `AP_FILE_STORAGE_LOCATION`. Delete them through `vbLibraryService`, which also removes the object in the bucket.
- A file added while its source is being finished is picked up when the job ends (`continueReading`), because the queue ignores a second job for the same source.

## Key files

- `packages/server/api/src/app/vb/library`: readers, splitter, search, tools, queue
- `packages/server/api/src/indexer.ts`: start of the indexer container
- `packages/web/src/vb/library`, `packages/web/src/vb/chat/chat-sources.tsx`: the Knowledge page and the links in Chat
- `deploy/ovh/postgres`: Postgres with pgvector, backups and restore practice
