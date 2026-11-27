import json
import unittest

from build.render import embed_json, render_page


class EmbedJsonTest(unittest.TestCase):
    def test_script_終端をエスケープし復元できる(self):
        obj = {"q": "</script><b>&</b>  "}
        s = embed_json(obj)
        self.assertNotIn("</script>", s)
        self.assertNotIn("<", s)
        self.assertNotIn(">", s)
        self.assertNotIn(" ", s)
        self.assertNotIn(" ", s)
        self.assertEqual(json.loads(s), obj)

    def test_日本語はそのまま(self):
        self.assertIn("用語", embed_json({"a": "用語"}))


class RenderPageTest(unittest.TestCase):
    BASE = "<title>{{title}}</title><nav>{{nav}}</nav><main>{{content}}</main>"

    def test_置換とnav(self):
        html = render_page(
            "<p>{{msg}}</p>", self.BASE, title="T<", active="a.html",
            nav=[("a.html", "A"), ("b.html", "B")], context={"msg": "hi"},
        )
        self.assertIn("<p>hi</p>", html)
        self.assertIn("T&lt;", html)
        self.assertIn('href="a.html" aria-current="page"', html)
        self.assertIn('href="b.html"', html)
        self.assertEqual(html.count("aria-current"), 1)

    def test_未定義キーはKeyError(self):
        with self.assertRaises(KeyError):
            render_page("{{x}}", self.BASE, title="t", active="", nav=[], context={})

    def test_値内のプレースホルダは再展開しない(self):
        html = render_page("{{a}}", self.BASE, title="t", active="", nav=[],
                           context={"a": "{{b}}"})
        self.assertIn("{{b}}", html)


if __name__ == "__main__":
    unittest.main()
