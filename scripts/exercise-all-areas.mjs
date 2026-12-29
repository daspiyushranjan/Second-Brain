// Comprehensive exercise script testing all 8 functional areas against the live server
const BASE_URL = process.env.TEST_APP_URL || "http://localhost:3000";

async function request(path, options = {}) {
  const url = `${BASE_URL}${path}`;
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...options.headers },
    ...options,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, data };
}

async function run() {
  console.log("================================================================================");
  console.log("🔍 EXERCISING ALL 8 FUNCTIONAL AREAS VIA LIVE APP APIS");
  console.log("================================================================================");

  let errors = [];

  // AREA 1: Health & Overview Dashboard
  console.log("\n[Area 1: Dashboard]");
  const health = await request("/api/health");
  console.log("  /api/health:", health.status, health.data?.status);
  if (!health.ok) errors.push("Health check failed");

  const dashboard = await request("/api/dashboard");
  console.log("  /api/dashboard:", dashboard.status, "events count:", dashboard.data?.data?.recentEvents?.length);
  if (!dashboard.ok) errors.push("Dashboard GET failed");

  const newEventSlug = `test-summit-${Date.now().toString().slice(-5)}`;
  const createEvent = await request("/api/dashboard", {
    method: "POST",
    body: JSON.stringify({
      name: `Global AI Summit ${Date.now().toString().slice(-4)}`,
      slug: newEventSlug,
      description: "Annual conference for agentic AI architectures",
      startDate: new Date(Date.now() + 86400000 * 30).toISOString(),
      endDate: new Date(Date.now() + 86400000 * 32).toISOString(),
      location: "San Francisco & Virtual",
    }),
  });
  console.log("  /api/dashboard POST create event:", createEvent.status, createEvent.data?.data?.name);
  if (!createEvent.ok) errors.push("Dashboard create event failed");

  const activeEventId = createEvent.data?.data?.id || dashboard.data?.data?.recentEvents?.[0]?.id;

  // AREA 2: Agent Workspace
  console.log("\n[Area 2: Agents & Approvals]");
  const agents = await request("/api/agents");
  console.log("  /api/agents:", agents.status, "agents count:", agents.data?.data?.agents?.length);
  if (!agents.ok || agents.data?.data?.agents?.length !== 6) errors.push("Agents GET failed or count != 6");

  // Check specific agent detail
  const coordAgent = await request("/api/agents/coordinator");
  console.log("  /api/agents/coordinator:", coordAgent.status, "runs count:", coordAgent.data?.data?.runs?.length);
  if (!coordAgent.ok) errors.push("Agent details GET failed");

  // AREA 3: Communication Inbox & Inbound Webhook
  console.log("\n[Area 3: Communications & Inbox]");
  const inbox = await request("/api/inbox");
  console.log("  /api/inbox GET:", inbox.status, "items count:", inbox.data?.data?.communications?.length);
  if (!inbox.ok) errors.push("Inbox GET failed");

  // Manual ingest
  const ingest = await request("/api/inbox", {
    method: "POST",
    body: JSON.stringify({
      eventId: activeEventId,
      sender: "sponsor.director@techcorp.com",
      recipient: "events@secondbrain.app",
      subject: "Upgrading our Sponsorship for Global AI Summit",
      body: "We would like to upgrade from Silver ($10,000) to Platinum Tier for $50,000. Please confirm deliverables.",
    }),
  });
  console.log("  /api/inbox POST ingest:", ingest.status, "comm ID:", ingest.data?.data?.communication?.id);
  if (!ingest.ok) errors.push("Inbox POST ingest failed");

  // Inbound webhook
  const webhook = await request("/api/webhooks/email", {
    method: "POST",
    body: JSON.stringify({
      eventId: activeEventId,
      from: "lead.partner@horizonbio.com",
      to: "events@secondbrain.app",
      subject: "Horizon Bio Sponsorship Agreement",
      text: "We are committing to Gold Tier ($25,000) with keynote speaking slot.",
    }),
  });
  console.log("  /api/webhooks/email POST:", webhook.status, "workflowId:", webhook.data?.data?.workflowId);
  if (!webhook.ok) errors.push("Email Webhook POST failed");

  // AREA 4: Knowledge Base & Vector Search
  console.log("\n[Area 4: Knowledge Base]");
  const knowledgeList = await request("/api/knowledge");
  console.log("  /api/knowledge GET:", knowledgeList.status, "docs count:", knowledgeList.data?.data?.documents?.length);
  if (!knowledgeList.ok) errors.push("Knowledge GET failed");

  const uploadDoc = await request("/api/knowledge", {
    method: "POST",
    body: JSON.stringify({
      eventId: activeEventId,
      title: "Summit 2026 Sponsorship Tiers & Policy Document",
      rawText: "Summit 2026 Sponsorship Policy: Title Tier is $100,000. Platinum Tier is $50,000. Gold Tier is $25,000 and includes prime booth space and 1 keynote presentation. Silver Tier is $10,000.",
    }),
  });
  console.log("  /api/knowledge POST upload:", uploadDoc.status, "docId:", uploadDoc.data?.data?.document?.id);
  if (!uploadDoc.ok) errors.push("Knowledge upload failed");

  const searchKnowledge = await request("/api/knowledge/search", {
    method: "POST",
    body: JSON.stringify({
      query: "What is included in the Gold Tier sponsorship?",
      eventId: activeEventId,
    }),
  });
  console.log("  /api/knowledge/search POST:", searchKnowledge.status, "results count:", searchKnowledge.data?.data?.results?.length);
  if (!searchKnowledge.ok) errors.push("Knowledge search failed");

  // AREA 5: Planning & Task Management
  console.log("\n[Area 5: Planning]");
  const planning = await request("/api/planning");
  console.log("  /api/planning GET:", planning.status, "tasks count:", planning.data?.data?.tasks?.length);
  if (!planning.ok) errors.push("Planning GET failed");

  const createTask = await request("/api/planning", {
    method: "POST",
    body: JSON.stringify({
      eventId: activeEventId,
      title: "Finalize keynote speaker schedule",
      description: "Coordinate with title sponsors and speakers on audio/visual setup",
      priority: "HIGH",
      status: "TODO",
      deadline: new Date(Date.now() + 86400000 * 7).toISOString(),
    }),
  });
  console.log("  /api/planning POST create task:", createTask.status, "taskId:", createTask.data?.data?.id);
  if (!createTask.ok) errors.push("Planning create task failed");

  // AREA 6: Sponsors & Commitments
  console.log("\n[Area 6: Sponsors & Commitments]");
  const sponsors = await request("/api/sponsors");
  console.log("  /api/sponsors GET:", sponsors.status, "sponsors count:", sponsors.data?.data?.sponsors?.length);
  if (!sponsors.ok) errors.push("Sponsors GET failed");

  const createSponsor = await request("/api/sponsors", {
    method: "POST",
    body: JSON.stringify({
      eventId: activeEventId,
      name: "Acme Quantum Innovations",
      company: "Acme Quantum Innovations",
      contactName: "Dr. Evelyn Reed",
      contactEmail: "evelyn@acmequantum.com",
      status: "COMMITTED",
    }),
  });
  console.log("  /api/sponsors POST create sponsor:", createSponsor.status, "sponsorId:", createSponsor.data?.data?.id);
  if (!createSponsor.ok) errors.push("Sponsor create failed");

  const targetSponsorId = createSponsor.data?.data?.id;
  const createCommitment = await request("/api/sponsors/commitments", {
    method: "POST",
    body: JSON.stringify({
      eventId: activeEventId,
      sponsorId: targetSponsorId,
      tier: "GOLD",
      amount: 25000,
      status: "AGREED",
      deliverables: "Prime booth and keynote session",
    }),
  });
  console.log("  /api/sponsors/commitments POST:", createCommitment.status, "commitmentId:", createCommitment.data?.data?.id);
  if (!createCommitment.ok) errors.push("Commitment create failed");

  // AREA 7: Activity & Verification History
  console.log("\n[Area 7: Activity & Verification]");
  const activity = await request("/api/activity");
  console.log("  /api/activity GET:", activity.status, "logs count:", activity.data?.data?.logs?.length);
  if (!activity.ok) errors.push("Activity GET failed");

  const verifications = await request("/api/activity/verification");
  console.log("  /api/activity/verification GET:", verifications.status, "records count:", verifications.data?.data?.records?.length);
  if (!verifications.ok) errors.push("Verification records GET failed");

  // AREA 8: Integrations & Settings
  console.log("\n[Area 8: Integrations & Settings]");
  const integrations = await request("/api/integrations");
  console.log("  /api/integrations GET:", integrations.status, "configured services count:", integrations.data?.data?.configuredServices?.length);
  if (!integrations.ok) errors.push("Integrations GET failed");

  const settings = await request("/api/settings");
  console.log("  /api/settings GET:", settings.status, "settings count:", settings.data?.data?.settings?.length);
  if (!settings.ok) errors.push("Settings GET failed");

  const updateSetting = await request("/api/settings", {
    method: "POST",
    body: JSON.stringify({
      key: "humanApprovalPolicy",
      value: "strict",
      description: "All external agent actions require human approval",
    }),
  });
  console.log("  /api/settings POST:", updateSetting.status, "key:", updateSetting.data?.data?.key);
  if (!updateSetting.ok) errors.push("Settings update failed");

  console.log("================================================================================");
  if (errors.length === 0) {
    console.log("🎉 ALL 8 FUNCTIONAL AREAS RESPONDED WITH 200/201 SUCCESS CODES!");
  } else {
    console.log("❌ Detected errors in functional areas:", errors);
  }
  console.log("================================================================================");
}

run().catch((e) => {
  console.error("Execution failed:", e);
  process.exit(1);
});
