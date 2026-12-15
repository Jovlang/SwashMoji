"""Exercise the resident GNOME picker's C++ protocol against isolated profiles."""

from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


class CatalogTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name)
        self.profile = self.directory / "profile.tsv"
        self.command = [*sys.argv[1:3], str(self.directory)]

    def exchange(self, *requests):
        body = b"\n".join(request.encode() if isinstance(request, str) else request
                          for request in requests)
        result = subprocess.run(
            self.command, input=body + b"\n", check=True, capture_output=True, timeout=15,
        )
        lines = result.stdout.decode("utf-8").split("\n")
        self.assertEqual(lines.pop(), "")
        self.assertEqual(len(lines), len(requests))
        return lines

    def results(self, line):
        fields = line.split("\t") if line else []
        self.assertEqual(len(fields) % 4, 0)
        return list(zip(fields[::4], fields[1::4], fields[2::4], fields[3::4]))

    def payloads(self, line):
        return [payload for _, _, payload, _ in self.results(line)]

    def test_switches_modes_in_one_process(self):
        _, rocket, _, upper, invalid, _, intent = self.exchange(
            "open\temoji", "search\trazzo", "open\tletters", "search\tU", "invalid\tx",
            "open\temoji", "search\tbra jobbet",
        )
        self.assertEqual(self.payloads(rocket)[0], "🚀")
        self.assertEqual(self.payloads(upper)[0], "Ü")
        self.assertEqual(invalid, "")
        self.assertEqual(self.payloads(intent)[0], "👏")

    def test_multilingual_names_intents_and_exact_variant(self):
        _, english, italian, intent, exact, malformed = self.exchange(
            "open\temoji", "search\trocket", "search\trazzo", "search\tbra jobbet",
            "search\t👍🏽", b"search\t\xff",
        )
        self.assertEqual(self.results(english)[0], ("emoji", "🚀", "🚀", "rocket · rakett"))
        self.assertEqual(self.results(italian)[0], self.results(english)[0])
        self.assertEqual(self.payloads(intent)[0], "👏")
        self.assertEqual(self.payloads(exact), ["👍🏽"])
        self.assertEqual(self.results(exact)[0][1], "👍")
        self.assertEqual(malformed, "")

    def test_long_combination_is_one_choice(self):
        variant = "🏃🏻‍♀️‍➡️"
        payload = variant * 8
        entries = f"\t🏃‍♀️‍➡️\t{variant}" * 8
        self.profile.write_text(
            f"SwashMoji\t9\ncombination\trun\tsprinttest\t{payload}{entries}\nend\t1\n",
            encoding="utf-8",
        )
        _, results, diagnostic = self.exchange(
            "open\temoji", "search\tsprinttest", "record\temoji\tcombination\trun\tsprinttest",
        )
        self.assertEqual(self.results(results)[0][:3], ("combination", "run", payload))
        self.assertEqual(diagnostic, "")
        self.assertIn("usage\tcombination\trun\t1\n", self.profile.read_text(encoding="utf-8"))

    def test_letter_case_currency_and_empty_query(self):
        _, all_variants, lower, upper, currency, unsupported = self.exchange(
            "open\tletters", "search", "search\tu", "search\tU", "search\t$", "search\tx",
        )
        self.assertEqual(len(self.results(lower)), 10)
        self.assertEqual(self.payloads(lower)[:2], ["ü", "ú"])
        self.assertEqual(self.payloads(upper)[0], "Ü")
        self.assertIn("€", self.payloads(currency))
        self.assertIn(self.payloads(upper)[0], self.payloads(all_variants))
        self.assertIn(self.payloads(currency)[0], self.payloads(all_variants))
        self.assertEqual(unsupported, "")

    def test_emoji_learning_uses_stable_ids_and_next_session(self):
        replies = self.exchange(
            "open\temoji", "search", "search\tnice",
            "record\temoji\temoji\t👍\tNICE!", "record\temoji\temoji\t👍\tnice",
            *["record\temoji\temoji\t👌\t"] * 3,
            "search", "search\tnice", "open\temoji", "search", "search\tnice",
        )
        self.assertEqual(replies[8:10], replies[1:3])
        self.assertEqual(self.payloads(replies[2])[:2], ["👌", "👍"])
        self.assertEqual(self.payloads(replies[11])[:2], ["👌", "👍"])
        self.assertEqual(self.payloads(replies[12])[:2], ["👍", "👌"])
        self.assertIn("query\tnice\temoji\t👍\t2\n", self.profile.read_text())

        _, nice, _, _, recent, sort, frequent = self.exchange(
            "open\temoji", "search\tnice", "record\temoji\temoji\t🚀\t",
            "open\temoji", "search", "sort", "search",
        )
        self.assertEqual(self.payloads(nice)[:2], ["👍", "👌"])
        self.assertEqual(self.payloads(recent)[:3], ["🚀", "👌", "👍"])
        self.assertEqual(sort, "usage\t")
        self.assertEqual(self.payloads(frequent)[:3], ["👌", "👍", "🚀"])
        _, after_restart = self.exchange("open\temoji", "search")
        self.assertEqual(after_restart, frequent)

    def test_letter_learning_is_separate_and_uses_the_shared_sort_mode(self):
        replies = self.exchange(
            "open\tletters", "search\tu",
            *["record\tletters\temoji\tuú\tu"] * 2, "record\tletters\temoji\tuù\tu",
            "search\tu", "open\tletters", "search", "search\tu",
            "open\temoji", "sort", "open\tletters", "search", "search\tu",
        )
        self.assertEqual(replies[1], replies[5])
        for index in (7, 8):
            self.assertEqual(self.payloads(replies[index])[:2], ["ù", "ú"])
        for index in (12, 13):
            self.assertEqual(self.payloads(replies[index])[:2], ["ú", "ù"])
        saved = self.profile.read_text()
        self.assertIn("letter_usage\tuú\t2\n", saved)
        self.assertNotIn("\nusage\t", saved)
        _, after_restart = self.exchange("open\tletters", "search\tu")
        self.assertEqual(after_restart, replies[13])

    def test_competing_helper_does_not_overwrite_profile(self):
        with subprocess.Popen(self.command, stdin=subprocess.PIPE, stdout=subprocess.PIPE) as owner:
            try:
                owner.stdin.write(b"open\temoji\n")
                owner.stdin.flush()
                self.assertEqual(owner.stdout.readline(), b"\n")
                original = self.profile.read_bytes()
                notice, _, changed = self.exchange("open\temoji", "record\temoji\temoji\t🚀\t", "sort")
                self.assertIn("Another SwashMoji picker", notice)
                self.assertEqual(changed, "usage\t" + notice)
                self.assertEqual(self.profile.read_bytes(), original)
            finally:
                owner.stdin.close()
                self.assertEqual(owner.wait(timeout=15), 0)

    def test_future_profile_is_preserved(self):
        future = b"SwashMoji\t99\nend\t0\n"
        self.profile.write_bytes(future)
        notice, _, _, results = self.exchange(
            "open\temoji", "record\temoji\temoji\t🚀\t", "open\temoji", "search",
        )
        self.assertIn("Changes will not be saved", notice)
        self.assertEqual(self.payloads(results)[0], "🚀")
        self.assertEqual(self.profile.read_bytes(), future)


if __name__ == "__main__":
    unittest.main(argv=sys.argv[:1])
