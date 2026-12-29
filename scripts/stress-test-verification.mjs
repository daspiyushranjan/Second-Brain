const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

async function runVerificationStressTest() {
  console.log("================================================================================");
  console.log("🔬 PHASE 3: LIVE STRESS-TESTING OF VERIFICATION AGENT & AUDIT PIPELINE");
  console.log("================================================================================\n");

  const runId = Date.now().toString().slice(-6);

  // 1. Deliberately post an artificial failed verification record via /api/activity/verification
  console.log("[Test 1] Injecting deliberate verification discrepancy via POST /api/activity/verification...");
  const fakeRecordId = `comm-fake-${runId}`;
  const failPayload = {
    actionType: "sponsor_commitment_update",
    targetService: "sponsor_commitments",
    recordId: fakeRecordId,
    status: "FAILED",
    evidence: {
      groundTruthData: { amount: 10000, tier: "SILVER" },
      expectedFields: { amount: 85000, tier: "PLATINUM" },
    },
    discrepancy: {
      fieldMismatches: [
        'Field mismatch on "amount": expected "85000", but ground truth has "10000"',
        'Field mismatch on "tier": expected "PLATINUM", but ground truth has "SILVER"',
      ],
    },
    recoverySuggestion: "Manual organizer audit required. Discrepancies detected: Field mismatch on amount; Field mismatch on tier",
  };

  const createFailRes = await fetch(`${BASE_URL}/api/activity/verification`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(failPayload),
  });

  if (!createFailRes.ok) {
    const errText = await createFailRes.text();
    throw new Error(`Failed to create verification record: ${createFailRes.status} ${errText}`);
  }
  const createFailJson = await createFailRes.json();
  const injectedId = createFailJson.data?.id;
  console.log(`✅ Injected failed verification record (ID: ${injectedId})`);

  // 2. Query /api/activity/verification to confirm it surfaces the discrepancy and recovery suggestion
  console.log("\n[Test 2] Querying /api/activity/verification to verify discrepancy exposure...");
  const listRes = await fetch(`${BASE_URL}/api/activity/verification`);
  if (!listRes.ok) {
    throw new Error(`Failed to fetch verification records: ${listRes.status}`);
  }
  const listJson = await listRes.json();
  const allRecords = listJson.data || [];
  const foundRecord = allRecords.find((r) => r.id === injectedId || r.recordId === fakeRecordId);

  if (!foundRecord) {
    throw new Error(`Injected verification record ${injectedId} not found in /api/activity/verification!`);
  }

  console.log("✅ Verified: Verification record retrieved from live database:");
  console.log(`   - Status: ${foundRecord.status}`);
  console.log(`   - Target Service: ${foundRecord.targetService}`);
  console.log(`   - Discrepancy Evidence:`, JSON.stringify(foundRecord.discrepancy));
  console.log(`   - Actionable Recovery Suggestion: "${foundRecord.recoverySuggestion}"`);

  if (foundRecord.status !== "FAILED") {
    throw new Error(`Expected status FAILED, received ${foundRecord.status}`);
  }

  // 3. Query /api/activity to verify overall activity log integrity
  console.log("\n[Test 3] Querying /api/activity to verify audit trail logging...");
  const actRes = await fetch(`${BASE_URL}/api/activity`);
  if (!actRes.ok) {
    throw new Error(`Failed to fetch activity logs: ${actRes.status}`);
  }
  const actJson = await actRes.json();
  const logs = actJson.data || [];
  console.log(`✅ Retrieved ${logs.length} activity audit log entries from database.`);

  // 4. Verify negative validation: POST /api/activity/verification with invalid payload rejects
  console.log("\n[Test 4] Stress-testing validation failure on invalid verification payload...");
  const invalidRes = await fetch(`${BASE_URL}/api/activity/verification`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ actionType: "x" }), // Missing required fields
  });

  if (invalidRes.status !== 400) {
    throw new Error(`Expected 400 Bad Request, got ${invalidRes.status}`);
  }
  console.log("✅ Verified: /api/activity/verification strictly rejected invalid schema (400 Bad Request).");

  console.log("\n================================================================================");
  console.log("🎉 PHASE 3 LIVE VERIFICATION OF VERIFICATION COMPLETE & PASSED!");
  console.log("================================================================================");
}

runVerificationStressTest().catch((err) => {
  console.error("Stress test failed:", err);
  process.exit(1);
});
