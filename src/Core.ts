import {API} from './API';
import {ParsePage} from './ParsePage';
import {ProblemsHTML} from './ProblemsHTML';
import {Scheduler} from './Scheduler';
import {SettingHTML} from './SettingHTML';
import {Settings} from './Settings';
import {Sidebar} from './Sidebar';
import {Standings, type RawStandings} from './Standings';
import {StandingsHTML} from './StandingsHTML';

export class Core {
    private static scheduler?: Scheduler;
    static start() {
        ParsePage.init();
        const {contestId} = ParsePage.info;
        if (!contestId || this.scheduler) return;
        Settings.init();
        Sidebar.init();
        this.renderStandings();
        Sidebar.updatePage('設定', SettingHTML.render());
        GM_registerMenuCommand('AtCoder Sidebar 設定', () => {
            Sidebar.select('設定');
            Sidebar.setOpen(true);
        });
        this.scheduler = new Scheduler(async () => {
            const raw = await API.json<RawStandings>('https://atcoder.jp/contests/' + encodeURIComponent(contestId) + '/standings/json');
            Standings.update(raw);
            this.renderStandings();
        });
        this.scheduler.start();
    }
    private static renderStandings() {
        Sidebar.updatePage('順位表', StandingsHTML.render());
        Sidebar.updatePage('難易度', ProblemsHTML.render());
    }
}
