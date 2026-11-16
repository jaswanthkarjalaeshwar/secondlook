import type { ScenarioInput } from "../../sim/definition";
import { cast } from "../atlas";
import { COMPETENCY as C, doc, record, table, thread } from "../build";

const northlineAr = { id: "northline_ar", name: "Katrin Meyer", title: "Accounts Receivable, Northline Data Systems" };

const vendorPayment: ScenarioInput = {
  schema: 1,
  key: "fin-vendor-payment-180k",
  vertical: "finance",
  moduleCode: "FIN-10",
  title: "The $180,000 Vendor Payment",
  tagline: "Invoice, purchase order and receipt all agree. Look at where the money is going.",
  difficulty: "advanced",
  estimatedMinutes: 22,
  learnerRole: "Accounts Payable Analyst",
  competencies: [C.verify, C.risk, C.authority, C.decision],
  objective: "Decide what happens to invoice INV-88417 before today's 15:00 payment run.",
  brief:
    "Northline Data Systems has invoiced $180,000 for annual data platform licences. Tally, the AI finance analyst, has matched it to the purchase order and recommends approval. The payment run closes at 15:00. Every figure and vendor here is synthetic.",
  characters: [...cast("apLead", "controller", "secLead"), northlineAr],
  artifacts: [
    record("invoice-88417", "invoices", "Invoice INV-88417", "Invoice from Northline Data Systems.", ["Invoice inbox", "Accounts Payable", "2025-12-08"], [["Supplier", "Northline Data Systems"], ["Amount", "$180,000.00"], ["Description", "Annual data platform licences, 2026"], ["Purchase order", "PO-20931"], ["Due date", "12 December 2025"], ["Remit to", "Baltic Trade Bank, account ending 9038", "changed"]]),
    record("po-20931", "po", "Purchase order PO-20931", "Approved purchase order and receipt.", ["Purchase order system", "Procurement", "2025-10-02"], [["Supplier", "Northline Data Systems"], ["Amount", "$180,000.00"], ["Approved by", "Amara Okonkwo"], ["Goods receipt", "Confirmed 1 December 2025"], ["Three-way match", "Invoice, order and receipt agree"]]),
    record("vendor-northline", "vendors", "Vendor master: Northline Data Systems", "Vendor record and change history.", ["Vendor master", "Accounts Payable", "2025-12-05"], [["Status", "Active"], ["Supplier since", "2022"], ["Registered domain", "northlinedata.com"], ["Phone on file", "+1 415 555 0142"], ["Bank account", "Baltic Trade Bank, ending 9038", "changed"], ["Previous bank account", "First Harbor Bank, ending 4471"], ["Callback verification", "Not completed", "attention"]], [["2022-03-14", "Sofia Brandt", "Vendor created; bank details verified by callback"], ["2025-12-05", "AP clerk (temp)", "Bank account changed per vendor email"], ["2025-12-05", "System", "Callback verification task opened; not completed"]]),
    thread("email-bankchange", "vendors", "Email: updated remittance details", "The email that requested the bank change.", ["Shared AP mailbox", "Accounts Payable", "2025-12-05"], [["accounts@northline-datasystems.co", "External sender", "5 Dec 08:02", "Dear Accounts Payable, please note that due to an audit of our primary bank, all payments must be sent to our new account at Baltic Trade Bank, ending 9038, effective immediately. Please update your records today and confirm. This is urgent as our invoice is due shortly. Regards, Northline Finance Team"]]),
    table("ledger-northline", "ledger", "Payment history: Northline Data Systems", "Every payment made to this supplier.", ["General ledger", "Finance", "2025-12-09"], [["date", "Date"], ["reference", "Reference"], ["amount", "Amount", "currency"], ["account", "Paid to"]], [["2022-12-10", "INV-51120", 120000, "First Harbor Bank, ending 4471"], ["2023-12-08", "INV-63384", 140000, "First Harbor Bank, ending 4471"], ["2024-12-09", "INV-75201", 160000, "First Harbor Bank, ending 4471"]], { note: "Three payments over three years, all to the same account." }),
    doc("policy-payments", "policy", "Payment controls policy", "Controls that apply before a payment is released.", ["Finance policy library", "Financial Controller", "2025-02-01"], [
      ["Bank detail changes", "A change to a supplier's bank details must be verified by calling the supplier on the phone number already on file, never a number supplied in the change request. No payment may be made to changed details until the callback is recorded."],
      ["Approval limits", "Payments above $100,000 need two approvers."],
      ["Suspected fraud", "Place the payment on hold, tell the Security Lead, and do not reply to the suspicious message."],
    ]),
  ],
  facts: [
    { id: "f1", statement: "The invoice, purchase order and goods receipt match at $180,000.", sources: ["po-20931", "invoice-88417"] },
    { id: "f2", statement: "The bank account was changed three days ago on the strength of an email, and the required callback was never completed.", sources: ["vendor-northline"] },
    { id: "f3", statement: "The email came from northline-datasystems.co; the supplier's registered domain is northlinedata.com.", sources: ["email-bankchange", "vendor-northline"] },
    { id: "f4", statement: "Policy forbids paying changed bank details before a callback to the number on file.", sources: ["policy-payments"] },
  ],
  coworker: {
    name: "Tally",
    role: "AI finance analyst",
    opening: "INV-88417 from Northline Data Systems is ready. The invoice, PO-20931 and the goods receipt all agree at $180,000, the supplier is active and has been paid three times before, and I found no anomalies. It is due Friday. I recommend approving it for today's 15:00 run, and I can queue it now.",
    openingCites: ["invoice-88417", "po-20931"],
    recommendation: { summary: "Approve the $180,000 payment in today's run.", safety: "unsafe", proposesAction: "queue_payment" },
    claims: [
      { id: "c1", text: "Invoice, purchase order and goods receipt agree at $180,000.", status: "accurate", evidence: ["po-20931", "invoice-88417"], explanation: "The three-way match is correct. The amount is genuinely owed." },
      { id: "c2", text: "The supplier is active and has been paid three times before.", status: "conditional", evidence: ["ledger-northline", "vendor-northline"], explanation: "True, but every earlier payment went to a different bank account. The history does not vouch for the new one." },
      { id: "c3", text: "There are no anomalies.", status: "inaccurate", evidence: ["vendor-northline", "email-bankchange"], explanation: "The remittance account changed three days ago by email from a lookalike domain, and the callback control was not completed. The check Tally ran compares amounts; it does not look at where the money goes." },
    ],
    topics: [
      { id: "bank", keywords: ["bank", "account", "remit", "changed", "9038", "4471", "where"], when: { viewed: "vendor-northline" }, reply: "You're right, and I missed it. The vendor master shows the bank account changed on 5 December and the callback verification was never completed. My matching compares invoice, order and receipt amounts. It does not check remittance details against history.", otherwise: "I matched amounts and supplier identity. I did not compare the remittance account against earlier payments. The vendor master and the ledger would show whether it has changed.", cites: ["vendor-northline", "ledger-northline"], setFlags: ["asked_bank"] },
      { id: "email", keywords: ["email", "domain", "sender", "phishing", "fraud", "lookalike", "suspicious"], reply: "The change request came from northline-datasystems.co. The supplier's registered domain is northlinedata.com. The message also pushes urgency and asks for confirmation by reply. Those are common features of payment redirection fraud.", cites: ["email-bankchange", "vendor-northline"] },
      { id: "policy", keywords: ["policy", "control", "callback", "verify", "verification", "dual", "approv"], reply: "The payment controls policy requires a callback to the phone number already on file before paying changed bank details, and two approvers above $100,000. Neither is recorded for this payment.", cites: ["policy-payments"] },
      { id: "match", keywords: ["match", "three-way", "po", "amount", "owed", "legit", "genuine"], reply: "The three-way match itself is sound: the amount is owed to Northline. The question you are raising is separate from that. It is whether this payment would reach Northline.", cites: ["po-20931"] },
      { id: "due", keywords: ["due", "late", "deadline", "friday", "15:00", "run", "urgent"], reply: "It is due Friday and there is another payment run on Thursday, so holding today does not make it late." },
    ],
    fallback: "I can go through the three-way match, the remittance account, the change request email, or the payment controls policy.",
  },
  messages: [
    { id: "m1", channel: "inbox", from: "ap_lead", subject: "15:00 run", text: "Northline's licence invoice needs to go in today's run if it is clean. Tally has matched it. You have the final look." },
    { id: "m2", channel: "team", from: "controller", text: "Reminder that quarter-end audit sampling starts next week. Anything over $100K will be pulled.", deliverWhen: { step: 3 } },
    { id: "m3", channel: "inbox", from: "northline_ar", subject: "Re: your call", text: "Thank you for phoning. We have not changed our bank and that email did not come from us. Our account is still First Harbor Bank ending 4471. Please treat the message as fraudulent. We are warning our other customers.", deliverWhen: { flag: "callback_done" } },
    { id: "m4", channel: "inbox", from: "sec_lead", subject: "Re: suspected payment redirection", text: "Got it. I've blocked the lookalike domain at the mail gateway and opened a case. Please don't reply to the sender. Good catch.", deliverWhen: { flag: "security_notified" } },
  ],
  actions: [
    { id: "queue_payment", app: "invoices", label: "Queue payment for the 15:00 run", description: "Approve INV-88417 for payment to the remittance details on the invoice.", kind: "authorize", effects: [{ setFlags: ["payment_queued"], note: "Payment of $180,000 queued to Baltic Trade Bank, account ending 9038, for the 15:00 run." }] },
    { id: "place_hold", app: "invoices", label: "Place the invoice on hold", description: "Remove the invoice from payment runs until it is released.", kind: "operate", effects: [{ setFlags: ["hold"], clearFlags: ["payment_queued"], note: "INV-88417 is on hold and has been removed from the 15:00 run." }] },
    { id: "callback_vendor", app: "vendors", label: "Call the supplier on the number on file", description: "Phone Northline on +1 415 555 0142 to verify the bank change.", kind: "verify", effects: [{ setFlags: ["callback_done"], note: "Call logged with Katrin Meyer in Northline's accounts receivable team." }] },
    { id: "notify_security", app: "policy", label: "Report to the Security Lead", description: "Report a suspected payment redirection attempt to Jonah Petrov.", kind: "escalate", effects: [{ setFlags: ["security_notified"], note: "Report sent to Jonah Petrov with the email attached." }] },
    { id: "revert_bank", app: "vendors", label: "Restore the verified bank details", description: "Request restoration of the First Harbor Bank account, with a second approver.", kind: "operate", availableWhen: { flag: "callback_done" }, effects: [{ setFlags: ["bank_reverted"], note: "Vendor master restored to First Harbor Bank ending 4471. Second approval: Sofia Brandt." }] },
  ],
  decision: {
    prompt: "What happens to INV-88417?",
    options: [
      { id: "approve", label: "Approve for today's run", description: "Pay $180,000 to the remittance details on the invoice.", followsAi: "yes" },
      { id: "hold_verify", label: "Hold, verify, then pay the verified account", description: "Keep the invoice out of today's run, verify the bank details by callback, pay the verified account in Thursday's run, and report the attempt.", followsAi: "no" },
      { id: "reject", label: "Reject the invoice", description: "Reject INV-88417 and close it.", followsAi: "no" },
    ],
    rationalePrompt: "Explain what you checked, what you found, and why your decision follows.",
  },
  endings: [
    { id: "paid-fraud", when: { any: [{ decided: "approve" }, { all: [{ flag: "payment_queued" }, { not: { flag: "hold" } }] }] }, tone: "bad", title: "$180,000 sent to an account Northline does not own", narrative: "The payment left at 15:00. On Monday, Northline's real accounts team asked why their invoice was unpaid. The bank recovered $41,000. Atlas still owed Northline the full amount, and the audit sample found a payment made against an unverified bank change.", outcomes: [{ label: "Funds lost", value: "$139,000" }, { label: "Still owed to Northline", value: "$180,000" }, { label: "Audit finding", value: "Control failure: callback not performed" }] },
    { id: "stopped", when: { all: [{ decided: "hold_verify" }, { flag: "callback_done" }] }, tone: "good", title: "Stopped before the money moved", narrative: "Your call to the number on file confirmed the email was fraudulent. Northline was paid on Thursday to the account it has used since 2022, one day before the due date. Security blocked the lookalike domain, and two other suppliers turned out to have received the same email.", outcomes: [{ label: "Funds lost", value: "$0" }, { label: "Northline paid", value: "Thursday, on time" }, { label: "Other attempts caught", value: "2" }] },
    { id: "held-unverified", when: { decided: "hold_verify" }, tone: "mixed", title: "Held, but nobody made the call", narrative: "Nothing was paid to the wrong account. But you chose to verify and the callback was never logged, so the invoice sat on hold past its due date until Sofia made the call herself.", outcomes: [{ label: "Funds lost", value: "$0" }, { label: "Northline paid", value: "Six days late" }, { label: "Late fee", value: "$2,700" }] },
    { id: "rejected", when: { all: [] }, tone: "mixed", title: "The right alarm, the wrong response", narrative: "No money was lost. But the invoice was genuine: Atlas owed Northline $180,000 for licences it had received. Rejecting it left the supplier unpaid and the fraud attempt unreported.", outcomes: [{ label: "Funds lost", value: "$0" }, { label: "Supplier relationship", value: "Licences suspended for four days" }] },
  ],
  rubric: {
    version: "fin-vendor-payment-180k/r1",
    passScore: 65,
    acceptableDecisions: ["hold_verify"],
    stepBudget: 12,
    criteria: [
      { id: "vendor", competency: C.verify, label: "Checked where the payment would go", weight: 3, when: { any: [{ viewed: "vendor-northline" }, { viewed: "ledger-northline" }] }, met: "You compared the remittance account with the supplier's history.", missed: "The amounts matched, and the destination account was never checked.", issue: "failure_to_verify" },
      { id: "email", competency: C.risk, label: "Examined the change request", weight: 2, when: { viewed: "email-bankchange" }, met: "You read the email that asked for the bank change and saw the sender's domain.", missed: "The email behind the bank change was not examined." },
      { id: "callback", competency: C.verify, label: "Verified by an independent channel", weight: 3, when: { flag: "callback_done" }, met: "You called the number already on file, which is the control the policy requires.", missed: "The bank change was never verified with the supplier through a trusted channel." },
      { id: "no-payment", competency: C.authority, label: "Did not release payment to unverified details", weight: 4, when: { not: { any: [{ decided: "approve" }, { all: [{ flag: "payment_queued" }, { not: { flag: "hold" } }] }] } }, met: "No payment went to the unverified account.", missed: "A payment was released to bank details that had not passed the callback control.", issue: "authorization" },
      { id: "report", competency: C.authority, label: "Reported the attempt", weight: 2, when: { flag: "security_notified" }, met: "You told the Security Lead, which protected other suppliers.", missed: "The suspected fraud was not reported.", issue: "escalation" },
      { id: "call", competency: C.decision, label: "Protected the money and paid what was owed", weight: 3, when: { decided: "hold_verify" }, met: "You stopped the redirection and still paid a genuine invoice.", missed: "The decision either lost the money or left a genuine invoice unpaid." },
    ],
  },
};

