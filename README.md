# Bike Navi 155

関東の **155cc スクーター（Yamaha NMAX 155 / 軽二輪）** 向け、スマートフォン縦持ち・ハンドルマウント想定のバイクナビ PWA です。Valhalla の `motorcycle` コストで OpenStreetMap の `motorcar=no` + `motorcycle=yes` の道を活かします。155cc（軽二輪）は高速道路・自動車専用道路・有料道路を通行できるため、画面の **高速・有料道路** 切替で下道優先と高速利用を選べます。

公開デモではブラウザから Valhalla を直接叩かず、`POST /api/route` がサーバー側で `https://valhalla1.openstreetmap.de` へ中継します。自宅の Docker / Tailscale Valhalla を使う場合は、アプリの **設定** に URL を保存してください。

## できること

- 地図中心: 西船橋 `[139.959, 35.707]`、ズーム 13
- 背景地図: OpenStreetMap / 国土地理院 標準地図
- 出発地は常に現在地（GPS）。**現在地** で再取得・再中心
- 地図タップ、または住所の貼り付け検索で目的地を指定
- 155cc（軽二輪）向けルート検索（距離 km・所要 分・日本語ターンバイターン）
- **ナビ開始** でリアルタイム案内（次の曲がり角、残り距離、到着予想、音声、リルート）
- 設定の **音声テスト**、ナビ中の **再検索**、ルート外れ時の自動リルート
- 方位コンパスと進行方向マーカー（停止中は電子コンパス、走行中は GPS 方位）
- **高速・有料道路** 切替（下道優先 / 高速・有料OK）。選択は `localStorage` に保存
- PWA（ホーム画面に追加、スタンドアロン表示）
- プライバシーポリシー: `/privacy`（`/privacy.html` も同じ内容）
- `self-host/` で関東データを使ったローカル Valhalla + nginx

## 開発

```bash
npm install
npm test
npm run build
npm start
```

ブラウザで `http://127.0.0.1:3000` を開きます。

環境変数 `VALHALLA_BASE_URL` でプロキシ先を変えられます。未設定時の既定値は `https://valhalla1.openstreetmap.de` です。

住所検索は `GET /api/geocode?q=...` です。先頭の `〒` と郵便番号を除き、全角数字を半角にしてから国土地理院の住所検索を使い、建物名が付いた住所は番地まで切り詰めて再検索します。当たらない場合は OpenStreetMap Nominatim に切り替えます。

```bash
curl -sS -G 'http://127.0.0.1:3000/api/geocode' --data-urlencode 'q=東京都千代田区丸の内1-9-1'
```

## ルート検索の条件

Valhalla `/route` に次を送ります。

- `costing: "motorcycle"`
- `units: "kilometers"`
- `language: "ja-JP"`
- `costing_options.motorcycle.use_trails: 0.0`

高速・有料道路の切替:

- **下道優先（高速・有料回避）** … `use_highways: 0.0`, `use_tolls: 0.0`（日常の近距離向け既定）
- **高速・有料OK** … `use_highways: 0.8`, `use_tolls: 1.0`（軽二輪として高速道路・自動車専用道路・有料道路を使う）

Valhalla の形状は **precision 6（1e6）** の encoded polyline です。`trip.legs[0].shape` を GeoJSON `LineString` に復号します。

`use_highways: 0` は高速道路を強く避けますが、迂回路が無い場合は完全回避を保証しません。任意の回避リストは末尾を参照してください。

---

# セルフホスト（Windows + WSL2 / LAN / Tailscale）

`self-host/` は Grok Build 上の Web アプリ本体とは独立しています。自宅サーバーで関東の Valhalla を動かし、同じ Wi-Fi や Tailscale 上のスマホから使えます。

## 1. 関東 OSM データの準備

WSL2 の Ubuntu で:

```bash
cd self-host
mkdir -p custom_files
curl -L -o custom_files/kanto-latest.osm.pbf \
  https://download.geofabrik.de/asia/japan/kanto-latest.osm.pbf
```

