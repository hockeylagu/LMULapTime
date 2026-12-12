# Replay and telemetry simplification

Keep the v14 native cache, VCR format, Brotli 9 and HTTP contracts. Preserve layout, source generation,
clock, channel and point ownership rules. Work in independently testable commits. Delete this plan and
its work queue link after acceptance, retaining durable decisions in the owning specs.

1. [x] **Native lap selection.** Use one selector across replay, sequence maps and setup review.
   Read the chosen interval directly. Test repeated numbers, split recordings, ties, out-lap offsets
   and duration fallback. Remove the reader's second selection path.
2. [x] **Session and file reads.** Avoid loading full sessions twice in strategy and tyre wear.
   Return linked records directly. Preserve first-file precedence for strategy, archived availability,
   replacement checks after asynchronous reads and strict ownership. Compare endpoint measurements.
3. [x] **Workers and queues.** Share the corner and pose request lifecycle and the VCR message types.
   Preserve streaming progress, per-driver commits and live worker exit before releasing handles.
   Share queue mechanics only where cancellation, backpressure and error policies stay explicit.
   Test early exits, errors, duplicate requests and slot release.
4. [ ] **VCR and wheel slip.** Centralize container header reads after checking each decoder's
   invalid-offset and empty-stream behavior. Share event membership with the correct source clock,
   wheel ordering and inclusive boundaries. Check malformed files, gaps and overlapping events.
5. [ ] **Telemetry UI.** Share cursor positioning, wheel legends and value presentation where
   identical. Keep channel-specific units, thresholds and accessibility. Check baseline, missing data,
   cursor edges, 2D and 3D lap and race views and rendering cost.
6. [ ] **Acceptance.** Review remaining duplication and remove superseded paths. Run endpoint checks
   before and after performance changes, full tests, lint, build and documentation audit. Check
   payload parity and investigate repeatable regressions. Update the code map and applicable formats.
