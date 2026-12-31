# To the Best of My Recollection

I wrote my 2026 from memory and locked it on 31 December 2026, before checking any of it against the records.

`public/` holds the two lock files, their Solana devnet receipts, the dice result and the marking rules. They contain
hashes, not the memories themselves.

The lock tool needs only Node (tested on version 23). `private/` is never committed.

| Step | Command |
|---|---|
| 1. Make the writing file | `node tool/lock.mjs start` |
| 2. Check it is complete | `node tool/lock.mjs check` |
| 3. Lock the memories and name a future dice round | `node tool/lock.mjs lock1` |
| 4. Publish that lock's fingerprint before the dice fall | `node tool/lock.mjs publish 1 --yes` |
| 5. Draw 11 dates (10 March is added, not drawn) | `node tool/lock.mjs dice` |
| 6. Lock the twelve day answers | `node tool/lock.mjs lock2` |
| 7. Publish the second fingerprint | `node tool/lock.mjs publish 2 --yes` |
| Show one entry with its proof | `node tool/lock.mjs reveal C01` |

Publishing needs a throwaway key (`key --yes`) and free test SOL. Solana's test network can be wiped,
so the lock files should also be published somewhere else on the same day.

Tests: `npm test`
