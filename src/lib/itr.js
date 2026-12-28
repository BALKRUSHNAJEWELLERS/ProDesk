// Kinds of income people can tick when registering interest in ITR filing.
export const ITR_SOURCES = [
  ["SALARY", "Salary or pension"],
  ["BUSINESS", "Business"],
  ["PROFESSION", "Profession or freelance work"],
  ["CAPITAL_GAINS", "Sale of shares, funds or property"],
  ["HOUSE_PROPERTY", "Rent"],
  ["OTHER", "Interest or other income"],
];
export const sourceLabels = (ids) => ITR_SOURCES.filter(([id]) => ids.includes(id)).map(([, label]) => label);
