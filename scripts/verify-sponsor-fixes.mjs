const BASE_URL = "http://localhost:3000";

async function verifySponsorCommitmentFixes() {
  const runId = Date.now().toString().slice(-6);
  const sp1Company = `Apex Cloud ${runId}`;
  const sp1Email = `marcus_${runId}@apexcloud.io`;
  const sp2Company = `Vortex BioTech ${runId}`;
  const sp2Email = `partnerships_${runId}@vortexbio.com`;

  console.log("================================================================================");
  console.log(`🚀 STARTING VERIFICATION: SPONSOR RESOLUTION & AMOUNT REPLACEMENT [Run ${runId}]`);
  console.log("================================================================================\n");

  // Step 1: Get or Create Active Event
  console.log("[Step 1] Fetching active event from /api/dashboard...");
  const dashRes = await fetch(`${BASE_URL}/api/dashboard`);
  const dashData = await dashRes.json();
  let eventId = dashData?.data?.recentEvents?.[0]?.id;

  if (!eventId) {
    console.log("No existing event found, creating test event...");
    const createEvt = await fetch(`${BASE_URL}/api/dashboard`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: `Operations World ${runId}`,
        slug: `ops-world-${runId}`,
        status: "ACTIVE",
      }),
    });
    const evtJson = await createEvt.json();
    eventId = evtJson.data.id;
  }
  console.log(`Target Event ID: ${eventId}\n`);

  // Step 2: Register Two Distinct Sponsors with Initial Commitments
  console.log("[Step 2] Setting up two distinct sponsors with baseline commitments...");
  
  // Sponsor 1: Apex Cloud (Baseline: $10,000 Silver)
  const sp1Res = await fetch(`${BASE_URL}/api/sponsors`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      eventId,
      name: "Marcus Vance",
      company: sp1Company,
      contactEmail: sp1Email,
      status: "COMMITTED",
    }),
  });
  const sp1Data = await sp1Res.json();
  const sponsor1Id = sp1Data.data.id;

  const comm1InitRes = await fetch(`${BASE_URL}/api/sponsors/commitments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sponsorId: sponsor1Id,
      eventId,
      tier: "SILVER",
      amount: 10000,
      status: "AGREED",
      deliverables: "Standard exhibition booth",
    }),
  });
  const comm1InitData = await comm1InitRes.json();
  const commitment1Id = comm1InitData.data.id;
  console.log(`✅ Sponsor 1: ${sp1Company} (ID: ${sponsor1Id}) - Initial Commitment: $10,000 Silver (ID: ${commitment1Id})`);

  // Sponsor 2: Vortex BioTech (Baseline: $50,000 Platinum)
  const sp2Res = await fetch(`${BASE_URL}/api/sponsors`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      eventId,
      name: "Dr. Evelyn Reed",
      company: sp2Company,
      contactEmail: sp2Email,
      status: "COMMITTED",
    }),
  });
  const sp2Data = await sp2Res.json();
  const sponsor2Id = sp2Data.data.id;

  const comm2InitRes = await fetch(`${BASE_URL}/api/sponsors/commitments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sponsorId: sponsor2Id,
      eventId,
      tier: "PLATINUM",
      amount: 50000,
      status: "AGREED",
      deliverables: "Keynote presentation & exclusive VIP dinner",
    }),
  });
  const comm2InitData = await comm2InitRes.json();
  const commitment2Id = comm2InitData.data.id;
  console.log(`✅ Sponsor 2: ${sp2Company} (ID: ${sponsor2Id}) - Initial Commitment: $50,000 Platinum (ID: ${commitment2Id})\n`);

  // ===========================================================================
  // Step 3: Communication 1 - Sponsor 1 Requests an INCREASE (from $10,000 to $35,000)
  // ===========================================================================
  console.log("--------------------------------------------------------------------------------");
  console.log(`[Step 3] Communication 1: ${sp1Company} requests an INCREASE ($10,000 -> $35,000)...`);
  console.log("--------------------------------------------------------------------------------");

  const email1Res = await fetch(`${BASE_URL}/api/inbox`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      eventId,
      sender: sp1Email,
      subject: `${sp1Company} - Commitment Increase to Gold Tier`,
      body: `Hello Event Operations team, this is Marcus Vance from ${sp1Company}. Following our executive board review, we have decided to upgrade our sponsorship to Gold Tier! We are increasing our total commitment from $10,000 to $35,000. Please reserve the upgraded prime booth for us. Let us know when the paperwork is ready.`,
      channel: "EMAIL",
    }),
  });
  const email1Data = await email1Res.json();
  console.log(`Email 1 Ingested (ID: ${email1Data.data.id})`);
  console.log("Extracted Commitments:", JSON.stringify(email1Data.data.extractedData?.extractedEntities?.commitments, null, 2));

  // Fetch pending approval for Sponsor 1
  const agentsRes1 = await fetch(`${BASE_URL}/api/agents`);
  const agentsData1 = await agentsRes1.json();
  const pending1 = agentsData1.data.pendingApprovals.find(
    (a) => a.payload?.sponsorId === sponsor1Id || a.description?.includes(sp1Company)
  );

  if (!pending1) {
    throw new Error(`Could not find pending approval for ${sp1Company}!`);
  }

  console.log(`Found Approval ID: ${pending1.id}`);
  console.log(`Description: "${pending1.description}"`);
  console.log(`Resolved Sponsor ID in payload: ${pending1.payload?.sponsorId}`);

  if (pending1.payload?.sponsorId !== sponsor1Id) {
    throw new Error(`Sponsor ID mismatch! Expected ${sponsor1Id} (${sp1Company}), but got ${pending1.payload?.sponsorId}`);
  }
  console.log(`✅ Verified: Approval payload correctly identified ${sp1Company}!`);

  // Approve Sponsor 1's Increase
  console.log(`Authorizing Sponsor 1 Increase via POST /api/approvals/${pending1.id}/decide...`);
  const approve1Res = await fetch(`${BASE_URL}/api/approvals/${pending1.id}/decide`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      decision: "APPROVED",
      notes: `Authorized increase to $35,000 for ${sp1Company}.`,
    }),
  });
  const approve1Data = await approve1Res.json();
  console.log("Execution & Verification Result 1:", approve1Data.data.verified ? "VERIFIED ✅" : "FAILED ❌");

  if (!approve1Data.data.verified) {
    throw new Error(`Verification Agent failed to verify ${sp1Company} increase!`);
  }

  // ===========================================================================
  // Step 4: Communication 2 - Sponsor 2 Requests a DECREASE (from $50,000 to $20,000)
  // ===========================================================================
  console.log("\n--------------------------------------------------------------------------------");
  console.log(`[Step 4] Communication 2: ${sp2Company} requests a DECREASE ($50,000 -> $20,000)...`);
  console.log("--------------------------------------------------------------------------------");

  const email2Res = await fetch(`${BASE_URL}/api/inbox`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      eventId,
      sender: sp2Email,
      subject: `${sp2Company} - Sponsorship Adjustment Downward to $20,000`,
      body: `Dear event organizers, Dr. Evelyn Reed from ${sp2Company} here. Due to unexpected fiscal year budget reductions, we need to scale back our Platinum commitment to Gold Tier. We are requesting to decrease our sponsorship commitment from $50,000 down to $20,000. We still look forward to participating.`,
      channel: "EMAIL",
    }),
  });
  const email2Data = await email2Res.json();
  console.log(`Email 2 Ingested (ID: ${email2Data.data.id})`);
  console.log("Extracted Commitments:", JSON.stringify(email2Data.data.extractedData?.extractedEntities?.commitments, null, 2));

  // Fetch pending approval for Sponsor 2
  const agentsRes2 = await fetch(`${BASE_URL}/api/agents`);
  const agentsData2 = await agentsRes2.json();
  const pending2 = agentsData2.data.pendingApprovals.find(
    (a) => a.payload?.sponsorId === sponsor2Id || a.description?.includes(sp2Company)
  );

  if (!pending2) {
    throw new Error(`Could not find pending approval for ${sp2Company}!`);
  }

  console.log(`Found Approval ID: ${pending2.id}`);
  console.log(`Description: "${pending2.description}"`);
  console.log(`Resolved Sponsor ID in payload: ${pending2.payload?.sponsorId}`);

  if (pending2.payload?.sponsorId !== sponsor2Id) {
    throw new Error(`Sponsor ID mismatch! Expected ${sponsor2Id} (${sp2Company}), but got ${pending2.payload?.sponsorId}`);
  }
  console.log(`✅ Verified: Approval payload correctly identified ${sp2Company} (NOT ${sp1Company})!`);

  // Approve Sponsor 2's Decrease
  console.log(`Authorizing Sponsor 2 Decrease via POST /api/approvals/${pending2.id}/decide...`);
  const approve2Res = await fetch(`${BASE_URL}/api/approvals/${pending2.id}/decide`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      decision: "APPROVED",
      notes: `Authorized reduction to $20,000 for ${sp2Company}.`,
    }),
  });
  const approve2Data = await approve2Res.json();
  console.log("Execution & Verification Result 2:", approve2Data.data.verified ? "VERIFIED ✅" : "FAILED ❌");

  if (!approve2Data.data.verified) {
    throw new Error(`Verification Agent failed to verify ${sp2Company} decrease!`);
  }

  // ===========================================================================
  // Step 5: Verify Final State & Ensure No Cross-Contamination
  // ===========================================================================
  console.log("\n--------------------------------------------------------------------------------");
  console.log("[Step 5] Checking Final Database State & Verifying Independence...");
  console.log("--------------------------------------------------------------------------------");

  const sp1FinalRes = await fetch(`${BASE_URL}/api/sponsors/${sponsor1Id}`);
  const sp1FinalData = await sp1FinalRes.json();
  const sp1Sponsor = sp1FinalData.data.sponsor;
  const sp1Commitments = sp1Sponsor.commitments;

  const sp2FinalRes = await fetch(`${BASE_URL}/api/sponsors/${sponsor2Id}`);
  const sp2FinalData = await sp2FinalRes.json();
  const sp2Sponsor = sp2FinalData.data.sponsor;
  const sp2Commitments = sp2Sponsor.commitments;

  console.log(`${sp1Company} Commitments:`, JSON.stringify(sp1Commitments.map(c => ({ id: c.id, tier: c.tier, amount: Number(c.amount) })), null, 2));
  console.log(`${sp2Company} Commitments:`, JSON.stringify(sp2Commitments.map(c => ({ id: c.id, tier: c.tier, amount: Number(c.amount) })), null, 2));

  // Assertions for Sponsor 1 (Apex Cloud)
  const sp1Latest = sp1Commitments[0];
  const sp1Amount = Number(sp1Latest.amount);
  console.log(`\nChecking Sponsor 1 (${sp1Company}): Expected $35,000, Actual: $${sp1Amount}`);
  if (sp1Amount !== 35000) {
    throw new Error(`Sponsor 1 amount incorrect! Expected 35000, got ${sp1Amount}. (If it were incremented, it would be 45000).`);
  }
  console.log(`✅ Verified: Sponsor 1 amount was REPLACED to $35,000 (increase successful, not added).`);

  // Assertions for Sponsor 2 (Vortex BioTech)
  const sp2Latest = sp2Commitments[0];
  const sp2Amount = Number(sp2Latest.amount);
  console.log(`Checking Sponsor 2 (${sp2Company}): Expected $20,000, Actual: $${sp2Amount}`);
  if (sp2Amount !== 20000) {
    throw new Error(`Sponsor 2 amount incorrect! Expected 20000, got ${sp2Amount}. (If it were incremented, it would be 70000).`);
  }
  console.log(`✅ Verified: Sponsor 2 amount was REPLACED to $20,000 (decrease successful, not added).`);

  // Ensure no cross-contamination
  if (sp1Sponsor.company !== sp1Company || sp2Sponsor.company !== sp2Company) {
    throw new Error("Company names corrupted or swapped!");
  }
  console.log(`✅ Verified: Zero cross-contamination between Sponsor 1 and Sponsor 2 records.`);

  console.log("\n================================================================================");
  console.log("🎉 ALL THREE ISSUES CONFIRMED RESOLVED & VERIFIED END-TO-END!");
  console.log("================================================================================");
}

verifySponsorCommitmentFixes().catch((err) => {
  console.error("❌ Verification failed:", err);
  process.exit(1);
});
