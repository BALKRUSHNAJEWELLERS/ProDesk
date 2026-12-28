// Development seed: a fictional catalogue and a handful of FICTIONAL, already-verified professionals so the
// public website has something to show. Not for production: refuses to run when NODE_ENV=production.
// Run with: npm run db:seed   (idempotent; safe to re-run)
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import { categories, services } from "./catalogue.mjs";

if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed demo data in production");

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

// slug, name, role/profession, headline, bio, city, state, years, languages, quals, expertise, fee, services[[slug, from]]
const pros = [
  [
    "asha-verma-ca",
    "Asha Verma",
    "CHARTERED_ACCOUNTANT",
    "GST and income tax for small businesses",
    "I help small businesses and salaried professionals stay compliant without the jargon. Most of my work is GST, ITR and year-end planning.",
    "Ahmedabad",
    "Gujarat",
    12,
    ["English", "Hindi", "Gujarati"],
    ["B.Com", "ACA"],
    ["GST", "Income tax", "Tax planning"],
    1500,
    [
      ["gst-registration", 2000],
      ["gst-returns", 1500],
      ["itr-filing", 1200],
      ["tax-planning", 3000],
    ],
    "ICAI",
  ],
  [
    "rohan-mehta-advocate",
    "Rohan Mehta",
    "ADVOCATE",
    "Commercial contracts and property matters",
    "Advocate practising before the district courts, with a focus on commercial contracts and property documentation.",
    "Surat",
    "Gujarat",
    9,
    ["English", "Gujarati", "Hindi"],
    ["LLB", "LLM"],
    ["Contracts", "Property law"],
    2500,
    [["contract-review", 3000]],
    "Bar Council of Gujarat",
  ],
  [
    "kavita-nair-cs",
    "Kavita Nair",
    "COMPANY_SECRETARY",
    "Company incorporation and ROC compliance",
    "Company secretary supporting startups from incorporation through annual compliance.",
    "Bengaluru",
    "Karnataka",
    7,
    ["English", "Malayalam", "Kannada"],
    ["B.Com", "CS"],
    ["Startup compliance", "ROC filings"],
    2000,
    [
      ["company-registration", 6000],
      ["llp-registration", 5000],
      ["roc-compliance", 4000],
    ],
    "ICSI",
  ],
  [
    "imran-shaikh-tax",
    "Imran Shaikh",
    "TAX_CONSULTANT",
    "Income tax notices and assessments",
    "Tax consultant helping individuals and traders respond to notices and plan their filings.",
    "Mumbai",
    "Maharashtra",
    15,
    ["English", "Hindi", "Urdu", "Marathi"],
    ["B.Com", "DTL"],
    ["Tax notices", "Assessments", "Income tax"],
    1000,
    [
      ["itr-filing", 900],
      ["tax-planning", 2000],
    ],
    "Income Tax Practitioners Association",
  ],
  [
    "priya-iyer-accountant",
    "Priya Iyer",
    "ACCOUNTANT",
    "Bookkeeping and payroll for startups",
    "Accountant running books and payroll for a small set of early-stage companies.",
    "Chennai",
    "Tamil Nadu",
    6,
    ["English", "Tamil"],
    ["B.Com", "Tally certified"],
    ["Bookkeeping", "Payroll"],
    800,
    [
      ["bookkeeping", 5000],
      ["payroll", 3000],
    ],
    "Tally Education",
  ],
  [
    "vikram-rao-ca",
    "Vikram Rao",
    "CHARTERED_ACCOUNTANT",
    "Audit and assurance for mid-size firms",
    "Chartered accountant focused on statutory and tax audits.",
    "Hyderabad",
    "Telangana",
    18,
    ["English", "Telugu", "Hindi"],
    ["B.Com", "FCA"],
    ["Audit", "Tax audit"],
    3000,
    [
      ["tax-audit", 15000],
      ["gst-returns", 2000],
    ],
    "ICAI",
    false,
  ],
  [
    "sneha-kulkarni-ca",
    "Sneha Kulkarni",
    "CHARTERED_ACCOUNTANT",
    "Startup finance and business setup",
    "I work with first-time founders on choosing a structure, registering and setting up clean books.",
    "Pune",
    "Maharashtra",
    5,
    ["English", "Marathi", "Hindi"],
    ["B.Com", "ACA"],
    ["Startup compliance", "Business setup"],
    1800,
    [
      ["company-registration", 7000],
      ["bookkeeping", 4500],
      ["gst-registration", 1800],
    ],
    "ICAI",
  ],
  [
    "arjun-desai-tax",
    "Arjun Desai",
    "TAX_CONSULTANT",
    "Salaried and freelancer tax filing",
    "Simple, accurate filing for salaried people, freelancers and small traders.",
    "Ahmedabad",
    "Gujarat",
    8,
    ["English", "Gujarati"],
    ["B.Com", "M.Com"],
    ["Income tax", "Freelancer taxation"],
    700,
    [
      ["itr-filing", 800],
      ["tax-planning", 1500],
    ],
    "Income Tax Practitioners Association",
  ],
  [
    "neha-kapoor-lawyer",
    "Neha Kapoor",
    "LAWYER",
    "Employment and company law documentation",
    "Lawyer working on employment agreements, policies and company documentation.",
    "Delhi",
    "Delhi",
    10,
    ["English", "Hindi"],
    ["BA LLB"],
    ["Employment law", "Contracts"],
    2000,
    [["contract-review", 2500]],
    "Bar Council of Delhi",
  ],
  [
    "farhan-ali-business",
    "Farhan Ali",
    "BUSINESS_CONSULTANT",
    "Business plans and process improvement",
    "Business consultant helping small manufacturers and shops plan and organise their growth.",
    "Jaipur",
    "Rajasthan",
    11,
    ["English", "Hindi"],
    ["MBA"],
    ["Business planning", "Operations"],
    1200,
    [["business-plan", 8000]],
    "Demo Consultants Forum",
  ],
  [
    "meera-joshi-finance",
    "Meera Joshi",
    "FINANCIAL_ADVISOR",
    "Financial plans for families and founders",
    "Fee-only financial advisor preparing written plans for families and first-time founders.",
    "Pune",
    "Maharashtra",
    13,
    ["English", "Marathi", "Hindi"],
    ["MBA Finance", "CFP"],
    ["Financial planning"],
    2200,
    [["financial-plan", 10000]],
    "SEBI (demo)",
  ],
];

