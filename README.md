# token-radar-makefun

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/yyzsksk/token-radar-makefun/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/yyzsksk/token-radar-makefun/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: every pre-token protocol in the sealed DefiLlama snapshot, ranked by implied value, each with a concrete farm plan. 198 protocols are ranked and all 40 watchlist protocols are covered.

The model (lib/model.ts, version radar-2) prices a protocol from the snapshot's own figures only. Its category multiple is learned from the snapshot itself: the median market-cap-to-TVL ratio of the live tokens in the same category family, shrunk toward the whole-market median when a family has few live tokens behind it. Implied value = TVL x category multiple x growth multiplier (half the seven-day TVL change, clamped) x maturity multiplier (how long the protocol has run with no token). Wrapped, staked and bridged products of tokens that already trade — the watchlist rule's own exclusions — never rank as pre-token. No protocol name is special-cased.

The dashboard (dashboard/, no framework, no network) is sortable and filterable by category, chain and watchlist membership, separates the live-token comparables into their own view, and gives every protocol a detail view that shows its snapshot record, its full pricing arithmetic (recomputed on the page and checked against board.json), and a seven-step farm plan with costs and times, generated per category family from the protocol's own chains, TVL tier and age.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <dir holding snapshot.json>
```

Node 22 or later, standard library only. The program writes board.json, data.js, dashboard/, screenshots/ and dossier.json into the output directory.

---

<sub>Entered on [make.fun](https://make.fun/?ref=hqsdjh5h&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
