import type { EngineEventMap } from './types';

type Handler<T> = (payload: T) => void;

export class EventBus {
  private handlers = new Map<keyof EngineEventMap, Set<Handler<never>>>();

  on<K extends keyof EngineEventMap>(event: K, handler: Handler<EngineEventMap[K]>): () => void {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set();
      this.handlers.set(event, set);
    }
    set.add(handler as Handler<never>);
    return () => { set?.delete(handler as Handler<never>); };
  }

  emit<K extends keyof EngineEventMap>(event: K, payload: EngineEventMap[K]): void {
    const set = this.handlers.get(event);
    if (!set) return;
    for (const handler of set) {
      try {
        (handler as Handler<EngineEventMap[K]>)(payload);
      } catch (err) {
        console.error(`[EventBus] handler error for ${event}`, err);
      }
    }
  }

  clear(): void {
    this.handlers.clear();
  }
}
