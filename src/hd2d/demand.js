// @ts-check
/**
 * Passenger demand over the day: how many people travel at a given time of a given day type, relative to
 * the ordinary daytime level of the passengers settings (rush hours on weekdays, the shopping afternoon on
 * Saturdays, a quiet Sunday). Pure logic, no DOM and no WebGL.
 */

/** @typedef {import('../settings/settings.js').Settings['demand']} DemandSettings */
/** @typedef {import('../common/service.js').DayType} DayType */

/**
 * Demand factors of one day type, one per hour of the day (index 0 = 00:00).
 * @param {DemandSettings[DayType]} profile
 * @returns {number[]}
 */
export function hourlyFactors(profile) {
  const {
    h00,
    h01,
    h02,
    h03,
    h04,
    h05,
    h06,
    h07,
    h08,
    h09,
    h10,
    h11,
    h12,
    h13,
    h14,
    h15,
    h16,
    h17,
    h18,
    h19,
    h20,
    h21,
    h22,
    h23,
  } = profile;
  return [
    h00,
    h01,
    h02,
    h03,
    h04,
    h05,
    h06,
    h07,
    h08,
    h09,
    h10,
    h11,
    h12,
    h13,
    h14,
    h15,
    h16,
    h17,
    h18,
    h19,
    h20,
    h21,
    h22,
    h23,
  ];
}

/**
 * Demand factor at a time of a day type: linear between two hours, 23:00 joining the next 00:00; times
 * past midnight (timetables go beyond 24:00) count on the same day. Without a day type, the ordinary level.
 * @param {DemandSettings} demand @param {DayType | null} dayType @param {number} time s since midnight
 */
export function demandFactor(demand, dayType, time) {
  if (!dayType) return 1;
  const hours = hourlyFactors(demand[dayType]);
  const day = 86400;
  const t = (((time % day) + day) % day) / 3600;
  const h = Math.floor(t);
  return hours[h] + (hours[(h + 1) % 24] - hours[h]) * (t - h);
}
