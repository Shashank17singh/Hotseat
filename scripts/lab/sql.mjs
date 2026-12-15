import init from "sql.js";

self.onmessage = async ({ data: { source, cases } }) => {
  let ready = false;
  try {
    const SQL = await init({ locateFile: (file) => new URL(file, import.meta.url).href });
    ready = true;
    self.postMessage({ ready: true });
    if (!/^\s*(select|with)\b/i.test(source)) throw Error("Use a SELECT query or a WITH clause.");
    const results = [];
    for (const { input, expected } of cases) {
      const db = new SQL.Database();
      try {
        db.run(input);
        db.run("PRAGMA query_only=ON; PRAGMA hard_heap_limit=16777216;");
        let columns, actual;
        for (const statement of db.iterateStatements(source)) {
          if (actual) throw Error("Run one query at a time.");
          columns = statement.getColumnNames();
          if (columns.length > 12) throw Error("Select up to 12 columns.");
          actual = [];
          while (statement.step()) {
            if (actual.length >= 50) throw Error("Limit results to 50 rows.");
            actual.push(statement.get().map((value) => typeof value === "string" ? value.slice(0, 180) : value));
          }
        }
        if (!actual) throw Error("Enter a query.");
        results.push({ columns, actual, passed: JSON.stringify(actual) === JSON.stringify(expected) });
      } finally { db.close(); }
    }
    self.postMessage({ results });
  } catch (error) {
    self.postMessage({ unavailable: !ready, error: String(error?.message ?? error).slice(0, 240) });
  }
};
