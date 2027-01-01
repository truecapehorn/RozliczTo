const STEPS = { monthly: 1, quarterly: 3, yearly: 12 };

// Kolejny termin; `day` to pierwotny dzień miesiąca (np. 31 → 28.02 → 31.03).
export function nextDate(dateString, frequency, day) {
  const [year, month, currentDay] = dateString.split("-").map(Number);
  const target = month - 1 + (STEPS[frequency] || 1);
  const lastDay = new Date(Date.UTC(year, target + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, target, Math.min(day || currentDay, lastDay))).toISOString().slice(0, 10);
}

// Stały identyfikator terminu: to samo zlecenie i data na dwóch urządzeniach dają jedną operację.
export function occurrenceId(order) {
  return `operation-${order.id}-${order.nextDate}`;
}

export function advanceOrder(order) {
  const day = order.day || Number(order.nextDate.slice(8, 10));
  return { ...order, day, nextDate: nextDate(order.nextDate, order.frequency, day) };
}

// Księguje wszystkie terminy do dziś włącznie (także zaległe).
export function bookDueOrders(data, today) {
  const known = new Set([...data.operations, ...data.deletedRecords].map(item => item.id));
  const booked = [];
  let changed = false;
  const standingOrders = data.standingOrders.map(original => {
    let order = original;
    while (/^\d{4}-\d{2}-\d{2}$/.test(order.nextDate) && order.nextDate <= today) {
      const id = occurrenceId(order);
      if (!known.has(id)) {
        // Znacznik z daty terminu, aby ręczna edycja zawsze wygrywała przy scalaniu.
        const stamp = `${order.nextDate}T00:00:00.000Z`;
        booked.push({
          id,
          type: "payment",
          entity: order.entity || "Nieprzypisane",
          description: order.description,
          amountCents: order.amountCents,
          date: order.nextDate,
          createdAt: stamp,
          updatedAt: stamp
        });
        known.add(id);
      }
      order = advanceOrder(order);
      changed = true;
    }
    return order;
  });
  if (!changed) return { data, booked, changed };
  return { data: { ...data, operations: [...data.operations, ...booked], standingOrders }, booked, changed };
}
