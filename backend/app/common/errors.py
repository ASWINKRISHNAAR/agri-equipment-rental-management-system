from typing import Any
from fastapi import HTTPException, status


class AppError(HTTPException):
    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(
            status_code=status_code,
            detail={
                "error": {
                    "code": code,
                    "message": message,
                    "details": details or {},
                }
            },
        )


def conflict_error(code: str, message: str, details: dict[str, Any] | None = None) -> AppError:
    return AppError(status.HTTP_409_CONFLICT, code, message, details)


def not_found_error(resource: str, resource_id: str | None = None) -> AppError:
    msg = f"{resource} not found." if not resource_id else f"{resource} '{resource_id}' not found."
    return AppError(status.HTTP_404_NOT_FOUND, "NOT_FOUND", msg)


def bad_request_error(code: str, message: str, details: dict[str, Any] | None = None) -> AppError:
    return AppError(status.HTTP_400_BAD_REQUEST, code, message, details)
