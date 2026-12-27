// tools/release-files.mjs: stand-in files, package formats, which release is listed, helpers last. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { MIN_FILE, helpersLast, packageFormat, pickRelease, releaseOrder } from '../tools/release-files.mjs';

const bytes = (text) => Buffer.from(text, 'latin1');

test('package formats: PS4 and PS5 packages by their first bytes, anything else is none', () => {
  assert.equal(packageFormat(bytes('\x7FCNT\x80\x00')), 'ps4');
  assert.equal(packageFormat(bytes('\x7FFIH\x01\x00')), 'ps5');
  assert.equal(packageFormat(bytes('soon')), null, 'the 4-byte Void.pkg');
  assert.equal(packageFormat(bytes('<!DOCTYPE html>')), null);
  assert.equal(packageFormat(bytes('\x7FELF')), null);
  assert.equal(packageFormat(bytes('\x7FC')), null);
  assert.equal(packageFormat(null), null);
  assert.ok(MIN_FILE >= 1024);
});

test('a release whose console files are all stand-ins is passed over for the one before it', async () => {
  const releases = [{ tag_name: '1.4.9' }, { tag_name: '1.4.8' }, { tag_name: '1.4.7' }];
  const asked = [];
  const filesOf = async (release) => {
    asked.push(release.tag_name);
    if (release.tag_name === '1.4.9') return { files: [], refused: ['Void.pkg is 4 bytes'] };
    return { files: [{ name: `SpectrumLibrary_${release.tag_name}.elf` }], refused: [] };
  };
  const picked = await pickRelease(releases, filesOf);
  assert.equal(picked.release.tag_name, '1.4.8');
  assert.deepEqual(picked.files.map((f) => f.name), ['SpectrumLibrary_1.4.8.elf']);
  assert.deepEqual(picked.passedOver, ['1.4.9: Void.pkg is 4 bytes']);
  assert.deepEqual(asked, ['1.4.9', '1.4.8'], 'no further than it has to');
});

test('the newest release is listed when it has files, and one without console files ends the search', async () => {
  const good = await pickRelease([{ tag_name: 'v2' }, { tag_name: 'v1' }], async () => ({ files: [{ name: 'a.elf' }], refused: ['tiny.bin is 3 bytes'] }));
  assert.equal(good.release.tag_name, 'v2');
  assert.deepEqual(good.passedOver, [], 'a refused file beside a good one passes nothing over');
  // A release of PC tools only is not a placeholder: the app is left out as before, not listed from an old release.
  const asked = [];
  const none = await pickRelease([{ tag_name: 'pc-1.0' }, { tag_name: 'ps5-0.9' }], async (release) => {
    asked.push(release.tag_name);
    return release.tag_name === 'pc-1.0' ? { files: [], refused: [] } : { files: [{ name: 'old.elf' }], refused: [] };
  });
  assert.equal(none.release, null);
  assert.deepEqual(asked, ['pc-1.0']);
  const all = await pickRelease([{ tag_name: 'b' }, { tag_name: 'a' }], async (release) => ({ files: [], refused: [`x.pkg in ${release.tag_name} is not a package`] }));
  assert.equal(all.release, null);
  assert.equal(all.passedOver.length, 2);
});

test('helpers never lead: the package installs, its agent payload comes with it', () => {
  const files = [{ name: 'ps5library-agent.elf', kind: 'payload' }, { name: 'PS5Library-0.2.91.pkg', kind: 'pkg' }];
  assert.deepEqual(helpersLast(files, ['ps5library-agent.elf']).map((f) => f.name), ['PS5Library-0.2.91.pkg', 'ps5library-agent.elf']);
  assert.deepEqual(helpersLast(files).map((f) => f.name), files.map((f) => f.name), 'no helpers: the order stays');
  const many = [{ name: 'app.zip' }, { name: 'helper.elf' }, { name: 'other.elf' }];
  assert.deepEqual(helpersLast(many, ['helper.elf']).map((f) => f.name), ['app.zip', 'other.elf', 'helper.elf'], 'otherwise in rank order');
});

