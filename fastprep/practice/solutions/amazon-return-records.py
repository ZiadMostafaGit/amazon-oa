# Direct simulation with a dict of credentials and a set of active sessions.
from typing import List


def returnRecords(attempts: List[str]) -> List[str]:
    _check(attempts)
    passwords = {}
    logged_in = set()
    out = []
    for request in attempts:
        parts = request.split()
        action = parts[0]
        if action == "register":
            user, pwd = parts[1], parts[2]
            if user in passwords:
                out.append("Username already exists")
            else:
                passwords[user] = pwd
                out.append("Registered Successfully")
        elif action == "login":
            user, pwd = parts[1], parts[2]
            if user in passwords and passwords[user] == pwd and user not in logged_in:
                logged_in.add(user)
                out.append("Logged In Successfully")
            else:
                out.append("Login Unsuccessful")
        else:
            user = parts[1]
            if user in logged_in:
                logged_in.discard(user)
                out.append("Logged Out Successfully")
            else:
                out.append("Logout Unsuccessful")
    return out


_REQUEST = __import__("re").compile(r"(register|login) [0-9A-Za-z]{1,10} [0-9A-Za-z]{1,10}|logout [0-9A-Za-z]{1,10}")


def _check(attempts):
    """Reject inputs outside the constraints (used when generating extra test cases)."""
    if not (1 <= len(attempts) <= 10**5) or any(not _REQUEST.fullmatch(a) for a in attempts):
        raise ValueError("input outside the constraints")
