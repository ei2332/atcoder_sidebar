import {createElement, createMessage} from './dom';
import {Standings} from './Standings';
import {Settings} from './Settings';
import {RATING_BANDS} from './ratingBands';

export class StandingsHTML {
    static render() {
        const cache = Standings.data;
        if (!cache?.standings) return createMessage('データ取得中...');

        const taskMeta = cache.taskMeta || [];
        const table = createElement('table', {className: 'acs-standings-table'});
        const headerRow = table.createTHead().insertRow();
        const fixedHeaders = [
            {label: '順位', className: 'acs-sticky acs-sticky-rank', width: '30px'},
            {label: 'ユーザー', className: 'acs-sticky acs-sticky-user acs-user', width: '90px'},
        ];

        fixedHeaders.forEach(header => {
            const cell = createElement('th', {className: header.className, text: header.label});
            cell.style.width = header.width;
            headerRow.appendChild(cell);
        });
        const showPerf = Settings.value.showPerf;
        if (showPerf) headerRow.appendChild(createElement('th', {text: '予測Perf',
            attributes: {title: '現在のRated内順位から推定したパフォーマンス（ABC430以降は成績ページの表示尺度）'}}));
        taskMeta.forEach(task => {
            const cell = createElement('th', {text: task.assignment});
            cell.style.width = '28px';
            headerRow.appendChild(cell);
        });

        const body = table.createTBody();
        if (cache.standings.length === 0) {
            const cell = body.insertRow().insertCell();
            cell.colSpan = headerRow.cells.length;
            cell.appendChild(createMessage('お気に入りユーザーがいません'));
            return table;
        }

        cache.standings.forEach(standing => {
            const row = body.insertRow();
            if (standing.isCurrentUser) row.classList.add('acs-current-user');

            const rank = row.insertCell();
            rank.className = 'acs-sticky acs-sticky-rank';
            rank.textContent = String(standing.rank);

            const user = row.insertCell();
            user.className = 'acs-sticky acs-sticky-user acs-user';
            user.textContent = standing.user;
            user.style.color = standing.rating > 0
                ? RATING_BANDS[Math.min(Math.floor(standing.rating / 400), RATING_BANDS.length - 1)].color
                : '#000';

            if (showPerf) row.insertCell().textContent = standing.performance == null ? '—' : String(standing.performance);
            taskMeta.forEach(task => {
                const cell = row.insertCell();
                const status = standing.results[task.name];
                if (status === 'ac') {
                    cell.className = 'acs-status-ac';
                    cell.textContent = '✓';
                } else if (status === 'pending') {
                    cell.textContent = '…';
                } else if (status === 'wa') {
                    cell.textContent = '✗';
                    cell.className = 'acs-status-wa';
                } else {
                    cell.textContent = '-';
                }
            });
        });
        return table;
    }
}
