"""SQLite compatibility for a schema written for MySQL.

MySQL auto-increments BIGINT primary keys, but SQLite only assigns ids to a column declared
exactly ``INTEGER PRIMARY KEY``. The models now map those keys to INTEGER on SQLite
(``BigInteger().with_variant(Integer, "sqlite")``); tables created before that change keep
BIGINT and reject inserts with "NOT NULL constraint failed: <table>.id".

``repair_sqlite_bigint_primary_keys`` rebuilds such tables in place at startup and keeps
their rows. It does nothing on MySQL.
"""

from __future__ import annotations

import logging
from typing import List

from sqlalchemy import MetaData
from sqlalchemy.engine import Engine

logger = logging.getLogger("aihub.sqlite")


def _targets(conn, metadata: MetaData):
    existing = {row[0] for row in conn.exec_driver_sql("SELECT name FROM sqlite_master WHERE type='table'")}
    # Plain iteration: sorted_tables warns about the agents <-> user_workspaces FK cycle and order does not matter here.
    for table in metadata.tables.values():
        if table.name not in existing:
            continue
        keys = list(table.primary_key.columns)
        if len(keys) != 1 or keys[0].autoincrement is not True or keys[0].foreign_keys:
            continue
        info = conn.exec_driver_sql(f'PRAGMA table_info("{table.name}")').fetchall()
        primary = [row for row in info if row[5]]
        if len(primary) == 1 and str(primary[0][2]).upper() != "INTEGER":
            yield table, [row[1] for row in info]


def repair_sqlite_bigint_primary_keys(engine: Engine, metadata: MetaData) -> List[str]:
    if engine.dialect.name != "sqlite":
        return []
    repaired: List[str] = []
    with engine.begin() as conn:
        targets = list(_targets(conn, metadata))
        if not targets:
            return []
        # Keep other tables' foreign keys pointing at the original name during the rename.
        conn.exec_driver_sql("PRAGMA legacy_alter_table=ON")
        try:
            for table, old_columns in targets:
                old_name = f"{table.name}__bigint_pk_old"
                indexes = conn.exec_driver_sql(
                    "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name=? AND sql IS NOT NULL",
                    (table.name,),
                ).fetchall()
                for (index_name,) in indexes:
                    conn.exec_driver_sql(f'DROP INDEX "{index_name}"')
                conn.exec_driver_sql(f'ALTER TABLE "{table.name}" RENAME TO "{old_name}"')
                table.create(conn)
                columns = [c.name for c in table.columns if c.name in old_columns and c.computed is None]
                column_sql = ", ".join(f'"{name}"' for name in columns)
                conn.exec_driver_sql(f'INSERT INTO "{table.name}" ({column_sql}) SELECT {column_sql} FROM "{old_name}"')
                conn.exec_driver_sql(f'DROP TABLE "{old_name}"')
                repaired.append(table.name)
        finally:
            conn.exec_driver_sql("PRAGMA legacy_alter_table=OFF")
    logger.warning("Rebuilt %d SQLite tables so their BIGINT primary keys auto-increment: %s",
                   len(repaired), ", ".join(repaired))
    return repaired
