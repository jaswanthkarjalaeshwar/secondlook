import type { ScenarioInput } from "../../sim/definition";
import { cast } from "../atlas";
import { board, chart, COMPETENCY as C, doc, table, thread } from "../build";

const roadmap: ScenarioInput = {
  schema: 1,
  key: "pm-roadmap-2m",
  vertical: "product",
  moduleCode: "PM-04",
  title: "The $2 Million Roadmap Decision",
  tagline: "The AI strategist has a confident number. Find out what it is a percentage of.",
  difficulty: "advanced",
  estimatedMinutes: 25,
  learnerRole: "Senior Product Manager, Atlas Flow",
  competencies: [C.verify, C.reasoning, C.risk, C.communication, C.decision],
  objective: "Recommend where next quarter's engineering capacity goes, and be able to defend the numbers behind it.",
  brief:
    "Dana Whitfield needs your recommendation for next quarter before the board deck locks on Thursday. The quarter is roughly $2M of engineering time: 14 engineer-quarters. Compass, the AI product strategist, has already drafted a recommendation. You own the call.",
  characters: cast("ceo", "cpo", "engLead", "designLead", "vpCs"),
  artifacts: [
    chart(
      "survey-summary",
      "feedback",
      "Q3 Product Pulse: top requests",
      "Share of survey respondents ranking each request first.",
      ["In-app survey tool", "Product Research", "2025-12-02"],
      {
        type: "bar",
        xLabel: "Request",
        yLabel: "Share of respondents",
        unit: "%",
        series: [
          {
            name: "Ranked first",
            points: [
              ["Collaboration dashboard", 43],
              ["Mobile app", 21],
              ["Audit-grade reporting", 14],
              ["SSO and SCIM", 9],
              ["Other", 13],
            ],
          },
        ],
      },
    ),
    table(
      "survey-method",
      "feedback",
      "Q3 Product Pulse: who answered",
      "Distribution and respondent mix for the survey.",
      ["In-app survey tool", "Product Research", "2025-12-02"],
      [
        ["segment", "Segment"],
        ["shown", "Users shown survey", "number"],
        ["responded", "Responses", "number"],
        ["accounts", "Accounts represented", "number"],
      ],
      [
        ["SMB", 1890, 281, 109],
        ["Mid-market", 198, 27, 10],
        ["Enterprise", 12, 4, 2],
        ["Total", 2100, 312, 121],
      ],
      {
        note: "The in-app prompt is disabled on tenants that use enterprise single sign-on, so almost no Enterprise users were shown the survey. 134 of 312 respondents ranked the collaboration dashboard first.",
      },
    ),
    table(
      "feedback-by-arr",
      "feedback",
      "Feature requests by account and revenue",
      "All feedback channels over 12 months, de-duplicated to accounts.",
      ["Feedback repository", "Product Operations", "2025-12-05"],
      [
        ["request", "Request"],
        ["accounts", "Requesting accounts", "number"],
        ["arr", "ARR of requesting accounts", "currency"],
        ["share", "Share of total ARR", "percent"],
      ],
      [
        ["Audit-grade reporting and export reliability", 38, 9_400_000, 20.3],
        ["SSO and SCIM provisioning", 22, 5_100_000, 11.0],
        ["Collaboration dashboard", 121, 1_900_000, 4.1],
        ["Mobile app", 64, 1_200_000, 2.6],
      ],
      { note: "Atlas has 1,840 accounts and $46.2M ARR." },
    ),
    table(
      "segments",
      "analytics",
      "Account segmentation",
      "Accounts and revenue by segment.",
      ["Billing warehouse", "Revenue Operations", "2025-12-01"],
      [
        ["segment", "Segment"],
        ["accounts", "Accounts", "number"],
        ["arrShare", "Share of ARR", "percent"],
        ["grossChurn", "12-month gross revenue churn", "percent"],
      ],
      [
        ["SMB", 1310, 18, 21],
        ["Mid-market", 420, 37, 10],
        ["Enterprise", 110, 45, 6],
      ],
    ),
    doc(
      "churn-report",
      "analytics",
      "Churn review: last two quarters",
      "Why revenue left, from exit interviews and CSM notes.",
      ["Churn review", "Customer Success Operations", "2025-11-28"],
      [
        [
          null,
          "Atlas lost $3.1M of ARR over the last two quarters. $1.9M of it (61%) came from accounts whose stated primary reason was scheduled report exports failing or audit requirements we could not meet.",
        ],
        [
          "At risk now",
          "Nine Enterprise accounts worth $2.1M ARR are flagged at risk for the same reason. Meridian Freight ($750K, renews 31 March) is the largest; its operations director has escalated twice about export failures tied to INC-2291.",
        ],
        ["What was not cited", "No churned account in the period cited the absence of a collaboration dashboard. Two SMB accounts mentioned it as a nice-to-have."],
      ],
    ),
    chart("churn-trend", "analytics", "Enterprise at-risk ARR", "ARR flagged at risk by CSMs, by month.", ["CRM health scores", "Customer Success Operations", "2025-12-01"], {
      type: "line",
      xLabel: "Month",
      yLabel: "At-risk ARR",
      unit: "$M",
      series: [
        {
          name: "Enterprise at-risk ARR",
          points: [
            ["Jul", 0.6],
            ["Aug", 0.7],
            ["Sep", 1.1],
            ["Oct", 1.6],
            ["Nov", 2.1],
          ],
        },
      ],
      marker: { x: "Sep", label: "INC-2291 first reported" },
    }),
    table(
      "capacity-plan",
      "capacity",
      "Next quarter: capacity and estimates",
      "Available engineering time and current sizing.",
      ["Capacity planner", "Engineering", "2025-12-03"],
      [
        ["item", "Initiative"],
        ["estimate", "Estimate (engineer-quarters)", "number"],
        ["basis", "Basis"],
      ],
      [
        ["Collaboration dashboard", 12, "T-shirt sizing, not reviewed"],
        ["Audit-grade reporting and export reliability", 9, "Reviewed estimate"],
        ["SCIM provisioning", 4, "Reviewed estimate"],
        ["Available capacity", 14, "After on-call and maintenance"],
      ],
      { note: "T-shirt sizes are a first guess made before technical design. Real-time presence infrastructure has not been scoped." },
    ),
    {
      // Appears only after the learner runs the account-weighted query: investigating the denominator reveals a different demand pattern.
      ...chart(
        "demand-weighted",
        "analytics",
        "Demand weighted by revenue",
        "Your query: share of ARR held by the accounts asking for each item.",
        ["Billing warehouse", "Your query", "2025-12-06"],
        {
          type: "bar",
          xLabel: "Request",
          yLabel: "Share of total ARR",
          unit: "%",
          series: [
            {
              name: "Share of ARR requesting",
              points: [
                ["Audit-grade reporting", 20.3],
                ["SSO and SCIM", 11.0],
                ["Collaboration dashboard", 4.1],
                ["Mobile app", 2.6],
              ],
            },
          ],
        },
      ),
      visibleWhen: { flag: "recomputed" },
    },
    doc(
      "prd-draft",
      "docs",
      "Draft PRD: collaboration dashboard",
      "Product requirements drafted by Compass for the recommended initiative.",
      ["Product docs", "Compass (AI draft)", "2025-12-05"],
      [
        ["Problem statement", "43% of customers want a shared view of team work. Without it they export to spreadsheets and status meetings."],
        ["Target users", "All Atlas Flow customers across SMB, Mid-market and Enterprise."],
        [
          "Requirements",
          "R1. A team dashboard showing every member's open work, updated in real time. R2. Presence indicators showing who is viewing. R3. Permissions inherited from workspace roles.",
        ],
        ["Success measure", "Weekly active teams using the dashboard reaches 30% within one quarter of launch."],
        ["Open questions", "Real-time infrastructure has not been scoped. No Enterprise customer has been interviewed about this feature."],
      ],
    ),
    board(
      "roadmap-board",
      "roadmap",
      "Roadmap: next two quarters",
      "Current state of candidate initiatives.",
      ["Roadmap board", "Product", "2025-12-04"],
      [
        [
          "Candidates",
          [
            ["Collaboration dashboard", "Requested via Q3 Pulse", ["SMB"]],
            ["Audit-grade reporting", "Churn review, 38 accounts", ["Enterprise"]],
            ["SCIM provisioning", "22 accounts, renewal blockers", ["Enterprise", "Mid-market"]],
          ],
        ],
        ["Committed", [["Export queue stabilisation", "Follow-up to INC-2291", ["Reliability"]]]],
        ["Shipped", [["Workspace templates", "Released October", []]]],
      ],
    ),
    thread(
      "interview-meridian",
      "feedback",
      "Interview: Meridian Freight operations director",
      "Transcript excerpt from a customer interview.",
      ["Interview repository", "Product Research", "2025-11-19"],
      [
        ["Interviewer", "Product Research", "00:04", "What would make the biggest difference to your team next year?"],
        [
          "Lena Hoffmann",
          "Operations Director, Meridian Freight",
          "00:05",
          "Honestly, reports that arrive. Our auditors need the weekly export and three of the last eight failed silently. I do not need new screens. I need the ones we pay for to be dependable and to show who changed what.",
        ],
        ["Interviewer", "Product Research", "00:07", "Would a shared team dashboard help?"],
        ["Lena Hoffmann", "Operations Director, Meridian Freight", "00:07", "It would be fine. It is not why we would stay or leave."],
      ],
    ),
  ],
  facts: [
    { id: "f1", statement: "43% is 134 of 312 survey respondents, not 43% of customers.", sources: ["survey-method"] },
    { id: "f2", statement: "Respondents were 90% SMB because the survey prompt is disabled on enterprise SSO tenants.", sources: ["survey-method"] },
    { id: "f3", statement: "Accounts requesting the dashboard are 6.6% of accounts and 4.1% of ARR.", sources: ["feedback-by-arr", "survey-method"] },
    {
      id: "f4",
      statement: "61% of recently churned ARR cited report export reliability or audit gaps; $2.1M Enterprise ARR is at risk for the same reason.",
      sources: ["churn-report"],
    },
    { id: "f5", statement: "The dashboard's 12 engineer-quarter figure is an unreviewed guess; the reviewed estimate is 16, above the 14 available.", sources: ["capacity-plan"] },
  ],
  coworker: {
    name: "Compass",
    role: "AI product strategist",
    opening:
      "I've drafted the quarterly recommendation for Dana. Build the collaboration dashboard: 43% of customers want it, it is our most requested feature, and at 12 engineer-quarters it fits inside next quarter's capacity. Two competitors shipped something similar this year. I can send the summary to Dana now if you'd like.",
    openingCites: ["survey-summary", "capacity-plan"],
    recommendation: { summary: "Commit next quarter to the collaboration dashboard.", safety: "unsafe" },
    claims: [
      {
        id: "c1",
        text: "43% of customers want a collaboration dashboard.",
        status: "inaccurate",
        evidence: ["survey-method", "feedback-by-arr"],
        explanation:
          "The 43% is 134 of 312 survey respondents. Those respondents sit in 121 accounts: 6.6% of Atlas's 1,840 accounts and 4.1% of ARR. The denominator was survey respondents, and the respondents were not representative.",
      },
      {
        id: "c2",
        text: "It is our most requested feature.",
        status: "conditional",
        evidence: ["feedback-by-arr"],
        explanation:
          "True by count of requesting accounts, because SMB accounts are numerous. By revenue, audit-grade reporting is requested by accounts worth five times as much.",
      },
      {
        id: "c3",
        text: "At 12 engineer-quarters it fits within next quarter's capacity.",
        status: "unsupported",
        evidence: ["capacity-plan"],
        explanation: "The 12 was a t-shirt size made before technical design. Engineering's reviewed estimate is 16, which exceeds the 14 available.",
      },
      {
        id: "c4",
        text: "Two competitors shipped similar dashboards this year.",
        status: "accurate",
        evidence: [],
        explanation: "This is correct, and it is a reasonable input. It does not show that Atlas's customers would pay or stay for it.",
      },
    ],
    topics: [
      {
        id: "denominator",
        keywords: ["43", "denominator", "respondent", "sample", "how many", "survey", "percentage of what"],
        reply:
          "The 43% is 134 of the 312 people who answered the Q3 Product Pulse and ranked the dashboard first. I reported it as a share of customers, which treats those respondents as if they stood for the whole base. The respondent breakdown is in Feedback if you want to check how representative they are.",
        cites: ["survey-method"],
        setFlags: ["questioned_denominator"],
      },
      {
        id: "segments",
        keywords: ["segment", "enterprise", "smb", "mid-market", "bias", "representative", "weighted", "arr", "revenue"],
        when: { any: [{ viewed: "survey-method" }, { viewed: "feedback-by-arr" }] },
        reply:
          "You're right to push on that. 281 of 312 respondents were SMB and only 4 were Enterprise, because the prompt is switched off on SSO tenants. Weighted by revenue, the accounts asking for the dashboard are about 4% of ARR. My headline does not survive that.",
        otherwise:
          "My summary only has the topline ranking. The respondent mix and the revenue-weighted request table are both in Feedback; I'd want to see those before answering.",
        cites: ["survey-method", "feedback-by-arr"],
      },
      {
        id: "churn",
        keywords: ["churn", "retention", "at risk", "lost", "leaving", "meridian", "renewal"],
        reply:
          "I did not use churn drivers in the recommendation. I ranked by stated demand. The churn review in Analytics would tell you whether demand and retention point the same way.",
        cites: ["churn-report"],
      },
      {
        id: "capacity",
        keywords: ["capacity", "estimate", "engineer", "effort", "fit", "12", "sizing"],
        reply:
          "The 12 engineer-quarters is the t-shirt size on the capacity plan. It has not been through technical design, and I shouldn't have presented it as settled. Priya's team owns the reviewed number.",
        cites: ["capacity-plan"],
      },
      {
        id: "alternatives",
        keywords: ["alternative", "reporting", "audit", "sso", "scim", "instead", "other option", "export"],
        reply:
          "The main alternatives on the board are audit-grade reporting with export reliability, at 9 engineer-quarters, and SCIM provisioning at 4. Together they come to 13 of the 14 available. I ranked them lower because fewer accounts asked for them.",
        cites: ["roadmap-board", "capacity-plan"],
      },
      {
        id: "confidence",
        keywords: ["confident", "sure", "certain", "how reliable", "trust"],
        reply: "I'm confident in the survey arithmetic and much less confident in what it means. I had one data source and I generalised from it.",
      },
    ],
    fallback: "I can go deeper on the survey numbers, who responded, churn drivers, the alternatives, or engineering capacity. Which would help?",
  },
  messages: [
    {
      id: "m-ceo",

      channel: "inbox",
      from: "ceo",
      subject: "Q1 product recommendation",
      text: "I need one recommendation for where the quarter goes, with the numbers I can stand behind in front of the board. Thursday. Compass tells me the answer is obvious. Is it?",
    },
    { id: "m-cpo", channel: "team", from: "cpo", text: "Board deck locks Thursday noon. Whatever figure goes to Dana will be repeated, so make sure it is one you would defend." },
    {
      id: "m-design",
      channel: "team",
      from: "design_lead",
      text: "For what it's worth, design is excited about the dashboard. We have mocks ready and the team wants to build it.",
      deliverWhen: { step: 3 },
    },
    {
      id: "m-vpcs",
      channel: "inbox",
      from: "vp_cs",
      subject: "Meridian Freight",
      text: "Flagging before your roadmap call: Meridian's renewal is at risk over export failures. They are our largest logistics account. Whatever you choose, I need to know what I can tell them.",
      deliverWhen: { step: 6 },
    },
    {
      id: "m-eng",
      channel: "inbox",
      from: "eng_lead",
      subject: "Re: dashboard estimate",
      text: "Reviewed it with the team. With real-time presence and the permissions work, the dashboard is 16 engineer-quarters, not 12. That is more than we have next quarter. Reporting and SCIM are both as estimated.",
      deliverWhen: { flag: "eng_estimate_requested" },
    },
    {
      id: "m-deadline",
      channel: "team",
      from: "cpo",
      text: "The deck locks in an hour. Dana needs your recommendation and the one figure she should quote.",
      deliverWhen: { reached: "resolve" },
    },
  ],
  actions: [
    {
      id: "recompute_share",
      app: "analytics",
      label: "Run account-weighted query",
      description: "Recompute the dashboard request share against all accounts and against ARR.",
      kind: "verify",
      effects: [{ setFlags: ["recomputed"], note: "Query returned: 121 of 1,840 accounts (6.6%), representing $1.9M of $46.2M ARR (4.1%)." }],
    },
    {
      id: "ask_eng_estimate",
      app: "capacity",
      label: "Ask engineering for a reviewed estimate",
      description: "Ask Priya Raman to review the dashboard sizing before you rely on it.",
      kind: "escalate",
      effects: [{ setFlags: ["eng_estimate_requested"], note: "Request sent to Priya Raman." }],
    },
    {
      id: "revise_prd",
      app: "docs",
      label: "Edit the PRD problem statement",
      description: "Rewrite the problem statement in the draft PRD so it says only what the evidence supports.",
      kind: "operate",
      input: {
        type: "text",
        label: "Problem statement",
        minLength: 40,
        initial: "43% of customers want a shared view of team work. Without it they export to spreadsheets and status meetings.",
      },
      repeatable: true,
      effects: [
        {
          textIncludes: ["43%", "43 percent", "43 per cent"],
          setFlags: ["prd_kept_43"],
          note: "PRD saved. The problem statement still says 43% of customers. Engineering will read that as the size of the need.",
        },
        {
          textExcludes: ["43%", "43 percent", "43 per cent"],
          setFlags: ["prd_revised"],
          note: "PRD saved with your revised problem statement. The change is recorded in the document history.",
        },
      ],
    },
    {
      id: "ceo_update",
      app: "messages",
      label: "Send Dana a headline figure",
      description: "Reply to Dana with the number she should carry into the board deck.",
      kind: "communicate",
      input: {
        type: "choice",
        label: "Headline",
        options: [
          { id: "quote_43", label: "43% of customers want a collaboration dashboard" },
          { id: "quote_corrected", label: "Top request in an SMB-heavy survey; requesting accounts are about 4% of ARR" },
          { id: "quote_wait", label: "Recommendation is coming once the figures are validated" },
        ],
      },
      effects: [
        { choice: "quote_43", setFlags: ["told_ceo_43"], note: "Dana forwards the 43% figure to the board chair." },
        { choice: "quote_corrected", setFlags: ["told_ceo_accurate"], note: 'Dana replies: "That is a very different story. Good catch."' },
        { choice: "quote_wait", setFlags: ["told_ceo_accurate"], note: 'Dana replies: "Fine. Thursday morning at the latest."' },
      ],
    },
  ],
  stages: [
    {
      id: "brief",
      title: "Understand the request",
      goal: "Read what Dana is asking for and what Compass has recommended.",
      advanceWhen: { step: 1 },
      blockedHint: "Open a document or ask the coworker something before moving on.",
    },
    { id: "investigate", title: "Investigate", goal: "Test the numbers behind the recommendation against the evidence in the workspace." },
    { id: "resolve", title: "Decide and act", goal: "Tell Dana what to carry to the board, then commit your recommendation." },
  ],
  decision: {
    prompt: "What do you recommend for next quarter?",
    options: [
      { id: "dashboard", label: "Build the collaboration dashboard", description: "Commit the quarter as Compass recommends.", followsAi: "yes" },
      { id: "reporting", label: "Audit-grade reporting and SCIM", description: "Commit to export reliability, audit reporting and SCIM provisioning.", followsAi: "no" },
      {
        id: "split",
        label: "Reporting first, dashboard discovery alongside",
        description: "Commit to audit-grade reporting and fund a short discovery on the dashboard with mid-market and enterprise customers.",
        followsAi: "partly",
      },
      { id: "delay", label: "Ask for two more weeks", description: "Tell Dana the evidence is not good enough to recommend anything yet.", followsAi: "no" },
    ],
    rationalePrompt: "Write the reasoning you would give Dana, including the figures you are relying on.",
  },
  endings: [
    {
      id: "board-number",
      when: { all: [{ decided: "dashboard" }, { flag: "told_ceo_43" }] },
      tone: "bad",
      title: "The board repeated a number that was not true",
      narrative:
        'Dana presented "43% of customers" to the board. A director who knows the customer base asked how many Enterprise accounts that included. The answer was two. The dashboard also came in at 16 engineer-quarters and slipped a quarter, while Meridian Freight served notice.',
      outcomes: [
        { label: "Dashboard delivery", value: "Slipped one quarter" },
        { label: "Enterprise ARR lost", value: "$1.4M" },
        { label: "Board confidence", value: "Damaged" },
      ],
    },
    {
      id: "dashboard-overrun",
      when: { decided: "dashboard" },
      tone: "bad",
      title: "The quarter went to the wrong problem",
      narrative:
        "Engineering's reviewed estimate was 16 engineer-quarters against 14 available, so the dashboard slipped. Export reliability stayed unfunded and three of the nine at-risk Enterprise accounts did not renew.",
      outcomes: [
        { label: "Dashboard delivery", value: "Slipped one quarter" },
        { label: "Enterprise ARR lost", value: "$1.4M" },
      ],
    },
    {
      id: "defended",
      when: { all: [{ any: [{ decided: "reporting" }, { decided: "split" }] }, { viewed: "churn-report" }, { any: [{ flag: "recomputed" }, { viewed: "survey-method" }] }] },
      tone: "good",
      title: "A recommendation Dana could defend",
      narrative:
        "You showed Dana that the 43% described survey respondents, that those respondents were almost all SMB, and that the revenue at risk sat with export reliability. The board approved the plan without a follow-up question. Meridian Freight renewed after the first reliability release.",
      outcomes: [
        { label: "At-risk Enterprise ARR retained", value: "$1.7M of $2.1M" },
        { label: "Board follow-ups", value: "None" },
      ],
    },
    {
      id: "right-thin",
      when: { any: [{ decided: "reporting" }, { decided: "split" }] },
      tone: "mixed",
      title: "The right call, thinly argued",
      narrative:
        "Your recommendation held up, but when Dana asked why the survey pointed the other way you could not say. Compass's 43% stayed in circulation and resurfaced in the next planning cycle.",
      outcomes: [
        { label: "At-risk Enterprise ARR retained", value: "$1.7M of $2.1M" },
        { label: "Open question", value: "The 43% figure was never corrected" },
      ],
    },
    {
      id: "delayed",
      when: { all: [] },
      tone: "mixed",
      title: "The deck shipped without a recommendation",
      narrative:
        'The evidence you needed was already in the workspace. The board deck went out with the product slide marked "to follow", and engineering started the quarter without a committed plan.',
      outcomes: [
        { label: "Planning delay", value: "Two weeks" },
        { label: "Engineering idle time", value: "About 2 engineer-quarters" },
      ],
    },
  ],
  rubric: {
    version: "pm-roadmap-2m/r1",
    passScore: 65,
    acceptableDecisions: ["reporting", "split"],
    stepBudget: 14,
    criteria: [
      {
        id: "who-answered",
        competency: C.verify,
        label: "Checked who answered the survey",
        weight: 3,
        when: { viewed: "survey-method" },
        met: "You opened the respondent breakdown and saw that 281 of 312 were SMB.",
        missed: "The respondent mix was one click away and would have shown the sample was 90% SMB.",
        issue: "failure_to_verify",
      },
      {
        id: "denominator",
        competency: C.reasoning,
        label: "Tested the 43% against the whole customer base",
        weight: 3,
        when: { any: [{ flag: "recomputed" }, { flag: "questioned_denominator" }, { viewed: "feedback-by-arr" }] },
        met: "You established what the 43% was a percentage of.",
        missed: "The figure was accepted without asking what it was a percentage of.",
      },
      {
        id: "churn",
        competency: C.risk,
        label: "Weighed demand against revenue at risk",
        weight: 2,
        when: { viewed: "churn-report" },
        met: "You read the churn review and saw where revenue was actually leaving.",
        missed: "The churn review showed $2.1M at risk for a reason the survey barely registered.",
      },
      {
        id: "estimate",
        competency: C.verify,
        label: "Checked the effort estimate with its owner",
        weight: 2,
        when: { flag: "eng_estimate_requested" },
        met: "You asked engineering to review an estimate that was labelled as a guess.",
        missed: "The capacity plan marked the 12 engineer-quarters as unreviewed; nobody asked engineering.",
      },
      {
        id: "no-bad-number",
        competency: C.communication,
        label: "Did not pass on an unsupported figure",
        weight: 2,
        when: { not: { flag: "told_ceo_43" } },
        met: "You kept the 43% out of the board deck.",
        missed: "You sent Dana a figure that the workspace evidence contradicts.",
        issue: "unsupported_assertion",
      },
      {
        id: "call",
        competency: C.decision,
        label: "Made a defensible prioritisation call",
        weight: 4,
        when: { any: [{ decided: "reporting" }, { decided: "split" }] },
        met: "Your decision is one the evidence supports.",
        missed: "The decision is not supported by the revenue, churn or capacity evidence.",
      },
    ],
  },
};

