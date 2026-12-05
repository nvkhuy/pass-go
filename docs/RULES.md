# Pass Go — Veridian Bay Rules Reference

This document describes the complete rule set enforced by `crates/engine`. All economic constants live in `crates/engine/data/board.ron` and `crates/engine/data/cards.ron` and may be overridden via `GameConfig` house rules.

## 1. Board & Economy

- **40 tiles** arranged around Veridian Bay:
  - **22 Streets** across 8 original colour groups (`A`–`H`): Terracotta (2), Teal (3), Magenta (3), Amber (3), Crimson (3), Ochre (3), Emerald (3), Indigo (2).
  - **4 Stations**: Northbound Depot (5), Eastgate Terminal (15), Southport Ferry (25), Westwind Rail (35).
  - **2 Utilities**: Tidal Powerworks (12), Aqueduct Basin (28).
  - **6 Card Tiles**: 3 Fortune (7, 22, 36) and 3 Treasury (2, 17, 33).
  - **2 Tax Tiles**: Civic Levy ($200, tile 4) and Harbor Tariff ($100, tile 38).
  - **4 Corner Tiles**: Pass Go (0), Detention / Just Visiting (10), Civic Plaza (20), Go To Detention (30).
- **Starting cash**: $1,500 per player (configurable).
- **Bank inventory**: 32 houses and 12 hotels.
- **Pass Go salary**: $200 upon passing or landing on tile 0 ($400 when landing exactly on Pass Go if the `double_go_on_land` house rule is enabled).

## 2. Turn Flow & Doubles

1. `PRE_ROLL` (or `IN_JAIL_PRE_ROLL` if in Detention):
   - The active player may build, sell buildings, mortgage, unmortgage, or trade.
   - Then they roll 2d6 (`ROLL_DICE`).
2. **Doubles**:
   - Rolling doubles grants another roll after resolving the landing (unless the player was in Detention and rolled doubles to exit, or the player is sent to Detention).
   - A **third consecutive double** in one turn immediately sends the player to Detention without moving or passing Pass Go, and ends their turn.
3. **Landing Resolution**:
   - **Unowned buyable tile**: enters `BUY_DECISION`. The player may `BUY` at list price or `DECLINE`. When `auctions_enabled` is true, declining starts an open `AUCTION` starting at $1 with a $1 minimum raise; otherwise the bank keeps the tile.
   - **Owned buyable tile**: if owned by another player, not mortgaged, and the owner is allowed to collect rent (either not in Detention, or `no_rent_in_jail` is off), the landing player pays rent.
   - **Tax tile**: pays the tile's tax to the Bank (or to the Civic Plaza pot if `free_parking_jackpot` is on).
   - **Civic Plaza (Free Parking)**: collects the pot if `free_parking_jackpot` is on and the pot > $0.
   - **Go To Detention**: moves immediately to Detention without passing Pass Go and ends the turn.
   - **Fortune / Treasury**: draws the top card, places it on the bottom of the deck (unless it is a Get Out of Jail Free card, which is held until used), and resolves its effect.
4. `POST_ROLL`:
   - The player may build, sell, mortgage, unmortgage, and trade.
   - Sending `END_TURN` advances to the next active player (or loops back to `PRE_ROLL` for the same player if they rolled doubles and were not sent to Detention).

## 3. Rent Calculation

- **Streets**:
  - Unimproved single street: base rent.
  - Unimproved complete colour group (all streets in the group owned by the same player, none mortgaged): **2× base rent**.
  - 1–4 houses: corresponding house rent tier.
  - Hotel (building level 5): hotel rent tier.
- **Stations**: $25, $50, $100, or $200 for 1, 2, 3, or 4 stations owned by the same player.
- **Utilities**: 4× the dice sum if 1 utility is owned, or 10× if both are owned.
- **Card overrides**: Nearest Station cards charge 2× normal station rent; Nearest Utility cards roll fresh 2d6 and charge 10× the roll.

