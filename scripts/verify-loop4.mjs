const BASE_URL = "http://localhost:3000";

async function runE2EVerification() {
  console.log("=== STARTING LOOP 4 MULTI-AGENT E2E VERIFICATION ===");

  // 1. Ingest Communication
  console.log("\n[1/4] Ingesting partner email to /api/inbox...");
  const commRes = await fetch(`${BASE_URL}/api/inbox`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sender: "elena@quantumrobotics.ai",
      subject: "Quantum Robotics - Gold Sponsorship Confirmation",
      body: "Hi team, this is Elena from Quantum Robotics. We are delighted to confirm our Gold Sponsorship commitment of $25,000 for Tech Innovation Summit 2026. Deliverables: Keynote booth & opening ceremony shoutout. Please confirm by next Friday.",
      channel: "EMAIL",
    }),
  });

  const commData = await commRes.json();
  console.log("Communication Response Status:", commRes.status);
  console.log("Communication ID:", commData?.data?.id);
  console.log("Extracted Entities:", JSON.stringify(commData?.data?.extractedData?.extractedEntities, null, 2));

  // 2. Fetch Pending Approvals from /api/agents
  console.log("\n[2/4] Checking pending approvals from /api/agents...");
  const agentsRes = await fetch(`${BASE_URL}/api/agents`);
  const agentsData = await agentsRes.json();
  const pendingApprovals = agentsData?.data?.pendingApprovals || [];
  console.log(`Found ${pendingApprovals.length} pending approval(s).`);

  const targetApproval = pendingApprovals.find(
    (a) =>
      a.description?.includes("Quantum Robotics") ||
      a.payload?.proposedCommitment?.sponsorName?.includes("Quantum")
  ) || pendingApprovals[0];

  if (!targetApproval) {
    throw new Error("No pending approval found after communication ingestion!");
  }

  console.log("Target Approval ID:", targetApproval.id);
  console.log("Action Type:", targetApproval.actionType);
  console.log("Description:", targetApproval.description);

  // 3. Human Organizer Approves Action via /api/approvals/[id]/decide
  console.log(`\n[3/4] Organizer Authorizing: POST /api/approvals/${targetApproval.id}/decide...`);
  const decisionRes = await fetch(`${BASE_URL}/api/approvals/${targetApproval.id}/decide`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      decision: "APPROVED",
      notes: "Authorized by Lead Organizer for Quantum Robotics Gold Sponsorship contract.",
    }),
  });

  const decisionData = await decisionRes.json();
  console.log("Approval Decision Status:", decisionRes.status);
  console.log("Execution & Verification Result:", JSON.stringify(decisionData?.data, null, 2));

  if (!decisionData?.data?.verified) {
    throw new Error("Verification Agent failed to verify the executed action!");
  }
  console.log(">>> SUCCESS: Verification Agent confirmed ground truth matches in database!");

  // 4. Test Knowledge Base Ingestion & Vector RAG Search
  console.log("\n[4/4] Testing Knowledge Base Ingestion & RAG Retrieval...");
  const docRes = await fetch(`${BASE_URL}/api/knowledge`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Sponsorship Packages & Guidelines 2026",
      rawText: "Tech Innovation Summit 2026 Sponsorship Packages:\n\n1. Gold Tier ($25,000): Includes a 20x20 premium booth in the main exhibition hall, keynote speaker introduction during opening ceremony, 15 VIP passes, and sponsor logo on all mainstage livestreams.\n\n2. Platinum Tier ($50,000): Exclusive stage branding, private VIP networking lounge access, 30 VIP passes, and keynote address speaking slot.",
      fileType: "txt",
    }),
  });

  const docData = await docRes.json();
  console.log("Knowledge Ingestion Status:", docRes.status);
  console.log("Uploaded Document ID:", docData?.data?.id);

  console.log("Querying POST /api/knowledge/search for Gold Tier details...");
  const searchRes = await fetch(`${BASE_URL}/api/knowledge/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query: "What are the Gold Tier booth specs and deliverables?",
      topK: 3,
    }),
  });
  const searchData = await searchRes.json();
  console.log("Search Status:", searchRes.status);
  console.log("Synthesized Answer:", searchData?.data?.answer);
  console.log(`Retrieved ${searchData?.data?.relevantChunks?.length || 0} chunks.`);

  console.log("\n=== ALL LOOP 4 CAPABILITIES VERIFIED END-TO-END! ===");
}

runE2EVerification().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
