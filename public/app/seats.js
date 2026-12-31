// Quién ocupa cada puesto: el puesto que lleva su nombre o el primero libre con su mismo rol, por orden de llegada.
export function occupancy(office, agents) {
  const bySeat = new Map();
  const ordered = [...agents.values()].sort((a, b) => a.connectedAt - b.connectedAt);
  const seats = office?.seats || [];
  const placed = new Set();
  for (const agent of ordered) {
    const seat = seats.find((s) => s.label === agent.name && s.role === agent.role && !bySeat.has(s.id));
    if (seat) { bySeat.set(seat.id, agent); placed.add(agent); }
  }
  for (const agent of ordered) {
    if (placed.has(agent)) continue;
    const seat = seats.find((s) => s.role === agent.role && !bySeat.has(s.id));
    if (seat) bySeat.set(seat.id, agent);
  }
  return bySeat;
}

export function freeSeats(office, agents) {
  const taken = occupancy(office, agents);
  return (office?.seats || []).filter((s) => !taken.has(s.id));
}
