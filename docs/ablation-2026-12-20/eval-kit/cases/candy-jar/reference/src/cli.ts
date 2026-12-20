// node src/cli.ts <file.json>: { jar, candy, available } in, one line of JSON out.
import { readFileSync } from 'node:fs';
import { packJar } from './index.ts';

try {
  const file = process.argv[2];
  if (!file) throw new Error('usage: node src/cli.ts <file.json>');
  const input = JSON.parse(readFileSync(file, 'utf8'));
  console.log(JSON.stringify(packJar(input.jar, input.candy, input.available)));
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
