# ITパスポート学習サイト

ITパスポート試験の学習用に作る静的サイト。ビルドは Python 標準ライブラリのみ、ブラウザ側は素の JavaScript（フレームワークなし）で構成する。

## 方針の要約

- 掲載する問題・解説はすべて自作する。
- IPA の過去問は公開しない。
- 公開ビルドには、レビュー済みの問題だけを含める。
- `data/exam_spec.json` の試験仕様（問題数・試験時間・分野別出題数）は仮置き。IPA 公式で再確認するまで `verified: false` のままにする。

## ビルド手順

ビルド処理は `build/` 配下に置く（以降のタスクで実装する）。外部パッケージは不要で、Python 3 の標準ライブラリだけで動く。

## テスト手順

リポジトリ直下で実行する。

```
# Python のテスト
python -m unittest discover -s tests/py -t .

# JavaScript のテスト（Node.js 18 以上）
node --test "tests/js/*.test.js"
```

## ディレクトリ構成

- `build/` : 静的サイトのビルドスクリプト
- `tools/` : 補助ツール
- `data/` : 試験仕様・問題データ
- `tests/py/`, `tests/js/` : テスト
- `docs/` : 設計書・実装計画
