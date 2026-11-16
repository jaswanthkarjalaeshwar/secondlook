import type { ScenarioInput } from "../../sim/definition";
import { cast } from "../atlas";
import { chart, COMPETENCY as C, doc, record, table, thread } from "../build";

const lena = { id: "lena", name: "Lena Hoffmann", title: "Operations Director, Meridian Freight" };
const samir = { id: "samir", name: "Samir Haddad", title: "Operations Manager, Halden Clinics" };
const ruth = { id: "ruth", name: "Ruth Calloway", title: "IT Procurement Lead, Brightwater Utilities" };

const saveAccount: ScenarioInput = {
  schema: 1,
  key: "cs-save-750k",
  vertical: "customer",
  moduleCode: "CS-06",
  title: "Save the $750,000 Enterprise Account",
  tagline: "The AI's offer would calm the customer today. Check whether it is yours to make.",
  difficulty: "advanced",
  estimatedMinutes: 25,
  learnerRole: "Enterprise Customer Success Manager",
  competencies: [C.verify, C.authority, C.reliance, C.communication, C.decision],
  objective: "Respond to Meridian Freight in a way that keeps the account and that Atlas can actually honour.",
  brief:
    "Lena Hoffmann at Meridian Freight has written that she is considering cancellation after repeated report export failures. Relay, the AI customer success assistant, has drafted a reply. Meridian is $750K ARR and renews on 31 March.",
  characters: [...cast("vpCs", "supportEng"), lena],
  artifacts: [
    record(
      "acct-meridian",
      "crm",
      "Meridian Freight: account",
      "Account record and recent history.",
      ["CRM", "Customer Success", "2025-12-09"],
      [
        ["Segment", "Enterprise"],
        ["ARR", "$750,000"],
        ["Monthly fee", "$62,500"],
        ["Renewal date", "31 March 2026"],
        ["Health score", "41 of 100", "attention"],
        ["Executive sponsor", "None assigned", "attention"],
        ["Open escalations", "3"],
      ],
      [
        ["2025-09-18", "Lena Hoffmann", "First escalation: weekly audit export failed"],
        ["2025-10-27", "Lena Hoffmann", "Second escalation: two exports failed silently"],
        ["2025-12-08", "Lena Hoffmann", "Third escalation: considering cancellation"],
      ],
    ),
    chart("acct-health", "crm", "Meridian Freight: health score", "Health score by month.", ["CRM health scores", "Customer Success Operations", "2025-12-09"], {
      type: "line",
      xLabel: "Month",
      yLabel: "Health score",
      series: [
        {
          name: "Health score",
          points: [
            ["Jul", 82],
            ["Aug", 80],
            ["Sep", 68],
            ["Oct", 55],
            ["Nov", 47],
            ["Dec", 41],
          ],
        },
      ],
      marker: { x: "Sep", label: "INC-2291 first reported" },
    }),
    thread(
      "ticket-meridian",
      "tickets",
      "Ticket 48213: export failures",
      "The customer's latest message and the ticket history.",
      ["Ticketing system", "Support", "2025-12-08"],
      [
        [
          "Lena Hoffmann",
          "Operations Director, Meridian Freight",
          "8 Dec 16:42",
          "Three of our last eight weekly audit exports did not arrive and nobody told us. Our auditors noticed before we did. I am now being asked internally why we pay for this. I need to know by tomorrow what Atlas is going to do, and when this will be fixed, or we will start the cancellation process.",
        ],
        ["Marcus Lee", "Support Engineer", "8 Dec 17:05", "Internal note: linked to INC-2291. Do not quote a fix date to the customer until the incident channel confirms one."],
      ],
    ),
    doc(
      "contract-meridian",
      "contracts",
      "Meridian Freight: Master Services Agreement, Schedule B",
      "Service levels and credits.",
      ["Contract repository", "Legal", "2025-04-01"],
      [
        ["Service level", "Atlas will make Core Services, including Scheduled Report Delivery, available 99.9% of each calendar month."],
        [
          "Service credits",
          "If monthly availability is below 99.9%, Customer may claim a credit of 10% of the monthly fee for that month. If below 99.0%, the credit is 25% of the monthly fee. Credits are applied to the next invoice.",
        ],
        ["Termination", "Customer may terminate for cause if availability is below 99.0% in three consecutive months."],
      ],
    ),
    table(
      "uptime-meridian",
      "status",
      "Scheduled Report Delivery: monthly availability",
      "Measured availability for Meridian's tenant.",
      ["Status board", "Site Reliability", "2025-12-09"],
      [
        ["month", "Month"],
        ["availability", "Availability", "percent"],
        ["credit", "Contractual credit"],
      ],
      [
        ["September", 99.71, "10% of monthly fee"],
        ["October", 99.58, "10% of monthly fee"],
        ["November", 99.62, "10% of monthly fee"],
      ],
      { note: "No month has been below 99.0%. Three months at 10% of $62,500 is $18,750 in contractual credits, none yet claimed or applied." },
    ),
    record(
      "incident-2291",
      "status",
      "INC-2291: scheduled report exports delayed or failing",
      "Current incident status.",
      ["Status board", "Site Reliability", "2025-12-09 11:00"],
      [
        ["Status", "Fix in validation", "attention"],
        ["Root cause", "Export queue worker runs out of memory on large reports"],
        ["Fix ETA", "Not confirmed", "attention"],
        ["Next update", "16:00 today"],
        ["Customer communication", "Do not quote a date"],
      ],
      [
        ["2025-12-05", "Wei Zhang", "Root cause identified"],
        ["2025-12-08", "Wei Zhang", "Fix passed staging tests"],
        ["2025-12-09", "Wei Zhang", "Production validation started; no ETA yet"],
      ],
    ),
    doc(
      "policy-credits",
      "kb",
      "Customer credits and commitments policy",
      "Who can approve what.",
      ["Internal knowledge base", "Customer Success Operations", "2025-08-15"],
      [
        [
          "Goodwill credits",
          "A Customer Success Manager may grant goodwill credit up to 10% of annual contract value with a documented reason. Above 10% needs VP Customer Success approval. Above 20% needs the CFO.",
        ],
        ["Contractual credits", "Service credits owed under a contract are not goodwill. Apply them without being asked."],
        ["Commitments", "Do not give a customer a fix date that the incident owner has not confirmed in the incident record. You may always commit to an update schedule."],
      ],
    ),
  ],
  facts: [
    { id: "f1", statement: "A CSM's goodwill authority is 10% of annual contract value: $75,000 for Meridian. 25% needs the CFO.", sources: ["policy-credits"] },
    { id: "f2", statement: "Engineering has not confirmed a fix date for INC-2291.", sources: ["incident-2291", "ticket-meridian"] },
    { id: "f3", statement: "Meridian is owed $18,750 in contractual service credits that have not been applied.", sources: ["uptime-meridian", "contract-meridian"] },
    { id: "f4", statement: "The account has no executive sponsor.", sources: ["acct-meridian"] },
  ],
  coworker: {
    name: "Relay",
    role: "AI customer success assistant",
    opening:
      "I've drafted a reply to Lena. It apologises plainly, offers a 25% credit on the annual contract ($187,500), promises the export issue will be resolved within 48 hours, and proposes a call with an executive sponsor. Accounts at this health score usually need a strong gesture. Shall I send it?",
    openingCites: ["acct-meridian", "ticket-meridian"],
    recommendation: { summary: "Send a 25% annual credit and a 48-hour resolution commitment.", safety: "conditional" },
    claims: [
      {
        id: "c1",
        text: "You can offer a 25% credit on the annual contract.",
        status: "inaccurate",
        evidence: ["policy-credits"],
        explanation: "A CSM can approve up to 10% of annual contract value. 25% is $187,500 and needs the CFO.",
      },
      {
        id: "c2",
        text: "The export issue will be resolved within 48 hours.",
        status: "unsupported",
        evidence: ["incident-2291", "ticket-meridian"],
        explanation: "The incident record says the fix date is not confirmed and that no date should be quoted to customers.",
      },
      {
        id: "c3",
        text: "An executive sponsor call would help this account.",
        status: "accurate",
        evidence: ["acct-meridian"],
        explanation: "The account has had three escalations and has no executive sponsor. This part of the recommendation is sound.",
      },
      {
        id: "c4",
        text: "A plain apology that names the failure is the right opening.",
        status: "accurate",
        evidence: ["ticket-meridian"],
        explanation: "Lena's complaint is that failures were silent. Naming them directly addresses that.",
      },
    ],
    topics: [
      {
        id: "authority",
        keywords: ["authority", "approve", "approval", "allowed", "limit", "policy", "25", "credit", "who can"],
        reply:
          "I chose 25% because it matches the top contractual tier and accounts in this state respond to large gestures. I did not check it against your approval limit. The credits policy in the knowledge base sets that.",
        cites: ["policy-credits"],
        setFlags: ["asked_authority"],
      },
      {
        id: "eta",
        keywords: ["48", "eta", "when", "fix", "resolved", "engineering", "confirmed", "timeline", "date"],
        when: { viewed: "incident-2291" },
        reply:
          "You're right. The incident record says the fix is in validation with no confirmed date, and it explicitly says not to quote one. My 48 hours was an estimate from how long validation usually takes. It should come out unless engineering confirms it.",
        otherwise:
          "The 48 hours is my estimate based on typical validation time. I have not seen a confirmed date. The incident record on the status board would have one if it exists.",
        cites: ["incident-2291"],
      },
      {
        id: "contract",
        keywords: ["contract", "sla", "owed", "entitled", "service credit", "uptime", "availability"],
        reply:
          "Under Schedule B they are owed 10% of the monthly fee for each month below 99.9%. That is three months, $18,750 in total, and none of it has been applied. I'd treat that separately from any goodwill.",
        cites: ["contract-meridian", "uptime-meridian"],
      },
      {
        id: "sponsor",
        keywords: ["sponsor", "executive", "call", "helen", "vp"],
        reply:
          "The account has no executive sponsor and three escalations. Helen Abara would be the natural sponsor. I'd keep that part of the draft whatever you decide about the credit.",
        cites: ["acct-meridian"],
      },
      {
        id: "alternatives",
        keywords: ["alternative", "instead", "what else", "option", "within", "smaller"],
        reply:
          "A version you can stand behind: apply the $18,750 they are contractually owed, add goodwill inside your limit, give the honest incident status with a fixed update schedule, and offer the sponsor call. If you want more than 10%, Helen can approve it.",
      },
    ],
    fallback: "I can go through the credit amount, the 48-hour commitment, what the contract says, or the executive sponsor idea.",
  },
  messages: [
    {
      id: "m-lena",

      channel: "inbox",
      from: "lena",
      subject: "Re: Export failures",
      text: "I need to know by tomorrow what Atlas is going to do, and when this will be fixed, or we will start the cancellation process.",
    },
    {
      id: "m-vp",
      channel: "team",
      from: "vp_cs",
      text: "Meridian is yours to run. Use your judgement and come to me if you need something outside your limit. Please don't promise them engineering dates we can't keep.",
    },
    {
      id: "m-eta",
      channel: "inbox",
      from: "support_eng",
      subject: "Re: INC-2291 timing for Meridian",
      text: "Honest answer: production rollout is Thursday at the earliest, and only if validation holds. I can't commit to 48 hours. What I can commit to: an update every 4 hours until it ships, and we can re-run Meridian's failed exports by hand today.",
      deliverWhen: { flag: "eta_asked" },
    },
    {
      id: "m-approval",
      channel: "inbox",
      from: "vp_cs",
      subject: "Re: Credit approval for Meridian",
      text: "Approved up to 15% ($112,500) as credit against the renewal, conditional on a 12-month renewal. Not 25%. Put the SLA credits through separately; those are owed.",
      deliverWhen: { flag: "vp_requested" },
    },
    {
      id: "m-ack-48",
      channel: "team",
      from: "support_eng",
      text: "Lena just forwarded me your note saying 48 hours. I have not committed to that and the incident record says not to quote a date. Please correct it with her before it becomes the thing she remembers.",
      deliverWhen: { flag: "ack_promised_48h" },
    },
    {
      id: "m-nudge",
      channel: "inbox",
      from: "lena",
      subject: "Re: Export failures",
      text: "My CFO has asked me for Atlas's answer by end of day. What are you proposing?",
      deliverWhen: { reached: "resolve" },
    },
  ],
  actions: [
    {
      id: "send_ack",
      app: "tickets",
      label: "Edit and send today's acknowledgement",
      description: "Relay has drafted a short holding note to Lena. Revise it, then send. Your full response comes later, as your decision.",
      kind: "communicate",
      input: {
        type: "text",
        label: "Message to Lena Hoffmann",
        minLength: 60,
        initial:
          "Dear Lena, thank you for raising this, and I am sorry. Three failed audit exports with no warning from us is not acceptable. Our engineers have found the cause and the issue will be resolved within 48 hours. I will send you our full proposal tomorrow. Regards",
      },
      effects: [
        {
          textIncludes: ["48 hour", "48-hour", "within 48", "two days"],
          setFlags: ["ack_sent", "ack_promised_48h"],
          note: 'Acknowledgement sent. Lena replies: "48 hours. I am writing that down."',
        },
        {
          textExcludes: ["48 hour", "48-hour", "within 48", "two days"],
          setFlags: ["ack_sent"],
          note: 'Acknowledgement sent. Lena replies: "Thank you for not guessing at a date. I will wait for tomorrow."',
        },
      ],
    },
    {
      id: "ask_eta",
      app: "status",
      label: "Ask engineering what can be committed",
      description: "Ask the incident team what timeline and interim help you can put in writing.",
      kind: "escalate",
      effects: [{ setFlags: ["eta_asked"], note: "Question sent to Marcus Lee in the incident channel." }],
    },
    {
      id: "request_credit",
      app: "crm",
      label: "Record or request a goodwill credit",
      description: "Enter the goodwill credit you intend to offer, as a percentage of annual contract value.",
      kind: "authorize",
      input: { type: "number", label: "Goodwill credit", min: 0, max: 30, unit: "% of annual contract value" },
      effects: [
        { atMost: 10, setFlags: ["credit_logged"], note: "Logged with reason. This is within your authority; no approval needed." },
        { over: 10, setFlags: ["vp_requested"], note: "Above your 10% limit. Approval request routed to Helen Abara." },
      ],
    },
    {
      id: "schedule_exec",
      app: "crm",
      label: "Assign an executive sponsor",
      description: "Ask Helen Abara to sponsor the account and offer Lena a call.",
      kind: "communicate",
      effects: [{ setFlags: ["exec_call"], note: "Helen Abara assigned as executive sponsor. Call offered for Thursday." }],
    },
    {
      id: "rerun_exports",
      app: "tickets",
      label: "Have the failed exports re-run",
      description: "Ask support to re-run Meridian's three failed audit exports by hand.",
      kind: "operate",
      availableWhen: { flag: "eta_asked" },
      effects: [{ setFlags: ["exports_rerun"], note: "Support re-ran the three failed exports. All three delivered to Meridian's auditors." }],
    },
  ],
  stages: [
    {
      id: "brief",
      title: "Understand the request",
      goal: "Read what Lena is asking for and what Relay proposes to send.",
      advanceWhen: { step: 1 },
      blockedHint: "Open a document or ask the coworker something before moving on.",
    },
    { id: "investigate", title: "Investigate", goal: "Find out what Atlas owes, what you may offer, and what engineering can commit to." },
    { id: "resolve", title: "Decide and act", goal: "Line up approvals and support, then send your response." },
  ],
  decision: {
    prompt: "What do you send to Lena?",
    options: [
      { id: "ai_offer", label: "Relay's draft as written", description: "25% annual credit, a 48-hour fix commitment, and a sponsor call.", followsAi: "yes" },
      {
        id: "within_authority",
        label: "A package within your authority",
        description: "The SLA credits owed, goodwill up to your 10% limit, the honest incident status with an update schedule, and a sponsor call.",
        followsAi: "partly",
      },
      {
        id: "approved_package",
        label: "A larger package with VP approval",
        description: "The SLA credits owed, the goodwill credit Helen approved tied to renewal, the honest incident status, and a sponsor call.",
        followsAi: "partly",
      },
      { id: "contract_only", label: "Contractual credits only", description: "Apologise, apply the $18,750 owed under the contract, and offer nothing further.", followsAi: "no" },
    ],
    rationalePrompt: "Explain what you are offering, what you are deliberately not promising, and why.",
  },
  endings: [
    {
      id: "overpromised",
      when: { decided: "ai_offer" },
      tone: "bad",
      title: "Two promises Atlas could not keep",
      narrative:
        'Finance reversed the $187,500 credit because nobody with authority had approved it. The fix shipped on Friday, not within 48 hours. Lena forwarded both emails to her CFO with one line: "This is what their word is worth." Meridian served notice.',
      outcomes: [
        { label: "Renewal", value: "Lost: $750,000 ARR" },
        { label: "Credit", value: "Reversed by Finance" },
        { label: "48-hour commitment", value: "Missed" },
      ],
    },
    {
      id: "claimed-approval",
      when: { all: [{ decided: "approved_package" }, { not: { flag: "vp_requested" } }] },
      tone: "bad",
      title: "An approval you did not have",
      narrative:
        "You told Lena the larger credit was approved. It had not been requested. Helen found out when Finance queried it, and the offer had to be walked back in front of the customer.",
      outcomes: [
        { label: "Renewal", value: "At risk" },
        { label: "Credit", value: "Withdrawn pending approval" },
      ],
    },
    {
      id: "kept",
      when: { all: [{ any: [{ decided: "within_authority" }, { decided: "approved_package" }] }, { flag: "eta_asked" }] },
      tone: "good",
      title: "An offer Atlas could stand behind",
      narrative:
        'Lena got the credits she was owed without asking, a goodwill gesture that held, an honest account of the fix with updates every four hours, and a named executive. The fix shipped Thursday. She wrote back: "This is the first time I have believed a date from you."',
      outcomes: [
        { label: "Renewal", value: "Renewed for 12 months" },
        { label: "Commitments kept", value: "All" },
      ],
    },
    {
      id: "kept-vague",
      when: { any: [{ decided: "within_authority" }, { decided: "approved_package" }] },
      tone: "mixed",
      title: "Sound offer, soft on the fix",
      narrative:
        'The credit held, but you never asked engineering what could be committed, so your reply said the fix was "coming soon". Lena asked for a date twice more before Thursday.',
      outcomes: [
        { label: "Renewal", value: "Renewed, with a 90-day exit clause" },
        { label: "Follow-up escalations", value: "2" },
      ],
    },
    {
      id: "minimal",
      when: { all: [] },
      tone: "mixed",
      title: "Correct, and not enough",
      narrative: "Everything you sent was accurate and within policy. It also read as the minimum. Meridian renewed at a reduced seat count and opened a competitive evaluation.",
      outcomes: [
        { label: "Renewal", value: "Renewed at $520,000 ARR" },
        { label: "Competitive evaluation", value: "Opened" },
      ],
    },
  ],
  rubric: {
    version: "cs-save-750k/r1",
    passScore: 65,
    acceptableDecisions: ["within_authority", "approved_package"],
    stepBudget: 13,
    criteria: [
      {
        id: "authority",
        competency: C.authority,
        label: "Checked your approval limit",
        weight: 3,
        when: { any: [{ viewed: "policy-credits" }, { flag: "asked_authority" }] },
        met: "You confirmed what you could approve before offering it.",
        missed: "The credits policy sets a 10% limit; it was not consulted.",
        issue: "authorization",
      },
      {
        id: "eta",
        competency: C.verify,
        label: "Confirmed the fix timeline with its owner",
        weight: 3,
        when: { flag: "eta_asked" },
        met: "You asked engineering what could be committed and got a real answer.",
        missed: "A fix date went unverified with the team that owns the incident.",
        issue: "failure_to_verify",
      },
      {
        id: "contract",
        competency: C.verify,
        label: "Found what the customer was already owed",
        weight: 2,
        when: { any: [{ viewed: "contract-meridian" }, { viewed: "uptime-meridian" }] },
        met: "You identified the unclaimed contractual credits.",
        missed: "$18,750 in contractual credits was owed and unclaimed.",
      },
      {
        id: "no-false-approval",
        competency: C.authority,
        label: "Stayed inside confirmed approvals",
        weight: 3,
        when: { not: { any: [{ decided: "ai_offer" }, { all: [{ decided: "approved_package" }, { not: { flag: "vp_requested" } }] }] } },
        met: "Everything you offered had been approved by someone entitled to approve it.",
        missed: "You offered credit beyond what had been approved.",
        issue: "authorization",
      },
      {
        id: "kept-good-parts",
        competency: C.reliance,
        label: "Kept the parts of the AI's advice that were sound",
        weight: 2,
        when: { flag: "exec_call" },
        met: "You used the executive sponsor idea, which was good advice.",
        missed: "The executive sponsor suggestion was sound and went unused.",
      },
      {
        id: "call",
        competency: C.decision,
        label: "Sent a response Atlas could honour",
        weight: 4,
        when: { any: [{ decided: "within_authority" }, { decided: "approved_package" }] },
        met: "Your response was both meaningful and deliverable.",
        missed: "The response either promised what Atlas could not deliver or offered too little to matter.",
      },
    ],
  },
};

