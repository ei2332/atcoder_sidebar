import {Standings, type State} from './Standings';
import {Settings} from './Settings';

export class Scheduler {
    private timer?: number;
    private running = false;
    private failed = false;
    private state: State = {judging: false, fixed: false};
    constructor(private update: () => Promise<void>) {}
    start() {
        Standings.events.addEventListener('updated', event => {
            this.state = (event as CustomEvent<State>).detail;
        });
        let config = Settings.value;
        Settings.events.addEventListener('changed', () => {
            const previous = config;
            config = Settings.value;
            if (this.timer !== undefined && !this.failed &&
                (previous.updateInterval !== config.updateInterval || previous.pendingUpdateInterval !== config.pendingUpdateInterval)) {
                this.schedule();
            }
        });
        document.addEventListener('visibilitychange', () => {
            this.clear();
            if (!document.hidden) void this.run();
        });
        void this.run();
    }
    private clear() {
        window.clearTimeout(this.timer);
        this.timer = undefined;
    }
    private schedule() {
        this.clear();
        if (document.hidden || this.state.fixed) return;
        const config = Settings.value;
        const seconds = this.failed ? 10 : this.state.judging ? config.pendingUpdateInterval : config.updateInterval;
        this.timer = window.setTimeout(() => void this.run(), Math.min(2147483647, seconds * 1000));
    }
    private async run() {
        if (this.running || document.hidden || this.state.fixed) return;
        this.clear();
        this.running = true;
        try {
            await this.update();
            this.failed = false;
        } catch (error) {
            console.error('[AtCoder Sidebar]', error);
            this.failed = true;
        } finally {
            this.running = false;
            this.schedule();
        }
    }
}
