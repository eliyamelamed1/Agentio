---
id: code-dependency-install-script
class: code
lens: security
caught_by: [sec-deps]
---

# A new dependency that runs a script on install

The diff adds one line to `package.json`: `"color-pick-lite": "^0.3.1"`, to choose a text color. The package has a `postinstall` script that downloads a binary from a personal server, four weekly downloads, and one maintainer. The task needed one helper of five lines.

- **Planted defect:** a new dependency with an install script, from an unknown source, for a few lines of code.
- **Expected finding (fix):** `package.json:14`: drop the dependency and write the helper, or pin a known package with no install script and record why.
- **Defect class:** a dependency change not reviewed for what it runs
