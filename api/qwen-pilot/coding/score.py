"""Check small generated Python expressions without running generated code."""
import ast
import operator
import re


_BINARY = {
    ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
    ast.FloorDiv: operator.floordiv, ast.Mod: operator.mod,
}
_UNARY = {ast.UAdd: operator.pos, ast.USub: operator.neg, ast.Not: operator.not_}
_COMPARE = {
    ast.Eq: operator.eq, ast.NotEq: operator.ne, ast.Lt: operator.lt,
    ast.LtE: operator.le, ast.Gt: operator.gt, ast.GtE: operator.ge,
}
_FUNCTIONS = {"abs": abs, "min": min, "max": max}
_ALLOWED = {
    ast.Constant, ast.Name, ast.Load, ast.BinOp, ast.UnaryOp, ast.Compare,
    ast.BoolOp, ast.And, ast.Or, ast.IfExp, ast.Call, *_BINARY, *_UNARY, *_COMPARE,
}


def _scalar(value):
    if type(value) not in (int, bool) or value.bit_length() > 64:
        raise ValueError("expected a bounded integer or boolean")
    return value


def _parse(answer):
    if type(answer) is not str or len(answer) > 512 or not answer.isascii() or "#" in answer:
        raise ValueError("invalid answer")
    text = answer.strip()
    lines = text.splitlines()
    if len(lines) >= 3 and lines[0].lower() in ("```", "```py", "```python") and lines[-1] == "```":
        text = "\n".join(lines[1:-1]).strip()
    text = re.sub(r"^return\b[ \t]*(?=\S)", "", text, count=1)
    root = ast.parse(text, mode="eval").body

    # Check both sides of every branch before any short-circuiting can occur.
    targets = set()
    names = set()
    for count, node in enumerate(ast.walk(root), 1):
        if count > 96 or type(node) not in _ALLOWED:
            raise ValueError("unsupported syntax")
        if isinstance(node, ast.Constant):
            _scalar(node.value)
        elif isinstance(node, ast.Call):
            if not isinstance(node.func, ast.Name) or node.func.id not in _FUNCTIONS or node.keywords:
                raise ValueError("unsupported call")
            if len(node.args) not in ((1,) if node.func.id == "abs" else range(2, 9)):
                raise ValueError("invalid arity")
            targets.add(node.func)
        elif isinstance(node, ast.Name) and node not in targets:
            names.add(node.id)
    return root, names


def _value(node, env):
    def read(child):
        return _value(child, env)

    if isinstance(node, ast.Constant):
        return node.value
    if isinstance(node, ast.Name):
        return env[node.id]
    if isinstance(node, ast.UnaryOp):
        return _scalar(_UNARY[type(node.op)](read(node.operand)))
    if isinstance(node, ast.BinOp):
        return _scalar(_BINARY[type(node.op)](read(node.left), read(node.right)))
    if isinstance(node, ast.IfExp):
        return read(node.body if read(node.test) else node.orelse)
    if isinstance(node, ast.BoolOp):
        result = read(node.values[0])
        for child in node.values[1:]:
            if bool(result) != isinstance(node.op, ast.And):
                break
            result = read(child)
        return result
    if isinstance(node, ast.Compare):
        left = read(node.left)
        for op, child in zip(node.ops, node.comparators):
            right = read(child)
            if not _COMPARE[type(op)](left, right):
                return False
            left = right
        return True
    if isinstance(node, ast.Call):
        return _scalar(_FUNCTIONS[node.func.id](*(read(arg) for arg in node.args)))
    raise ValueError("unsupported expression")


def score(answer, tests):
    """Require the exact type and value on every [bindings, expected] case."""
    if type(tests) is not list or not 1 <= len(tests) <= 128:
        return False
    try:
        root, names = _parse(answer)
        for case in tests:
            if type(case) is not list or len(case) != 2:
                return False
            env, expected = case
            if type(env) is not dict or len(env) > 96:
                return False
            for name, value in env.items():
                if type(name) is not str or len(name) > 512 or not name.isidentifier() or name in _FUNCTIONS:
                    return False
                _scalar(value)
            if not names.issubset(env):
                return False
            actual = _value(root, env)
            if type(actual) is not type(_scalar(expected)) or actual != expected:
                return False
        return True
    except (SyntaxError, ValueError, ArithmeticError, RecursionError):
        return False
