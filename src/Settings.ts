import {Storage} from './Storage';
const defaults = {panelWidth: 340, panelHeight: 340, updateInterval: 30, pendingUpdateInterval: 5};
const initialConfig = {...defaults, accentColor: '#00a0e9', hidePageClock: true, showDifficulty: true, showPerf: true};
export type Config = typeof initialConfig;
function validColor(value: unknown): value is string {
    return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}
export type SettingKey = keyof typeof defaults;
const keys = Object.keys(defaults) as SettingKey[];
function valid(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export class Settings {
    static readonly events = new EventTarget();
    private static current: Readonly<Config> = initialConfig;
    static get value() { return this.current; }
    static pollInterval(judging: boolean) {
        const key = judging ? 'pendingUpdateInterval' : 'updateInterval';
        const saved = Storage.getPersistent('config') as Partial<Config> | null;
        const seconds = saved?.[key];
        return 1000 * (valid(seconds) ? seconds : this.current[key]);
    }
    static init() {
        const saved = Storage.getPersistent('config');
        const config = {...initialConfig};
        if (saved && typeof saved === 'object') {
            if ('showPerf' in saved && typeof saved.showPerf === 'boolean') config.showPerf = saved.showPerf;
            if ('showDifficulty' in saved && typeof saved.showDifficulty === 'boolean') {
                config.showDifficulty = saved.showDifficulty;
            }
            if ('hidePageClock' in saved && typeof saved.hidePageClock === 'boolean') {
                config.hidePageClock = saved.hidePageClock;
            }
            for (const key of keys) {
                const value = (saved as Partial<Config>)[key];
                if (valid(value)) config[key] = value;
            }
            if ('accentColor' in saved && validColor(saved.accentColor)) config.accentColor = saved.accentColor;
        }
        this.current = Object.freeze(config);
    }
    static save(config: Config) {
        if (!keys.every(key => valid(config[key]))) throw new Error('正の数値を入力してください');
        if (!validColor(config.accentColor)) throw new Error('有効なRGB色を選択してください');
        if ((Object.keys(initialConfig) as (keyof Config)[]).every(key => config[key] === this.current[key])) return;
        Storage.setPersistent('config', config);
        this.current = Object.freeze({...config});
        this.events.dispatchEvent(new Event('changed'));
    }
}
