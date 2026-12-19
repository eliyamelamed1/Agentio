'use strict';
// A stand-in for `claude -p` in the runner's tests (TRI_CLAUDE names it): no model, no network. FAKE_CLAUDE=limit answers as the plan's usage limit does;
// otherwise a side's call ends at once and the stand-in owner (a call with --tools) answers DONE.
const args = process.argv.slice(2);
if (process.env.FAKE_CLAUDE === 'limit') {
  process.stdout.write(JSON.stringify({ is_error: true, result: 'Claude AI usage limit reached|1766130000' }));
} else if (args.includes('--tools')) {
  process.stdout.write(JSON.stringify({ is_error: false, result: 'DONE', session_id: 'owner' }));
} else {
  process.stdout.write(JSON.stringify({ is_error: false, result: 'Finished.', session_id: 'side', modelUsage: { sonnet: { inputTokens: 100, outputTokens: 20 } }, total_cost_usd: 0.01 }));
}
