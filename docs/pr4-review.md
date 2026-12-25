# PR #4 implementation review

Reviewed the PR and fix commits against `d5daea45acba7d99aea03a33255251c84edbd010` with independent standards and specification reviewers. Both reviewed the fixes and reported no remaining blockers.

## Standards

- **P1, fixed:** Live reflection checked the ledger before calling the provider but did not exclude concurrent ingestion. The workflow now holds a bank row lock throughout reflection. A controlled concurrency regression verifies that another save waits until reflection finishes.
- **P2, fixed:** An empty or timed-out reflection could report “No saved debate stances yet” alongside a positive count. It now returns a safe 502. The regression verifies this does not masquerade as an empty journal.
- **Nonblocking judgment:** Legacy mutation functions duplicate parts of the durable workflow. They remain because the fixup specification and compatibility tests explicitly exercise them. Comments identify them as compatibility/demo seams. HTTP mutations exclusively use the durable workflow.

## Spec

- **P1, fixed:** The same reflection race violated completion isolation. The database snapshot lock prevents newly authorized ingestion from entering an in-progress reflection. Empty banks avoid provider reflection altogether.
- **P2, fixed during follow-up:** The initial global capacity guard could block unrelated banks while a save waited for a reflected bank. Existing bank mutations now acquire only their bank row lock. New-bank allocation uses the capacity guard and rechecks existence.
- **Additional hardening verified:** A provider acknowledgement with an unexpected operation identity becomes durable blocked work rather than being repeatedly submitted. It survives restart, is excluded from counts, and prevents deletion while the remote outcome is unresolved.
- The Phase 2 shared contract and debate module are unchanged. Untracked `sarvam_test.py` was not read, modified, or staged.

## Verification scope

Automated tests exercise HTTP contracts and real PostgreSQL SQL through embedded PGlite. PGlite serializes transactions, so it does not independently certify lock behavior across multiple external PostgreSQL connections. A production database and deployed Hindsight compatibility smoke test remain deployment checks. A live Sarvam group digest smoke test passed with one model call; memory was in demo mode.

Standards: two correctness findings fixed and one nonblocking compatibility observation; worst remaining issue is duplication. Spec: two correctness findings fixed, no remaining blockers.
