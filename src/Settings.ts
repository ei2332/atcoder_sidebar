import {Storage} from './Storage';
const defaults = {panelWidth: 340, panelHeight: 340, updateInterval: 30, pendingUpdateInterval: 5};
export type Config = typeof defaults;
export type SettingKey = keyof Config;
const keys = Object.keys(defaults) as SettingKey[];
function valid(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export class Settings {
    static readonly events = new EventTarget();
    private static current: Readonly<Config> = defaults;
    static get value() { return this.current; }
    static init() {
        const saved = Storage.getPersistent('config');
        const config = {...defaults};
        if (saved && typeof saved === 'object') {
            for (const key of keys) {
                const value = (saved as Partial<Config>)[key];
                if (valid(value)) config[key] = value;
            }
        }
        this.current = Object.freeze(config);
    }
    static save(config: Config) {
        if (!keys.every(key => valid(config[key]))) throw new Error('正の数値を入力してください');
        if (keys.every(key => config[key] === this.current[key])) return;
        Storage.setPersistent('config', config);
        this.current = Object.freeze({...config});
        this.events.dispatchEvent(new Event('changed'));
    }
}
