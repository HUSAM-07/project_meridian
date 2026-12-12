/**
 * Scheduled BLS release dates (08:30 ET), from the official schedules:
 * bls.gov/schedule/news_release/cpi.htm and empsit.htm, read 2026-12-12.
 * FRED's /release/dates only lists future dates once BLS loads them, so these fill the gap.
 * Extend each December when BLS publishes the next year.
 */
export const BLS_CPI_DATES: readonly string[] = [
  "2027-01-13", "2027-02-11", "2027-03-10", "2027-04-13", "2027-05-12", "2027-06-10",
  "2027-07-14", "2027-08-11", "2027-09-14", "2027-10-14", "2027-11-10", "2027-12-10",
];

export const BLS_EMPSIT_DATES: readonly string[] = [
  "2027-01-08", "2027-02-05", "2027-03-05", "2027-04-02", "2027-05-07", "2027-06-04",
  "2027-07-02", "2027-08-06", "2027-09-03", "2027-10-08", "2027-11-05", "2027-12-03",
];
