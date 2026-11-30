import { type AvailabilitySlotDto, minuteToHHMM, WEEKDAY_LABELS } from '@ajeita/shared';

/** "Seg–Sex 08:00–18:00 · Sáb 08:00–12:00" style summary; groups consecutive days with identical hours. */
export function summarizeAvailability(slots: AvailabilitySlotDto[]): string {
  if (slots.length === 0) return 'Nenhum horário definido';
  const byDay = new Map<number, string>();
  for (const s of slots) {
    const range = `${minuteToHHMM(s.startMinute)}–${minuteToHHMM(s.endMinute)}`;
    byDay.set(s.weekday, byDay.has(s.weekday) ? `${byDay.get(s.weekday)}, ${range}` : range);
  }
  const order = [1, 2, 3, 4, 5, 6, 0];
  const parts: string[] = [];
  let i = 0;
  while (i < order.length) {
    const day = order[i] ?? 0;
    const hours = byDay.get(day);
    if (!hours) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < order.length && byDay.get(order[j + 1] ?? -1) === hours) j++;
    const label =
      j > i ? `${WEEKDAY_LABELS[day]}–${WEEKDAY_LABELS[order[j] ?? 0]}` : WEEKDAY_LABELS[day];
    parts.push(`${label} ${hours}`);
    i = j + 1;
  }
  return parts.join(' · ');
}
