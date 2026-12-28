"""Something that went wrong, in words meant for the person using the studio."""


class Problem(Exception):
    """`kind` lets the caller react: invalid, missing, conflict, too-big, unreadable, download."""

    def __init__(self, message, kind="invalid"):
        super().__init__(message)
        self.kind = kind