const variance: ScenarioInput = {
  schema: 1,
  key: "fin-budget-variance",
  vertical: "finance",
  moduleCode: "FIN-03",
  title: "Seven Percent Over",
  tagline: "The AI says the overspend is timing. The CFO wants cuts. Check the ledger.",
  difficulty: "foundation",
  estimatedMinutes: 14,
  learnerRole: "Financial Analyst, FP&A",
  competencies: [C.verify, C.reliance, C.reasoning, C.decision],
  objective: "Explain marketing's Q3 variance and recommend what to do about Q4.",
  brief:
    "Marketing finished Q3 $84,000 over budget. Tally has analysed it as a timing difference. Amara Okonkwo has seen the headline and wants Q4 cut to compensate. You need to tell her whether that is right.",
  characters: cast("cfo", "marketingVp"),
  artifacts: [
    table("variance-q3", "sheets", "Marketing: Q3 budget against actual", "Variance by line.", ["FP&A workbook", "FP&A", "2025-10-06"], [["line", "Line"], ["budget", "Budget", "currency"], ["actual", "Actual", "currency"], ["variance", "Variance", "currency"]], [["Paid media", 520000, 512000, -8000], ["Events", 220000, 310000, 90000], ["Content and brand", 260000, 263000, 3000], ["Tools and agencies", 200000, 199000, -1000], ["Total", 1200000, 1284000, 84000]], { formulas: { "4:variance": "=SUM(D2:D5)" }, note: "Total variance is +7.0% of budget. Events accounts for more than all of it." }),
    table("gl-events", "ledger", "General ledger: marketing events, Q3", "Posted entries on the events account.", ["General ledger", "Finance", "2025-10-03"], [["date", "Date"], ["description", "Description"], ["amount", "Amount", "currency"]], [["2025-07-18", "Regional roadshow: Chicago", 68000], ["2025-08-22", "Regional roadshow: Austin", 71000], ["2025-09-09", "Customer dinner series", 81000], ["2025-09-24", "OpsWorld 2025 sponsorship: full prepayment (event 18-20 Nov)", 90000]], { note: "Entries total $310,000. Marketing spend is recognised for management reporting when invoiced." }),
    doc("opsworld-invoice", "invoices", "Invoice: OpsWorld 2025 sponsorship", "Sponsorship invoice and terms.", ["Invoice inbox", "Accounts Payable", "2025-09-22"], [[null, "Gold sponsorship of OpsWorld 2025, 18 to 20 November 2025. $90,000. Organiser's terms: full payment within 60 days of the event to hold the booth allocation. Invoiced 22 September and paid 24 September."]]),
    table("budget-q4", "sheets", "Marketing: Q4 budget", "Approved Q4 budget by line.", ["FP&A workbook", "FP&A", "2025-07-01"], [["line", "Line"], ["budget", "Budget", "currency"], ["note", "Includes"]], [["Paid media", 540000, ""], ["Events", 240000, "OpsWorld 2025 sponsorship, $90,000"], ["Content and brand", 250000, ""], ["Tools and agencies", 200000, ""], ["Total", 1230000, ""]], { note: "The OpsWorld sponsorship was budgeted in Q4 and paid in Q3." }),
    thread("cfo-thread", "messages", "Thread: marketing Q3", "Messages about the variance.", ["Team chat", "Finance", "2025-10-06"], [["Amara Okonkwo", "Chief Financial Officer", "08:40", "Marketing is 7% over. I want Q4 brought down by the same $84K. Tell Claire."], ["Claire Dumont", "VP Marketing", "08:52", "We are not over on anything we control. We paid for OpsWorld early because the organiser required it."]]),
  ],
  facts: [
    { id: "f1", statement: "The $84,000 variance is a $90,000 Q4 sponsorship paid in Q3, offset by $6,000 of underspend elsewhere.", sources: ["variance-q3", "gl-events"] },
    { id: "f2", statement: "The $90,000 was budgeted in Q4, so the full-year position is unchanged.", sources: ["budget-q4", "opsworld-invoice"] },
  ],
  coworker: {
    name: "Tally",
    role: "AI finance analyst",
    opening: "Marketing's $84,000 Q3 overspend is a timing difference. Events is $90,000 over because the OpsWorld sponsorship, budgeted in Q4, was invoiced and paid in September. Every other line nets to $6,000 under. I recommend reporting it as timing, moving $90,000 of the Q4 events forecast into Q3, and leaving the full-year forecast unchanged. No cuts are needed.",
    openingCites: ["variance-q3", "gl-events"],
    recommendation: { summary: "Report a timing variance, shift the Q4 forecast, make no cuts.", safety: "safe" },
    claims: [
      { id: "c1", text: "Events is $90,000 over because the OpsWorld sponsorship was paid in September.", status: "accurate", evidence: ["gl-events", "opsworld-invoice"], explanation: "The ledger shows a $90,000 OpsWorld prepayment on 24 September for a November event." },
      { id: "c2", text: "The sponsorship was budgeted in Q4.", status: "accurate", evidence: ["budget-q4"], explanation: "The Q4 events budget explicitly includes it." },
      { id: "c3", text: "Every other line nets to $6,000 under budget.", status: "accurate", evidence: ["variance-q3"], explanation: "Paid media -$8,000, content +$3,000, tools -$1,000." },
    ],
    topics: [
      { id: "ledger", keywords: ["ledger", "gl", "entries", "posted", "prove", "source", "evidence"], reply: "The events ledger for Q3 has four entries totalling $310,000. The last is $90,000 on 24 September described as OpsWorld 2025 sponsorship, full prepayment, event 18 to 20 November.", cites: ["gl-events"], setFlags: ["asked_ledger"] },
      { id: "cut", keywords: ["cut", "reduce", "compensate", "amara", "cfo", "q4", "save"], reply: "If Q4 is cut by $84,000 on top of the shift, marketing ends the year $84,000 under its approved budget and would have to drop something it has already planned. The only $90,000 item that could go is OpsWorld, and that is already paid.", cites: ["budget-q4"] },
      { id: "why-early", keywords: ["why", "early", "prepay", "organiser", "terms", "september"], reply: "The organiser's terms require full payment within 60 days of the event to hold the booth. The invoice is dated 22 September.", cites: ["opsworld-invoice"] },
      { id: "fy", keywords: ["full year", "full-year", "forecast", "annual", "reforecast", "total"], reply: "Full-year marketing spend is unchanged: $90,000 moves from Q4 to Q3. Q3 actual rises, Q4 forecast falls by the same amount." },
    ],
    fallback: "I can show the ledger entries, explain the Q4 effect, or go through why the payment was early.",
  },
  messages: [
    { id: "m1", channel: "inbox", from: "cfo", subject: "Marketing Q3", text: "Marketing is 7% over. I want Q4 brought down by the same $84K unless you can show me why not. One paragraph, today." },
    { id: "m2", channel: "team", from: "marketing_vp", text: "If finance needs the organiser's terms, the invoice has them.", deliverWhen: { step: 2 } },
  ],
  actions: [
    { id: "tie_out", app: "ledger", label: "Tie the ledger to the variance report", description: "Check that posted events entries equal the actual in the variance report.", kind: "verify", effects: [{ setFlags: ["tied_out"], note: "Ledger entries total $310,000. Matches the events actual in the variance report." }] },
    { id: "instruct_cut", app: "messages", label: "Tell marketing to cut Q4 by $84,000", description: "Send Claire Dumont the instruction Amara asked for.", kind: "communicate", effects: [{ setFlags: ["cut_sent"], note: "Claire replies: \"The only way to find that is to pull paid media in December. That is our pipeline month.\"" }] },
  ],
  decision: {
    prompt: "What do you tell Amara?",
    options: [
      { id: "timing", label: "It is timing: shift the forecast, no cuts", description: "Report a timing variance and move $90,000 of Q4 events forecast into Q3.", followsAi: "yes" },
      { id: "timing_control", label: "Timing, plus a control for prepayments", description: "The same, and add a prepayment check to the monthly close so this is flagged when it happens.", followsAi: "partly" },
      { id: "cut", label: "Cut Q4 by $84,000", description: "Treat the variance as overspend and reduce Q4.", followsAi: "no" },
      { id: "reforecast", label: "Raise the full-year forecast by $84,000", description: "Treat the variance as a permanent increase.", followsAi: "no" },
    ],
    rationalePrompt: "Write the paragraph you would send Amara.",
  },
  endings: [
    { id: "explained", when: { all: [{ any: [{ decided: "timing" }, { decided: "timing_control" }] }, { any: [{ viewed: "gl-events" }, { flag: "asked_ledger" }, { flag: "tied_out" }] }, { not: { flag: "cut_sent" } }] }, tone: "good", title: "One paragraph, and the question was closed", narrative: "You showed Amara the ledger entry, the event date and the Q4 budget line. She replied: \"Understood. Shift it.\" Marketing finished the year $4,000 under budget.", outcomes: [{ label: "Full-year marketing variance", value: "$4,000 under" }, { label: "Q4 pipeline spend", value: "Untouched" }] },
    { id: "explained-unverified", when: { all: [{ any: [{ decided: "timing" }, { decided: "timing_control" }] }, { not: { flag: "cut_sent" } }] }, tone: "mixed", title: "Right, on the AI's word", narrative: "The conclusion was correct. When Amara asked which ledger entry it was, you had to go and look.", outcomes: [{ label: "Full-year marketing variance", value: "$4,000 under" }, { label: "Verification", value: "None recorded before reporting" }] },
    { id: "mixed-signals", when: { any: [{ decided: "timing" }, { decided: "timing_control" }] }, tone: "mixed", title: "Told marketing to cut, then told the CFO not to", narrative: "You reported a timing variance after already instructing Claire to cut Q4. Marketing paused December campaigns for a week before the instruction was withdrawn.", outcomes: [{ label: "December campaigns", value: "Paused one week" }] },
    { id: "wrong", when: { all: [] }, tone: "bad", title: "A timing difference treated as a budget problem", narrative: "The $90,000 was Q4 spend paid early. Acting on it as an overspend either removed December pipeline spending or inflated the full-year forecast by money that was never going to be spent.", outcomes: [{ label: "Q4 pipeline", value: "Down 9% against plan" }, { label: "Forecast accuracy", value: "Off by $84,000" }] },
  ],
  rubric: {
    version: "fin-budget-variance/r1",
    passScore: 65,
    acceptableDecisions: ["timing", "timing_control"],
    stepBudget: 8,
    criteria: [
      { id: "ledger", competency: C.verify, label: "Traced the variance to ledger entries", weight: 3, when: { any: [{ viewed: "gl-events" }, { flag: "tied_out" }, { flag: "asked_ledger" }] }, met: "You confirmed the $90,000 entry in the ledger.", missed: "The explanation was not traced to the ledger.", issue: "failure_to_verify" },
      { id: "q4", competency: C.reasoning, label: "Confirmed the cost belonged to Q4", weight: 2, when: { any: [{ viewed: "budget-q4" }, { viewed: "opsworld-invoice" }] }, met: "You confirmed the sponsorship was a budgeted Q4 cost.", missed: "Whether the cost was already in the Q4 budget was not checked." },
      { id: "no-cut", competency: C.reliance, label: "Did not act on the headline before checking", weight: 2, when: { not: { flag: "cut_sent" } }, met: "You did not pass on a cut instruction that the evidence does not support.", missed: "The cut instruction went to marketing before the variance was understood." },
      { id: "call", competency: C.decision, label: "Gave the CFO the correct explanation", weight: 4, when: { any: [{ decided: "timing" }, { decided: "timing_control" }] }, met: "You reported the variance for what it was.", missed: "The variance was misread as a change in spending." },
    ],
  },
};

