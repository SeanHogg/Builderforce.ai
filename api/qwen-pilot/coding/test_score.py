"""Synthetic scorer regressions, independent of the coding fixtures."""
import unittest

if __package__:
    from .score import score
else:
    from score import score


class ScoreTests(unittest.TestCase):
    def test_forms(self):
        cases = [[{"user_id": -4}, 5], [{"user_id": 0}, 1]]
        for answer in (
            "abs(user_id) + 1", "  return(abs(user_id) + 1)  ",
            "```python\nreturn abs(user_id) + 1\n```", "```\nabs(user_id) + 1\n```",
        ):
            self.assertTrue(score(answer, cases), answer)

    def test_arithmetic_and_branches(self):
        self.assertTrue(score("x // 3", [[{"x": -4}, -2], [{"x": 5}, 1]]))
        self.assertTrue(score("x % -3", [[{"x": 4}, -2], [{"x": -4}, -1]]))
        self.assertTrue(score("min(9, max(0, +x * 2 - 1))", [
            [{"x": -3}, 0], [{"x": 2}, 3], [{"x": 9}, 9],
        ]))
        self.assertTrue(score("not (x == 0 or x != 2) and -1 <= x < 3", [
            [{"x": 2}, True], [{"x": 1}, False], [{"x": 0}, False],
        ]))
        self.assertTrue(score("-x if x > 0 else x", [[{"x": 1}, -1], [{"x": -3}, -3]]))
        self.assertTrue(score("2 >= 1 > 0 != 9", [[{}, True]]))

    def test_guarded_zero_and_operand_types(self):
        cases = [[{"x": 0}, 0], [{"x": 2}, 6]]
        self.assertTrue(score("x and 12 // x", cases))
        self.assertTrue(score("12 // x if x else 0", cases))
        self.assertTrue(score("True or 1 % 0", [[{}, True]]))
        self.assertTrue(score("3 < 1 < 1 // 0", [[{}, False]]))
        self.assertFalse(score("12 // x", cases))
        self.assertFalse(score("True", [[{}, 1]]))
        self.assertFalse(score("0", [[{}, False]]))
        self.assertFalse(score("x", [[{"x": 1}, 1], [{"x": True}, 1]]))

    def test_no_prose(self):
        for answer in (
            "", "Answer: 1", "1 # answer", "1\n2", "1; 1", "return return 1",
            "return\n1", "```js\n1\n```", "```py\n1", "```\n1\n```\nDone",
        ):
            self.assertFalse(score(answer, [[{}, 1]]), answer)

    def test_unreachable_syntax_must_be_safe(self):
        for bad in (
            "unknown", "x.__class__", "x[0]", "abs.__call__(x)", "abs",
            "abs(1, 2)", "max(1)", "min(1, 2, key=abs)", "min(*x, 2)",
            "__import__('os')", "open('file')", "(lambda: 1)()", "[x for x in ()]",
            "x ** 2", "2 << 1", "1 / 2", "x is None", "(x := 0)", "2.0", "'1'",
        ):
            self.assertFalse(score(f"1 if True else {bad}", [[{"x": 2}, 1]]), bad)
        self.assertFalse(score("True or missing", [[{}, True]]))
        self.assertFalse(score("False and missing", [[{}, False]]))

    def test_limits(self):
        n = (1 << 64) - 1
        self.assertTrue(score("x", [[{"x": n}, n]]))
        self.assertFalse(score("(x * 2) // 2", [[{"x": n}, n]]))
        self.assertFalse(score("0 if True else 18446744073709551616", [[{}, 0]]))
        self.assertFalse(score("1" + " " * 512, [[{}, 1]]))
        self.assertFalse(score("+" * 60 + "1", [[{}, 1]]))
        self.assertFalse(score("1", [[{}, 1]] * 129))

    def test_invalid_cases_fail_closed(self):
        for tests in (None, [], [None], [[{}, 1.0]], [[{}, 1, 2]], [[{"x": []}, 1]], [[{}, 1], [{}, 0]]):
            self.assertFalse(score("1", tests))
        self.assertFalse(score(None, [[{}, 1]]))


if __name__ == "__main__":
    unittest.main()
