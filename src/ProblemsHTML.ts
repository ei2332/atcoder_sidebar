import {createElement, createMessage} from './dom';
import {Standings} from './Standings';
import {ParsePage} from './ParsePage';

const RATING_BANDS = [
    {label: '灰', minimum: -Infinity, color: '#808080'},
    {label: '茶', minimum: 400, color: '#804000'},
    {label: '緑', minimum: 800, color: '#008000'},
    {label: '水', minimum: 1200, color: '#00c0c0'},
    {label: '青', minimum: 1600, color: '#0000ff'},
    {label: '黄', minimum: 2000, color: '#c0c000'},
    {label: '橙', minimum: 2400, color: '#ff8000'},
    {label: '赤', minimum: 2800, color: '#ff0000'},
];

function countValuesBelow(sortedValues: readonly number[], target: number) {
    let lower = -1;
    let upper = sortedValues.length;
    while (upper - lower > 1) {
        const middle = (lower + upper) >> 1;
        if (sortedValues[middle] < target) lower = middle;
        else upper = middle;
    }
    return upper;
}

function createRatingBar(ratings: readonly number[]) {
    const bar = createElement('div', {className: 'acs-rate-bar'});
    if (ratings.length < 100) {
        bar.style.opacity = '0.4';
        bar.title = 'サンプル数が少ないため精度が低い可能性があります';
    }

    RATING_BANDS.forEach((band, index) => {
        const lower = countValuesBelow(ratings, band.minimum);
        const upper = index + 1 < RATING_BANDS.length
            ? countValuesBelow(ratings, RATING_BANDS[index + 1].minimum)
            : ratings.length;
        const ratio = (upper - lower) / ratings.length;
        if (ratio <= 0) return;

        const segment = createElement('span');
        segment.style.width = `${ratio * 100}%`;
        segment.style.background = band.color;
        segment.title = `${band.label}: ${Math.round(ratio * 100)}%`;
        bar.appendChild(segment);
    });
    return bar;
}

export class ProblemsHTML {
    static render() {
        const cache = Standings.data;
        const contestId = ParsePage.info.contestId;
        if (!cache?.tasks) return createMessage('データ取得中...');

        const table = createElement('table', {className: 'acs-problems-table'});
        const headerRow = table.createTHead().insertRow();
        ['問題', 'AC数', '内部レート'].forEach(label => {
            headerRow.appendChild(createElement('th', {text: label}));
        });

        const body = table.createTBody();
        cache.tasks.forEach(task => {
            const row = body.insertRow();
            if (task.solvedByCurrentUser) row.classList.add('acs-solved-problem');

            const problemCell = row.insertCell();
            problemCell.className = 'acs-problem-label';
            problemCell.appendChild(createElement('a', {
                text: task.assignment,
                attributes: {href: `/contests/${encodeURIComponent(contestId ?? "")}/tasks/${encodeURIComponent(task.name)}`},
            }));

            row.insertCell().textContent = `n=${task.acCount}`;
            const ratingCell = row.insertCell();
            const ratings = task.ratings;
            if (ratings.length > 0) ratingCell.appendChild(createRatingBar(ratings));
            else ratingCell.textContent = '-';
        });
        return table;
    }
}
