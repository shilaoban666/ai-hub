"""Renaming a conversation and searching conversations by title."""
from datetime import datetime, timezone
from unittest.mock import patch

import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.dialects.sqlite.base import SQLiteTypeCompiler
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from agent_routes import list_sessions, rename_session
from auth import CurrentUser
from database import Base
from models import Agent, AgentSession
from schemas import AgentSessionUpdate

OWNER = CurrentUser(user_id=7)
OTHER = CurrentUser(user_id=8)


@pytest.fixture
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    with patch.object(SQLiteTypeCompiler, "visit_BIGINT", return_value="INTEGER"):
        Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autoflush=False)()
    now = datetime(2026, 12, 1, tzinfo=timezone.utc)
    session.add(Agent(id=1, user_id=7, name="Assistant", kind="expert", is_public=True))
    session.add_all([
        AgentSession(id=1, agent_id=1, user_id=7, title="周报 Review", last_message_at=now),
        AgentSession(id=2, agent_id=1, user_id=7, title="完成 100% 的计划", last_message_at=now),
        AgentSession(id=3, agent_id=1, user_id=8, title="别人的周报", last_message_at=now),
        AgentSession(id=4, agent_id=1, user_id=7, title="已删除的周报", is_deleted=True, last_message_at=now),
        AgentSession(id=5, agent_id=1, user_id=7, title="接口周报", source="api", last_message_at=now),
    ])
    session.commit()
    yield session
    session.close()


def rename(db, session_id, title, user=OWNER):
    return rename_session(1, session_id, AgentSessionUpdate(title=title), db=db, current_user=user)


def search(db, q, user=OWNER):
    return list_sessions(1, skip=0, limit=20, q=q, db=db, current_user=user)


def test_rename_trims_and_keeps_position_in_the_list(db):
    before = db.get(AgentSession, 1).last_message_at
    result = rename(db, 1, "  十二月\n周报  ")
    assert result.title == "十二月 周报"
    assert db.get(AgentSession, 1).last_message_at == before


@pytest.mark.parametrize("session_id,user,status", [
    (1, OTHER, 404),   # someone else's conversation
    (4, OWNER, 404),   # already deleted
    (99, OWNER, 404),  # never existed
    (5, OWNER, 409),   # open API calls are read-only
])
def test_rename_is_refused_and_changes_nothing(db, session_id, user, status):
    with pytest.raises(HTTPException) as error:
        rename(db, session_id, "新名字", user)
    assert error.value.status_code == status
    assert db.query(AgentSession).filter(AgentSession.title == "新名字").count() == 0


def test_blank_or_overlong_title_is_refused(db):
    with pytest.raises(HTTPException) as error:
        rename(db, 1, "   ")
    assert error.value.status_code == 422
    with pytest.raises(ValidationError):
        AgentSessionUpdate(title="长" * 201)


def test_search_only_returns_the_owners_matching_conversations(db):
    result = search(db, " 周报 ")
    assert (result.total, [item.id for item in result.items]) == (1, [1])
    assert [item.id for item in search(db, "review").items] == [1]


def test_search_treats_wildcards_literally(db):
    assert [item.id for item in search(db, "100%").items] == [2]
    assert search(db, "_").total == 0
    assert search(db, None).total == search(db, "  ").total == 2
