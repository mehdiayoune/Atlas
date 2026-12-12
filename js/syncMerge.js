// syncMerge.js — fusion par entité entre cet appareil et le compte.
// Règle : pour un même id, la version la plus récemment modifiée gagne ; à égalité, le local.
// Les suppressions passent par des pierres tombales pour ne pas ressusciter un élément.
const COLLECTIONS = ['projects', 'tasks', 'habits', 'journal', 'notes', 'goals', 'events', 'calendarFeeds', 'reminders', 'notifications', 'activities', 'focusSessions', 'reviews', 'trash', 'lists'];

export function entityStamp(item) {
  if (!item) return '';
  return String(item.updatedAt || item.createdAt || item.at || item.startedAt || item.lastSyncAt || '');
}

function mergeCollection(local = [], remote = [], tombstones = new Map()) {
  const map = new Map();
  for (const item of remote || []) if (item?.id) map.set(item.id, item);
  for (const item of local || []) {
    if (!item?.id) continue;
    const other = map.get(item.id);
    if (!other || entityStamp(item) >= entityStamp(other)) map.set(item.id, item);
  }
  for (const [id, at] of tombstones) {
    const item = map.get(id);
    if (item && String(at) >= entityStamp(item)) map.delete(id);
  }
  return [...map.values()];
}

export function mergeStates(local, remote) {
  if (!remote) return local;
  if (!local) return remote;

  const tombstones = new Map();
  for (const tombstone of [...(remote.tombstones || []), ...(local.tombstones || [])]) {
    if (tombstone?.id) tombstones.set(tombstone.id, String(tombstone.at || ''));
  }

  const merged = { ...remote };
  for (const key of COLLECTIONS) merged[key] = mergeCollection(local[key], remote[key], tombstones);

  merged.tombstones = [...tombstones]
    .map(([id, at]) => ({ id, at }))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .slice(0, 2000);

  // Préférences d’apparence : celles de cet appareil gagnent. Les données, elles, sont fusionnées.
  merged.profile = { ...(remote.profile || {}), ...(local.profile || {}) };
  merged.settings = { ...(remote.settings || {}), ...(local.settings || {}) };
  merged.version = Math.max(Number(local.version) || 0, Number(remote.version) || 0);
  merged.createdAt = remote.createdAt || local.createdAt;
  return merged;
}
