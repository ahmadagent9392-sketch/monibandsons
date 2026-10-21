// Short labels for chart axes. Display text only: the figures themselves stay integer
// paisa and are shown in full with formatPaisa() in the hover text and the data table.

/** Axis label for an amount in paisa, in rupees: 0 -> "0", 150000 -> "1.5k", 25000000 -> "250k", 300000000 -> "3M". */
export function compactRupees(paisa: number): string {
  const rupees = Math.round(paisa / 100);
  if (rupees < 1000) return String(rupees);
  const short = (value: number, unit: string) => {
    const text = (Math.round(value * 10) / 10).toString();
    return `${text}${unit}`;
  };
  return rupees < 1_000_000 ? short(rupees / 1000, "k") : short(rupees / 1_000_000, "M");
}

/** "2026-10-21" -> "21 Oct", for the x axis of a daily chart. */
export function shortDayLabel(date: string): string {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const [, m = "1", d = "1"] = date.split("-");
  return `${Number(d)} ${months[Number(m) - 1]}`;
}
