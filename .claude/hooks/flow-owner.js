'use strict';
// The guards of the guards: the files whose change only the owner merges (issue 139, the owner's decision of 18 Dec). Its own file, out
// of flow-lib.js, so an ordinary engine change merges by itself; this file is on its own list. No requires: the auto-merge Action reads
// it from develop's copy.
//  - SAFETY_FILES, the loose way's safety list (never kept to add, flow-lib askAdd): secrets and env files, git, CI, the kit's installed
//    copy, the installer, the owner's switches.
//  - ownerMerges: the safety list minus .claude/ (the installed copy every kit change refreshes; CI fails a copy that differs from what
//    install.js builds, so it merges with the reviewed sources), plus the merge scripts (src/scripts/board/), this file, and the guard
//    rules that block secrets, force pushes and pushes to main/develop. STATE ship leaves auto-merge off for them, and the Action skips
//    them. Everything else (the engine, the other guards, the test runner, .claude/) merges by itself when green; it lands on develop
//    (Staging), and the owner releases develop to main.
const SAFETY_FILES = /^(\.git|\.claude)(\/|$)|(^|\/)agentio\.config\.json$|^install\.js$|(^|\/)(\.github|\.husky|\.circleci)(\/|$)|(^|\/)\.gitlab-ci\.yml$|(^|\/)\.env(?!\.(example|sample|template|dist)$)(\.[\w.-]+)?$/i;
// The three guard rules with the files they need to work: the guards' own helpers (secret patterns, command reading, receipts), the
// launcher that runs them (and its rule switches, rules-off.js, and log, firings.js), and the shell parsers that read a push command. A
// change to one of those could switch a rule off. Their installed copies too (.claude/guards, .claude/hooks): the hooks run those, and
// the check that a copy matches its source runs from code that merges by itself.
const OWNER_ONLY = /^(src\/scripts\/board\/.+|(src\/workflow|\.claude)\/hooks\/flow-(owner|shell|walk)\.js|(src|\.claude)\/guards\/rules\/(secrets|force-push|push-main)\.js|(src|\.claude)\/guards\/(secrets|cmd|common|receipts|launch|rules-off|firings)\.js)$/;
const ownerMerges = (f) => (SAFETY_FILES.test(f) && !/^\.claude\//.test(f)) || OWNER_ONLY.test(f);

module.exports = { SAFETY_FILES, OWNER_ONLY, ownerMerges };
