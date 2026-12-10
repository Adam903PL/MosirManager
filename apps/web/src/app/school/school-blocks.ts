type BlockPiece = {
  id: string;
  created_by: string | null;
  created_at: string;
  reason: string | null;
  startsAt: string;
  endsAt: string;
};

export type SchoolBlock = {
  id: string;
  reason: string | null;
  periods: { start: string; end: string }[];
};

/** Input contains active SCHOOL_BLOCK entries for one facility, across all weeks. */
export function groupSchoolBlocks(pieces: BlockPiece[], serverNow: string): SchoolBlock[] {
  const groups = new Map<string, SchoolBlock>();
  const future = pieces
    .filter(
      (piece) => piece.created_by !== null && Date.parse(piece.endsAt) > Date.parse(serverNow),
    )
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  for (const piece of future) {
    const key = JSON.stringify([piece.created_by, piece.created_at, piece.reason]);
    const group = groups.get(key) || { id: piece.id, reason: piece.reason, periods: [] };
    group.periods.push({ start: piece.startsAt, end: piece.endsAt });
    groups.set(key, group);
  }
  return [...groups.values()];
}