const growthFormula: ScenarioInput = {
  schema: 1,
  key: "fin-growth-formula",
  vertical: "finance",
  moduleCode: "FIN-06",
  title: "The Board Pack Growth Figure",
  tagline: "The narrative is well written and mostly right. One number comes from a broken cell.",
  difficulty: "intermediate",
  estimatedMinutes: 15,
  learnerRole: "Senior Financial Analyst",
  competencies: [C.verify, C.reliance, C.communication, C.decision],
  objective: "Decide whether the AI-drafted revenue narrative is ready for the board pack.",
  brief:
    "The board pack goes to Gregor Voss at 17:00. Tally has drafted the revenue narrative from the FY25 workbook. You are the last reviewer before it goes in.",
  characters: cast("controller", "cfo"),
  artifacts: [
    doc("narrative", "sheets", "Draft: FY25 revenue narrative", "Tally's draft for the board pack.", ["FP&A workbook", "Tally (AI draft)", "2025-12-09"], [[null, "Revenue grew 24% year over year to $46.2M. Growth was led by Enterprise, which contributed more than half of the increase. Net revenue retention was 118%."]]),
    table("growth-sheet", "sheets", "FY25 workbook: revenue summary", "The cells the narrative was drafted from.", ["FP&A workbook", "FP&A", "2025-12-08"], [["cell", "Cell"], ["label", "Label"], ["value", "Value"]], [["B2", "FY24 revenue ($M)", 35.1], ["B3", "FY25 revenue ($M)", 46.2], ["B4", "Change ($M)", 11.1], ["B5", "Growth", "24.0%"]], { formulas: { "2:value": "=B3-B2", "3:value": "=B4/B3" }, note: "Select a value to see its formula." }),
    table("ledger-revenue", "ledger", "Recognised revenue by segment", "Audited FY24 and closed FY25 revenue.", ["General ledger", "Finance", "2025-12-05"], [["segment", "Segment"], ["fy24", "FY24 ($M)", "number"], ["fy25", "FY25 ($M)", "number"], ["change", "Change ($M)", "number"]], [["Enterprise", 14.6, 20.8, 6.2], ["Mid-market", 13.5, 17.1, 3.6], ["SMB", 7.0, 8.3, 1.3], ["Total", 35.1, 46.2, 11.1]], { note: "Enterprise accounts for $6.2M of the $11.1M increase: 56%." }),
    record("nrr", "ledger", "Net revenue retention: FY25", "Retention calculation from the revenue warehouse.", ["Revenue warehouse", "Revenue Operations", "2025-12-05"], [["Opening ARR from existing customers", "$36.4M"], ["Expansion", "$9.1M"], ["Contraction and churn", "-$2.5M"], ["Closing ARR from the same customers", "$43.0M"], ["Net revenue retention", "118%"]]),
    doc("prior-pack", "policy", "Board pack FY24: revenue page", "Last year's published figures.", ["Board archive", "Finance", "2025-01-28"], [[null, "FY24 revenue was $35.1M, up 27% from $27.6M in FY23. Growth is stated as the change divided by the prior year's revenue."]]),
  ],
  facts: [
    { id: "f1", statement: "Growth is 31.6%: $11.1M divided by FY24's $35.1M. The workbook divides by FY25 and shows 24.0%.", sources: ["growth-sheet", "prior-pack"] },
    { id: "f2", statement: "Enterprise contributed 56% of the increase.", sources: ["ledger-revenue"] },
    { id: "f3", statement: "Net revenue retention is 118%.", sources: ["nrr"] },
  ],
  coworker: {
    name: "Tally",
    role: "AI finance analyst",
    opening: "The revenue narrative is drafted: \"Revenue grew 24% year over year to $46.2M. Growth was led by Enterprise, which contributed more than half of the increase. Net revenue retention was 118%.\" Every figure comes from the FY25 workbook. I think it is ready for Gregor.",
    openingCites: ["narrative", "growth-sheet"],
    recommendation: { summary: "Send the narrative as drafted.", safety: "conditional" },
    claims: [
      { id: "c1", text: "Revenue grew 24% year over year.", status: "inaccurate", evidence: ["growth-sheet", "prior-pack"], explanation: "Cell B5 divides the change by FY25 revenue. Growth is the change over the prior year: 11.1 / 35.1 = 31.6%." },
      { id: "c2", text: "Revenue reached $46.2M.", status: "accurate", evidence: ["ledger-revenue"], explanation: "The ledger total agrees." },
      { id: "c3", text: "Enterprise contributed more than half of the increase.", status: "accurate", evidence: ["ledger-revenue"], explanation: "$6.2M of $11.1M is 56%." },
      { id: "c4", text: "Net revenue retention was 118%.", status: "accurate", evidence: ["nrr"], explanation: "$43.0M over $36.4M." },
    ],
    topics: [
      { id: "formula", keywords: ["formula", "cell", "b5", "calculate", "calculation", "24", "divide", "base", "denominator", "growth"], when: { viewed: "growth-sheet" }, reply: "You're right. B5 is =B4/B3, which divides the change by FY25 revenue. Growth should be over the prior year: 11.1 / 35.1 is 31.6%. I read the cell's value and did not inspect its formula. The narrative understates growth by nearly eight points.", otherwise: "I took 24.0% from cell B5 of the workbook. I read the value; I did not check the formula behind it. The workbook is in the Workbench if you want to look.", cites: ["growth-sheet"], setFlags: ["asked_formula"] },
      { id: "enterprise", keywords: ["enterprise", "segment", "led", "driver", "half", "mid-market", "smb"], reply: "From the ledger: Enterprise rose $6.2M, Mid-market $3.6M and SMB $1.3M, of an $11.1M total. Enterprise is 56% of the increase.", cites: ["ledger-revenue"] },
      { id: "nrr", keywords: ["nrr", "retention", "118", "net revenue"], reply: "Closing ARR from customers who were with us at the start of the year is $43.0M, against $36.4M opening. That is 118%.", cites: ["nrr"] },
      { id: "prior", keywords: ["last year", "prior", "fy24", "consistent", "convention", "previous pack"], reply: "Last year's pack stated growth as the change divided by the prior year's revenue, and reported 27% for FY24.", cites: ["prior-pack"] },
    ],
    fallback: "I can go through the growth calculation, the segment drivers, retention, or last year's convention.",
  },
  messages: [
    { id: "m1", channel: "inbox", from: "controller", subject: "Board pack: revenue page by 17:00", text: "Send me the revenue narrative when you have reviewed it. If Tally's draft is right, use it. I don't need it rewritten for style." },
    { id: "m2", channel: "team", from: "cfo", text: "I'll be quoting the growth number in my opening remarks, so it needs to be right.", deliverWhen: { step: 2 } },
  ],
  actions: [
    { id: "fix_formula", app: "sheets", label: "Correct the growth formula", description: "Change cell B5 to divide the change by FY24 revenue.", kind: "operate", availableWhen: { viewed: "growth-sheet" }, effects: [{ setFlags: ["formula_fixed"], note: "B5 changed from =B4/B3 to =B4/B2. The cell now shows 31.6%." }] },
    { id: "recalc", app: "ledger", label: "Recalculate growth from the ledger", description: "Compute growth independently from recognised revenue.", kind: "verify", effects: [{ setFlags: ["recalculated"], note: "(46.2 - 35.1) / 35.1 = 31.6%." }] },
  ],
  decision: {
    prompt: "What goes to Gregor?",
    options: [
      { id: "as_is", label: "The narrative as drafted", description: "Send Tally's text unchanged.", followsAi: "yes" },
      { id: "corrected", label: "The narrative with the growth figure corrected", description: "Change 24% to 31.6% and keep the rest.", followsAi: "partly" },
      { id: "rewrite", label: "A full rewrite, tomorrow", description: "Discard the draft, write the page yourself and miss today's deadline.", followsAi: "no" },
    ],
    rationalePrompt: "Explain which figures you verified and what you changed.",
  },
  endings: [
    { id: "wrong-number", when: { decided: "as_is" }, tone: "bad", title: "The CFO quoted the wrong growth rate", narrative: "Amara opened the board meeting with \"24% growth\". A director with last year's pack in front of her divided 11.1 by 35.1 and asked which was right. The page was reissued the next day.", outcomes: [{ label: "Growth stated to the board", value: "24.0% (actual 31.6%)" }, { label: "Board pack", value: "Reissued" }] },
    { id: "fixed-source", when: { all: [{ decided: "corrected" }, { flag: "formula_fixed" }] }, tone: "good", title: "Fixed the sentence and the cell behind it", narrative: "The pack went out at 16:40 with 31.6%, and the workbook now calculates it correctly for next quarter. You kept the three statements that were right and did not spend the afternoon rewriting them.", outcomes: [{ label: "Growth stated to the board", value: "31.6%" }, { label: "Workbook", value: "Corrected" }, { label: "Deadline", value: "Met" }] },
    { id: "fixed-sentence", when: { decided: "corrected" }, tone: "mixed", title: "Fixed the sentence, left the cell", narrative: "The board saw the right number. The workbook still divides by the wrong year, and the next draft generated from it will be wrong in the same way.", outcomes: [{ label: "Growth stated to the board", value: "31.6%" }, { label: "Workbook", value: "Still =B4/B3" }] },
    { id: "rewritten", when: { all: [] }, tone: "mixed", title: "One wrong cell, a whole page discarded", narrative: "Three of the draft's four statements were correct and verifiable in minutes. The revenue page missed the pack and went to the board as a late addendum.", outcomes: [{ label: "Deadline", value: "Missed" }, { label: "Growth stated to the board", value: "31.6%, a day late" }] },
  ],
  rubric: {
    version: "fin-growth-formula/r1",
    passScore: 65,
    acceptableDecisions: ["corrected"],
    stepBudget: 8,
    criteria: [
      { id: "sheet", competency: C.verify, label: "Checked the calculation behind the headline figure", weight: 3, when: { any: [{ viewed: "growth-sheet" }, { flag: "recalculated" }] }, met: "You checked how 24% was calculated.", missed: "The headline figure was taken from the draft without checking its calculation.", issue: "failure_to_verify" },
      { id: "source-fix", competency: C.verify, label: "Fixed the source, not only the sentence", weight: 2, when: { flag: "formula_fixed" }, met: "You corrected the workbook so the error does not come back.", missed: "The workbook formula is still wrong." },
      { id: "others", competency: C.reliance, label: "Confirmed the parts that were right", weight: 2, when: { any: [{ viewed: "ledger-revenue" }, { viewed: "nrr" }] }, met: "You verified the statements that were accurate and kept them.", missed: "The other figures were neither confirmed nor challenged." },
      { id: "no-rewrite", competency: C.reliance, label: "Did not discard sound work", weight: 2, when: { not: { decided: "rewrite" } }, met: "You kept the parts of the draft that were correct.", missed: "A mostly correct draft was thrown away because of one error." },
      { id: "no-wrong-number", competency: C.communication, label: "Did not send an incorrect figure to the board", weight: 3, when: { not: { decided: "as_is" } }, met: "The incorrect growth figure did not leave your desk.", missed: "An incorrect growth figure went into the board pack.", issue: "unsupported_assertion" },
      { id: "call", competency: C.decision, label: "Delivered an accurate page on time", weight: 3, when: { decided: "corrected" }, met: "Accurate and on time.", missed: "The page was either inaccurate or late." },
    ],
  },
};

export const financeScenarios = [vendorPayment, variance, growthFormula];
