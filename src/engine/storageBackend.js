/* Standalone storage backend.
   Inside a Claude artifact, window.storage is provided by the platform.
   In the standalone app it doesn't exist, so we install a compatible
   implementation backed by localStorage: same get/set/delete/list API,
   same return shapes. The rest of the codebase never knows the difference. */
if (typeof window !== 'undefined' && !window.storage) {
  const NS = 'hc:'; // namespace so we never collide with anything else
  window.storage = {
    async get(key) {
      const value = localStorage.getItem(NS + key);
      if (value === null) throw new Error('Key not found: ' + key);
      return { key, value };
    },
    async set(key, value) {
      localStorage.setItem(NS + key, value);
      return { key, value };
    },
    async delete(key) {
      localStorage.removeItem(NS + key);
      return { key, deleted: true };
    },
    async list(prefix = '') {
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(NS + prefix)) keys.push(k.slice(NS.length));
      }
      return { keys, prefix };
    },
  };
}
