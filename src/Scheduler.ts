import {Settings} from './Settings';
import type {Data} from './Standings';
import {TabSync} from './TabSync';

export class Scheduler {
    private timer?: number;
    private running = false;
    private pending = false;
    private displayed?: string;
    constructor(private sync: TabSync, private fetch: (timeout: number) => Promise<Data>,
        private display: (data: Data) => void) {}

    private interval(data: Data) {
        return Settings.pollInterval(data.judging);
    }
    start() {
        const wake = () => void this.run();
        this.sync.subscribe(wake);
        let config = Settings.value;
        Settings.events.addEventListener('changed', () => {
            const previous = config;
            config = Settings.value;
            if (previous.updateInterval !== config.updateInterval ||
                previous.pendingUpdateInterval !== config.pendingUpdateInterval) {
                void this.sync.reschedule(data => this.interval(data)).then(wake, wake);
            }
        });
        wake();
    }
    private async run() {
        if (this.running) {
            this.pending = true;
            return;
        }
        this.running = true;
        window.clearTimeout(this.timer);
        let next: number | undefined;
        try {
            const claim = await this.sync.claim();
            let state = claim.state;
            this.show(state.snapshot);
            if (claim.lease) {
                const {lease} = claim;
                let outcome: Parameters<TabSync['finish']>[1];
                try {
                    const remaining = lease.deadline - Date.now();
                    if (remaining <= 0) throw new DOMException('期限切れ', 'TimeoutError');
                    const data = await this.fetch(remaining);
                    outcome = Date.now() >= lease.deadline ? 'timeout' : {data, interval: this.interval(data)};
                } catch (error) {
                    outcome = error instanceof DOMException && error.name === 'TimeoutError' ? 'timeout' : 'error';
                    console.warn('[AtCoder Sidebar]', error);
                }
                state = await this.sync.finish(lease, outcome);
                this.show(state.snapshot);
            }
            if (!state.snapshot?.data.fixed || state.owner || state.retrying) next = state.next;
        } catch (error) {
            console.error('[AtCoder Sidebar]', error);
            next = Date.now() + 10_000;
        } finally {
            this.running = false;
            if (this.pending) {
                this.pending = false;
                next = Date.now();
            }
            if (next !== undefined) {
                this.timer = window.setTimeout(() => void this.run(), Math.min(2147483647, Math.max(0, next - Date.now())));
            }
        }
    }

    private show(snapshot?: {id: string; data: Data}) {
        if (snapshot && snapshot.id !== this.displayed) {
            this.display(snapshot.data);
            this.displayed = snapshot.id;
        }
    }
}
