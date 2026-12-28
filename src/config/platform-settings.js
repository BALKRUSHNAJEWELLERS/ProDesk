// Settings an administrator can change while the platform runs. Anything not saved has its default here.
// Used by the server (validation) and by the settings form. Never put secrets here: those are environment variables.
export const PLATFORM_SETTINGS = {
  clientSignups: {
    label: "Clients can create accounts",
    type: "boolean",
    default: true,
  },
  professionalSignups: {
    label: "Professionals can create accounts",
    type: "boolean",
    default: true,
  },
  itrInterest: {
    label: "People can register interest in ITR filing",
    type: "boolean",
    default: true,
  },
  enforcePlanLimits: {
    label: "Enforce plan limits",
    type: "boolean",
    default: false,
  },
  notice: {
    label: "Notice on every dashboard",
    type: "text",
    max: 300,
    default: "",
    hint: "For example planned maintenance. Leave empty for no notice.",
  },
  contactEmail: {
    label: "Contact email",
    type: "email",
    max: 254,
    default: "",
    hint: "Shown on the public contact page. Leave empty to hide it.",
  },
  contactPhone: { label: "Contact phone", type: "text", max: 40, default: "" },
  contactAddress: { label: "Office address", type: "text", max: 300, default: "" },
};
export const SETTING_DEFAULTS = Object.fromEntries(
  Object.entries(PLATFORM_SETTINGS).map(([k, s]) => [k, s.default]),
);
