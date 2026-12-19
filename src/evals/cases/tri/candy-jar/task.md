Write a new program: how many candies fit in a jar. The project is empty apart from its setup (see `README.md`). Code goes in
`src/`, tests in `test/`.

**The jar** is an upright cylinder: `{ radius, height }` in millimetres (inside size).

**A candy** is one of:

- `{ shape: 'sphere', diameter, density }`
- `{ shape: 'cube', side, density }`

Sizes in millimetres, `density` in grams per cubic centimetre (1 cm³ = 1000 mm³).

**Packing rule.** Candies go in layers from the bottom. A layer is as tall as the candy (its diameter or side); a layer is used only if
it fits completely under the jar's height. In every layer the candies' centres sit on a square grid with a step equal to the candy's
size, with one centre on the jar's axis (centres at `(i × size, j × size)` for whole numbers `i`, `j`). A candy is placed only if it is
completely inside the jar: a sphere when its centre's distance from the axis plus its radius is at most the jar's radius; a cube
(sides parallel to the grid) when all its corners are inside the jar's circle. Allow 1e-9 mm for rounding. Every layer is filled the
same way, from the bottom, until the jar is full or the candies run out.

**Export from `src/index.ts`:** `packJar(jar, candy, available)` returning
`{ count, layers, weightGrams, emptyVolume, fillRatio }`: the candies placed, the layers holding at least one candy, their total weight
in grams, the jar's volume minus the candies' volume in mm³, and the candies' volume divided by the jar's volume. Any size, density
or `available` that is not a number above 0 (`available` a whole number, 0 allowed) throws a `RangeError`.

**A command:** `node src/cli.ts <file.json>` reads `{ "jar": ..., "candy": ..., "available": ... }` from the file and prints the result
as one line of JSON. A bad input prints a one-line message to stderr and exits with code 1.