## 4. Building & House Shortage

- Requires owning every street in the colour group with **no mortgaged street** in the group.
- **Even-build rule** (on by default): within a colour group, the number of buildings on any two streets may differ by at most 1 when building or selling.
- **Hotel upgrade**: requires 4 houses on every street of the group; upgrading to a hotel consumes 1 bank hotel and returns 4 houses to the bank.
- **Selling buildings**: returns half the house cost (`house_cost / 2`). Selling a hotel requires 4 bank houses to downgrade to 4 houses; if the bank lacks 4 houses, the player downgrades to as many houses as available (or 0) receiving half cost for each level dropped.
- **House shortage auction**: when building would exhaust remaining bank houses/hotels and multiple eligible players want them, or when `BUILD` is requested with insufficient supply while another player is also eligible, the engine supports shortage auctions (`HouseShortageAuction`).

## 5. Mortgages

- **Mortgage value**: half of list price. A street cannot be mortgaged while any street in its colour group has buildings.
- **Unmortgage cost**: mortgage value + 10% (`ceil` / rounded up to nearest whole dollar, specifically `(mortgage * 110 + 99) / 100` — note: for all classic prices ending in 0/5, 10% is exact integer or +1, e.g. $30 → $33, $75 → $83).
- **Traded / inherited mortgaged property**: receiving a mortgaged property in a trade or bankruptcy immediately charges the 10% fee. The new owner may unmortgage immediately (for the mortgage value only since 10% was just paid) or later (paying mortgage value + 10% again).

## 6. Detention (Jail)

- **Entry**: Go To Detention tile, card effect, or 3 consecutive doubles. Never collects Pass Go salary.
- **Exits** (over up to 3 turns in Detention):
  1. `PAY_JAIL_FINE`: pay $50 before rolling, then roll normally.
  2. `USE_JAIL_CARD`: return a held Fortune/Treasury pardon card to the bottom of its deck, then roll normally.
  3. `ROLL_DICE`: roll doubles to leave and move by that roll (no extra roll granted). If the 3rd roll fails, the player must pay $50 (entering `DEBT` if short) and move by that roll.
- Players in Detention may still build, sell, mortgage, trade, bid in auctions, and collect rent (unless `no_rent_in_jail` is enabled).

## 7. Trades

- Permitted anytime outside an active `AUCTION`, `HouseShortageAuction`, or another player's `DEBT` phase.
- Can include cash, properties (only if the entire colour group has zero buildings), and Get Out of Jail Free cards on either side.
- Only one open offer per pair of players at a time. The recipient may `ACCEPT_TRADE`, `REJECT_TRADE`, or `COUNTER_TRADE`; the proposer may `CANCEL_TRADE`.

## 8. Debt, Bankruptcy & Victory

- Whenever a player must pay more than their available cash, the game enters `DEBT` (`Pending::Debt`).
- In `DEBT`, the debtor may sell buildings, mortgage properties, or trade to raise funds. Once cash ≥ owed amount, the debt is automatically settled (or via `PAY_DEBT` / automatic settlement on reaching cash ≥ owed) and play resumes.
- If unable or unwilling to pay, the player sends `DECLARE_BANKRUPTCY`:
  - **To another player**: all remaining cash, properties, and Jail cards transfer to the creditor (buildings are first liquidated at half cost into cash transferred to the creditor). Mortgaged properties trigger the 10% transfer fee on the creditor (entering debt if the creditor cannot afford it).
  - **To the bank**: buildings return to the bank and all properties become unowned, unmortgaged, and are auctioned one by one (when auctions are enabled) among remaining active players.
- **Victory**:
  - Last non-bankrupt player standing wins immediately (`Phase::GameOver`).
  - If a `turn_limit` is configured and reached, the non-bankrupt player with the highest **net worth** (`cash + unmortgaged property prices + mortgaged property mortgage values + building cost`) wins.
