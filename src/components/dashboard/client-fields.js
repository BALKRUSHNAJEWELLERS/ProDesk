export const BUSINESS_TYPES = [
  "Individual",
  "Proprietorship",
  "Partnership",
  "LLP",
  "Company",
  "HUF",
  "Trust",
  "Society",
  "Other",
];

/** ApiForm fields to add a client, or to edit `client`. The saved PAN is never sent to the form. */
export function clientFields(c) {
  return [
    { name: "displayName", label: "Client name", required: true, wide: true, value: c?.displayName },
    { name: "contactPerson", label: "Contact person", nullable: true, value: c?.contactPerson },
    { name: "phone", label: "Phone", type: "tel", nullable: true, value: c?.phone },
    { name: "email", label: "Email", type: "email", nullable: true, wide: true, value: c?.email },
    { name: "businessName", label: "Business name", nullable: true, value: c?.businessName },
    {
      name: "type",
      label: "Business type",
      type: "select",
      nullable: true,
      options: [
        ...BUSINESS_TYPES,
        ...(c?.type && !BUSINESS_TYPES.includes(c.type) ? [c.type] : []), // older free-text values
      ].map((v) => [v, v]),
      value: c?.type,
    },
    {
      name: "pan",
      label: "PAN",
      placeholder: "ABCDE1234F",
      hint: c?.panMasked ? `Saved: ${c.panMasked}. Leave empty to keep it.` : "Only if your work needs it.",
    },
    { name: "gstin", label: "GSTIN", nullable: true, value: c?.gstin, hint: "If registered for GST" },
    { name: "address", label: "Address", type: "textarea", nullable: true, value: c?.address },
    {
      name: "tags",
      label: "Tags",
      type: "tags",
      hint: "Comma separated",
      wide: true,
      value: c?.tags?.join(", "),
    },
    {
      name: "notes",
      label: "Summary",
      type: "textarea",
      nullable: true,
      value: c?.notes,
      hint: "Private to your team. Use the Notes tab for dated notes.",
    },
  ];
}
