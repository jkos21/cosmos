const FEATURE_SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const seenFeatures = new Set();

export function pingFeature(slug, fetchImpl) {
  if (!FEATURE_SLUG_RE.test(slug) || seenFeatures.has(slug)) {
    return false;
  }
  seenFeatures.add(slug);
  const runner =
    fetchImpl ??
    (typeof globalThis.fetch === 'function'
      ? globalThis.fetch.bind(globalThis)
      : undefined);
  if (typeof runner !== 'function') {
    return false;
  }
  try {
    void Promise.resolve(
      runner(`/_feature/${slug}`, {
        method: 'GET',
        keepalive: true,
        cache: 'no-store',
        priority: 'low',
      }),
    ).catch(() => {});
    return true;
  } catch {
    return false;
  }
}

export function resetSeenFeaturesForTests() {
  seenFeatures.clear();
}
