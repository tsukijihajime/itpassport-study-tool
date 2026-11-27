# ITパスポート学習サイト

ITパスポート試験の学習用に作る静的サイト。ビルドは Python 標準ライブラリのみ、ブラウザ側は素の JavaScript（フレームワークなし）で構成する。

## 方針の要約

- 掲載する問題・解説はすべて自作する。
- IPA の過去問は公開しない。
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
| トップ（`index.html`） | 常に生成。IPA 公式過去問へのリンクを案内する |
| 入門（`primer.html`） | 最初の空でない行が `<!-- draft -->`（大文字小文字・空白の有無は問わない）でない章（`data/primer/ch*.html`）が 1 つ以上あるとき。先頭 5 行以内に draft を含むコメントがあるのにマーカーと判定できない章があれば、ビルドを失敗させる |
| 用語集（`glossary.html`） | `review_status` が `reviewed` の用語（`data/terms.json`）が 1 語以上あるとき |
| 用語クイズ（`quiz.html`） | `review_status` が `reviewed` の用語が 4 語以上あるとき |
| 問題演習（`practice.html`） | レビュー済みの問題が 1 件以上あるとき（0 件の間は生成せず、ナビにも出さず、トップのカードは「準備中」） |
| 模擬試験（`mock.html`） | 含める問題プールが `data/exam_spec.json` の分野別必要数をすべて満たすとき |
| 復習（`review.html`） | レビュー済みの問題が 1 件以上あるとき（0 件の間は生成しない） |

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
