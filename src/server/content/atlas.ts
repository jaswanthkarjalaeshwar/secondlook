/**
 * Atlas: the fictional company every scenario takes place in.
 *
 * All figures are synthetic. They are defined once here so that the same customer, incident,
 * supplier or revenue number reads identically in every department's scenarios.
 */
export const ATLAS = {
  company: "Atlas",
  product: "Atlas Flow",
  description: "Atlas sells Atlas Flow, a work-management and reporting platform used by operations teams at mid-market and enterprise companies.",
  fiscal: { fy24RevenueM: 35.1, fy25RevenueM: 46.2, netRevenueRetentionPct: 118 },
  accounts: {
    total: 1840,
    segments: [
      { name: "SMB", accounts: 1310, arrSharePct: 18 },
      { name: "Mid-market", accounts: 420, arrSharePct: 37 },
      { name: "Enterprise", accounts: 110, arrSharePct: 45 },
    ],
  },
  customers: {
    meridian: { name: "Meridian Freight", segment: "Enterprise", arrUsd: 750_000, renewal: "2026-03-31", csm: "you" },
    halden: { name: "Halden Clinics", segment: "Mid-market", arrUsd: 96_000 },
    brightwater: { name: "Brightwater Utilities", segment: "Enterprise", arrUsd: 410_000 },
  },
  incidents: {
    reporting: { id: "INC-2291", title: "Scheduled report exports delayed or failing", service: "report-exporter" },
    exportsDown: { id: "INC-2317", title: "Report exports down for nine hours on 3 December", service: "report-exporter" },
    checkout: { id: "INC-2304", title: "Marketplace checkout errors after deploy", service: "checkout-service" },
  },
  suppliers: {
    northline: { name: "Northline Data Systems", domain: "northlinedata.com", po: "PO-20931", invoice: "INV-88417", amountUsd: 180_000 },
  },
  people: {
    ceo: { id: "ceo", name: "Dana Whitfield", title: "Chief Executive Officer" },
    cpo: { id: "cpo", name: "Rafael Ortiz", title: "Chief Product Officer" },
    engLead: { id: "eng_lead", name: "Priya Raman", title: "Engineering Manager, Platform" },
    designLead: { id: "design_lead", name: "Tomas Lindqvist", title: "Design Lead" },
    vpCs: { id: "vp_cs", name: "Helen Abara", title: "VP Customer Success" },
    supportEng: { id: "support_eng", name: "Marcus Lee", title: "Support Engineer" },
    pm: { id: "pm", name: "Ines Carvalho", title: "Senior Product Manager, Identity" },
    controller: { id: "controller", name: "Gregor Voss", title: "Financial Controller" },
    cfo: { id: "cfo", name: "Amara Okonkwo", title: "Chief Financial Officer" },
    apLead: { id: "ap_lead", name: "Sofia Brandt", title: "Accounts Payable Lead" },
    secLead: { id: "sec_lead", name: "Jonah Petrov", title: "Security Lead" },
    sre: { id: "sre", name: "Wei Zhang", title: "Staff Site Reliability Engineer" },
    staffEng: { id: "staff_eng", name: "Olu Adeyemi", title: "Staff Engineer, Data" },
    marketingVp: { id: "marketing_vp", name: "Claire Dumont", title: "VP Marketing" },
  },
} as const;

type PersonKey = keyof typeof ATLAS.people;
export const cast = (...keys: PersonKey[]) => keys.map((k) => ({ ...ATLAS.people[k] }));
