// Built-in workflow templates. A practice copies one into its workspace and edits it there.
// They are starting points for organising work, not a statement of current legal requirements.
const doc = (category, title, description, offsetDays = 2) => ({
  kind: "DOCUMENT_REQUEST",
  category,
  title,
  description,
  offsetDays,
});

export const starterTemplates = [
  {
    key: "gst-registration",
    name: "GST registration",
    description: "Collect documents, review them, file the application and update the client.",
    items: [
      {
        title: "Create client",
        description: "Check the client's name, contact details, business type and address.",
        checklist: ["Name and contact saved", "Business name and type saved", "Address saved"],
      },
      doc("PAN", "PAN card", "Of the owner or the business."),
      doc(
        "AADHAAR",
        "Aadhaar card (masked copy)",
        "Please share a masked copy that shows only the last four digits.",
      ),
      doc(
        "BUSINESS_REGISTRATION",
        "Address proof of the business",
        "For example an electricity bill, or a rent agreement with consent.",
      ),
      doc("BANK_STATEMENT", "Bank details", "A cancelled cheque or the first page of a bank statement."),
      {
        title: "Review documents",
        description: "Check that every document is readable and the details match.",
        offsetDays: 3,
        priority: "HIGH",
      },
      {
        title: "Complete checklist",
        offsetDays: 5,
        priority: "HIGH",
        checklist: [
          "Application details entered",
          "Documents uploaded to the GST portal",
          "Application submitted",
          "Reference number recorded in notes",
        ],
      },
      {
        title: "Update client",
        description: "Share the outcome and the next steps.",
        offsetDays: 7,
        clientVisible: true,
        notifyClient: true,
      },
    ],
  },
  {
    key: "gst-return",
    name: "GST return filing",
    description: "One return period, from collecting invoices to sharing the acknowledgement.",
    items: [
      doc("INVOICE", "Sales invoices for the period", undefined, 2),
      doc("INVOICE", "Purchase invoices for the period", undefined, 2),
      {
        title: "Reconcile sales and purchases",
        offsetDays: 4,
        checklist: ["Sales matched to books", "Input credit checked", "Differences discussed with client"],
      },
      { title: "File the return", offsetDays: 6, priority: "HIGH" },
      { title: "Share acknowledgement", offsetDays: 7, clientVisible: true, notifyClient: true },
    ],
  },
  {
    key: "itr-filing",
    name: "Income tax return",
    description: "Individual or business return, from documents to e-verification.",
    items: [
      doc("TAX", "Form 16 or income details", undefined, 3),
      doc("BANK_STATEMENT", "Bank statements for the year", undefined, 3),
      doc("TAX", "Investment and deduction proofs", undefined, 3),
      { title: "Compare with AIS and Form 26AS", offsetDays: 5 },
      { title: "Prepare computation and get approval", offsetDays: 7, priority: "HIGH", clientVisible: true },
      {
        title: "File and verify the return",
        offsetDays: 9,
        priority: "HIGH",
        checklist: ["Return filed", "E-verification completed", "Acknowledgement saved to documents"],
        clientVisible: true,
        notifyClient: true,
      },
    ],
  },
  {
    key: "company-registration",
    name: "Private limited company registration",
    description: "Name, documents, incorporation and handover.",
    items: [
      { title: "Agree company name options", offsetDays: 1, clientVisible: true },
      doc("PAN", "PAN of all directors"),
      doc(
        "OTHER",
        "Identity and address proof of all directors",
        "Please share masked copies of Aadhaar cards.",
      ),
      doc("BUSINESS_REGISTRATION", "Registered office proof", "Utility bill and owner's consent."),
      { title: "Obtain digital signatures", offsetDays: 5 },
      { title: "Prepare incorporation documents", offsetDays: 8, priority: "HIGH" },
      { title: "File incorporation forms", offsetDays: 10, priority: "HIGH" },
      {
        title: "Hand over company documents",
        offsetDays: 20,
        checklist: ["Certificate of incorporation", "PAN and TAN", "MoA and AoA"],
        clientVisible: true,
        notifyClient: true,
      },
    ],
  },
];
