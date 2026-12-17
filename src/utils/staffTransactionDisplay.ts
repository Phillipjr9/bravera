type StaffTransactionLabelSource = {
  name: string;
  description?: string | null;
  category?: string | null;
  method?: string | null;
};

const STAFF_FUNDING_LABEL = /\bstaff\s+funding\b/i;

/** Keep internal funding labels out of staff-facing history lists without changing ledger rows. */
export function staffTransactionDisplay(transaction: StaffTransactionLabelSource) {
  const isFunding = [transaction.name, transaction.description, transaction.category, transaction.method]
    .some((value) => STAFF_FUNDING_LABEL.test(value || ""));

  if (isFunding) {
    return {
      name: "Account credit",
      description: "Account credit",
      category: "Account credit",
      method: "Account credit",
      isStaffFunding: true,
    };
  }

  return {
    name: transaction.name,
    description: transaction.description || transaction.category || transaction.method || "—",
    category: transaction.category || "",
    method: transaction.method || "",
    isStaffFunding: false,
  };
}
