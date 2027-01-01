import unittest

from report import assess, compare, verdict


class ReportTests(unittest.TestCase):
    def test_regression_fifth_failure_and_missing_output(self):
        tasks = [{"id": str(i), "tests": [[{"x": n}, n + 1] for n in range(5)]} for i in range(30)]
        answers = ["x + 1"] * 29 + ["min(x + 1, 4)"]
        self.assertEqual(assess(tasks, answers), [str(i) for i in range(29)])
        with self.assertRaises(ValueError):
            assess(tasks, answers[:-1])

    def test_regression_net_gain_cannot_erase_a_lost_case(self):
        arms = {"candidate": list("abcde"), "baseline": ["a"], "retrieval": list("ab")}
        self.assertEqual(verdict(arms, "review"), "fresh-evaluation")
        self.assertEqual(verdict(arms, "tradeoff"), "hold")
        arms["retrieval"].append("f")
        self.assertEqual(compare(arms, "retrieval", "candidate"), {"fixed": list("cde"), "lost": ["f"]})
        self.assertEqual(verdict(arms, "review"), "hold")
        arms["retrieval"] = list("abc")
        self.assertEqual(verdict(arms, "review"), "hold")
