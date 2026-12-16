# Source: neondatabase

source: https://github.com/neondatabase/agent-skills | commit: c8a07aa24151d9bfec2013702360e84607be50e0 | fetched: 2026-12-05 | license: Apache-2.0 | changes: none
copyright: no copyright holder stated upstream (the LICENSE is the unfilled Apache-2.0 appendix template)
notice: none (upstream has no NOTICE file at this commit)

Taken from the `skills/neon` and `skills/neon-postgres` folders of the repo. The `neon` skill points to child skills (neon-auth, neon-realtime, neon-functions, neon-object-storage, neon-ai-gateway); they are not copied, see vendor/LINKS.md.

## The owner's local changes (not applied here)

Private copies are older versions: fewer reference files (no branching, egress-optimization, branch-first, getting-started, neon-ts or static-pages). Nothing of this is applied here.

## Files (sha256 of each file as fetched, line endings normalised)

cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30  LICENSE
65dc855c58f162f818f14d1659d3bf4bfd0596310226e4d665e80387c936f386  neon/SKILL.md
e3080ba9745977018e1bca86e100ca1b4896e32aa83a0d074cfc5d9ccfe944ba  neon/references/auth.md
cf093695a9931120905665d309cb15c726c0b8d5c1b23d7d010201fec61c4e0f  neon/references/branch-first.md
14006c8f3f2e7b14e8337133f66e48c6325bbe8ff1b872ae59e0af7202a85db8  neon/references/claimable-neon.md
6a21adc3b64a6f21fe7eff949c10af22222eee04cf8c38350eeb1950dc7882a3  neon/references/function-triggers.md
0eed6c5bd773ae667192b8f85dbd743a075870d72accb98de3358ae92b6f8575  neon/references/getting-started.md
9a3c83a5e6476093f3b699528ed0f07d849ac7f9c2ef70afce02550e60c54879  neon/references/logs-loki.md
2b38624ef88a981b93367a486434704be3d27c4259e6d3f2403d72500db4635a  neon/references/neon-ts.md
f43eb0d40570b06437ea3a93662ab528bad4d5c44c9c28c45f993aaa269e10bd  neon/references/parse-env.md
b9376b5bb1658d9d926a560a7be632a0aaa4fd12e60f38c3ba5050bd35989da0  neon/references/sdk.md
0dadd9b49565f6de0c93ea789615a432f7ad642934beeaa8f119ffd7417f1ee4  neon/references/static-pages.md
ce249968bed845a4e09ca0f516737723686bb39174d3e92e58f92e41678cd8d8  neon-postgres/SKILL.md
2212db6f23cfe5ac666ace66f1e434a40234bfcb1c046e9ab883d6206643ab1a  neon-postgres/references/branching.md
c103951687a0f9d6ca2c3ee74b3fa68a0925c2269fb0aa13156f087d44a78e18  neon-postgres/references/egress-optimization.md
ddeb529f7a6c520b4a94007f6196c47ed8f632b764b8be31e37a7b51324c8186  neon-postgres/references/full-text-search.md
047b80f8d23df81565bb030a9c3b0a79dd7eea86da1b7b64c2e861e20dfd78d5  neon-postgres/references/hybrid-search.md
1e9c764004a40010186b89647d92fb1ee79eeaba64a674cf01e75415413e8067  neon-postgres/references/lakebase-search-drizzle.md
062a6d1d7aa8185731d2ce5aa9efa201dfae64221a3383e42b66e4f5a438a84f  neon-postgres/references/vector-search.md
