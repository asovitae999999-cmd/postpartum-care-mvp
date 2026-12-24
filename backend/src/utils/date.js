const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidDateString(str) {
  if (typeof str !== 'string' || !DATE_REGEX.test(str)) {
    return false;
  }
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function formatDateUTC(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function todayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(dateStr, offsetDays) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return formatDateUTC(dt);
}

function expandStayDates(checkinDate, nights) {
  const dates = [];
  for (let i = 0; i < nights; i += 1) {
    dates.push(addDays(checkinDate, i));
  }
  return dates;
}

function getAvailabilityMark(remainingSlots) {
  if (remainingSlots >= 2) return '○';
  if (remainingSlots === 1) return '△';
  return '×';
}

module.exports = {
  isValidDateString,
  todayDateString,
  addDays,
  expandStayDates,
  getAvailabilityMark,
};
