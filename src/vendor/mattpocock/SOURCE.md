# Source: mattpocock

source: https://github.com/mattpocock/skills | commit: 72188b29f453b07d5759c56e303e1542cb1cea92 | fetched: 2026-12-05 | license: MIT | changes: none
copyright: Copyright (c) 2026 Matt Pocock

The skills the flow calls (retro, diagnosing-bugs, code-review, to-spec, to-tickets, tdd, grilling) install with the flow, and so does writing-for-agents, which retro tells the agent to call; the others are opt-in. Renames upstream: to-prd is now to-spec, to-issues is now to-tickets.
The upstream repo also has a `prototype` skill; it is not copied because that name is taken by the one from emilkowalski/skill (one copy per skill name).

## The owner's local changes (not applied here)

Private copies of grilling, grill-me, grill-with-docs, domain-modeling, codebase-design and improve-codebase-architecture are older upstream versions with a `category:` key added and `disable-model-invocation: true` on the manual-only ones.
They also use `CONTEXT.md` where upstream now says `GLOSSARY.md`. Nothing of this is applied here.

## Files (sha256 of each file as fetched, line endings normalised)

0e7ac423bf2c6e223b7c5b156f8cf72da49d748e56a1641402c31f22ad07dbb5  LICENSE
034f9ad06a221478f76139f907727782a4f30514142838136761c7b5446bb06d  code-review/SKILL.md
8229ca854e11dc8e6aef2131ee03f31fb1561cf905fab9ccc325180cf3331352  code-review/agents/openai.yaml
f3dd099ce99289bd213914d8ee3e2429b78309c3957ca4583f7659551b1d53c1  codebase-design/DEEPENING.md
c222ab5a82e0405672eb9062d62496139a08828e45d07fc5f18e4952c10fac1a  codebase-design/DESIGN-IT-TWICE.md
2c20617f87ec8af6a434859f381b2f061a69b530444e74eb39e78bb016a6d1e2  codebase-design/SKILL.md
edebc9e4fcfe102114012575eaa9600b9b5fd08c311664f389c36e7bc717740f  codebase-design/agents/openai.yaml
849198df88cdb65fd0d97236604c1fca7ff2f22d2f705f9724a800d0266b118d  diagnosing-bugs/SKILL.md
3e430dbe4334a87597488c060cb3dc3786bb00c9182877d6f5ec41f62490e90b  diagnosing-bugs/agents/openai.yaml
35103539fc36873eea36074769ad454f9379d6fc8b2dc0e26ce987fd3bfe5503  diagnosing-bugs/scripts/hitl-loop.template.sh
76f8be226ec34c6dbc298f6cdecade75f012b30001ff13cf0ca3a620761656b4  domain-modeling/ADR-FORMAT.md
479bb4d9cae0ef5cca8fa23ffb5ed5b1b93b41490878315551ceb0c727146cb6  domain-modeling/GLOSSARY-FORMAT.md
d0ad21ef16c6d77ef309b24916c4a0fa38f54fed61b9ec07d31e6f26ac967092  domain-modeling/SKILL.md
f6bf2aa996c6e6f53fdd0708e18a0d16a56aed8322cca59fedbe3c0d2c75f06b  domain-modeling/agents/openai.yaml
caaf8b8de1684f96e26b28f3c29189db5c89cce4b73e1c93d86164f66ef88637  grill-me/SKILL.md
c061e39c3e0f9d865fb1b97556d485704af2a8a58f4b8221a8917a5c2074a32b  grill-me/agents/openai.yaml
7de372c13488f1ee96cc11cd8907b56b6809cc93eef776eeddd37de6b6cbe3fe  grill-with-docs/SKILL.md
94cd0ab161fb468a836349f5ed482ba58ce8e709a05c57ce533d739dbd35cca9  grill-with-docs/agents/openai.yaml
14aa5e1d1e8c7b39d2e6a035a330b704c509304130a9f512c15b64a1b016c8fd  grilling/SKILL.md
1411d7df7d99b7e621a1ff8283c8133cc2464be63d064e52d8ce169c6800ee9b  grilling/agents/openai.yaml
581e8bb5a521e46bbda8ca7e19b15948bed882187108092ebb90c62513b77528  improve-codebase-architecture/HTML-REPORT.md
94c7082a62baa44c612e007c2f33d5a2b71a450ee80fe5d137c2bc69ef95fa26  improve-codebase-architecture/SKILL.md
c8cb20f68ebf0edb4e497bc11ae5fcaa196004e661cd189015b04f4109ced7f1  improve-codebase-architecture/agents/openai.yaml
627dbb53d8d985bac9c0b13013e0f343ae975edd8ab0a213f6a18c649f2ff0e1  retro/SKILL.md
cb6fb9d7e6b4be5975f41f6def1dd00a1255bad5d9b02696b124c924a8b8745c  retro/agents/openai.yaml
5505d25bbaa8fc14a79e4d20163936958992a2995b7f1dd1d6197edc9ed722e0  tdd/SKILL.md
ea6f01cf1b8c06a4b0f5b649d74b1b8ce8685e72af1b38d70d877693e092af0b  tdd/agents/openai.yaml
3ceb807fdf4a47d6a93d4d9a891e5ba6d362a6247bd08adc451feebfc17361ef  tdd/mocking.md
859f9e592c188fda4fc7277dd180e4ce9c7a2e13f6efe1f6f29eccc9d28c106a  tdd/tests.md
43ad9cf318e5e7d3d1fa360253a37021796dc87a0c2e595ad262661a10f85088  to-spec/SKILL.md
1c5b4d1e3d8e52287ef19cc2742fdbbfae1914ac75d33af3e4c8174f08cc55bb  to-spec/agents/openai.yaml
d952e2e773ace0bf72e06356d37e375f06e7e89c6071668699b3f6dffb3543c1  to-tickets/SKILL.md
21bc6215fffcd7614e9f772bb1760e87cc5fc7dcc707e7d282bc9414267a6090  to-tickets/agents/openai.yaml
5faf3fc7b4beb2db8cf1f9d1e2610225f2d8d3e8fd0a7d47cf5818590ed15827  wayfinder/SKILL.md
88bc81a11a6d52ac67aeaa76b8b619e387020d47c5133a4dd4927fd15c4ad073  wayfinder/agents/openai.yaml
c768e6307c7c10728c401c213f2c4ba71c542127eeb7ad2956aabd15a0fa0059  writing-for-agents/SKILL-MECHANICS.md
551adca942227b44192edba88acd4e8db911f0121ce58ad16944ccf6a896a74a  writing-for-agents/SKILL.md
eacb24b2a618cfb81dacb0416f4fdd75ddf3a8060f8ddb99aae1b1e301907e4b  writing-for-agents/agents/openai.yaml
