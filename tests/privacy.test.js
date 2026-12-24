import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync("public/privacy.html", "utf8");

const required = [
  "Bike Navi 155 プライバシーポリシー",
  "制定日：2026年12月23日",
  "開発者：Red Chili",
  "お問い合わせ：",
  "ebisu4998@gmail.com",
  "1. はじめに",
  "本ポリシーは、Red Chili（以下「開発者」）が提供する Android アプリおよびウェブアプリ「Bike Navi 155」（以下「本アプリ」）における情報の取り扱いを説明するものです。",
  "2. アカウント登録・広告・解析について",
  "本アプリはアカウント登録やログインを必要としません。",
  "広告は表示しません。",
  "アクセス解析・行動追跡・広告用の SDK は使用していません。",
  "開発者が利用者の個人情報を収集・保存・販売・第三者へ提供することはありません。",
  "3. 位置情報（GPS）",
  "本アプリは、現在地の表示、ルート検索の出発地、ナビゲーション中の位置追従のために、端末の位置情報（GPS）を利用します。",
  "位置情報は、利用者が端末の許可ダイアログで許可した場合にのみ取得します。",
  "位置情報の取得は、本アプリを画面に表示して使っている間に行われます（アプリの起動時・「現在地」ボタンの操作時・ナビゲーション中）。本アプリはバックグラウンドでの位置情報取得を行いません。",
  "取得した位置情報は端末内で処理され、開発者のサーバーに保存されることはありません。ただし、ルート検索の際には、出発地（現在地）と目的地の緯度・経度がルート計算のために送信されます（第4項）。",
  "位置情報の許可は、端末の「設定 > アプリ > Bike Navi 155 > 権限」からいつでも変更できます。許可しない場合、現在地を使った機能は利用できません。",
  "4. 外部サービスへの通信",
  "本アプリは、機能の提供のために次の外部サービスと通信します。通信時には、各サービスの運営者に IP アドレスや端末のブラウザ情報（User-Agent）などが通常のウェブ通信として届きます。",
  "ルート検索（既定）：本アプリのサーバー（bike-navi-155.apps.grok.bot の /api/route。公開の Valhalla ルート計算サービスへ中継）／送信内容：出発地と目的地の緯度・経度、道路の設定（下道優先／高速・有料OK）",
  "ルート検索（予備）：本アプリのサーバー（/valhalla/route）／送信内容：同上",
  "ルート検索（設定で指定した場合）：利用者が設定画面で入力した Valhalla の URL／送信内容：同上",
  "住所検索（目的地の検索）：本アプリのサーバー（/api/geocode）。失敗した場合は国土地理院の住所検索（msearch.gsi.go.jp）／送信内容：入力・貼り付けした住所の文字列",
  "地図の表示：OpenStreetMap の地図タイル（tile.openstreetmap.org）、国土地理院の地図タイル（cyberjapandata.gsi.go.jp）／送信内容：表示している地図の範囲（タイルの要求）",
  "本アプリのサーバーでのデータの保存・利用については、ホスティング事業者の取り扱いに従います。開発者は、送信された位置・住所を利用者の識別や追跡のために利用しません。",
  "https://osmfoundation.org/wiki/Privacy_Policy",
  "https://www.gsi.go.jp/kikakuchousei/kikakuchousei40182.html",
  "5. クリップボード",
  "「貼付」ボタンを押したときに、目的地の住所を入力するためにクリップボードの内容を読み取ります。読み取った内容は住所検索にのみ使い、保存・送信は住所検索に必要な範囲に限ります。",
  "6. 端末内に保存する情報",
  "設定（高速・有料道路を使うかどうか、音声案内のオン／オフ、任意で入力した Valhalla の URL）は、端末内（アプリ内の保存領域）にのみ保存されます。",
  "アプリをアンインストールするか、アプリのデータを消去すると、これらの設定も削除されます。",
  "7. 音声案内・画面",
  "音声案内には端末の音声読み上げ機能（Android の TextToSpeech）を使います。",
  "ナビゲーション中は、画面が消えないようにすることがあります。",
  "8. お子様の利用",
  "本アプリは特定の年齢層を対象としたものではなく、子どもから意図的に個人情報を集めることはありません。",
  "9. 安全上のご注意",
  "ナビゲーションは補助的な案内です。走行中の操作は避け、道路交通法と実際の交通規制に従ってください。",
  "10. 本ポリシーの変更",
  "本ポリシーは、必要に応じて変更することがあります。変更した場合は、このページでお知らせします。",
  "11. お問い合わせ",
  "English summary",
  "Bike Navi 155 (developer: Red Chili, contact: ebisu4998@gmail.com), effective 2026-12-23.",
  "No account or sign-in, no ads, no analytics or tracking SDKs. The developer does not collect, store, sell, or share personal data.",
  'Location (GPS) is used only while the app is in the foreground: at launch, when you tap "current location", and during navigation. There is no background location access. Location stays on the device except that the start (current location) and destination coordinates are sent for route calculation.',
  "Route calculation goes to the app's server (bike-navi-155.apps.grok.bot), which relays to a public Valhalla routing service, or to a Valhalla URL you set yourself. Address search sends the entered address text to the app's server, or to the GSI (Geospatial Information Authority of Japan) address search as a fallback. Map tiles are loaded from OpenStreetMap or GSI, which receive the viewed map area plus the usual connection data (IP address, user agent).",
  "The Paste button reads the clipboard only when tapped, to fill in a destination address.",
  "Settings (road preference, voice on/off, optional custom routing URL) are stored only on the device.",
  "Questions: ebisu4998@gmail.com",
  "トップ画面へ戻る",
];

test("privacy policy page includes the published Japanese and English text", () => {
  assert.match(html, /<html lang="ja">/);
  assert.doesNotMatch(html, /下書き/);
  for (const snippet of required) {
    assert.equal(html.includes(snippet), true, `missing: ${snippet}`);
  }
});

test("settings screen links to the privacy policy", () => {
  const index = readFileSync("public/index.html", "utf8");
  assert.match(index, /href="\/privacy"[^>]*>プライバシーポリシー</);
});