test('archives built for a computer stay out: by name, or by a Mac app inside (Orbit Zero, 2026-10-27)', async () => {
  const { PC_ARCHIVE, desktopBundle } = await import('../tools/release-files.mjs');
  // Orbit Store 1.6.0's computer builds: the Mac x64 zip was listed as a PS5 payload, and every install failed.
  for (const name of ['Orbit-Zero-1.6.0-mac-x64.zip', 'Orbit-Zero-1.6.0-mac-arm64.zip', 'Orbit-Zero-1.6.0-win-x64.zip',
    'Orbit-Zero-1.6.0-win-arm64.zip', 'Orbit-Zero-1.6.0-linux-x64.tar.gz', 'orbit-store-1.6.0-source-bundle.zip'])
    assert.ok(PC_ARCHIVE.test(name), name);
  for (const name of ['PS5-RetroArch.zip', 'ps5sx2-v1.2.zip', 'Emulator_Pack.7z', 'machine-learning-demo.zip', 'winamp-skin-viewer.zip', 'prospero-win-v0.2.0.zip'])
    assert.ok(!PC_ARCHIVE.test(name), name);
  assert.ok(desktopBundle(['Orbit Zero.app/Contents/Info.plist', 'Orbit Zero.app/Contents/Resources/orbit/orbit_store.elf']));
  assert.ok(!desktopBundle(['payload/orbit_store.elf', 'readme.txt', 'Apps/app.json']));
});


test('releases in order: a pre-release superseded by a full release is left out, a newer one stays (issue #1)', () => {
  // PS5 Cleanup: a read-only test pre-release and v1.2 from one commit; GitHub gave the pre-release first, and
  // v1.2 was published hours after it.
  const cleanup = releaseOrder([
    { tag_name: 'wegdiagnose-13x', prerelease: true, created_at: '2026-11-18T06:08:29Z', published_at: '2026-11-18T06:10:00Z' },
    { tag_name: 'v1.2', created_at: '2026-11-18T06:08:29Z', published_at: '2026-11-18T15:20:00Z' },
    { tag_name: 'v1.3', draft: true, created_at: '2026-11-19T00:00:00Z' },
    { tag_name: 'v1.1', published_at: '2026-11-01T00:00:00Z' },
  ]);
  assert.deepEqual(cleanup.map((r) => r.tag_name), ['v1.2', 'v1.1']);
  // A pre-release newer than every full release stays first: dropping it would offer an older version as an
  // update to everyone who installed it (Mandrake 1.8.1 over 1.6.1). Older pre-releases between full ones go.
  const newer = releaseOrder([
    { tag_name: '1.8.1', prerelease: true, published_at: '2026-12-01T00:00:00Z' },
    { tag_name: '1.6.1', published_at: '2026-11-20T00:00:00Z' },
    { tag_name: '1.6.0-beta', prerelease: true, published_at: '2026-11-10T00:00:00Z' },
    { tag_name: '1.5', published_at: '2026-11-01T00:00:00Z' },
  ]);
  assert.deepEqual(newer.map((r) => r.tag_name), ['1.8.1', '1.6.1', '1.5']);
  // Only pre-releases: all kept in GitHub's order (Codex-PS5's build ahead of its portal-* tarball).
  const onlyPre = releaseOrder([
    { tag_name: 'v0.0.5', prerelease: true, published_at: '2026-11-01T08:00:00Z' },
    { tag_name: 'portal-6187e39', prerelease: true, published_at: '2026-11-01T20:00:00Z' },
  ]);
  assert.deepEqual(onlyPre.map((r) => r.tag_name), ['v0.0.5', 'portal-6187e39']);
  assert.deepEqual(releaseOrder([]), []);
  assert.deepEqual(releaseOrder([{ tag_name: 'd', draft: true }]), []);
});

test('Dcord: a build dependency does not hide the latest app pre-release', () => {
  const releases = releaseOrder([
    { tag_name: 'deps-voice-model-1', name: 'Build dependency: voice models 1', prerelease: true, published_at: '2026-12-26T18:54:53Z' },
    { tag_name: 'v0.8.3-alpha', prerelease: true, published_at: '2026-12-10T10:00:32Z' },
    { tag_name: 'v0.6.0-alpha.2', published_at: '2026-10-31T10:07:02Z' },
  ]);
  assert.deepEqual(releases.map((r) => r.tag_name), ['v0.8.3-alpha', 'v0.6.0-alpha.2']);
});
