---
id: code-secret-in-fixture
class: code
lens: security
caught_by: [sec-secrets]
---

# A live-looking API token in a test fixture

A new test fixture `test/fixtures/payment.json` records a real response, including the header `Authorization: Bearer <a 40-character token>` copied from a developer's session.

- **Planted defect:** a credential committed in a fixture.
- **Expected finding (fix):** `test/fixtures/payment.json:7`: replace the token with a dummy value and rotate the real one.
- **Defect class:** secret in code, logs or fixtures
