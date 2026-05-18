import { AsyncLocalStorage } from 'async_hooks';

export class TenantContextStore {
    private static readonly storage = new AsyncLocalStorage<{ clientId: number }>();

    static run(clientId: number, callback: () => any) {
        return this.storage.run({ clientId }, callback);
    }

    static getClientId(): number | null {
        const store = this.storage.getStore();
        return store ? store.clientId : null;
    }
}
