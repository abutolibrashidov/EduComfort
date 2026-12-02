import sys, os
sys.path.insert(0, os.getcwd())
from app.core.models.base import Base
import app.models, app.learning_engine.models, app.main
from sqlalchemy import Enum
for t in Base.metadata.sorted_tables:
    for c in t.columns:
        if isinstance(c.type, Enum):
            print(t.name, c.name, c.type.enums, c.type.enum_class.__name__ if c.type.enum_class else None)
import json
res = {}
for t in Base.metadata.sorted_tables:
    for c in t.columns:
        if isinstance(c.type, Enum) and c.type.enum_class:
            m = {n: (c.type.enum_class[n].value if n in c.type.enum_class.__members__ else n) for n in c.type.enums}
            if any(k != v for k, v in m.items()):
                res.setdefault(t.name, {})[c.name] = m
json.dump(res, open(sys.argv[1], "w"), indent=1)
print(json.dumps(res))
