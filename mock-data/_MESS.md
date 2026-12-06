# Deliberate defects in this dataset

- jobs.csv: one row column-shifted, one impossible date
- calls: a month re-delivered as *_RESEND.csv, byte-identical
- technician names differ between servicetitan/technicians.csv and quickbooks/payroll.csv, with no shared key
- equipment fields are incompletely populated at field level
- a share of calls have source null or "Direct" (two distinct failure modes)
- refund invoices carry negative amounts
- ServiceTitan and QuickBooks revenue do not tie
- lsa_leads / marketplace_leads have NO ROWS before their start months
