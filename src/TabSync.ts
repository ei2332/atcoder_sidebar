import type {Data} from './Standings';

// All shared times are milliseconds. next is both the lease deadline and the next poll time.
type RecordState = {
    next: number;
    allowance: number;
    owner?: string;
    snapshot?: {id: string; saved: number; data: Data};
    retrying?: boolean;
};
export type Lease = {id: string; deadline: number};
type Outcome = {data: Data; interval: number} | 'timeout' | 'error';
const initialAllowance = 5000;
const fixedCacheLifetime = 30 * 60_000;

export class TabSync {
    private readonly channel: BroadcastChannel;
    private readonly database: Promise<IDBDatabase>;
    constructor(private key: string) {
        this.channel = new BroadcastChannel(key);
        this.database = new Promise((resolve, reject) => {
            const request = indexedDB.open('acs-tab-sync-v1', 1);
            request.onupgradeneeded = () => request.result.createObjectStore('contests');
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }
    subscribe(wake: () => void) { this.channel.onmessage = wake; }

    // Keep network and standings processing outside the lock. Resolve only after commit.
    private async transaction(change: (state: RecordState) => boolean): Promise<RecordState> {
        const db = await this.database;
        return navigator.locks.request(this.key, () => new Promise<RecordState>((resolve, reject) => {
            const tx = db.transaction('contests', 'readwrite');
            const store = tx.objectStore('contests');
            const read = store.get(this.key);
            let state: RecordState;
            read.onsuccess = () => {
                state = read.result ?? {next: 0, allowance: initialAllowance};
                if (change(state)) store.put(state, this.key);
            };
            tx.oncomplete = () => resolve(state);
            tx.onabort = () => reject(tx.error ?? new Error('順位表の同期に失敗しました'));
        }));
    }

    async claim() {
        let lease: Lease | undefined;
        const state = await this.transaction(record => {
            const now = Date.now();
            if (record.next > now) return false;
            if (record.snapshot?.data.fixed && now - record.snapshot.saved < fixedCacheLifetime) return false;
            record.owner = crypto.randomUUID();
            record.next = now + record.allowance;
            lease = {id: record.owner, deadline: record.next};
            return true;
        });
        return {state, lease};
    }

    async finish(lease: Lease, outcome: Outcome) {
        let notify = false;
        const state = await this.transaction(record => {
            const owns = record.owner === lease.id && record.next === lease.deadline;
            if (outcome === 'timeout') {
                // A late timeout is still one observation, even after takeover.
                record.allowance = Math.min(30_000, record.allowance + 5000);
            } else if (!owns) return false;
            if (!owns) return true;
            delete record.owner;
            const now = Date.now();
            notify = true;
            record.retrying = typeof outcome === 'string';
            if (typeof outcome === 'object') {
                record.snapshot = {id: lease.id, saved: now, data: outcome.data};
                record.next = now + outcome.interval;
                record.allowance = Math.max(3000, record.allowance - 1000);
            } else {
                record.next = outcome === 'timeout' ? now : now + 10_000;
            }
            return true;
        });
        if (notify) this.channel.postMessage('updated');
        return state;
    }

    async reschedule(interval: (data: Data) => number) {
        let changed = false;
        await this.transaction(record => {
            if (record.owner || record.retrying || !record.snapshot || record.snapshot.data.fixed) return false;
            record.next = record.snapshot.saved + interval(record.snapshot.data);
            return changed = true;
        });
        if (changed) this.channel.postMessage('updated');
    }
}
