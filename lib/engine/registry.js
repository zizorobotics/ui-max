// Every GPU object the engine owns is registered with a way to make it again.
// After device loss the engine gets a new device and calls recreate() on each entry in creation order.

export class Registry {
  constructor() { this.items = new Set(); this.generation = 0; }
  track(item) {
    if (typeof item.recreate !== 'function') throw new Error('registry items need recreate(device)');
    this.items.add(item);
    return item;
  }
  untrack(item) { this.items.delete(item); }
  recreateAll(device) {
    this.generation++;
    for (const item of this.items) item.recreate(device);
  }
  destroyAll() {
    for (const item of this.items) item.destroy?.();
    this.items.clear();
  }
}
