'use strict';
// Jira Cloud (REST API v3). Everything that names a site or a person comes from agentio.config.json "factory.tracker":
//   { "type": "jira", "baseUrl": "https://<your-site>.atlassian.net", "project": "<KEY>", "issueType": "Task",
//     "userEnv": "JIRA_EMAIL", "tokenEnv": "JIRA_API_TOKEN", "statusMap": { "building": "In Progress", "done": "Done", ... } }
// userEnv and tokenEnv are the NAMES of environment variables; the token itself is never in a file (a "token" key is refused, at
// every factory command too: lib.js configProblems). baseUrl is https, or plain http only for localhost / 127.0.0.1.
// A card status with no statusMap entry is not sent. A move goes forward only through a transition Jira offers to that status.
const TIMEOUT_MS = 10000;
const OK_MIN = 200; const OK_MAX = 299;
module.exports = function jira(cfg, deps) {
  const base = String(cfg.baseUrl || '').replace(/\/+$/, '');
  const userEnv = cfg.userEnv || 'JIRA_EMAIL'; const tokenEnv = cfg.tokenEnv || 'JIRA_API_TOKEN';
  function auth() {
    if (cfg.token || cfg.apiToken || cfg.password) throw new Error('never put a token in agentio.config.json: set the environment variable ' + tokenEnv + ' and remove the key');
    const user = deps.env[userEnv]; const token = deps.env[tokenEnv];
    if (!user || !token) throw new Error('the environment variables ' + userEnv + ' and ' + tokenEnv + ' are not set');
    if (!base || !cfg.project) throw new Error('factory.tracker needs baseUrl and project');
    if (!/^https:\/\//i.test(base) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(base)) throw new Error('factory.tracker.baseUrl must start with https:// (plain http only for localhost or 127.0.0.1)');
    return 'Basic ' + Buffer.from(user + ':' + token).toString('base64');
  }
  async function call(pathPart, init) {
    const opts = Object.assign({}, init || {}); const headers = { Authorization: auth(), Accept: 'application/json', 'Content-Type': 'application/json' };
    if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) opts.signal = AbortSignal.timeout(TIMEOUT_MS);
    const res = await deps.fetch(base + '/rest/api/3/' + pathPart, Object.assign(opts, { headers }));
    if (res.status < OK_MIN || res.status > OK_MAX) throw new Error(pathPart + ': HTTP ' + res.status);
    return res.status === 204 ? null : res.json();
  }
  return {
    name: 'jira',
    async create(card) {
      const r = await call('issue', { method: 'POST', body: JSON.stringify({ fields: { project: { key: cfg.project }, summary: String(card.meta.title || '').slice(0, 250), issuetype: { name: cfg.issueType || 'Task' } } }) });
      return r && r.key ? r.key : null;
    },
    async update(card, change) {
      const key = card.meta.tracker; const target = (cfg.statusMap || {})[change.status];
      if (!key || !target) return null;
      const now = (await call('issue/' + key + '?fields=status')).fields.status.name;
      if (now.toLowerCase() === target.toLowerCase()) return key + ': already ' + now;
      const { transitions } = await call('issue/' + key + '/transitions');
      const t = (transitions || []).find((x) => x.to && String(x.to.name).toLowerCase() === target.toLowerCase());
      if (!t) return key + ': no transition from ' + now + ' to ' + target;
      await call('issue/' + key + '/transitions', { method: 'POST', body: JSON.stringify({ transition: { id: t.id } }) });
      return key + ': ' + now + ' → ' + target;
    },
    link: (card) => (card.meta.tracker && base ? base + '/browse/' + card.meta.tracker : null),
  };
};
