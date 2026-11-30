# AtCoder Sidebar

AtCoder のコンテストページに折りたたみ式のサイドバーを追加する、Chrome + Tampermonkey 用ユーザースクリプトです。

## インストール

[Tampermonkey](https://www.tampermonkey.net/) を導入し、[配布中のユーザースクリプト](https://gist.github.com/ei2332/0fc4cd748b9dc86341c07a434cbfb033/raw/atcoder-sidebar.user.js) を開いてインストールします。配布先のバージョンは Gist の更新時点によります。このチェックアウトの v2 を使うには、下記のビルド結果を Tampermonkey のスクリプトエディターに貼り付けて保存してください。

## 使い方

コンテストページ右下の「順位表」で開閉します。「順位表」タブには自分と AtCoder のお気に入りユーザーの順位・提出状況、「難易度」タブには問題別の AC 人数と推定内部レートの分布を表示します。問題ラベルから問題ページを開けます。サイドバーには AtCoder のサーバー時刻も表示します。

「設定」タブは Tampermonkey の「AtCoder Sidebar 設定」メニューからも開けます。パネルの幅・高さ（初期値は各 340 px）と、通常時・自分のジャッジ中の更新間隔（各 30 秒・5 秒）を変更できます。「保存」でこのページに反映します。

表示中の各ページが独立して順位表を取得します。通信失敗後は 10 秒で再試行し、順位表が確定すると取得を終了します。非表示中は次の取得を休止します。

## v1 からの変更

- 共通設定を AtCoder オリジンの `localStorage["acs:config"]` に保存します。旧 GM ストレージの設定は移行されず、初回は既定値になります。お気に入りは AtCoder の `fav` を読み取ります。
- 加工済み順位表・開閉状態・選択タブはページ内のメモリーに置きます。再読み込みでリセットされます。共有キャッシュとタブ間同期は廃止しました。
- WA の表示は残り、最新提出へ移動するクリック操作は廃止しました。
- 旧外部パネル登録 API (`window.AtCoderSidebar.registerPanel` 等) は廃止しました。旧パネルが参照できた生の順位表と提出遷移アクションも v2 の公開状態から除きました。

## 開発

Node.js と npm を用意し、リポジトリのルートで実行します。

```sh
npm ci
npm run typecheck
npm run build
```

編集元は `src/` です。ビルドすると、Tampermonkey メタデータ付きの単一ファイル `dist/atcoder-sidebar.user.js` を生成し、従来の配布用パス `source.js` にも同じ内容を書き出します。ビルド成果物を手編集すると次のビルドで上書きされます。Gist の更新は別の配布作業です。

| モジュール | 責務 |
| --- | --- |
| Core / ParsePage | 初期化・更新順序の制御 / コンテスト ID とユーザー名の解析 |
| Scheduler / API | 単一ページの通信間隔・可視性・排他制御 / HTTP と JSON |
| Storage / Settings / InstanceSettings | メモリーと永続領域 / 共通設定 / ページ固有設定 |
| Standings | お気に入り順位・問題統計の加工、ジャッジ状態と確定の通知 |
| StandingsHTML / ProblemsHTML / SettingHTML | 順位表・問題統計・設定フォームの DOM 生成 |
| Sidebar | ページ名をキーにした DOM の登録・更新・切替、開閉・時計の表示 |

権限は AtCoder の順位表を取得する `GM_xmlhttpRequest` と設定メニュー用の `GM_registerMenuCommand` です。

## ライセンス

[MIT License](LICENSE)
