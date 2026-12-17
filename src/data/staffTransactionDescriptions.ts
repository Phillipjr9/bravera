export type StaffTransactionDescription = {
  name: string;
  direction: "credit" | "debit";
  shortDescription: string;
};

/** Funding is credit-only; keep these labels accurate for a posted credit. */
export const STAFF_FUNDING_DESCRIPTIONS: StaffTransactionDescription[] = [
  { name: "Memo Deposit", direction: "credit", shortDescription: "Deposit credit recorded by memo entry." },
  { name: "Direct Deposit", direction: "credit", shortDescription: "Funds received electronically from the payer." },
  { name: "DDA Deposit", direction: "credit", shortDescription: "Deposit credited to the demand deposit account." },
  { name: "Mobile Check Deposit", direction: "credit", shortDescription: "Check funds deposited using mobile deposit." },
  { name: "Cash Deposit", direction: "credit", shortDescription: "Cash deposit credited to the account." },
  { name: "Remote Deposit Capture", direction: "credit", shortDescription: "Check deposit received through remote deposit capture." },
  { name: "ACH Credit", direction: "credit", shortDescription: "Electronic credit received through the ACH network." },
  { name: "Payroll Deposit", direction: "credit", shortDescription: "Payroll funds received from the employer." },
  { name: "Government Benefit Deposit", direction: "credit", shortDescription: "Government benefit payment credited to the account." },
  { name: "Social Security Deposit", direction: "credit", shortDescription: "Social Security benefit payment credited to the account." },
  { name: "Tax Refund Deposit", direction: "credit", shortDescription: "Tax refund funds credited to the account." },
  { name: "Wire Transfer Credit", direction: "credit", shortDescription: "Incoming wire transfer credited to the account." },
  { name: "Internal Transfer Credit", direction: "credit", shortDescription: "Funds transferred into the account from another account." },
  { name: "Savings Transfer Credit", direction: "credit", shortDescription: "Funds transferred into the account from savings." },
  { name: "Interest Credit", direction: "credit", shortDescription: "Interest earnings credited to the account." },
  { name: "Dividend Credit", direction: "credit", shortDescription: "Dividend payment credited to the account." },
  { name: "Refund Credit", direction: "credit", shortDescription: "Refund funds credited back to the account." },
  { name: "Dispute Credit", direction: "credit", shortDescription: "Dispute-related credit posted to the account." },
  { name: "Insurance Claim Credit", direction: "credit", shortDescription: "Insurance claim payment credited to the account." },
  { name: "Loan Proceeds Credit", direction: "credit", shortDescription: "Loan proceeds credited to the account." },
  { name: "Rebate Credit", direction: "credit", shortDescription: "Rebate funds credited to the account." },
  { name: "Bonus Deposit", direction: "credit", shortDescription: "Bonus payment credited to the account." },
  { name: "Other Credit", direction: "credit", shortDescription: "Other authorized credit posted to the account." },
];

/** Presets for manual history entries, including both credits and debits. */
export const STAFF_HISTORY_DESCRIPTIONS: StaffTransactionDescription[] = [
  ...STAFF_FUNDING_DESCRIPTIONS,
  { name: "DDA Withdrawal", direction: "debit", shortDescription: "Withdrawal debited from the demand deposit account." },
  { name: "ATM Withdrawal", direction: "debit", shortDescription: "Cash withdrawal made at an automated teller machine." },
  { name: "Debit Card Purchase", direction: "debit", shortDescription: "Purchase made with the account debit card." },
  { name: "ACH Withdrawal", direction: "debit", shortDescription: "Electronic withdrawal sent through the ACH network." },
  { name: "Check Payment", direction: "debit", shortDescription: "Payment made by check and debited from the account." },
  { name: "Bill Payment", direction: "debit", shortDescription: "Bill payment debited from the account." },
  { name: "Wire Transfer Debit", direction: "debit", shortDescription: "Outgoing wire transfer debited from the account." },
  { name: "Internal Transfer Debit", direction: "debit", shortDescription: "Funds transferred out to another account." },
  { name: "Loan Payment", direction: "debit", shortDescription: "Loan payment debited from the account." },
  { name: "Monthly Maintenance Fee", direction: "debit", shortDescription: "Monthly account maintenance fee debited from the account." },
  { name: "Overdraft Fee", direction: "debit", shortDescription: "Overdraft fee debited from the account." },
  { name: "ATM Fee", direction: "debit", shortDescription: "Automated teller machine fee debited from the account." },
  { name: "Wire Transfer Fee", direction: "debit", shortDescription: "Wire transfer service fee debited from the account." },
  { name: "Service Fee", direction: "debit", shortDescription: "Account service fee debited from the account." },
  { name: "Returned Payment Fee", direction: "debit", shortDescription: "Returned payment fee debited from the account." },
  { name: "Account Adjustment Debit", direction: "debit", shortDescription: "Authorized account adjustment debited from the account." },
  { name: "Other Withdrawal", direction: "debit", shortDescription: "Other authorized withdrawal debited from the account." },
];

export function staffHistoryShortDescription(name: string, direction: "credit" | "debit") {
  return STAFF_HISTORY_DESCRIPTIONS.find((item) => item.name === name && item.direction === direction)?.shortDescription
    || `Authorized ${direction} recorded as ${name}.`;
}
