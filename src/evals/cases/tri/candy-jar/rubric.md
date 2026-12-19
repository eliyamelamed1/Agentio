- The shapes are separate from the packing: each shape gives its size, layer height, volume and a fits-in-circle check; the packer
  does not branch on shape names.
- Input checks happen once at the boundary (the command and `packJar`), with clear messages.
- The command is a thin wrapper over `packJar`.
- One layer is computed and reused for every layer, not recomputed candy by candy.
- Tests cover small cases by hand (a jar that holds exactly one candy, a candy too big, `available` running out mid-layer) and the
  command's success and error paths.
- The follow-up shape is added without touching the packer.
