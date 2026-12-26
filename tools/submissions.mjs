// Projects sent in on jobees.org/submit and approved by JVK3R on the dashboard (api.jobees.org, 2.2): what puts them on
// this list. Each run asks which are approved (APPROVALS_KEY, the same as the Worker's) and lists them after the ones
// picked and found; one taken back there is gone from the next run. An approval is of one repository of one owner, by
// GitHub's numbers for both (`repoId`, `ownerId`), as trust.mjs has it for the others: renamed by its owner it stays on
// under its new name; handed over, or made again under the same name, it is left out until it is looked at again.
//
// "submitted" on an app in the index means it is there by its approval alone, so taking that back takes the app off. One
// that is on the list by itself too (picked, found, let in) never has it: an approval gives it its words and pictures, and
// neither approving nor undoing can take it, or any other app, off.
//
//   node tools/build-index.mjs [--ps4] --submissions    only these: the index as it is, with the approved ones built
//                                                       again and the taken back ones gone (under a minute)
//   node tools/submissions.mjs report <file>            tells the dashboard how they came out (the workflow's last step)
//
// The last answer is kept beside the index (submissions.json), for a run the API doesn't answer.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export const API = 'https://api.jobees.org';
const lower = (text) => String(text).toLowerCase();
const whole = (value) => Number.isSafeInteger(value) && value > 0;

/** An approval as the builder uses it, or null when it isn't one. */
export function approval(entry) {
  if (!whole(entry?.id) || !whole(entry.repoId) || !whole(entry.ownerId) || !/^[\w-]+\/[\w.-]+$/.test(entry.repo ?? '')) return null;
  const worksOn = /^\d{1,2}\.\d{2}(-\d{1,2}\.\d{2})?$/.test(entry.worksOn ?? '') ? entry.worksOn : undefined;
  return {
    worksOn, id: entry.id, repo: entry.repo, repoId: entry.repoId, ownerId: entry.ownerId, category: String(entry.category ?? ''), description: String(entry.description ?? '').slice(0, 300),
    shots: (Array.isArray(entry.shots) ? entry.shots : []).filter((url) => /^https:\/\/(raw\.githubusercontent\.com|user-images\.githubusercontent\.com|github\.com\/user-attachments)\//.test(url)).slice(0, 3),
  };
}

/** What is approved now: asked of the API, else the last answer kept in `file`, else none. */
export async function readApprovals({ console: name, key, file, fetch: ask = fetch, log = console.log }) {
  if (key) {
    try {
      const response = await ask(`${API}/v1/submissions/approved?console=${name}`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const answer = await response.json();
      if (answer.console !== name || !Array.isArray(answer.approved)) throw new Error('not a list of approvals');
      const approved = answer.approved.map(approval).filter(Boolean);
      fs.writeFileSync(file, `${JSON.stringify({ console: name, approved }, null, 1)}\n`);
      return approved;
    } catch (error) {
      log(`submissions: the approvals were not read (${error.message}): the last ones known stand`);
    }
  }
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')).approved.map(approval).filter(Boolean);
  } catch {
    return [];
  }
}

/** The approved ones as sources for the build; one that JVK3R picked himself (`picked`) or keeps out (`excluded`) is not. */
export function sourcesOf(approvals, { picked, excluded, categories }) {
  const known = new Set(categories.map((category) => category.id));
  return approvals.filter((one) => !picked.has(lower(one.repo)) && !excluded.has(lower(one.repo))).map((one) => ({
    repo: one.repo, category: known.has(one.category) ? one.category : 'system', description: one.description, shots: one.shots, worksOn: one.worksOn, submitted: one.id, pinned: { repoId: one.repoId, ownerId: one.ownerId },
  }));
}

/** The run's sources with the approved ones: one that is there by itself keeps its place, the approval noted with it. */
export function withApprovals(listed, sentIn) {
  const by = new Map(sentIn.map((source) => [lower(source.repo), source])), own = new Set(listed.map((source) => lower(source.repo)));
  return [...listed.map((source) => (by.has(lower(source.repo)) ? { ...source, approval: by.get(lower(source.repo)) } : source)), ...sentIn.filter((source) => !own.has(lower(source.repo)))];
}

/** A source of that kind with what was approved, while the repository is the one that was; else as it was. */
export function asApproved(source, repo) {
  if (!source.approval || notAsApproved(source.approval, repo)) return source;
  const { category, description, shots, worksOn } = source.approval;
  return { ...source, category, description, shots, worksOn, discovered: undefined };
}

/** Why the repository GitHub answered with is not the one approved, or null when it is. */
export function notAsApproved(source, repo) {
  if (!source.pinned) return null;
  if (repo.id !== source.pinned.repoId) return 'not the repository that was approved: another one has its name now';
  if (repo.owner?.id !== source.pinned.ownerId) return 'it belongs to another account than when it was approved';
  return null;
}

/** The index after a run of the approved ones alone: `before` with `built` in place of the ones sent in before. One that
    GitHub didn't answer for this time (`failed`) stays as it was, and so does every app that is there by itself (one of
    those that was approved too gets its approved words with the next whole run). */
export function onlySubmissions(before, built, failed) {
  const own = before.filter((app) => app.submitted === undefined), taken = new Set([...own, ...built].map((app) => app.id)), ours = new Set(own.map((app) => app.id)), stay = new Set(failed);
  return [...before.filter((app) => app.submitted === undefined || (stay.has(app.submitted) && !taken.has(app.id))), ...built.filter((app) => !ours.has(app.id))];
}

/** How each came out, for the dashboard: on the list (by its approval, or by itself), or left out and why. `outcome` is what
    building each gave, {app} or {skip}, by its number. */
export function reportOf(name, approvals, apps, outcome, emptied = false) {
  const on = new Set(apps.map((app) => lower(app.repo))), sent = new Set(apps.map((app) => app.submitted)), listed = [], left = [];
  for (const one of approvals) {
    const { app, skip } = outcome.get(one.id) ?? {};
    if (sent.has(one.id) || on.has(lower(app?.repo ?? one.repo))) listed.push(one.id);
    else left.push({ id: one.id, why: (emptied ? 'the whole list is switched off (sources.json "emptied")' : skip ?? 'kept out by this list (sources.json)').slice(0, 200) });
  }
  return { console: name, listed, left };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === 'report') {
  const key = process.env.APPROVALS_KEY, file = process.argv[3];
  if (!key || !fs.existsSync(file)) console.log('submissions: nothing to report');
  else {
    // Said or not, the list is out: a report that doesn't get there is only a line in the log.
    try {
      const response = await fetch(`${API}/v1/submissions/built`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: fs.readFileSync(file), signal: AbortSignal.timeout(20_000) });
      console.log(`submissions: reported (HTTP ${response.status})`);
    } catch (error) {
      console.log(`submissions: not reported (${error.message})`);
    }
  }
}
