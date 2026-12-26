export function buildRentScheduleEntries(
  tenancyId: string,
  startDate: Date,
  endDate: Date,
  monthlyRent: unknown,
  rentDueDay?: number | null,
): {
  tenancyId: string;
  dueDate: Date;
  amount: number;
  status: 'PENDING';
}[] {
  const amount = Number(monthlyRent);
  const payments: {
    tenancyId: string;
    dueDate: Date;
    amount: number;
    status: 'PENDING';
  }[] = [];

  const startYear = startDate.getUTCFullYear();
  const startMonth = startDate.getUTCMonth();
  const startDay = startDate.getUTCDate();
  const startMidnightUtc = Date.UTC(startYear, startMonth, startDay);
  const endMidnightUtc = Date.UTC(
    endDate.getUTCFullYear(),
    endDate.getUTCMonth(),
    endDate.getUTCDate(),
  );

  const rawDueDay = rentDueDay ?? startDay;
  const resolvedRentDueDay = Math.max(1, Math.min(31, Math.trunc(rawDueDay)));

  function dueDateForMonth(year: number, month: number): Date {
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, month, Math.min(resolvedRentDueDay, daysInMonth)));
  }

  let currentYear = startYear;
  let currentMonth = startMonth;
  let firstDueDate = dueDateForMonth(currentYear, currentMonth);

  if (firstDueDate.getTime() < startMidnightUtc) {
    currentMonth += 1;
    if (currentMonth > 11) {
      currentMonth = 0;
      currentYear += 1;
    }
    firstDueDate = dueDateForMonth(currentYear, currentMonth);
  }

  let current = new Date(firstDueDate.getTime());
  while (current.getTime() <= endMidnightUtc) {
    payments.push({
      tenancyId,
      dueDate: new Date(current.getTime()),
      amount,
      status: 'PENDING',
    });
    current = dueDateForMonth(current.getUTCFullYear(), current.getUTCMonth() + 1);
  }

  return payments;
}
