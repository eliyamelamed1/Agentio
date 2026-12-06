'use strict';
// GitHub Issues (REST API). Everything that names a repo comes from agentio.config.json "factory.tracker":
//   { "type": "github", "repo": "<owner>/<name>", "tokenEnv": "GITHUB_TOKEN",
//     "statusMap": { "building": "status: in progress", "gate-b": "status: in review", "done": "closed" } }
// tokenEnv is the NAME of an environment variable; the token itself is never in a file (a "token" key is refused, at every factory
// command too: lib.js configProblems). A statusMap value is a label put on the issue (the other mapped labels come off); the value
// "closed" closes the issue, and any other value reopens it. A card status with no statusMap entry is not sent. The card's tracker
// key is the issue number. Optional: apiUrl (default https://api.github.com; https, or plain http only for localhost / 127.0.0.1)
// and webUrl (default https://github.com, for the link).
const TIMEOUT_MS = 10000;
const OK_MIN = 200; const OK_MAX = 299;
const CLOSED = 'closed';
module.exports = function github(cfg, deps) {
  const api = String(cfg.apiUrl || 'https://api.github.com').replace(/\/+$/, '');
  const web = String(cfg.webUrl || 'https://github.com').replace(/\/+$/, '');
  const tokenEnv = cfg.tokenEnv || 'GITHUB_TOKEN'; const map = cfg.statusMap || {};
  const mapped = new Set(Object.values(map).filter((v) => v && v !== CLOSED).map((v) => String(v).toLowerCase()));
  function auth() {
    if (cfg.token || cfg.apiToken || cfg.password) throw new Error('never put a token in agentio.config.json: set the environment variable ' + tokenEnv + ' and remove the key');
    const token = deps.env[tokenEnv];
    if (!token) throw new Error('the environment variable ' + tokenEnv + ' is not set');
    if (!/^[\w.-]+\/[\w.-]+$/.test(String(cfg.repo || ''))) throw new Error('factory.tracker needs repo as "owner/name"');
    if (!/^https:\/\//i.test(api) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(api)) throw new Error('factory.tracker.apiUrl must start with https:// (plain http only for localhost or 127.0.0.1)');
    return 'Bearer ' + token;
  }
  async function call(pathPart, init) {
    const opts = Object.assign({}, init || {}); const headers = { Authorization: auth(), Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'X-GitHub-Api-Version': '2022-11-28' };
    if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) opts.signal = AbortSignal.timeout(TIMEOUT_MS);
    const res = await deps.fetch(api + '/repos/' + cfg.repo + '/' + pathPart, Object.assign(opts, { headers }));
    if (res.status < OK_MIN || res.status > OK_MAX) throw new Error(pathPart + ': HTTP ' + res.status);
    return res.status === 204 ? null : res.json();
  }
  const labelOf = (issue) => (issue.labels || []).map((l) => (typeof l === 'string' ? l : l.name));
  const stateOf = (issue) => (issue.state === 'closed' ? CLOSED : labelOf(issue).find((l) => mapped.has(l.toLowerCase())) || 'open');
  return {
    name: 'github',
    async create(card) {
      const first = map[card.meta.status]; const body = { title: String(card.meta.title || '').slice(0, 250) };
      if (first && first !== CLOSED) body.labels = [first];
      const r = await call('issues', { method: 'POST', body: JSON.stringify(body) });
      return r && r.number ? String(r.number) : null;
    },
    async update(card, change) {
      const key = card.meta.tracker; const target = map[change.status];
      if (!key || !target) return null;
      const issue = await call('issues/' + key); const now = stateOf(issue);
      if (now.toLowerCase() === String(target).toLowerCase()) return '#' + key + ': already ' + now;
      const body = target === CLOSED ? { state: 'closed', state_reason: 'completed' }
        : { state: 'open', labels: labelOf(issue).filter((l) => !mapped.has(l.toLowerCase())).concat(target) };
      await call('issues/' + key, { method: 'PATCH', body: JSON.stringify(body) });
      return '#' + key + ': ' + now + ' → ' + target;
    },
    link: (card) => (card.meta.tracker && cfg.repo ? web + '/' + cfg.repo + '/issues/' + card.meta.tracker : null),
  };
};