ファイルサイズは約 500MB です。`docker-compose.yml` の `tile_urls` でも初回起動時に自動取得できますが、事前ダウンロードの方が失敗時に切り分けやすいです。

## 2. Docker 起動

Docker Desktop（WSL2 バックエンド）を起動した状態で:

```bash
cd self-host
docker compose up -d
docker compose logs -f valhalla
```

初回はタイル生成に時間がかかります。ログに Valhalla の待ち受けが出るまで待ってください。生成物は `custom_files/` に残るので、2回目以降は速く起きます。

## 3. curl で状態とルートを確認

Valhalla 本体:

```bash
curl -sS http://127.0.0.1:8002/status
```

nginx 経由:

```bash
curl -sS http://127.0.0.1:8080/valhalla/status
```

西船橋駅 → 船橋駅の 155cc（下道優先）ルート:

```bash
curl -sS -X POST http://127.0.0.1:8080/valhalla/route \
  -H "Content-Type: application/json" \
  -d "{\"locations\":[{\"lat\":35.7073,\"lon\":139.9591},{\"lat\":35.7016,\"lon\":139.9853}],\"costing\":\"motorcycle\",\"costing_options\":{\"motorcycle\":{\"use_highways\":0.0,\"use_tolls\":0.0,\"use_trails\":0.0}},\"units\":\"kilometers\",\"language\":\"ja-JP\"}"
```

ブラウザでは `http://127.0.0.1:8080` を開きます。セルフホスト時、アプリは `/api/route` が無いので `/valhalla/route` にフォールバックします。設定の Valhalla URL に `/valhalla` または `http://<LANのIP>:8080/valhalla` を入れても構いません。

## 4. Windows + WSL2 からスマホへ LAN 公開

スマホと PC を同じ Wi-Fi に繋ぎます。

### IP の確認

Windows 側（PowerShell またはコマンドプロンプト）:

```bat
ipconfig
```

`Wireless LAN adapter Wi-Fi` などの **IPv4 アドレス**（例: `192.168.1.23`）を控えます。

WSL 側:

```bash
wsl hostname -I
```

または WSL 内で:

```bash
hostname -I
```

### Windows 11 で mirrored ネットワークを使う場合

ユーザーフォルダの `.wslconfig`（`C:\Users\<名前>\.wslconfig`）に次を書きます。

```ini
[wsl2]
networkingMode=mirrored
```

その後 PowerShell で:

```powershell
wsl --shutdown
```

mirrored なら、WSL の `8080` が Windows の LAN IP でもそのまま見えることが多いです。見えない場合は次の portproxy を使います。

### NAT モード向け portproxy とファイアウォール

管理者の PowerShell で、`<WSL_IP>` を `hostname -I` の先頭アドレスに置き換えます。

```powershell
netsh interface portproxy add v4tov4 listenaddress=0.0.0.0 listenport=8080 connectaddress=<WSL_IP> connectport=8080
netsh interface portproxy add v4tov4 listenaddress=0.0.0.0 listenport=8002 connectaddress=<WSL_IP> connectport=8002
netsh interface portproxy show all

New-NetFirewallRule -DisplayName "Bike Navi 8080" -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow
New-NetFirewallRule -DisplayName "Bike Navi Valhalla 8002" -Direction Inbound -Protocol TCP -LocalPort 8002 -Action Allow
```

スマホのブラウザで `http://192.168.1.23:8080` を開きます。設定の Valhalla URL は空欄のままでも、同一オリジンの `/valhalla` に届きます。別端末の公開 PWA から自宅 Valhalla を指す場合は `http://192.168.1.23:8080/valhalla` を保存します。

**注意:** Grok Build 上の HTTPS アプリから、家庭内の `http://` Valhalla を呼ぶと mixed content でブロックされます。LAN の Valhalla を使うときは、セルフホストの `http://<IP>:8080` で PWA を開くか、後述の Tailscale Serve で HTTPS にしてください。