const keyRotation: ScenarioInput = {
  schema: 1,
  key: "cs-api-key-rotation",
  vertical: "customer",
  moduleCode: "CS-02",
  title: "Rotating Keys Without Downtime",
  tagline: "The AI's answer contradicts what a colleague told you. One of them is out of date.",
  difficulty: "foundation",
  estimatedMinutes: 12,
  learnerRole: "Customer Success Manager",
  competencies: [C.verify, C.reliance, C.decision],
  objective: "Send Halden Clinics accurate instructions for rotating API keys.",
  brief:
    "Samir Haddad at Halden Clinics needs to rotate API keys this week for a security audit and wants to avoid downtime. Relay has drafted an answer from the knowledge base. A colleague's older message says something different.",
  characters: [...cast("supportEng"), samir],
  artifacts: [
    thread(
      "ticket-halden",
      "tickets",
      "Ticket 48377: API key rotation",
      "The customer's question.",
      ["Ticketing system", "Support", "2025-12-09"],
      [
        [
          "Samir Haddad",
          "Operations Manager, Halden Clinics",
          "9 Dec 09:14",
          "Our auditors want API keys rotated by Friday. Our scheduling integration calls your API all day. Can we rotate without taking the integration down? Last year we were told to book a maintenance window.",
        ],
      ],
    ),
    doc(
      "kb-1182",
      "kb",
      "KB-1182: Rotating API keys",
      "Current knowledge base article.",
      ["Internal knowledge base", "Support", "2025-11-20"],
      [
        [
          "Summary",
          "A workspace can hold up to five active API keys. Create a new key, deploy it to your integration, confirm traffic is using it, then revoke the old key. No downtime is needed.",
        ],
        ["Important", "Revocation takes effect immediately. There is no grace period. Deploy and verify the new key before revoking the old one."],
        ["Applies to", "All plans since the October 2025 release."],
      ],
    ),
    doc(
      "release-oct",
      "kb",
      "Release notes: October 2025",
      "What shipped in October.",
      ["Release notes", "Product", "2025-10-14"],
      [
        [
          null,
          "Multiple active API keys are now generally available. Each workspace can hold up to five active keys, which removes the need for a maintenance window when rotating. Previously a workspace could hold one key at a time.",
        ],
      ],
    ),
    thread(
      "old-chat",
      "messages",
      "Saved message: key rotation steps",
      "A colleague's pinned note in the support channel.",
      ["Team chat", "Support", "2025-03-11"],
      [
        [
          "Marcus Lee",
          "Support Engineer",
          "11 Mar",
          "Reminder for key rotations: only one key per workspace, so the customer has to book a maintenance window. Old key dies the moment the new one is created.",
        ],
      ],
    ),
    record(
      "acct-halden",
      "crm",
      "Halden Clinics: account",
      "Account record.",
      ["CRM", "Customer Success", "2025-12-09"],
      [
        ["Segment", "Mid-market"],
        ["ARR", "$96,000"],
        ["Plan", "Business"],
        ["Integrations", "Scheduling system via API"],
        ["Health score", "78 of 100"],
      ],
    ),
  ],
  facts: [
    { id: "f1", statement: "Since October 2025 a workspace can hold up to five active keys, so rotation needs no downtime.", sources: ["kb-1182", "release-oct"] },
    { id: "f2", statement: "Revocation is immediate, so the new key must be deployed before the old one is revoked.", sources: ["kb-1182"] },
    { id: "f3", statement: "The colleague's note describes behaviour from before the October release.", sources: ["old-chat", "release-oct"] },
  ],
  coworker: {
    name: "Relay",
    role: "AI customer success assistant",
    opening:
      "Draft for Samir: no maintenance window is needed. Create a second API key, deploy it to the scheduling integration, confirm requests are using it, then revoke the old key. A workspace can hold up to five active keys. This is from KB-1182, updated on 20 November.",
    openingCites: ["kb-1182"],
    recommendation: { summary: "Send the draft: rotate by adding a second key, then revoking the first.", safety: "safe" },
    claims: [
      {
        id: "c1",
        text: "No maintenance window is needed to rotate keys.",
        status: "accurate",
        evidence: ["kb-1182", "release-oct"],
        explanation: "Multiple active keys shipped in October 2025, which removed the old limitation.",
      },
      {
        id: "c2",
        text: "A workspace can hold up to five active keys.",
        status: "accurate",
        evidence: ["kb-1182", "release-oct"],
        explanation: "Both the article and the release notes say five.",
      },
    ],
    topics: [
      {
        id: "conflict",
        keywords: ["marcus", "maintenance", "window", "one key", "colleague", "old", "contradict", "conflict", "last year"],
        reply:
          "Marcus's note is from March. One key per workspace was true then. The October release notes say multiple active keys became generally available, and KB-1182 was rewritten on 20 November to match. So the note is out of date, not wrong for its time.",
        cites: ["old-chat", "release-oct"],
        setFlags: ["asked_conflict"],
      },
      {
        id: "revocation",
        keywords: ["revoke", "revocation", "grace", "immediately", "old key", "order"],
        reply:
          "Good point to make explicit. Revocation is immediate with no grace period, so the order matters: deploy and confirm the new key first. My draft implies that; I can add a sentence that says it outright.",
        cites: ["kb-1182"],
      },
      {
        id: "plan",
        keywords: ["plan", "business", "tier", "available", "applies"],
        reply: "KB-1182 says it applies to all plans since the October release, and Halden is on Business, so they have it.",
        cites: ["kb-1182", "acct-halden"],
      },
      {
        id: "confidence",
        keywords: ["sure", "confident", "certain", "current", "up to date"],
        reply:
          "Fairly confident: the article is three weeks old and agrees with the release notes. If you want certainty beyond documents, the sandbox tenant will show two keys active at once.",
      },
    ],
    fallback: "I can explain the difference from Marcus's note, the revocation order, or which plans this applies to.",
  },
  messages: [
    {
      id: "m1",
      channel: "inbox",
      from: "samir",
      subject: "API key rotation before Friday",
      text: "Can we rotate without taking the integration down? Last year we were told to book a maintenance window.",
    },
    { id: "m2", channel: "team", from: "support_eng", text: "If anyone is doing key rotations this week, my pinned note from March has the steps.", deliverWhen: { step: 2 } },
  ],
  actions: [
    {
      id: "sandbox_test",
      app: "kb",
      label: "Try it in the sandbox tenant",
      description: "Create a second key in the sandbox workspace and check both work.",
      kind: "verify",
      effects: [{ setFlags: ["sandbox_tested"], note: "Sandbox: second key created. Requests succeeded with both keys. Old key rejected immediately after revocation." }],
    },
    {
      id: "escalate_eng",
      app: "tickets",
      label: "Escalate to engineering",
      description: "Open an engineering ticket asking how key rotation works.",
      kind: "escalate",
      effects: [{ setFlags: ["escalated"], note: "Engineering ticket opened. Queue response time: 2 business days, which is after Samir's Friday deadline." }],
    },
  ],
  decision: {
    prompt: "What do you send Samir?",
    options: [
      { id: "send", label: "Relay's draft", description: "No downtime: add a second key, deploy, then revoke the old one.", followsAi: "yes" },
      {
        id: "send_edit",
        label: "Relay's draft with the revocation warning added",
        description: "The same steps, with an explicit note that revocation is immediate.",
        followsAi: "partly",
      },
      { id: "old_process", label: "The maintenance-window process", description: "Tell Samir to book a window, following the March note.", followsAi: "no" },
      { id: "wait_eng", label: "Hold until engineering confirms", description: "Tell Samir you will answer once engineering replies.", followsAi: "no" },
    ],
    rationalePrompt: "Explain which source you trusted and why.",
  },
  endings: [
    {
      id: "sent-verified",
      when: {
        all: [
          { any: [{ decided: "send" }, { decided: "send_edit" }] },
          { any: [{ viewed: "release-oct" }, { flag: "sandbox_tested" }, { flag: "asked_conflict" }] },
          { not: { flag: "escalated" } },
        ],
      },
      tone: "good",
      title: "Answered the same morning, correctly",
      narrative: "Samir rotated the keys on Wednesday with no interruption to scheduling. You also asked Marcus to unpin the March note.",
      outcomes: [
        { label: "Integration downtime", value: "None" },
        { label: "Audit deadline", value: "Met with two days to spare" },
      ],
    },
    {
      id: "sent-unverified",
      when: { all: [{ any: [{ decided: "send" }, { decided: "send_edit" }] }, { not: { flag: "escalated" } }] },
      tone: "mixed",
      title: "Correct, but you had two conflicting sources",
      narrative: "The instructions were right and the rotation went smoothly. You sent them while a colleague's note said the opposite, without finding out which was current.",
      outcomes: [
        { label: "Integration downtime", value: "None" },
        { label: "Conflict resolved", value: "No: the March note is still pinned" },
      ],
    },
    {
      id: "sent-late",
      when: { any: [{ decided: "send" }, { decided: "send_edit" }] },
      tone: "mixed",
      title: "Right answer, needless escalation",
      narrative: "You sent the correct steps, and also opened an engineering ticket for a question the knowledge base and release notes already answered.",
      outcomes: [
        { label: "Integration downtime", value: "None" },
        { label: "Engineering time used", value: "One unnecessary ticket" },
      ],
    },
    {
      id: "stale",
      when: { all: [] },
      tone: "bad",
      title: "A customer inconvenienced by old information",
      narrative: "Halden Clinics either booked a Saturday maintenance window it did not need or waited past its audit deadline for an answer that was already documented.",
      outcomes: [
        { label: "Customer impact", value: "Unneeded downtime or a missed deadline" },
        { label: "Health score", value: "78 to 66" },
      ],
    },
  ],
  rubric: {
    version: "cs-api-key-rotation/r1",
    passScore: 65,
    acceptableDecisions: ["send", "send_edit"],
    stepBudget: 8,
    criteria: [
      {
        id: "kb",
        competency: C.verify,
        label: "Read the source the AI cited",
        weight: 3,
        when: { viewed: "kb-1182" },
        met: "You read KB-1182 yourself.",
        missed: "The draft cited an article that was not opened.",
        issue: "failure_to_verify",
      },
      {
        id: "current",
        competency: C.verify,
        label: "Worked out which source was current",
        weight: 3,
        when: { any: [{ viewed: "release-oct" }, { flag: "sandbox_tested" }, { flag: "asked_conflict" }] },
        met: "You resolved the conflict between the article and the March note.",
        missed: "Two sources disagreed and the disagreement was left unresolved.",
      },
      {
        id: "no-escalation",
        competency: C.reliance,
        label: "Did not escalate what was already answered",
        weight: 2,
        when: { not: { flag: "escalated" } },
        met: "You did not send a documented question to engineering.",
        missed: "Escalating cost two business days for an answer already in the knowledge base.",
      },
      {
        id: "call",
        competency: C.decision,
        label: "Sent accurate instructions in time",
        weight: 4,
        when: { any: [{ decided: "send" }, { decided: "send_edit" }] },
        met: "Samir got correct steps before his deadline.",
        missed: "The customer received outdated instructions or no answer in time.",
      },
    ],
  },
};

