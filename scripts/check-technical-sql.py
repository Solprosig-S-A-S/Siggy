"""Optional offline SQL/PLpgSQL parsing. No database connections or writes."""
from pathlib import Path
import re
import sys

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "tmp" / "technical-sql-runtime"))
try:
    from pglast import parse_sql, parse_plpgsql
except ImportError:
    raise SystemExit("Install pglast in tmp/technical-sql-runtime to run the optional SQL parser.")

functions = 0
paths = sorted((root / "supabase" / "migrations").glob("2026111000000*_technical*.sql"))
for path in paths:
    source = path.read_text(encoding="utf-8")
    statements = parse_sql(source)
    for match in re.finditer(r"CREATE (?:OR REPLACE )?FUNCTION\b.*?\$\$;", source, re.S | re.I):
        if not re.search(r"LANGUAGE\s+plpgsql\b", match.group(0), re.I):
            continue
        parse_plpgsql(match.group(0))
        functions += 1
    print(f"{path.name}: {len(statements)} SQL statements parsed")
print(f"Parsed {len(paths)} migrations and {functions} PL/pgSQL functions. Remote schema and runtime not checked.")