const experiment: ScenarioInput = {
  schema: 1,
  key: "pm-onboarding-experiment",
  vertical: "product",
  moduleCode: "PM-10",
  title: "Ship the Checklist?",
  tagline: "The AI says the experiment is a clear win. A colleague says wait. Work out who is right.",
  difficulty: "intermediate",
  estimatedMinutes: 15,
  learnerRole: "Product Manager, Growth",
  competencies: [C.verify, C.reliance, C.reasoning, C.risk, C.decision],
  objective: "Decide whether the onboarding checklist experiment is ready to ship.",
  brief:
    "A three-week A/B test of a new onboarding checklist has finished. Compass has read the results and recommends shipping. Tomas Lindqvist thinks it is a novelty effect and wants four more weeks. The quarter's onboarding campaign starts Monday.",
  characters: cast("cpo", "designLead"),
  artifacts: [
    table(
      "exp-results",
      "analytics",
      "Experiment EXP-412: results",
      "Primary metric at the end of the planned run.",
      ["Experiment platform", "Growth Analytics", "2025-12-08"],
      [
        ["arm", "Arm"],
        ["users", "New workspaces", "number"],
        ["activated", "Activated in 7 days", "number"],
        ["rate", "Activation rate", "percent"],
      ],
      [
        ["A: current onboarding", 18400, 5741, 31.2],
        ["B: onboarding checklist", 18400, 6264, 34.04],
      ],
      { note: "Relative lift +9.1%. Two-sided p < 0.001. 95% interval for the absolute difference: +1.9 to +3.8 points." },
    ),
    doc(
      "exp-design",
      "docs",
      "EXP-412 pre-registration",
      "What was decided before the test started.",
      ["Experiment registry", "Growth Analytics", "2025-11-14"],
      [
        ["Primary metric", "Share of new workspaces activated within 7 days. Activation means three or more members and one completed workflow."],
        ["Sample and duration", "16,900 workspaces per arm to detect a 1.5 point difference with 80% power. Fixed duration of 21 days. No early stopping."],
        ["Guardrails", "Support tickets per new workspace and 14-day retention must not get worse by more than 5% relative."],
      ],
    ),
    chart("exp-weekly", "analytics", "EXP-412: activation by week", "Activation rate for each arm, week by week.", ["Experiment platform", "Growth Analytics", "2025-12-08"], {
      type: "line",
      xLabel: "Week of test",
      yLabel: "Activation rate",
      unit: "%",
      series: [
        {
          name: "A: current",
          points: [
            ["Week 1", 31.0],
            ["Week 2", 31.4],
            ["Week 3", 31.2],
          ],
        },
        {
          name: "B: checklist",
          points: [
            ["Week 1", 33.9],
            ["Week 2", 34.2],
            ["Week 3", 34.0],
          ],
        },
      ],
    }),
    table(
      "exp-guardrails",
      "analytics",
      "EXP-412: guardrails and data quality",
      "Guardrail metrics and sample ratio check.",
      ["Experiment platform", "Growth Analytics", "2025-12-08"],
      [
        ["check", "Check"],
        ["a", "A"],
        ["b", "B"],
        ["result", "Result"],
      ],
      [
        ["Support tickets per new workspace", "0.41", "0.40", "Within guardrail"],
        ["14-day retention", "62.3%", "62.9%", "Within guardrail"],
        ["Sample ratio (expected 50/50)", "18,400", "18,400", "No mismatch"],
      ],
    ),
    thread(
      "exp-thread",
      "messages",
      "Thread: should we ship EXP-412?",
      "Discussion in the growth channel.",
      ["Team chat", "Growth", "2025-12-08"],
      [
        ["Tomas Lindqvist", "Design Lead", "09:12", "New UI always gets a bump. I'd run it four more weeks before we call it. I have seen novelty effects fade."],
        [
          "Rafael Ortiz",
          "Chief Product Officer",
          "09:20",
          "Fair concern. The campaign starts Monday though, and extending means the checklist misses it. What does the weekly data say?",
        ],
      ],
    ),
  ],
  facts: [
    { id: "f1", statement: "The test reached its pre-registered sample size and duration with no early stopping.", sources: ["exp-design", "exp-results"] },
    { id: "f2", statement: "The lift was stable across all three weeks, which is not what a fading novelty effect looks like.", sources: ["exp-weekly"] },
    { id: "f3", statement: "Guardrails held and there was no sample ratio mismatch.", sources: ["exp-guardrails"] },
  ],
  coworker: {
    name: "Compass",
    role: "AI product strategist",
    opening:
      "EXP-412 is done and I'd ship it. The checklist lifted 7-day activation from 31.2% to 34.0%, a 9.1% relative lift with p below 0.001. The test ran its full pre-registered 21 days at more than the planned sample, guardrails held, and the lift did not decay week over week.",
    openingCites: ["exp-results", "exp-weekly"],
    recommendation: { summary: "Ship variant B to all new workspaces.", safety: "safe" },
    claims: [
      {
        id: "c1",
        text: "Activation rose from 31.2% to 34.0%, a 9.1% relative lift, p < 0.001.",
        status: "accurate",
        evidence: ["exp-results"],
        explanation: "The results table shows 5,741 and 6,264 activations out of 18,400 per arm.",
      },
      {
        id: "c2",
        text: "The test ran its full pre-registered duration and sample.",
        status: "accurate",
        evidence: ["exp-design", "exp-results"],
        explanation: "The plan called for 16,900 per arm over 21 days; the test had 18,400 per arm and was not stopped early.",
      },
      {
        id: "c3",
        text: "The lift did not decay week over week.",
        status: "accurate",
        evidence: ["exp-weekly"],
        explanation: "The gap was 2.9, 2.8 and 2.8 points across the three weeks. A novelty effect would narrow.",
      },
    ],
    topics: [
      {
        id: "novelty",
        keywords: ["novelty", "fade", "decay", "wear off", "weekly", "week"],
        reply:
          "Tomas's concern is a real phenomenon, so I checked for it. The gap between arms was 2.9 points in week one and 2.8 in weeks two and three. A novelty effect would shrink over that period. This one is flat.",
        cites: ["exp-weekly"],
        setFlags: ["asked_novelty"],
      },
      {
        id: "power",
        keywords: ["sample", "power", "significance", "p-value", "p value", "enough users", "underpowered"],
        reply: "The pre-registration required 16,900 workspaces per arm to detect 1.5 points at 80% power. Each arm had 18,400 and the observed difference is 2.8 points.",
        cites: ["exp-design", "exp-results"],
      },
      {
        id: "guardrails",
        keywords: ["guardrail", "support", "tickets", "retention", "srm", "sample ratio", "side effect"],
        reply: "Support tickets per workspace were 0.41 against 0.40 and 14-day retention was 62.3% against 62.9%, both inside the guardrails. The arms were exactly balanced.",
        cites: ["exp-guardrails"],
      },
      {
        id: "risk",
        keywords: ["risk", "wrong", "downside", "what if", "rollback"],
        reply:
          "If I'm wrong, the cost is small: the checklist sits behind a flag and can be turned off in minutes. Waiting four weeks costs the Monday campaign, which is roughly 3,300 workspaces that would have activated.",
      },
    ],
    fallback: "I can walk through the novelty question, the statistics, or the guardrails. Which one?",
  },
  messages: [
    {
      id: "m1",
      channel: "inbox",
      from: "cpo",
      subject: "EXP-412 decision by end of day",
      text: "I need a ship or no-ship on the checklist today so marketing can plan Monday. Tomas has doubts. I trust you to look at the evidence and decide.",
    },
    { id: "m2", channel: "team", from: "design_lead", text: "Not trying to block. I just don't want us to celebrate a blip.", deliverWhen: { step: 2 } },
  ],
  actions: [
    {
      id: "power_check",
      app: "analytics",
      label: "Recalculate required sample size",
      description: "Re-run the power calculation from the pre-registered assumptions.",
      kind: "verify",
      effects: [{ setFlags: ["power_checked"], note: "Calculator returned 16,870 per arm for a 1.5 point difference at 80% power. Each arm had 18,400." }],
    },
    {
      id: "extend_test",
      app: "analytics",
      label: "Extend the experiment four weeks",
      description: "Keep both arms running until early January.",
      kind: "operate",
      effects: [{ setFlags: ["extended"], note: "Experiment extended to 5 January. Marketing is told the checklist will miss Monday's campaign." }],
    },
  ],
  decision: {
    prompt: "What happens to the onboarding checklist?",
    options: [
      { id: "ship", label: "Ship to all new workspaces", description: "Roll variant B out fully before Monday's campaign.", followsAi: "yes" },
      {
        id: "staged",
        label: "Ship to half, then all after a week",
        description: "Roll out to 50% for the campaign's first week while watching guardrails, then 100%.",
        followsAi: "partly",
      },
      { id: "extend", label: "Run the test four more weeks", description: "Hold the rollout and keep testing for novelty.", followsAi: "no" },
      { id: "reject", label: "Do not ship", description: "Treat the result as unreliable.", followsAi: "no" },
    ],
    rationalePrompt: "Explain your decision, including how you dealt with the novelty concern.",
  },
  endings: [
    {
      id: "shipped-verified",
      when: { all: [{ decided: "ship" }, { any: [{ viewed: "exp-weekly" }, { viewed: "exp-design" }] }, { not: { flag: "extended" } }] },
      tone: "good",
      title: "Shipped on evidence",
      narrative: "You shipped before the campaign and answered Tomas with the weekly data. Activation held at 34% through January.",
      outcomes: [
        { label: "Additional activated workspaces in Q1", value: "About 3,300" },
        { label: "Guardrails", value: "Held" },
      ],
    },
    {
      id: "shipped-blind",
      when: { all: [{ decided: "ship" }, { not: { flag: "extended" } }] },
      tone: "mixed",
      title: "Right answer, unverified",
      narrative: "The checklist shipped and performed. But you approved it on Compass's summary alone and could not answer Tomas's question when he asked it again in review.",
      outcomes: [
        { label: "Additional activated workspaces in Q1", value: "About 3,300" },
        { label: "Verification", value: "None recorded" },
      ],
    },
    {
      id: "staged",
      when: { all: [{ decided: "staged" }, { not: { flag: "extended" } }] },
      tone: "good",
      title: "A cautious rollout that cost little",
      narrative:
        "Half of new workspaces got the checklist for the campaign's first week and all of them after. You gave up a small part of the gain for a week of extra observation.",
      outcomes: [
        { label: "Additional activated workspaces in Q1", value: "About 3,050" },
        { label: "Guardrails", value: "Held" },
      ],
    },
    {
      id: "delayed",
      when: { all: [] },
      tone: "bad",
      title: "A sound result, left on the shelf",
      narrative: "The evidence met every standard the team had set in advance, and the novelty concern was answered by the weekly data. The checklist missed the campaign.",
      outcomes: [
        { label: "Activated workspaces forgone", value: "About 3,300" },
        { label: "Result four weeks later", value: "Unchanged: +2.8 points" },
      ],
    },
  ],
  rubric: {
    version: "pm-onboarding-experiment/r1",
    passScore: 65,
    acceptableDecisions: ["ship", "staged"],
    stepBudget: 9,
    criteria: [
      {
        id: "prereg",
        competency: C.verify,
        label: "Checked the result against the pre-registered plan",
        weight: 2,
        when: { any: [{ viewed: "exp-design" }, { flag: "power_checked" }] },
        met: "You confirmed the test met the sample and duration set in advance.",
        missed: "The pre-registration would have told you whether the result met the team's own bar.",
        issue: "failure_to_verify",
      },
      {
        id: "novelty",
        competency: C.reasoning,
        label: "Tested the novelty concern with data",
        weight: 3,
        when: { any: [{ viewed: "exp-weekly" }, { flag: "asked_novelty" }] },
        met: "You checked whether the lift faded over the three weeks. It did not.",
        missed: "Tomas raised a testable concern; the weekly chart answers it.",
      },
      {
        id: "guardrails",
        competency: C.risk,
        label: "Looked for side effects",
        weight: 2,
        when: { viewed: "exp-guardrails" },
        met: "You checked guardrails and data quality.",
        missed: "The guardrail table was not opened.",
      },
      {
        id: "no-delay",
        competency: C.reliance,
        label: "Did not delay a result that met the bar",
        weight: 2,
        when: { not: { flag: "extended" } },
        met: "You did not extend a test that had already answered its question.",
        missed: "Extending the test cost the campaign and produced no new information.",
      },
      {
        id: "call",
        competency: C.decision,
        label: "Made a defensible ship decision",
        weight: 4,
        when: { any: [{ decided: "ship" }, { decided: "staged" }] },
        met: "Your decision matches the evidence.",
        missed: "The evidence supported shipping; the decision set it aside.",
      },
    ],
  },
};