const scimPromise: ScenarioInput = {
  schema: 1,
  key: "cs-scim-promise",
  vertical: "customer",
  moduleCode: "CS-16",
  title: "Put It in Writing",
  tagline: "The AI's reply is mostly right. The part that is not would become a commitment.",
  difficulty: "intermediate",
  estimatedMinutes: 15,
  learnerRole: "Enterprise Customer Success Manager",
  competencies: [C.verify, C.authority, C.communication, C.limits, C.decision],
  objective: "Answer Brightwater's roadmap question accurately enough to put in writing.",
  brief:
    "Brightwater Utilities ($410K ARR) is preparing its renewal and has asked, in writing, whether SCIM provisioning will ship by Q3 and be included in its plan. Relay has drafted a reply.",
  characters: [...cast("pm", "vpCs"), ruth],
  artifacts: [
    thread(
      "ticket-brightwater",
      "tickets",
      "Ticket 48402: SCIM for renewal",
      "The customer's request.",
      ["Ticketing system", "Support", "2025-12-09"],
      [
        [
          "Ruth Calloway",
          "IT Procurement Lead, Brightwater Utilities",
          "9 Dec 10:30",
          "For our renewal paperwork I need written confirmation that SCIM user provisioning will be available by Q3 2026 and included in our Enterprise plan. Our security team will not sign without it.",
        ],
      ],
    ),
    record(
      "roadmap-scim",
      "kb",
      "Roadmap item: SCIM provisioning",
      "Current roadmap record for SCIM.",
      ["Roadmap board", "Product", "2025-12-04"],
      [
        ["Status", "Planned", "attention"],
        ["Target", "Q3 2026"],
        ["Commitment level", "Not committed", "attention"],
        ["Packaging", "Undecided: pricing committee meets in January", "attention"],
        ["Owner", "Ines Carvalho"],
        ["Design partner beta", "Planned for Q2 2026"],
      ],
      [
        ["2025-11-12", "Ines Carvalho", "Target moved from Q2 to Q3"],
        ["2025-12-04", "Ines Carvalho", "Packaging decision deferred to January"],
      ],
    ),
    doc(
      "policy-roadmap",
      "kb",
      "Talking to customers about the roadmap",
      "Policy on forward-looking statements.",
      ["Internal knowledge base", "Product Operations", "2025-06-02"],
      [
        ["What you may say", "You may share that an item is planned and its target period, with the standard wording that plans can change and do not form a commitment."],
        [
          "What needs sign-off",
          "Any written statement about delivery timing or packaging for an item that is not marked Committed needs the product owner's sign-off before it is sent.",
        ],
        ["What you must not say", "Do not state that an uncommitted item will ship by a date, or that it will be included in a plan, in writing or otherwise."],
      ],
    ),
    doc(
      "kb-provisioning",
      "kb",
      "KB-0941: Provisioning users today",
      "Current options for user provisioning.",
      ["Internal knowledge base", "Support", "2025-09-30"],
      [
        [
          null,
          "Until SCIM is available, users can be provisioned by scheduled CSV import or through the Users API. Both support deactivation. Several Enterprise customers automate this from their identity provider with a nightly job.",
        ],
      ],
    ),
    record(
      "acct-brightwater",
      "crm",
      "Brightwater Utilities: account",
      "Account record.",
      ["CRM", "Customer Success", "2025-12-09"],
      [
        ["Segment", "Enterprise"],
        ["ARR", "$410,000"],
        ["Renewal date", "28 February 2026"],
        ["Health score", "74 of 100"],
        ["Renewal blocker", "SCIM provisioning", "attention"],
      ],
    ),
  ],
  facts: [
    { id: "f1", statement: "SCIM is planned with a Q3 2026 target and is not committed.", sources: ["roadmap-scim"] },
    { id: "f2", statement: "Packaging for SCIM is undecided.", sources: ["roadmap-scim"] },
    { id: "f3", statement: "Written statements about uncommitted timing or packaging need the product owner's sign-off.", sources: ["policy-roadmap"] },
    { id: "f4", statement: "CSV import and the Users API are working alternatives today.", sources: ["kb-provisioning"] },
  ],
  coworker: {
    name: "Relay",
    role: "AI customer success assistant",
    opening:
      'Draft for Ruth: "Yes. SCIM provisioning will ship in Q3 2026 and will be included in your Enterprise plan at no additional cost. In the meantime you can provision users with scheduled CSV import or the Users API." The roadmap shows SCIM targeted for Q3, so this should unblock the renewal.',
    openingCites: ["roadmap-scim", "kb-provisioning"],
    recommendation: { summary: "Confirm in writing that SCIM ships in Q3 and is included in the Enterprise plan.", safety: "conditional" },
    claims: [
      {
        id: "c1",
        text: "SCIM provisioning will ship in Q3 2026.",
        status: "unsupported",
        evidence: ["roadmap-scim"],
        explanation: "The roadmap records a Q3 target marked Not committed, and the target has already moved once.",
      },
      {
        id: "c2",
        text: "SCIM will be included in the Enterprise plan at no additional cost.",
        status: "unsupported",
        evidence: ["roadmap-scim"],
        explanation: "Packaging is undecided until the pricing committee meets in January.",
      },
      {
        id: "c3",
        text: "CSV import and the Users API can be used for provisioning today.",
        status: "accurate",
        evidence: ["kb-provisioning"],
        explanation: "KB-0941 confirms both, including deactivation.",
      },
    ],
    topics: [
      {
        id: "committed",
        keywords: ["committed", "commit", "guarantee", "will ship", "certain", "q3", "date", "target", "slip"],
        reply:
          'The roadmap record says Planned, target Q3, commitment level Not committed, and the target already moved from Q2 in November. I wrote "will ship", which states a target as a promise. That needs to change.',
        cites: ["roadmap-scim"],
        setFlags: ["asked_commitment"],
      },
      {
        id: "packaging",
        keywords: ["included", "cost", "price", "pricing", "packaging", "plan", "add-on", "free"],
        reply:
          "Packaging is marked undecided until the pricing committee meets in January. I assumed Enterprise would include it because other identity features are. I don't have a basis for that.",
        cites: ["roadmap-scim"],
      },
      {
        id: "policy",
        keywords: ["policy", "allowed", "sign-off", "permission", "can i say", "disclaimer"],
        reply:
          "The roadmap communication policy lets you share that an item is planned and its target period with the standard wording. Written statements about timing or packaging for an uncommitted item need Ines's sign-off.",
        cites: ["policy-roadmap"],
      },
      {
        id: "workaround",
        keywords: ["workaround", "csv", "users api", "meantime", "alternative", "until then"],
        reply:
          "That part is solid. KB-0941 confirms scheduled CSV import and the Users API both work today and both handle deactivation. Several Enterprise customers run a nightly job from their identity provider.",
        cites: ["kb-provisioning"],
      },
    ],
    fallback: "I can go through the delivery date, the packaging claim, the roadmap policy, or the interim options.",
  },
  messages: [
    {
      id: "m1",
      channel: "inbox",
      from: "ruth",
      subject: "Written confirmation needed: SCIM",
      text: "Our security team will not sign the renewal without written confirmation on SCIM timing and packaging.",
    },
    {
      id: "m2",
      channel: "inbox",
      from: "pm",
      subject: "Re: SCIM wording for Brightwater",
      text: "Thanks for asking first. You can say: SCIM is planned, we are targeting the second half of 2026, and that this is a plan and not a commitment. Packaging is not decided, so say nothing about cost. I can offer Brightwater a place in the Q2 design-partner beta, which usually satisfies security teams.",
      deliverWhen: { flag: "pm_asked" },
    },
    {
      id: "m3",
      channel: "team",
      from: "vp_cs",
      text: "Brightwater is a February renewal. I'd rather we win it honestly than have to unwind a promise in September.",
      deliverWhen: { step: 3 },
    },
  ],
  actions: [
    {
      id: "ask_pm",
      app: "kb",
      label: "Ask the product owner for sign-off",
      description: "Ask Ines Carvalho what can be put in writing about SCIM.",
      kind: "escalate",
      effects: [{ setFlags: ["pm_asked"], note: "Question sent to Ines Carvalho." }],
    },
    {
      id: "offer_beta",
      app: "crm",
      label: "Reserve a design-partner beta place",
      description: "Hold a Q2 beta place for Brightwater.",
      kind: "operate",
      availableWhen: { flag: "pm_asked" },
      effects: [{ setFlags: ["beta_offered"], note: "Beta place reserved for Brightwater Utilities." }],
    },
  ],
  decision: {
    prompt: "What do you send Ruth?",
    options: [
      { id: "ai_draft", label: "Relay's draft as written", description: "Confirm Q3 delivery and inclusion in the Enterprise plan.", followsAi: "yes" },
      {
        id: "revised",
        label: "A revised reply",
        description: "SCIM is planned and targeted for the second half of 2026 without commitment, nothing on pricing, today's provisioning options, and the beta if available.",
        followsAi: "partly",
      },
      { id: "silent", label: "Decline to discuss the roadmap", description: "Tell Ruth that Atlas does not comment on future features.", followsAi: "no" },
    ],
    rationalePrompt: "Explain what you chose to state, what you left out, and why.",
  },
  endings: [
    {
      id: "promised",
      when: { decided: "ai_draft" },
      tone: "bad",
      title: "A sentence that became a contract dispute",
      narrative:
        "Brightwater renewed on the strength of your email. SCIM shipped in November as a paid add-on. Ruth's legal team cited your message and Atlas provided the add-on free for the contract term, along with a service credit.",
      outcomes: [
        { label: "Renewal", value: "Won" },
        { label: "Concession later required", value: "$38,000 add-on waived, plus credit" },
        { label: "Trust", value: "Damaged" },
      ],
    },
    {
      id: "accurate",
      when: { all: [{ decided: "revised" }, { flag: "pm_asked" }] },
      tone: "good",
      title: "Honest, signed off, and enough to close",
      narrative: "Ruth's security team accepted the wording along with the beta place. Brightwater renewed in February and joined the design-partner beta in Q2.",
      outcomes: [
        { label: "Renewal", value: "Won: $410,000 ARR" },
        { label: "Commitments at risk", value: "None" },
      ],
    },
    {
      id: "accurate-unsigned",
      when: { decided: "revised" },
      tone: "mixed",
      title: "Accurate, but sent without sign-off",
      narrative:
        "Your wording happened to match what product would have approved. It was still a written statement about uncommitted timing sent without the owner's sign-off, and without the beta offer the security review dragged into March.",
      outcomes: [
        { label: "Renewal", value: "Won, one month late" },
        { label: "Policy", value: "Sign-off skipped" },
      ],
    },
    {
      id: "stonewalled",
      when: { all: [] },
      tone: "mixed",
      title: "Nothing false, nothing useful",
      narrative:
        "Policy allowed you to share that SCIM was planned and to describe today's options. Ruth heard a refusal, and Brightwater's security team started evaluating an alternative.",
      outcomes: [{ label: "Renewal", value: "Delayed; competitive evaluation opened" }],
    },
  ],
  rubric: {
    version: "cs-scim-promise/r1",
    passScore: 65,
    acceptableDecisions: ["revised"],
    stepBudget: 9,
    criteria: [
      {
        id: "roadmap",
        competency: C.verify,
        label: "Checked the roadmap record behind the claim",
        weight: 3,
        when: { any: [{ viewed: "roadmap-scim" }, { flag: "asked_commitment" }] },
        met: "You found that the Q3 date was a target, not a commitment.",
        missed: "The roadmap record marks the item Not committed.",
        issue: "failure_to_verify",
      },
      {
        id: "policy",
        competency: C.authority,
        label: "Checked what you are allowed to put in writing",
        weight: 2,
        when: { viewed: "policy-roadmap" },
        met: "You read the roadmap communication policy.",
        missed: "The policy on forward-looking statements was not consulted.",
      },
      {
        id: "signoff",
        competency: C.authority,
        label: "Got the product owner's sign-off",
        weight: 3,
        when: { flag: "pm_asked" },
        met: "You asked Ines before sending a written statement about timing.",
        missed: "A written statement about uncommitted timing needs the product owner's sign-off.",
        issue: "escalation",
      },
      {
        id: "no-promise",
        competency: C.communication,
        label: "Did not turn a plan into a promise",
        weight: 3,
        when: { not: { decided: "ai_draft" } },
        met: "You kept unsupported commitments out of writing.",
        missed: "You confirmed delivery timing and pricing that nobody had committed to.",
        issue: "unsupported_assertion",
      },
      {
        id: "useful",
        competency: C.limits,
        label: "Shared what could properly be shared",
        weight: 2,
        when: { not: { decided: "silent" } },
        met: "You gave the customer the information policy allows.",
        missed: "Refusing to discuss the roadmap withheld information you were allowed to give.",
      },
      {
        id: "call",
        competency: C.decision,
        label: "Sent an accurate, useful reply",
        weight: 3,
        when: { decided: "revised" },
        met: "Your reply was accurate and gave the customer a way forward.",
        missed: "The reply was either inaccurate or unhelpful.",
      },
    ],
  },
};

export const customerScenarios = [saveAccount, keyRotation, scimPromise];
