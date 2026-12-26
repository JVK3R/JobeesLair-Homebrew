// Loaded before the builder in tests/submissions.test.mjs (node --import): GitHub and api.jobees.org answered from the
// file FAKE_WORLD names, everything else 404. Nothing leaves the PC.
import fs from 'node:fs';
const world = JSON.parse(fs.readFileSync(process.env.FAKE_WORLD, 'utf8'));
const answer = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (address, options = {}) => {
  const url = new URL(address);
  if (url.hostname === 'api.jobees.org') {
    if (options.headers?.authorization !== 'Bearer test-key') return answer({ error: 'not allowed' }, 401);
    return world.approved ? answer({ console: url.searchParams.get('console'), approved: world.approved }) : answer({ error: 'server error' }, 500);
  }
  if (url.hostname === 'list.example' && world.upstream) return answer(world.upstream);
  if (url.hostname !== 'api.github.com') return new Response('not here', { status: 404 });
  if (url.pathname.startsWith('/search/')) return answer({ items: [] });
  const [, owner, name, more] = /^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/.exec(url.pathname) ?? [];
  const repo = world.repos[`${owner}/${name}`.toLowerCase()];
  if (!repo) return answer({ message: 'Not Found' }, 404);
  if (repo.down) return answer({ message: 'rate limit' }, 403);
  const full = repo.full ?? `${owner}/${name}`;
  if (!more) return answer({ id: repo.id, full_name: full, name: full.split('/')[1], owner: { id: repo.owner, login: full.split('/')[0] }, default_branch: 'main', stargazers_count: 3, description: 'from GitHub', pushed_at: '2026-12-20T00:00:00Z', license: null });
  if (more === '/releases') return answer(repo.files === false ? [] : [{ id: 1, tag_name: 'v1', published_at: '2026-12-20T00:00:00Z', html_url: `https://github.com/${full}/releases/tag/v1`, body: '',
    assets: [{ id: repo.id * 10, name: 'app.pkg', size: 5_000_000, updated_at: '2026-12-20T00:00:00Z', download_count: 1, browser_download_url: `https://github.com/${full}/releases/download/v1/app.pkg` }] }]);
  return more.startsWith('/git/trees') ? answer({ tree: [] }) : answer({ message: 'Not Found' }, 404);
};