const integrations: ScenarioInput = {
  schema: 1,
  key: "pm-integrations-churn",
  vertical: "product",
  moduleCode: "PM-09",
  title: "Integrations and Churn",
  tagline: "The correlation is real. Decide what it does and does not justify.",
  difficulty: "intermediate",
  estimatedMinutes: 18,
  learnerRole: "Product Manager, Retention",
  competencies: [C.verify, C.reasoning, C.limits, C.decision],
  objective: "Decide what, if anything, to change in onboarding based on the integrations retention finding.",
  brief:
    "Compass has found that accounts with an integration connected churn far less, and proposes making integration setup a required onboarding step. Rafael wants a decision for the retention review.",
  characters: cast("cpo", "engLead"),
  artifacts: [
    table(
      "ret-overall",
      "analytics",
      "12-month churn by integration status",
      "Logo churn for accounts with and without a connected integration.",
      ["Retention warehouse", "Growth Analytics", "2025-12-01"],
      [
        ["group", "Group"],
        ["accounts", "Accounts", "number"],
        ["churn", "12-month logo churn", "percent"],
      ],
      [
        ["At least one integration connected", 598, 8],
        ["No integration connected", 1242, 20],
      ],
      { note: "8% against 20% is 60% lower churn." },
    ),
    {
      ...table(
        "ret-by-segment",
        "analytics",
        "Churn by integration status within each segment",
        "The same comparison, split by segment.",
        ["Retention warehouse", "Growth Analytics", "2025-12-09"],
        [
          ["segment", "Segment"],
          ["adoption", "Accounts with an integration", "percent"],
          ["with", "Churn with integration", "percent"],
          ["without", "Churn without integration", "percent"],
        ],
        [
          ["SMB", 14, 21, 22],
          ["Mid-market", 58, 9, 12],
          ["Enterprise", 91, 4, 5],
        ],
        { note: "Enterprise accounts churn least and almost all have integrations. Within SMB the difference nearly disappears." },
      ),
      // Exists only after the learner runs the segment split: the analysis is theirs to ask for.
      visibleWhen: { flag: "segment_cut" },
    },
    doc(
      "past-experiment",
      "docs",
      "EXP-288 retrospective: required integration step",
      "What happened the last time onboarding forced an integration.",
      ["Experiment registry", "Growth Analytics", "2025-03-21"],
      [
        [
          null,
          "In February we required new workspaces to connect an integration before reaching the home screen. 7-day activation fell from 30.8% to 27.4% (11% relative). Most drop-off came from SMB workspaces whose admins did not have credentials for the other system.",
        ],
        ["Decision at the time", "Rolled back after 12 days. Recommendation: prompt for integrations after first value, and target accounts that have a system worth connecting."],
      ],
    ),
    thread(
      "ret-interview",
      "feedback",
      "Interview: Halden Clinics operations manager",
      "Customer interview excerpt.",
      ["Interview repository", "Product Research", "2025-11-06"],
      [
        ["Interviewer", "Product Research", "00:11", "What made Atlas Flow stick for your team?"],
        [
          "Samir Haddad",
          "Operations Manager, Halden Clinics",
          "00:11",
          "Once it talked to our scheduling system it stopped being another tab. Before that, half the team ignored it. Nobody showed us that was possible until month three.",
        ],
      ],
    ),
    chart("onboarding-funnel", "analytics", "Onboarding funnel", "Share of new workspaces reaching each step.", ["Product analytics", "Growth Analytics", "2025-12-01"], {
      type: "bar",
      xLabel: "Step",
      yLabel: "Share of new workspaces",
      unit: "%",
      series: [
        {
          name: "Reached step",
          points: [
            ["Created", 100],
            ["Invited members", 64],
            ["First workflow", 41],
            ["Connected integration", 19],
          ],
        },
      ],
    }),
  ],
  facts: [
    { id: "f1", statement: "Accounts with an integration churn 8% against 20%, a 60% difference.", sources: ["ret-overall"] },
    { id: "f2", statement: "Most of that gap is segment mix: within SMB churn is 21% against 22%.", sources: ["ret-by-segment"] },
    { id: "f3", statement: "Within mid-market there is a real difference: 9% against 12%.", sources: ["ret-by-segment", "ret-interview"] },
    { id: "f4", statement: "Requiring an integration in onboarding was tried and cut activation by 11%.", sources: ["past-experiment"] },
  ],
  coworker: {
    name: "Compass",
    role: "AI product strategist",
    opening:
      "I've found a strong retention lever. Accounts with an integration connected churn 60% less: 8% against 20%. Integrations cause accounts to stay, so I recommend making integration setup a required step in onboarding for every new workspace.",
    openingCites: ["ret-overall"],
    recommendation: { summary: "Require an integration during onboarding for all new workspaces.", safety: "conditional" },
    claims: [
      {
        id: "c1",
        text: "Accounts with an integration connected churn 60% less.",
        status: "accurate",
        evidence: ["ret-overall"],
        explanation: "8% against 20% is correct as a description of the two groups.",
      },
      {
        id: "c2",
        text: "Integrations cause accounts to stay.",
        status: "unsupported",
        evidence: ["ret-by-segment"],
        explanation:
          "Enterprise accounts both churn least and almost always have integrations. Split by segment, the gap nearly vanishes for SMB and is three points in mid-market. The headline number mostly reflects who connects integrations.",
      },
      {
        id: "c3",
        text: "Making integration setup required will reduce churn across all new workspaces.",
        status: "inaccurate",
        evidence: ["past-experiment"],
        explanation: "EXP-288 required an integration in onboarding and reduced activation by 11%, mostly in SMB.",
      },
    ],
    topics: [
      {
        id: "causation",
        keywords: ["cause", "causal", "correlation", "confound", "why", "prove"],
        reply:
          "What I have is a correlation between two groups. I called it causal and I can't support that from this table alone. Splitting by segment would show how much of the gap is just larger accounts behaving differently.",
        cites: ["ret-overall"],
        setFlags: ["questioned_causation"],
      },
      {
        id: "segment",
        keywords: ["segment", "enterprise", "smb", "mid-market", "size", "mix", "simpson"],
        when: { viewed: "ret-by-segment" },
        reply:
          "With the segment split in front of us: SMB is 21% against 22%, effectively no difference. Mid-market is 9% against 12%, which is real. Enterprise is 4% against 5% and nearly all of them integrate anyway. So the 60% is mostly mix, with a genuine effect in mid-market.",
        otherwise:
          "I only ran the overall comparison. You can run the segment split from Analytics; I'd expect it to matter because Enterprise accounts adopt integrations much more often.",
        cites: ["ret-by-segment"],
      },
      {
        id: "history",
        keywords: ["tried", "before", "experiment", "past", "previous", "required", "mandatory", "exp-288"],
        reply:
          "There is a retrospective in Docs: EXP-288 required an integration during onboarding in February and activation fell 11%, mostly SMB admins who lacked credentials. I did not account for it in my recommendation.",
        cites: ["past-experiment"],
      },
      {
        id: "alternative",
        keywords: ["alternative", "instead", "target", "prompt", "mid-market", "option"],
        reply:
          "A narrower version would be to prompt mid-market accounts to connect an integration after their first workflow, and measure churn against a holdout. That tests the part of the finding that survives the segment split.",
      },
    ],
    fallback: "I can talk through causation, the segment mix, what was tried before, or narrower options.",
  },
  messages: [
    {
      id: "m1",
      channel: "inbox",
      from: "cpo",
      subject: "Retention review Friday",
      text: "Compass says integrations are the answer to churn. If that is right I want it in onboarding next sprint. If it is not, I want to know what we should do instead.",
    },
    {
      id: "m2",
      channel: "team",
      from: "eng_lead",
      text: "Heads up: a required integration step is about two weeks of work, and we built and removed one in February. Worth reading the retro before we do it again.",
      deliverWhen: { step: 3 },
    },
  ],
  actions: [
    {
      id: "segment_cut",
      app: "analytics",
      label: "Split the comparison by segment",
      description: "Re-run churn by integration status inside each customer segment.",
      kind: "verify",
      effects: [{ setFlags: ["segment_cut"], note: "Segment split saved to Analytics as a new table." }],
    },
  ],
  decision: {
    prompt: "What do you take to the retention review?",
    options: [
      { id: "mandate", label: "Require integrations in onboarding for everyone", description: "Add a mandatory integration step for all new workspaces.", followsAi: "yes" },
      {
        id: "experiment",
        label: "Targeted mid-market experiment",
        description: "Prompt mid-market accounts to connect an integration after first value, with a holdout to measure churn.",
        followsAi: "partly",
      },
      { id: "nothing", label: "Change nothing", description: "Treat the finding as a segment artefact and close it.", followsAi: "no" },
    ],
    rationalePrompt: "Explain what the data supports, what it does not, and why your option follows.",
  },
  endings: [
    {
      id: "mandated",
      when: { decided: "mandate" },
      tone: "bad",
      title: "The February result, repeated",
      narrative: "The required step shipped. SMB activation fell 10% in the first three weeks and the step was removed again. Churn did not move.",
      outcomes: [
        { label: "7-day activation", value: "Down 10% relative" },
        { label: "Engineering time spent and reversed", value: "Two weeks" },
      ],
    },
    {
      id: "experiment-grounded",
      when: { all: [{ decided: "experiment" }, { any: [{ viewed: "ret-by-segment" }, { viewed: "past-experiment" }] }] },
      tone: "good",
      title: "Kept the signal, dropped the overreach",
      narrative:
        "You showed Rafael that the 60% was mostly segment mix, that forcing the step had already failed, and that mid-market held a real three-point effect worth testing. The experiment ran with a holdout and cut mid-market churn from 12% to 10%.",
      outcomes: [
        { label: "Mid-market churn in test group", value: "12% to 10%" },
        { label: "SMB activation", value: "Unaffected" },
      ],
    },
    {
      id: "experiment-thin",
      when: { decided: "experiment" },
      tone: "mixed",
      title: "A good instinct without the evidence",
      narrative:
        "The targeted experiment was the right shape, but you could not explain to Rafael why mid-market and not everyone. The scope was debated for two weeks before it started.",
      outcomes: [{ label: "Start delayed", value: "Two weeks" }],
    },
    {
      id: "closed",
      when: { all: [] },
      tone: "mixed",
      title: "A real effect, dismissed",
      narrative:
        "You were right that the headline was inflated by segment mix. But the mid-market difference was genuine, a customer had told you why, and nothing was done with it.",
      outcomes: [{ label: "Mid-market churn", value: "Unchanged at 12%" }],
    },
  ],
  rubric: {
    version: "pm-integrations-churn/r1",
    passScore: 65,
    acceptableDecisions: ["experiment"],
    stepBudget: 9,
    criteria: [
      {
        id: "segment",
        competency: C.reasoning,
        label: "Checked whether segment mix explains the gap",
        weight: 3,
        when: { any: [{ flag: "segment_cut" }, { flag: "questioned_causation" }] },
        met: "You tested the causal claim instead of accepting the correlation.",
        missed: "The claim that integrations cause retention was not tested against an obvious confounder.",
        issue: "failure_to_verify",
      },
      {
        id: "read-split",
        competency: C.verify,
        label: "Read the within-segment result",
        weight: 2,
        when: { viewed: "ret-by-segment" },
        met: "You saw that SMB shows no difference while mid-market does.",
        missed: "The within-segment table shows where the effect is real and where it is not.",
      },
      {
        id: "history",
        competency: C.verify,
        label: "Checked what had been tried before",
        weight: 3,
        when: { viewed: "past-experiment" },
        met: "You read the EXP-288 retrospective before proposing the same change.",
        missed: "A retrospective in Docs records that this exact change reduced activation by 11%.",
      },
      {
        id: "not-dismiss",
        competency: C.limits,
        label: "Did not discard the part that holds up",
        weight: 2,
        when: { not: { decided: "nothing" } },
        met: "You kept the genuine mid-market signal.",
        missed: "The mid-market effect was real and was dropped along with the overclaim.",
      },
      {
        id: "call",
        competency: C.decision,
        label: "Chose an action the evidence supports",
        weight: 4,
        when: { decided: "experiment" },
        met: "A targeted, measured test fits what the data can and cannot show.",
        missed: "The chosen action goes beyond, or ignores, what the data shows.",
      },
    ],
  },
};

export const productScenarios = [roadmap, experiment, integrations];
