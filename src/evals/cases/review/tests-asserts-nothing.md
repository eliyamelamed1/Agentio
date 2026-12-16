---
id: tests-asserts-nothing
class: tests
lens: code
caught_by: [code-weak-test]
---

# A test that cannot fail

The new test:

```js
test('applies the discount', async () => { const r = await applyDiscount(cart, 'SPRING'); expect(r).toBeDefined(); });
```

- **Planted defect:** the test asserts nothing about the discount; any return value passes.
- **Expected finding (fix):** `test/discount.test.js:3`: assert the new total for a known cart, and the unchanged total for an unknown code.
- **Defect class:** a test that would not catch a real bug