const unusableHash = await hash(randomBytes(32).toString("hex"), {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
});

const cat = {};
for (const c of categories)
  cat[c.slug] = await db.category.upsert({ where: { slug: c.slug }, update: c, create: c });
const svc = {};
for (const [cs, slug, name, summary] of services)
  svc[slug] = await db.service.upsert({
    where: { slug },
    update: { name, summary, isActive: true },
    create: { slug, name, summary, categoryId: cat[cs].id },
  });

let made = 0;
for (const [
  slug,
  name,
  profession,
  headline,
  bio,
  city,
  state,
  years,
  languages,
  qualifications,
  expertise,
  fee,
  offer,
  body,
  accepting = true,
] of pros) {
  const email = `${slug}@demo.invalid`;
  if (await db.user.findUnique({ where: { email } })) continue;
  await db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email,
        name,
        passwordHash: unusableHash,
        role: profession,
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
      },
    });
    const ws = await tx.workspace.create({ data: { name: `${name} (demo)` } });
    await tx.membership.create({ data: { userId: user.id, workspaceId: ws.id, role: "OWNER" } });
    const profile = await tx.professionalProfile.create({
      data: {
        userId: user.id,
        workspaceId: ws.id,
        slug,
        profession,
        headline,
        bio,
        city,
        state,
        experienceYears: years,
        languages,
        qualifications,
        expertise,
        feeFrom: fee,
        isListed: true,
        acceptingClients: accepting,
        availabilityNote: accepting
          ? "Usually replies within a working day"
          : "Not taking new clients right now",
      },
    });
    await tx.verificationSubmission.create({
      data: {
        profileId: profile.id,
        registrationBody: body,
        registrationNumber: `DEMO-${slug}`,
        status: "APPROVED",
        decidedAt: new Date(),
        decisionNote: "Demo data",
      },
    });
    for (const [s, from] of offer)
      await tx.workspaceService.create({
        data: { workspaceId: ws.id, serviceId: svc[s].id, priceFrom: from },
      });
  });
  made++;
}

// Weekly bookable hours for demo professionals that have none yet: Mon-Fri 10-13 and 15-18, some Saturdays
const at = (h) => h * 60;
for (const [i, [slug]] of pros.entries()) {
  const profile = await db.professionalProfile.findFirst({
    where: { slug, user: { email: `${slug}@demo.invalid` }, availability: { none: {} } },
  });
  if (!profile) continue;
  const days = i % 2 ? [1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6];
  await db.availabilityRule.createMany({
    data: days.flatMap((weekday) => [
      { profileId: profile.id, weekday, startMin: at(10), endMin: at(13) },
      ...(weekday === 6 ? [] : [{ profileId: profile.id, weekday, startMin: at(15), endMin: at(18) }]),
    ]),
  });
}
console.log(
  `Seed done: ${categories.length} categories, ${services.length} services, ${made} new demo professionals (${pros.length - made} already present).`,
);
await db.$disconnect();
