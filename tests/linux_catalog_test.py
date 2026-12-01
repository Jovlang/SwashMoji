"""Exercise the search protocol used by the GNOME picker."""

import subprocess
import sys
import unittest


def query(mode, *texts):
    binary, directory = sys.argv[1:3]
    result = subprocess.run(
        [binary, mode, directory],
        input=b"".join(text + b"\n" for text in texts),
        check=True,
        capture_output=True,
        timeout=15,
    )
    lines = result.stdout.decode("utf-8").split("\n")
    assert lines.pop() == ""
    assert len(lines) == len(texts)
    replies = []
    for line in lines:
        fields = line.split("\t") if line else []
        assert len(fields) % 2 == 0
        replies.append(list(zip(fields[::2], fields[1::2])))
    return replies


class CatalogTest(unittest.TestCase):
    def test_multilingual_names_intents_and_exact_variant(self):
        english, italian, intent, exact, malformed = query(
            "emoji", b"rocket", b"razzo", b"bra jobbet", "👍🏽".encode(), b"\xff"
        )
        self.assertEqual(english[0], ("🚀", "rocket · rakett"))
        self.assertEqual(italian[0], english[0])
        self.assertEqual(intent[0][0], "👏")
        self.assertEqual([glyph for glyph, _ in exact], ["👍🏽"])
        self.assertEqual(malformed, [])

    def test_letter_case_currency_and_empty_query(self):
        all_variants, lower, upper, currency, unsupported = query(
            "letters", b"", b"u", b"U", b"$", b"x"
        )
        self.assertEqual(len(lower), 10)
        self.assertEqual(lower[:2], [("ü", "ü"), ("ú", "ú")])
        self.assertEqual(upper[0], ("Ü", "Ü"))
        self.assertIn(("€", "€"), currency)
        self.assertIn(upper[0], all_variants)
        self.assertIn(currency[0], all_variants)
        self.assertEqual(unsupported, [])


if __name__ == "__main__":
    unittest.main(argv=sys.argv[:1])
