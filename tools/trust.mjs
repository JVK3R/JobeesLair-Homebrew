// Who may be on the list without JVK3R picking them, and whose each repository was when it joined (trust.json):
// `approved`, the repositories that joined by themselves and were let in; `owners`, each listed repository's GitHub
// owner by number; `ids`, each one's own number. A name can pass to somebody else (an account closed and its name taken,
// a repository handed over) or be changed by its owner; the numbers can't. So one let in stays in under a new name while
// both numbers are the ones noted, and one whose owner's number is another waits for a person, as a new one does: add
// the name it has now to `approved`, or take its `owners` line out.
export const lower = (text) => String(text).toLowerCase();

/** The `approved` name that `now` ({name, id, owner}, as GitHub has it today) was let in under, or null. */
export function letInAs(now, trust) {
  if (!now) return null;
  const { owners = {}, ids = {} } = trust;
  return (trust.approved ?? []).map(lower).find((name) => (owners[name] === undefined || owners[name] === now.owner) &&
    (name === lower(now.name) || (ids[name] !== undefined && ids[name] === now.id && owners[name] === now.owner))) ?? null;
}

/** `found` in two: the ones let in already (by the name they were found under, or by `now`), and the ones waiting to be. */
export function letIn(found, trust) {
  const approved = new Set((trust.approved ?? []).map(lower));
  const known = (source) => approved.has(lower(source.repo)) || letInAs(source.now, trust) !== null;
  return { listed: found.filter(known), waiting: found.filter((source) => !known(source)) };
}

/** Whether some of the ones let in weren't found under their names: only then are the others' names worth asking about. */
export function someMissing(found, trust) {
  const names = new Set(found.map((source) => lower(source.repo)));
  return (trust.approved ?? []).some((name) => !names.has(lower(name)));
}

/**
 * Whether a repository still belongs to who had it when it joined, under each of the names it goes by (the one it was
 * found under, the one it has now); a name not seen before is noted with it, and is fine. `id`: its own number, noted too.
 */
export function sameOwner(trust, names, ownerId, id) {
  if (!Number.isSafeInteger(ownerId) || ownerId <= 0) return false;
  const owners = (trust.owners ??= {}), keys = [names].flat().map(lower);
  if (keys.some((key) => owners[key] !== undefined && owners[key] !== ownerId)) return false;
  for (const key of keys) {
    owners[key] = ownerId;
    if (Number.isSafeInteger(id)) (trust.ids ??= {})[key] = id;
  }
  return true;
}
