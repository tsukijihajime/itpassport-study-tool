# ITパスポート学習サイト

ITパスポート試験の学習用に作る静的サイト。ビルドは Python 標準ライブラリのみ、ブラウザ側は素の JavaScript（フレームワークなし）で構成する。

## 方針の要約

- 掲載する問題・解説はすべて自作する。
- IPA の過去問は、`data/past/` にデータを置いたときだけ、出典を明記して載せる（置かなければ一切表示されない。詳細は「過去問（IPA 公開問題）」）。
- 公開ビルドには、レビュー済みの問題・用語だけを含める。問題も用語も `review_status` を `reviewed` にしたものだけが公開される（`draft` のものはプレビューにだけ出る）。
- `data/exam_spec.json` の試験仕様は、IPA の試験要綱 Ver.5.6 で確認済み（`verified: true`）。試験時間・出題数・四肢択一・採点対象問題数・合格基準は公式の数字。分野別の出題数 35/20/45 だけは公式に示されておらず、採点対象の比（32/18/42）からの近似（`domainsNote`）。要綱が改訂されたら見直す。

## ビルド手順

ビルド処理は `build/` 配下に置く。外部パッケージは不要で、Python 3 の標準ライブラリだけで動く。

```
# 公開ビルド（レビュー済みの問題・用語と、公開可の章だけを含める）
python -m build.build

# 下書きも含めたプレビュー（公開には使わない。_preview/ に出力する）
python -m build.build --include-unreviewed
```

公開ビルドの生成物（`*.html`、`assets/`）はリポジトリ直下に出力し、コミットする。
プレビューは `_preview/` に出力する（`.gitignore` 済みでコミットしない。リポジトリ直下の公開物は上書きしない）。`_preview/index.html` を開いて確認する。ローカルサーバで見る場合は、リポジトリ直下で `python -m http.server 8000` を起動し、`http://localhost:8000/_preview/index.html` を開く。

`tests/py/test_published_site.py` は、リポジトリ直下の生成物が公開ビルドとバイト一致するかも確かめる。データや `src/` を変えたら `python -m build.build` を実行して生成物を更新し、一緒にコミットする。

## 生成されるページ

| ページ | 公開ビルドでの出現条件 |
|---|---|
| トップ（`index.html`） | 常に生成。IPA 公式過去問へのリンクを案内する（過去問を含めるときは、掲載する回の案内に変わる） |
| 入門（`primer.html`） | 最初の空でない行が `<!-- draft -->`（大文字小文字・空白の有無は問わない）でない章（`data/primer/ch*.html`）が 1 つ以上あるとき。先頭 5 行以内に draft を含むコメントがあるのにマーカーと判定できない章があれば、ビルドを失敗させる |
| 用語集（`glossary.html`） | `review_status` が `reviewed` の用語（`data/terms.json`）が 1 語以上あるとき |
| 用語クイズ（`quiz.html`） | `review_status` が `reviewed` の用語が 4 語以上あるとき |
| 問題演習（`practice.html`） | レビュー済みの問題（過去問を含む）が 1 件以上あるとき（0 件の間は生成せず、ナビにも出さず、トップのカードは「準備中」） |
| 模擬試験（`mock.html`） | 自作問題のプールが `data/exam_spec.json` の分野別必要数をすべて満たすとき、または、過去問のある回が `totalQuestions` 問そろっているとき |
| 復習（`review.html`） | レビュー済みの問題（過去問を含む）が 1 件以上あるとき（0 件の間は生成しない） |
| 出題資料（`reference.html`） | 過去問が含まれ、その回の出題資料（`data/past/<回>-reference.json`）があるとき。ナビには出さない |

## 過去問（IPA 公開問題）

IPA が公表している過去問題を、出典を明記して載せられる。データは `data/past/` に置く。

- 置き場: `data/past/<回の ID>.json`（回の ID は `2026r08` 形式）。問題の配列で、形式は `data/questions/*.json` と同じ必須項目に加えて次を持つ。
  - `exam`（回の ID）、`exam_label`（画面表示用。例「令和8年度 公開問題」）、`no`（問番号の整数）、`source`（出典の文字列）。
  - 任意: `source_note`（改変の注記。例「表を描き直しています」）、`needs_reference`（真なら、末尾の出題資料の参照が前提の問題）。
  - `id` は `p<回>-<3 桁の問番号>`（例 `p2026r08-003`）で、`exam` と `no` に一致させる。自作問題を含めて重複させない。
- 出題資料: `data/past/<回の ID>-reference.json`。`{"exam", "title", "sections": [{"heading", "html"}]}` の形式で、問題としては読まれない。`html` は検査があり、使えるのは `p ul ol li table thead tbody tr th td code br strong em sup sub` のタグ、`colspan`・`rowspan` の属性、`&lt;` `&gt;` `&amp;` の実体参照だけ（違反するとビルドが失敗する）。その回の問題が 1 件以上含まれるときだけ使う。
- 公開制御: 自作問題と同じ。`review_status` が `reviewed` の過去問だけが公開ビルドに入り、`--include-unreviewed` のプレビューには下書きも入る。
- 表示: 問題演習・復習・模擬試験に出る。各問題には出典と改変の注記を出す。問題演習では出題元（自作問題・過去問）で絞り込める。模擬試験は、過去問のある回が `totalQuestions` 問そろっていれば「過去問モード」（問 1 から本番の順に全問）を選べる。ランダム出題のプールに過去問は入らない。トップと全ページのフッターにも、過去問を載せている旨と著作権の所在を出す。
- 削除すれば除外できる: `data/past/` を消す（または空にする）と、過去問・出題資料・関連する文言はすべて出なくなる。`python -m build.build` を再実行すれば `reference.html` も消える。コードの変更は要らない。
- IPA の利用条件への対応: IPA の FAQ（過去問の使用方法）では、教育目的での問題集・テキストとしての利用は許諾不要で、出典の明記と、改変した場合はその旨の明記が条件とされている。当サイトは、各問題に `source`（出典）を、図表を SVG・HTML で描き直した問題には `source_note`（改変の注記）を付け、フッターにも出典と著作権の所在を書く。解説は自作である。

公開前の作業は [docs/pre-publish-checklist.md](docs/pre-publish-checklist.md) を参照する。

## テスト手順

リポジトリ直下で実行する。

```
# Python のテスト
python -m unittest discover -s tests/py -t .

# JavaScript のテスト（Node.js 21 以上。動作確認は 24）
node --test "tests/js/*.test.js"
```

## ディレクトリ構成

- `build/` : 静的サイトのビルドスクリプト
- `tools/` : 補助ツール
- `data/` : 試験仕様・問題データ
- `tests/py/`, `tests/js/` : テスト
- `docs/` : 設計書・実装計画
