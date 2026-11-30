import {Settings, type Config, type SettingKey} from './Settings';
import {createElement} from './dom';

const labels: Record<SettingKey, string> = {panelWidth: 'パネル幅 (px)', panelHeight: 'パネル高さ (px)',
    updateInterval: '通常時の更新間隔 (秒)', pendingUpdateInterval: 'WJ時の更新間隔 (秒)'};
export class SettingHTML {
    static render() {
        const form = createElement('form', {id: 'acs-settings-dialog'});
        const inputs = new Map<SettingKey, HTMLInputElement>();
        for (const key of Object.keys(labels) as SettingKey[]) {
            const input = createElement('input', {attributes: {type: 'number', step: 'any', required: '',
                value: String(Settings.value[key])}});
            const label = createElement('label', {text: labels[key]}, [input]);
            form.append(createElement('div', {className: 'acs-settings-row'}, [label]));
            inputs.set(key, input);
        }
        const message = createElement('output', {attributes: {'aria-live': 'polite'}});
        form.append(createElement('button', {className: 'acs-settings-save', text: '保存',
            attributes: {type: 'submit'}}), message);
        form.addEventListener('submit', event => {
            event.preventDefault();
            const config: Config = {...Settings.value};
            for (const [key, input] of inputs) config[key] = input.valueAsNumber;
            try {
                Settings.save(config);
                message.value = '保存しました';
            } catch (error) {
                message.value = '保存できませんでした。' + (error instanceof Error ? error.message : '');
            }
        });
        return form;
    }
}
