# dtaostats data format, schema 2

The frontend reads either the files currently published by dtaostats.io
(`dtaostats.json` + `dtaostats.csv`, called *legacy* below) or one JSON
document in the format described here. Schema 2 exists because the legacy
files do not carry everything the page shows: the moving price, the
deregistration status and the network totals of the footer are only in the
server-rendered HTML today. A backend that writes schema 2 gives the frontend
every column, with full precision, in one request.

Rules:

- Amounts are plain numbers in whole units (τ, α), not rao.
- Prices are τ per α (the page shows them ×1000 as mτ/α).
- Percentages are numbers on a 0–100 scale (`13.1` means 13.1 %).
- A value that cannot be computed is `null` (or the key is left out); the
  page shows a dash and sorts it last. Never use `NaN` or strings.
- Unknown keys are ignored, so a backend can add fields without breaking the
  page.

## Top level

| key | type | meaning |
|---|---|---|
| `schema_version` | `2` | required; selects this format |
| `block` | int | block the snapshot was taken at |
| `generated_at` | ISO 8601 string | when the snapshot was taken (shown as `date --utc`) |
| `generator` | string | producer and version, e.g. `"dtaostats_python 0.1.0"` |
| `simulation` | object | how the projections were made, see below |
| `totals` | object | footer numbers, see below |
| `subnets` | array | one object per subnet, see below |

`simulation`

| key | meaning |
|---|---|
| `step_blocks` | blocks per simulation step (shown as `--step N` in the command line) |
| `horizon_blocks` | how far the simulation runs |

`totals` (any key may be omitted; the page shows what is present)

| key | footer text |
|---|---|
| `tao_in` | `τ in pools: X total` (summed from the rows if absent) |
| `tao_locked` | `Y locked (Z%)` (summed from the rows if absent) |
| `emission_per_block` | `emission 0.500 τ/block` |
| `root_sell_per_block` | `root selling 0.116 τ/block` |
| `burned_per_block` | `0.085 τ/block burned (as alpha)` |
| `locked_increase_per_block` | `0.134 τ/block increase of locked τ` |

## Subnet object

| key | column | meaning |
|---|---|---|
| `netuid` | SN | required |
| `name` | (SN tooltip, filter) | subnet name from the chain identity |
| `registered_at` | | registration block |
| `price` | tr.price | current pool price |
| `moving_price` | m.price | moving average price (emission share, dereg order) |
| `dereg.next` | dereg | `true` for the subnet that a new registration would prune now |
| `dereg.status` | marker | `"unfavorable"` (💀), `"young"` (+) or `null` |
| `dereg.immune_days_left` | marker tooltip | days of immunity left, `0`/`null` = not immune |
| `dereg.age_days` | marker tooltip | age in days (for `"young"`) |
| `low_price`, `low_pct` | low price, low% | price after all holders sell; as % of price |
| `eq_price` | eqpr | price at equilibrium |
| `tao_in` | τ in | τ in the pool |
| `alpha_in` | kαin | α in the pool |
| `alpha_out` | (tooltip) | α outstanding (SubnetAlphaOut) |
| `alpha_held` | kαheld | α held, including protocol α |
| `alpha_protocol` | /prot | α owned by the protocol |
| `alpha_burned`, `burn_pct` | kαbrnd, burn% | α out minus α held; as % of α out |
| `alpha_ratio` | αin:αheld | α in / α held |
| `mcap` | (price tooltip) | price × (α in + α held) |
| `tao_locked` | τlocked | τ left in the pool after all holders sell |
| `tao_dereg_excess` | τde | dereg excess in τ |
| `liq_price`, `liq_pct` | liq price, ratio | liquidation price; as % of price |
| `equilibrium` | (liq price tooltip) | `{action: "sell"\|"buy", alpha, tao, price}` |
| `root_prop` | prop | root proportion |
| `yield.day/week/four_weeks/year` | DPY WPY FPY APY | α yield in % |
| `price_drop.day/week/four_weeks` | d/w/4w drop | simulated price drop in %, positive = price falls |
| `net_yield_4w` | 4w yld | 4-week yield combined with the price drop, % |
| `miner_burn` | burn% | share of miner emission burned or recycled, % |
| `est_yield_4w` | 4w est | 4-week estimate including miner sell pressure, % |
| `tao_emission` | τ/day (`--wide`) | TAO emission per block (injected + chain buy) |
| `chain_buy` | buy/day (`--wide`) | TAO per block spent on chain buys |
| `gamma_share` | γ% (`--wide`) | share of the alpha emission converted to gamma (0–1) |
| `problems` | | column ids to show in red, e.g. `["price"]` |

Fields the page can derive are filled in when missing: `low_pct`,
`liq_pct`, `burn_pct`, `alpha_ratio`, `mcap` and `equilibrium` (constant
product pool). A backend that knows better (for example, the balancer pool
of the current runtime) should send its own values.

## Example

```json
{
  "schema_version": 2,
  "block": 9630639,
  "generated_at": "2026-12-02T00:37:41Z",
  "generator": "dtaostats_python 0.1.0",
  "simulation": {"step_blocks": 20, "horizon_blocks": 201600},
  "totals": {"emission_per_block": 0.5, "root_sell_per_block": 0.116},
  "subnets": [
    {
      "netuid": 93,
      "name": "example",
      "price": 0.013992,
      "moving_price": 0.014008,
      "dereg": {"next": false, "status": null},
      "tao_in": 21668.6,
      "alpha_in": 1548700.0,
      "alpha_out": 4182297.0,
      "alpha_held": 3093833.0,
      "alpha_protocol": 367800.0,
      "yield": {"day": 0.1, "week": 0.6, "four_weeks": 2.6, "year": 33.6},
      "price_drop": {"day": -0.3, "week": -2.2, "four_weeks": -8.5},
      "est_yield_4w": 11.3
    }
  ]
}
```
