use rusqlite::Connection;
use serde_json::json;
use std::{env::temp_dir, error::Error, process::id};

use crate::{is_read_only_sql, list_tables_inner, quote_identifier, value_to_json};

#[test]
fn quote_identifier_escapes_embedded_quotes() {
    assert_eq!(quote_identifier("order"), "\"order\"");
    assert_eq!(quote_identifier("customer\"name"), "\"customer\"\"name\"");
}

#[test]
fn list_tables_excludes_sqlite_internal_tables_and_sorts_names() -> rusqlite::Result<()> {
    let connection = Connection::open_in_memory()?;
    connection.execute_batch(
        "
        CREATE TABLE zebra (id INTEGER PRIMARY KEY);
        CREATE TABLE alpha (id INTEGER PRIMARY KEY);
        ",
    )?;

    assert_eq!(
        list_tables_inner(&connection),
        Ok(vec!["alpha".to_string(), "zebra".to_string()])
    );

    Ok(())
}

#[test]
fn value_to_json_preserves_sqlite_value_types() -> rusqlite::Result<()> {
    let connection = Connection::open_in_memory()?;
    let mut statement = connection.prepare("SELECT NULL, 42, 1.5, 'SQLite', x'0102'")?;
    let values = statement.query_row([], |row| {
        Ok((0..5)
            .map(|index| value_to_json(row, index))
            .collect::<Vec<_>>())
    })?;

    assert_eq!(
        values,
        vec![
            Ok(serde_json::Value::Null),
            Ok(json!(42)),
            Ok(json!(1.5)),
            Ok(json!("SQLite")),
            Ok(json!("<BLOB 2 bytes>")),
        ]
    );

    Ok(())
}

#[test]
fn read_only_sql_allows_supported_query_prefixes_and_rejects_writes() {
    for sql in [
        "SELECT * FROM users",
        "WITH names AS (SELECT name FROM users) SELECT * FROM names",
        "PRAGMA table_info(users)",
        "EXPLAIN QUERY PLAN SELECT * FROM users",
    ] {
        assert!(is_read_only_sql(sql), "expected query to be allowed: {sql}");
    }

    for sql in [
        "",
        "   ",
        "INSERT INTO users VALUES (1)",
        "DELETE FROM users",
    ] {
        assert!(
            !is_read_only_sql(sql),
            "expected query to be rejected: {sql}"
        );
    }
}

// Exercise the same connection and execution helpers used by the Tauri commands.
#[test]
fn security_queries_cannot_modify_database_file() -> Result<(), Box<dyn Error>> {
    use crate::{execute_query_inner, open_read_only_connection};
    use std::{
        fs,
        time::{SystemTime, UNIX_EPOCH},
    };
    let path = temp_dir().join(format!(
        "sqlite-security-{}-{}.db",
        id(),
        SystemTime::now().duration_since(UNIX_EPOCH)?.as_nanos()
    ));
    let outcome = (|| -> Result<(), Box<dyn Error>> {
        {
            let seed = Connection::open(&path)?;
            seed.execute_batch("CREATE TABLE protected(id INTEGER PRIMARY KEY, value TEXT); INSERT INTO protected VALUES(1, 'original');")?;
        }
        let before = fs::read(&path)?;
        {
            let conn = open_read_only_connection(path.to_str().ok_or("invalid path")?)?;
            for sql in [
                "DELETE FROM protected RETURNING id",
                "WITH x AS (SELECT 1) DELETE FROM protected RETURNING id",
                "WITH x AS (SELECT 1) UPDATE protected SET value='changed' RETURNING id",
                "WITH x AS (SELECT 1) INSERT INTO protected VALUES(2,'changed') RETURNING id",
                "PRAGMA user_version=99",
                "PRAGMA query_only=OFF",
                "PRAGMA writable_schema=ON",
            ] {
                assert!(
                    execute_query_inner(&conn, sql).is_err(),
                    "must reject: {sql}"
                );
            }
            let result = execute_query_inner(&conn, "SELECT value FROM protected")?;
            assert_eq!(result.rows, vec![vec![json!("original")]]);
            assert!(execute_query_inner(&conn, "PRAGMA table_info(protected)").is_ok());
            assert!(execute_query_inner(&conn, "WITH x AS (SELECT 1) SELECT * FROM x").is_ok());
            assert!(
                execute_query_inner(&conn, "EXPLAIN QUERY PLAN SELECT * FROM protected").is_ok()
            );
            // Even bypassing the application query filter must not enable disk writes.
            conn.pragma_update(None, "query_only", false)?;
            assert!(conn.execute("DELETE FROM protected", []).is_err());
        }
        assert_eq!(before, fs::read(&path)?, "database bytes changed");
        Ok(())
    })();
    let cleanup = fs::remove_file(&path);
    outcome?;
    cleanup?;
    Ok(())
}

#[test]
fn security_open_does_not_create_missing_database() {
    let path = temp_dir().join(format!("sqlite-missing-{}.db", id()));
    assert!(!path.exists());
    assert!(crate::open_read_only_connection(&path.to_string_lossy()).is_err());
    assert!(!path.exists());
}