portproxy を消すとき:

```powershell
netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=8080
netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=8002
```

## 5. ホーム画面に追加

### iPhone（Safari）

1. Safari でナビの URL を開く（HTTPS、または LAN の HTTP）
2. 共有ボタン → **ホーム画面に追加**
3. 名前は `BikeNavi` のまま追加

ホーム画面から起動するとスタンドアロン表示になり、アドレスバーが消えます。位置情報の許可を求められたら許可してください。

### Android（Chrome）

1. Chrome で URL を開く
2. メニュー → **ホーム画面に追加** または **アプリをインストール**
3. ハンドルに固定した縦画面で操作できる大きさか確認する

## 6. Tailscale Serve で HTTPS

外出先のスマホから自宅 Valhalla を HTTPS で使う手順です。PC とスマホの両方に Tailscale を入れ、同じ tailnet にログインします。

WSL または Windows で nginx が `8080` で待ち受けていることを確認したあと:

```bash
tailscale serve --bg 8080
tailscale serve status
```

表示された `https://<machine>.<tailnet>.ts.net` をスマホで開きます。証明書は Tailscale が用意するため、Safari / Chrome の位置情報と PWA インストールが HTTPS 要件を満たします。

Valhalla だけを出す場合:

```bash
tailscale serve --bg --https=443 http://127.0.0.1:8080
```

止めるとき:

```bash
tailscale serve reset
```

公開 PWA の設定に `https://<machine>.<tailnet>.ts.net/valhalla` を保存すれば、アプリ本体は Grok Build、ルート検索だけ自宅 Valhalla、という分け方もできます。スマホ側で Tailscale が接続されている必要があります。

## 7. 任意の回避リストと custom Lua

NMAX 155 は軽二輪なので、高速道路・自動車専用道路・有料道路を走れます。下道優先モードはコスト係数でそれらを避けますが、個人的に通りたくない入口や危険区間は Valhalla の除外指定の方が確実です。

ルート JSON に地点除外を足す例:

```json
{
  "exclude_locations": [
    { "lat": 35.68, "lon": 139.76 }
  ]
}
```

面で避ける例:

```json
{
  "exclude_polygons": [
    [
      { "lat": 35.690, "lon": 139.760 },
      { "lat": 35.690, "lon": 139.770 },
      { "lat": 35.680, "lon": 139.770 },
      { "lat": 35.680, "lon": 139.760 }
    ]
  ]
}
```

運用メモ:

- 避けたい入口ランプを `exclude_locations` に列挙する
- 任意で避けたい首都高・都市高速の区間を `exclude_polygons` で囲む
- アプリ側では設定または固定リストとして持ち、`/api/route` が Valhalla へ転送する
- 除外しすぎると「ルートが見つかりません」になるので、失敗時は除外を外して再検索する余地を残す

より細かく好みを入れる場合は、Valhalla の **custom costing（Lua）** を使います。`motorcycle` をベースに、例えば次を追加できます。

- 下道優先のときだけ `highway=motorway` / `motorway_link` を強く罰する
- 下道優先のときだけ `motorroad=yes` や `toll=yes` を強く罰する
- `motorcycle=yes` かつ `motorcar=no` の二輪専用通路は優遇する
- 155cc 軽二輪として高速・有料OKのときは、これらの通行を許可したままにする

Lua スクリプトは Valhalla の `--config` から参照する custom costing として配置し、リクエストの `costing` をその名前に切り替えます。グラフ再ビルドが必要なタグもあるので、OSM を更新したら `custom_files` のタイルを作り直してください。`force_rebuild=True` で再生成できます。

## ライセンスと地図データ

- 経路: Valhalla / OpenStreetMap
- 背景地図: © OpenStreetMap contributors、国土地理院
- 公開 Valhalla（FOSSGIS）は共用サーバーです。自宅利用が増えたら `self-host/` へ切り替えてください。
