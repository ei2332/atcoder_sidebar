import {Settings, type Config, type SettingKey} from './Settings';
import {createElement} from './dom';

const labels: Record<SettingKey, string> = {panelWidth: 'パネル幅 (px)', panelHeight: 'パネル高さ (px)',
    updateInterval: '通常時の更新間隔 (秒)', pendingUpdateInterval: 'WJ時の更新間隔 (秒)'};
export class SettingHTML {
    static open() {
        if (document.querySelector('#acs-settings-dialog[open]')) return;
        const dialog = createElement('dialog', {id: 'acs-settings-dialog',
            attributes: {'aria-labelledby': 'acs-settings-title'}});
        const form = createElement('form');
        form.append(createElement('h3', {id: 'acs-settings-title', text: 'AtCoder Sidebar 設定'}));
        const inputs = new Map<SettingKey, HTMLInputElement>();
        for (const key of Object.keys(labels) as SettingKey[]) {
            const input = createElement('input', {attributes: {type: 'number', step: 'any', required: '',
                value: String(Settings.value[key])}});
            const label = createElement('label', {text: labels[key]}, [input]);
            form.append(createElement('div', {className: 'acs-settings-row'}, [label]));
            inputs.set(key, input);
        }
        function colorInput(label: string, value: string) {
            const input = createElement('input', {attributes: {type: 'color', value}});
            form.append(createElement('div', {className: 'acs-settings-row'}, [
                createElement('label', {text: label + ' '}, [input]),
            ]));
            return input;
        }
        const accent = colorInput('アクセント色', Settings.value.accentColor);
        const hideClock = createElement('input', {attributes: {type: 'checkbox'}});
        hideClock.checked = Settings.value.hidePageClock;
        const clockLabel = createElement('label', {}, [hideClock,
            document.createTextNode(' サイドバーを開いている間は AtCoder 本体の時計を隠す')]);
        form.append(createElement('div', {className: 'acs-settings-row'}, [clockLabel]));
        const showDifficulty = createElement('input', {attributes: {type: 'checkbox'}});
        showDifficulty.checked = Settings.value.showDifficulty;
        const showPerf = createElement('input', {attributes: {type: 'checkbox'}});
        showPerf.checked = Settings.value.showPerf;
        form.append(createElement('fieldset', {className: 'acs-settings-row'}, [
            createElement('legend', {text: '予測機能'}),
            createElement('label', {}, [showDifficulty, document.createTextNode(' 問題の推定難易度を表示')]),
            createElement('label', {}, [showPerf, document.createTextNode(' 順位表に予測Perfを表示')]),
            createElement('small', {text: '※ 予測値は目安です。正確性は保証されません。'}),
        ]));
        const message = createElement('output', {attributes: {'aria-live': 'polite'}});
        const cancel = createElement('button', {className: 'acs-settings-cancel', text: 'キャンセル',
            attributes: {type: 'button'}});
        cancel.addEventListener('click', () => dialog.close());
        const save = createElement('button', {className: 'acs-settings-save', text: '保存',
            attributes: {type: 'submit'}});
        form.append(message, createElement('div', {className: 'acs-settings-actions'}, [cancel, save]));
        form.addEventListener('submit', event => {
            event.preventDefault();
            const config: Config = {...Settings.value, hidePageClock: hideClock.checked,
                accentColor: accent.value, showDifficulty: showDifficulty.checked, showPerf: showPerf.checked};
            for (const [key, input] of inputs) config[key] = input.valueAsNumber;
            try {
                Settings.save(config);
                dialog.close();
            } catch (error) {
                message.value = '保存できませんでした。' + (error instanceof Error ? error.message : '');
            }
        });
        dialog.append(form);
        dialog.addEventListener('close', () => dialog.remove(), {once: true});
        document.body.append(dialog);
        dialog.showModal();
    }
}
