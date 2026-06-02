async function testSuggest() {
  const payload = {
    mode: "call_copilot",
    latestUtterance: "I want to buy 20 chairs but I only have $2.",
    recentTranscript: [
      { speaker: "customer", text: "I want to buy 20 chairs but I only have $2.", timestampISO: new Date().toISOString() }
    ],
    screenContext: [
      { label: "Inventory: Blue Chair", summary: "2 available in aisle 4" }
    ],
    salesContext: {
      companyName: "Ely Sales Agent",
      productName: "Ely Sales Agent",
      industry: "B2B software",
      prospectName: "Prospect",
      dealStage: "discovery",
      repGoal: "move the customer to a clear next step",
      targetCloseStep: "book a demo",
      knownObjections: [],
      notes: "Customer-only live call mode.",
      tone: "concise, warm, confident"
    }
  };

  try {
    console.log("Sending POST to http://localhost:8787/call/suggest ...");
    const res = await fetch('http://localhost:8787/call/suggest', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload)
    });
    console.log("Response status:", res.status);
    const json = await res.json();
    console.log("Response suggestion:", JSON.stringify(json, null, 2));
  } catch (err) {
    console.error("Fetch failed with error:", err);
  }
}

testSuggest();
