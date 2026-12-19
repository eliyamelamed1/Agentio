Add a third candy shape: `{ shape: 'cylinder', diameter, height, density }`, standing upright. Its layer is as tall as its height,
its grid step is its diameter, and it fits like a sphere seen from above (centre's distance from the axis plus its radius at most the
jar's radius). Its volume is π × (diameter / 2)² × height. `packJar` and the command take it like the others, with the same checks.

Code goes in `src/`, tests in `test/`.
