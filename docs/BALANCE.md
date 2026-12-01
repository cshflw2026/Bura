# Bura Luka — Economy, Combat, Wanted & Mission Balance

## 1. Currency & Starting State
- **Integer-cent representation**: All currency values (`cashCents`, prices, fines, rewards) are stored as integer euro cents (`100` cents = `1,00 €`) to guarantee zero floating-point drift across saves, exports, and arithmetic.
- **Starting Cash**: `25,000` cents (`250,00 €`) — enough to buy pistol ammo or a Riviera outfit early, while requiring missions, activities, or property investments to unlock heavy weapons, fast cars, and villas.

## 2. Weapons & Ballistics (`src/sim/combat.js`)
| Weapon | Damage | Mag | Range | Cooldown | Unlock Price | Ammo Pack | Role |
|---|---:|---:|---:|---:|---:|---:|---|
| Fists (`fists`) | 22 | — | 2.3 m | 0.45 s | Free | — | Always-available melee fallback |
| M9-Bura (`pistol`) | 28 | 12 | 65 m | 0.28 s | 250 € (Starter) | 18 € | Reliable sidearm |
| Škorpion-K (`smg`) | 17 | 30 | 55 m | 0.10 s | 650 € | 30 € | Close-quarters automatic |
| Primorka (`shotgun`) | 18 × 6 | 6 | 30 m | 0.78 s | 900 € | 35 € | Heavy close burst / barrel breaker |
| Velebit (`rifle`) | 26 | 30 | 95 m | 0.12 s | 1,450 € | 45 € | Mid-range suppression |
| Sokol (`sniper`) | 95 | 5 | 180 m | 1.15 s | 2,200 € | 60 € | Long-range high-impact |
| Frag Grenade (`grenade`) | 140 | 1 | 28 m | 1.10 s | 450 € | 120 € | Area anti-vehicle / cluster clear |

- **Cover Mitigation**: Standing/crouching behind solid cover reduces incoming bullet damage to `45%` (`Math.round(damage * 0.45)`), rewarding tactical positioning in gunfights without making enemies invulnerable.

## 3. Vehicles & Garage (`src/sim/economy.js`, `src/engine/vehicles.js`)
- **8 Vehicle Types**: `hatchback` (starter, 0 €), `motorcycle` (3,900 €), `sedan` (4,500 €), `van` (5,200 €), `suv` (6,800 €), `sports` (12,500 €), `speedboat` (14,000 €), and `police` (world-spawnable pursuit cruiser).
- **Repair Fee**: `5,000` cents (`50,00 €`) at Šimić Garage, encouraging careful driving while remaining affordable.
- **Armor Refill**: `15,000` cents (`150,00 €`) for full `100` armor at Cellar Armory.

## 4. Story Missions & Progression Curve (`src/sim/missions.js`)
6 linear, non-skippable connected missions escalating from harbor courier work to overtaking Inspector Crni on Lighthouse Island:
1. `m1_cargo` (First Cargo): `1,200 €` (`120,000` cents) — Old Town -> Industrial Port.
2. `m2_debt` (Iron Debt): `2,000 €` (`200,000` cents) — Industrial rail yard shootout + cargo van escape.
3. `m3_race` (Night Run): `2,800 €` (`280,000` cents) — Coastal Highway checkpoint race (`135 s`).
4. `m4_container` (The Red Container): `3,800 €` (`380,000` cents) — Crane Berth 4 firefight + wanted evasion.
5. `m5_waves` (Across the Waves): `5,000 €` (`500,000` cents) — Marina speedboat theft to Lighthouse Island.
6. `m6_lighthouse` (The Lighthouse): `8,500 €` (`850,000` cents) — Boss confrontation & South Bridge escape.
- **Total Story Payout**: `23,300 €` — cleanly funds end-game arsenal, sports car, and multiple properties without trivializing side activities.

## 5. Repeatable Daily Activities & Diminishing Returns (`src/sim/activities.js`)
- **Street Race**: Base `950 €`, Cooldown `45 s`.
- **Delivery Run**: Base `750 €`, Cooldown `35 s`.
- **Store Robbery**: Base `850 €`, Cooldown `60 s`, triggers Wanted Level 2.
- **Diminishing Returns Formula**: `payout = round(base * max(0.25, 1 / (1 + completionsToday * 0.45)))`. Repeating the same activity on the same monotonic calendar day scales payout down (`100% -> 69% -> 53% -> 43% -> ... -> 25% floor`) so diverse play stays optimal.
- **Anti-Clock-Rollback**: `MonotonicClock` clamps negative time deltas to `0` and tracks `highestDay`; backward clock changes cannot reset `completionsToday` or create negative property accrual.

## 6. Properties (Manual Claim Only)
| Property | Purchase Price | Daily Income | Storage Cap |
|---|---:|---:|---:|
| Riva Espresso Kiosk | 1,800 € | 350 € | 1,050 € (3 days) |
| Berth 3 Warehouse | 4,800 € | 900 € | 2,700 € (3 days) |
| Marina Slip | 7,500 € | 1,350 € | 4,050 € (3 days) |
| Villa Maslina | 12,000 € | 2,100 € | 6,300 € (3 days) |

## 7. Wanted Levels & Fines (`src/sim/wanted.js`)
- **Levels 1–5**: Scale cruisers (`1..5`), foot officers (`2..10`), roadblocks (`0..3`), patrol boats (`0..1`), and evasion cooldown (`16 s..45 s`).
- **Wasted / Busted Fees**:
  - **Wasted (Hospital)**: `8%` of cash (min `50 €`, capped at current cash so balance never goes negative); clears armor, restores health to `100`.
  - **Busted (Bail)**: `12%` of cash (min `50 €`, capped at current cash); clears wanted stars and respawns safely on the Riva/nearest precinct road.
