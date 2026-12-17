// Diagnostic codes the global guard (test/setup.ts) tolerates.
//
// The discipline is zero tolerance: any Solid 2.0 diagnostic fired during a test fails it, and
// there is no list of accepted codes, global or per spec. The one exception is a budget scenario
// of test/performance/chartBudgets.spec.tsx or a step of test/performance/chartDiagnosticsGate.spec.tsx:
// test/performance/budgets.json lists the exact codes
// each scenario may emit (`allow`), the scenario asserts its capture against that entry, and the
// guard then accepts those codes for that one test (anything else still fails). The entries are
// justified in ADR-0002 ("Diagnostics").

import type { DiagnosticCode } from "@solidjs/diagnostics";

// Codes accepted in every test. Empty on purpose — keep it that way.
export const GLOBALLY_ACCEPTED_DIAGNOSTICS: DiagnosticCode[] = [];

let acceptedInRunningTest: DiagnosticCode[] = [];

/**
 * Accepts these codes in the running test only. Called by the budget spec with the `allow` of the
 * scenario it has just asserted against budgets.json.
 */
export function acceptInRunningTest(codes: ReadonlyArray<DiagnosticCode>): void {
  acceptedInRunningTest = [...acceptedInRunningTest, ...codes];
}

/** The codes the guard accepts for the test that just ran; resets the per-test codes. */
export function takeAcceptedDiagnostics(): DiagnosticCode[] {
  const accepted = [...GLOBALLY_ACCEPTED_DIAGNOSTICS, ...acceptedInRunningTest];
  acceptedInRunningTest = [];
  return accepted;
}
