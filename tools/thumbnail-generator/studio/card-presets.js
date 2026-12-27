// One entry per rotation slot. The slot fixes the motif and the optional headshot crop.
// Explicit copy and portrait fields on a saved card always win over example defaults.
export const cardPresets = {};
function slot(card, kicker, headline, status, accent, shade, motif, width, top, glow) {
  const index = Number(card.at(-1)) - 1;
  const portrait = ['queen', 'bunny', 'bodycon'][index];
  cardPresets[card] = {
    draft: {
      version: 'studio-graphic/1',
      layout: 'discord-card',
      card,
      portrait,
      seed: 2444,
      kicker,
      headline,
      status,
    },
    accent,
    shade,
    motif,
    width,
    top,
    glow,
  };
}
function reset(id, kicker, title, accent, shade, frames, glow) {
  frames.forEach(([width, top], i) =>
    slot(id + '-' + (i + 1), kicker, title, 'DAILY RESET', accent, shade, id, width, top, glow),
  );
}
const normal = [410, -48];
reset('nikke', 'ARK DISPATCH', 'NIKKE', '#ff70ae', '#551535', [[], normal, [486, -2]], '#d94f90');
reset('bd2', 'ADVENTURE LOG', 'BROWN DUST 2', '#b48aff', '#432059', [[], normal, normal], '#8b5cf6');
reset('lostsword', 'BRITANNIA', 'LOST SWORD', '#56d9f9', '#113b6d', [[], [468, 0], normal], '#00ffff');
reset('bluearchive', 'SCHALE OFFICE', 'BLUE ARCHIVE', '#49b8ff', '#126ec1', [[424, -25], normal, [422, -45]]);
reset('promilia', 'PROMILIA', 'AZUR PROMILIA', '#45e5ca', '#086058', [normal, normal, normal]);
reset('silverpalace', 'PALACE RECORDS', 'SILVER PALACE', '#c9d6e6', '#4b5363', [
  [402, -54],
  normal,
  [396, -45],
]);
slot('gacha-1', 'PULL REPORT', 'GACHA', 'DAILY CHECK-IN', '#ffbf47', '#804019', 'rise', 423, -60);
slot('gacha-2', 'PITY LEDGER', 'GACHA', 'DAILY CHECK-IN', '#63edb9', '#105044', 'fall', 392, -41);
slot('gacha-3', 'RNG SHRINE', 'GACHA', 'DAILY CHECK-IN', '#ffe39a', '#695027', 'shrine', 403, -59);
slot('live-1', 'TWITCH', 'ON AIR', 'LIVE NOW', '#ff606e', '#831735', 'wave', 428, -81);
slot('live-2', 'TWITCH', 'LIVE', 'INCOMING CALL', '#adf367', '#365226', 'signal', 424, -25);
slot('schedule-1', 'STREAM PLAN', 'THIS WEEK', 'SCHEDULE', '#8aabff', '#293a84', 'planner', 402, -54);
slot('schedule-2', 'SAVE THE DATE', 'THIS WEEK', 'SCHEDULE', '#ff986a', '#80322d', 'date', 396, -45);
export const cardExamples = Object.fromEntries(
  Object.entries(cardPresets).map(([id, value]) => [id, value.draft]),
);
