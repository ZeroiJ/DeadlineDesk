"""Pydantic request/response schemas for the DeadlineDesk API."""

from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, field_validator


class SourceRef(BaseModel):
    index: int
    line: str


class Task(BaseModel):
    id: str
    title: str
    subject: str
    deadline: str | None = None
    deadline_time: str | None = None
    deadline_text: str | None = None
    deadline_status: Literal["resolved", "ambiguous", "missing", "past"]
    ambiguity_reason: str | None = None
    needs_confirmation: bool
    priority: Literal["high", "medium", "low", "unknown"]
    source_index: int
    source_line: str
    merged_sources: list[SourceRef] = Field(default_factory=list)


class TaskDraft(BaseModel):
    """Internal task before dedupe/priority/id assignment."""

    title: str
    subject: str = "General"
    deadline: str | None = None
    deadline_time: str | None = None
    deadline_text: str | None = None
    deadline_status: Literal["resolved", "ambiguous", "missing", "past"] = "missing"
    ambiguity_reason: str | None = None
    needs_confirmation: bool = True
    source_index: int
    source_line: str
    merged_sources: list[SourceRef] = Field(default_factory=list)


class ExtractRequest(BaseModel):
    text: str = Field(
        ...,
        description="Raw pasted notices (one notice per line).",
        max_length=50_000,
    )
    today: date | None = Field(
        default=None,
        description="Reference date (YYYY-MM-DD) for past/priority checks. Defaults to server date.",
    )
    mode: Literal["auto", "model", "offline"] = Field(
        default="auto",
        description="auto = Fireworks when key is configured, else offline; model = require Fireworks; offline = heuristics only.",
    )

    @field_validator("text")
    @classmethod
    def text_must_not_be_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("text must contain at least one non-empty notice")
        return value


class ExtractResponse(BaseModel):
    mode: Literal["fireworks-auto", "offline-heuristic"]
    model: str | None
    today: str
    tasks: list[Task]
    duplicates_merged: int
    warnings: list[str]


class HealthResponse(BaseModel):
    status: Literal["ok"]
    model_configured: bool
    model: str
