# Skills Agentio does not ship (links only)

Generated from `vendor/sources.json` by `node src/scripts/vendor.js --write`; do not edit by hand. Every skill listed there as link-only is named here with its upstream, what was found, and why it was not copied.

Agentio copies another author's skill only where its license clearly allows redistribution (see [README.md](README.md)). These skills are not in this repo: use them from their authors.

## `impeccable`

- Upstream: https://github.com/pbakaus/impeccable/tree/fd00b34ef636a3b69b82e500b18370664dc9274e/.claude/skills/impeccable
- License found: Apache-2.0
- Why it is not copied: bundles third-party code without its notice; large; needs the network at use time
- Install: clone it yourself into `.claude/skills/impeccable`; Agentio does not ship it. From the project root:

  ```sh
  git clone https://github.com/pbakaus/impeccable.git impeccable-src && git -C impeccable-src checkout fd00b34ef636a3b69b82e500b18370664dc9274e && cp -r impeccable-src/.claude/skills/impeccable .claude/skills/impeccable
  ```

  On a machine with no internet, copy the cloned folder in by hand.

## `neon-ai-gateway`

- Upstream: https://github.com/neondatabase/agent-skills/tree/main/skills/neon-ai-gateway
- License found: Apache-2.0
- Why it is not copied: not copied: a child skill of `neon` that was not asked for here (its license, Apache-2.0, would allow copying it)
- Install: clone it yourself into `.claude/skills/neon-ai-gateway`; Agentio does not ship it. From the project root:

  ```sh
  git clone --depth 1 --branch main https://github.com/neondatabase/agent-skills.git agent-skills-src && cp -r agent-skills-src/skills/neon-ai-gateway .claude/skills/neon-ai-gateway
  ```

  On a machine with no internet, copy the cloned folder in by hand.

## `neon-auth`

- Upstream: https://github.com/neondatabase/agent-skills/tree/main/skills/neon-auth
- License found: Apache-2.0
- Why it is not copied: not copied: a child skill of `neon` that was not asked for here (its license, Apache-2.0, would allow copying it)
- Install: clone it yourself into `.claude/skills/neon-auth`; Agentio does not ship it. From the project root:

  ```sh
  git clone --depth 1 --branch main https://github.com/neondatabase/agent-skills.git agent-skills-src && cp -r agent-skills-src/skills/neon-auth .claude/skills/neon-auth
  ```

  On a machine with no internet, copy the cloned folder in by hand.

## `neon-functions`

- Upstream: https://github.com/neondatabase/agent-skills/tree/main/skills/neon-functions
- License found: Apache-2.0
- Why it is not copied: not copied: a child skill of `neon` that was not asked for here (its license, Apache-2.0, would allow copying it)
- Install: clone it yourself into `.claude/skills/neon-functions`; Agentio does not ship it. From the project root:

  ```sh
  git clone --depth 1 --branch main https://github.com/neondatabase/agent-skills.git agent-skills-src && cp -r agent-skills-src/skills/neon-functions .claude/skills/neon-functions
  ```

  On a machine with no internet, copy the cloned folder in by hand.

## `neon-object-storage`

- Upstream: https://github.com/neondatabase/agent-skills/tree/main/skills/neon-object-storage
- License found: Apache-2.0
- Why it is not copied: not copied: a child skill of `neon` that was not asked for here (its license, Apache-2.0, would allow copying it)
- Install: clone it yourself into `.claude/skills/neon-object-storage`; Agentio does not ship it. From the project root:

  ```sh
  git clone --depth 1 --branch main https://github.com/neondatabase/agent-skills.git agent-skills-src && cp -r agent-skills-src/skills/neon-object-storage .claude/skills/neon-object-storage
  ```

  On a machine with no internet, copy the cloned folder in by hand.

## `neon-realtime`

- Upstream: https://github.com/neondatabase/agent-skills/tree/main/skills/neon-realtime
- License found: Apache-2.0
- Why it is not copied: not copied: a child skill of `neon` that was not asked for here (its license, Apache-2.0, would allow copying it)
- Install: clone it yourself into `.claude/skills/neon-realtime`; Agentio does not ship it. From the project root:

  ```sh
  git clone --depth 1 --branch main https://github.com/neondatabase/agent-skills.git agent-skills-src && cp -r agent-skills-src/skills/neon-realtime .claude/skills/neon-realtime
  ```

  On a machine with no internet, copy the cloned folder in by hand.
