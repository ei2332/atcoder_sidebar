import {Storage} from './Storage';
export class InstanceSettings {
    static get open() { return Storage.get<boolean>('open') ?? false; }
    static set open(value: boolean) { Storage.set('open', value); }
    static get page() { return Storage.get<string>('page'); }
    static set page(value: string | undefined) { Storage.set('page', value); }
}
