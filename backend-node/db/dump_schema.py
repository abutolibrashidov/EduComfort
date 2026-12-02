import sys, os, json
sys.path.insert(0, os.getcwd())
from app.core.models.base import Base
import app.models
import app.learning_engine.models
import app.main  # pulls in every router's model imports
from sqlalchemy.schema import CreateTable, CreateIndex
from sqlalchemy.dialects import postgresql, sqlite
out = sys.argv[1]
tables = Base.metadata.sorted_tables
for name, d in (("postgres", postgresql.dialect()), ("sqlite", sqlite.dialect())):
    parts = []
    if name == "postgres":
        from sqlalchemy import Enum as SAEnum
        seen = set()
        for t in tables:
            for c in t.columns:
                if isinstance(c.type, SAEnum) and c.type.native_enum and c.type.name and c.type.name not in seen:
                    seen.add(c.type.name)
                    vals = ", ".join("'" + v + "'" for v in c.type.enums)
                    parts.append(f"DO $$ BEGIN CREATE TYPE {c.type.name} AS ENUM ({vals}); EXCEPTION WHEN duplicate_object THEN NULL; END $$;")
    for t in tables:
        ddl = str(CreateTable(t, if_not_exists=True).compile(dialect=d)).strip()
        parts.append(ddl + ";")
        for ix in t.indexes:
            parts.append(str(CreateIndex(ix, if_not_exists=True).compile(dialect=d)).strip() + ";")
    open(os.path.join(out, f"schema.{name}.sql"), "w", encoding="utf-8").write("\n\n".join(parts) + "\n")
# column metadata for the Node side (booleans/json/datetime coercion)
meta = {}
for t in tables:
    meta[t.name] = {c.name: type(c.type).__name__ for c in t.columns}
json.dump(meta, open(os.path.join(out, "columns.json"), "w"), indent=1)
print(len(tables), "tables")
import datetime, enum
meta = {}
for t in tables:
    cols = {}
    for c in t.columns:
        info = {"type": type(c.type).__name__}
        d = c.default
        if d is not None:
            if d.is_scalar:
                v = d.arg
                if isinstance(v, enum.Enum): v = v.value
                if isinstance(v, (str, int, float, bool)) or v is None:
                    info["default"] = v
                elif isinstance(v, (list, dict)):
                    info["default"] = v
            elif d.is_callable:
                fn = getattr(d.arg, "__wrapped__", d.arg)
                n = getattr(fn, "__name__", "")
                q = getattr(fn, "__qualname__", "")
                if "utcnow" in n or "now" in n or "utcnow" in q:
                    info["default"] = "$now"
                elif n in ("list",): info["default"] = []
                elif n in ("dict",): info["default"] = {}
                else:
                    info["default_fn"] = q or n
            elif d.is_clause_element:
                info["default"] = "$now"
        if c.server_default is not None:
            info["server_default"] = True
        if c.onupdate is not None:
            info["onupdate"] = "$now"
        cols[c.name] = info
    meta[t.name] = cols
json.dump(meta, open(os.path.join(out, "columns.json"), "w"), indent=1)
