import {API} from './API';
import {ParsePage} from './ParsePage';
import {ProblemsHTML} from './ProblemsHTML';
import {Scheduler} from './Scheduler';
import {TabSync} from './TabSync';
import {SettingHTML} from './SettingHTML';
import {Settings} from './Settings';
import {Sidebar} from './Sidebar';
import {SidebarSession} from './SidebarSession';
import {Standings, type RawStandings} from './Standings';
import {StandingsHTML} from './StandingsHTML';

export class Core {
    private static scheduler?: Scheduler;
    static start() {
        ParsePage.init();
        const {contestId} = ParsePage.info;
        if (!contestId || this.scheduler) return;
        Settings.init();
        Sidebar.init(new SidebarSession(contestId, ParsePage.info.currentUser));
        this.renderStandings();
        GM_registerMenuCommand('AtCoder Sidebar 設定', () => SettingHTML.open());
        Settings.events.addEventListener('changed', () => Sidebar.updatePage('難易度', ProblemsHTML.render()));
        const sync = new TabSync('acs:standings:v2:' + JSON.stringify([contestId, ParsePage.info.currentUser]));
        this.scheduler = new Scheduler(sync, async timeout => {
            const raw = await API.json<RawStandings>('https://atcoder.jp/contests/' + encodeURIComponent(contestId) + '/standings/json', timeout);
            return Standings.process(raw);
        }, data => {
            Standings.apply(data);
            this.renderStandings();
        });
        this.scheduler.start();
    }
    private static renderStandings() {
        Sidebar.updatePage('順位表', StandingsHTML.render());
        Sidebar.updatePage('難易度', ProblemsHTML.render());
    }
}
